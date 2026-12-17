import crypto from "crypto";
import db from "../../config/db.js";
import { encryptField, decryptField } from "./fieldEncryption.js";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(str) {
  const cleaned = String(str).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Generates a 160-bit Base32 TOTP secret (RFC 6238).
 */
export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

export function buildTotpUri({ secret, email, issuer = "Lumbrr" }) {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const iss = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpCode(secret, timeStepOffset = 0, period = 30) {
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / period) + timeStepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

/**
 * Verifies a 6-digit TOTP token with ±1 step clock-skew tolerance.
 */
export function verifyTotpCode(secret, token, window = 1) {
  const normalized = String(token || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) return false;

  for (let offset = -window; offset <= window; offset++) {
    const expected = generateTotpCode(secret, offset);
    if (
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(normalized))
    ) {
      return true;
    }
  }
  return false;
}

export async function enrollUserTotp(userId, email) {
  const secret = generateTotpSecret();
  const encrypted = encryptField(secret);
  await db.query(
    `
      INSERT INTO user_mfa_secrets (user_id, secret_encrypted, mfa_type, verified)
      VALUES (?, ?, 'totp', 0)
      ON DUPLICATE KEY UPDATE secret_encrypted = VALUES(secret_encrypted), verified = 0, updated_at = CURRENT_TIMESTAMP
    `,
    [userId, encrypted],
  );
  return {
    secret,
    otpauthUri: buildTotpUri({ secret, email }),
  };
}

export async function isUserTotpActive(userId) {
  const rows = await db.query(
    "SELECT verified FROM user_mfa_secrets WHERE user_id = ? AND verified = 1 LIMIT 1",
    [userId],
  );
  return rows.length > 0;
}

export async function verifyAndActivateUserTotp(userId, code) {
  const rows = await db.query(
    "SELECT secret_encrypted FROM user_mfa_secrets WHERE user_id = ? LIMIT 1",
    [userId],
  );
  if (!rows.length) {
    return { verified: false, error: "TOTP enrollment not found." };
  }
  const secret = decryptField(rows[0].secret_encrypted);
  if (!verifyTotpCode(secret, code)) {
    return { verified: false, error: "Invalid TOTP code." };
  }
  await db.query(
    "UPDATE user_mfa_secrets SET verified = 1, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?",
    [userId],
  );
  await db.query("UPDATE users SET two_factor_enabled = 1 WHERE id = ?", [
    userId,
  ]);
  return { verified: true };
}

/**
 * Middleware for step-up MFA on sensitive actions (funding, payout changes, high-value approvals).
 * If the user has verified TOTP enrolled, requires a valid `x-mfa-code` header.
 */
export async function requireStepUpMfa(req, res, next) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const rows = await db.query(
      "SELECT secret_encrypted, verified FROM user_mfa_secrets WHERE user_id = ? AND verified = 1 LIMIT 1",
      [userId],
    );
    if (!rows.length) {
      // Allow accounts without TOTP enrolled yet to avoid breaking existing flows;
      // mark header for observability.
      req.mfaStepUpVerified = false;
      return next();
    }

    const code = req.headers["x-mfa-code"] || req.body?.mfa_code;
    if (!code) {
      return res.status(428).json({
        error: "Step-up MFA code required for this action.",
        code: "MFA_STEP_UP_REQUIRED",
      });
    }

    const secret = decryptField(rows[0].secret_encrypted);
    if (!verifyTotpCode(secret, code)) {
      return res.status(403).json({
        error: "Invalid step-up MFA code.",
        code: "MFA_INVALID",
      });
    }

    req.mfaStepUpVerified = true;
    return next();
  } catch (err) {
    return next(err);
  }
}


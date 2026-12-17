import crypto from "crypto";
import db from "../../config/db.js";

/**
 * Rotating Refresh Token Service (PRD §24.1 — Sessions).
 *
 * - Tokens are 256-bit cryptographically random secrets, stored ONLY as SHA-256 hashes.
 * - Each refresh rotates the token and marks the previous token revoked/replaced.
 * - If a previously rotated/revoked token is replayed (theft detection), the entire
 *   token family is immediately revoked.
 */

const REFRESH_TTL_DAYS = Number(process.env.REFRESH_TOKEN_TTL_DAYS || 30);

function sha256(str) {
  return crypto.createHash("sha256").update(String(str)).digest("hex");
}

export async function issueRefreshToken(userId, existingFamilyId = null) {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256(rawToken);
  const familyId = existingFamilyId || crypto.randomUUID();
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86400 * 1000);

  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at)
     VALUES (?, ?, ?, ?)`,
    [userId, tokenHash, familyId, expiresAt],
  );

  return { rawToken, familyId, expiresAt };
}

export async function rotateRefreshToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") {
    const err = new Error("Refresh token is required.");
    err.status = 400;
    throw err;
  }

  const tokenHash = sha256(rawToken);
  const rows = await db.query(
    "SELECT * FROM refresh_tokens WHERE token_hash = ? LIMIT 1",
    [tokenHash],
  );
  if (!rows.length) {
    const err = new Error("Invalid refresh token.");
    err.status = 401;
    throw err;
  }

  const record = rows[0];

  // Reuse detection: if already revoked/rotated, revoke entire family!
  if (record.revoked) {
    await db.query("UPDATE refresh_tokens SET revoked = 1 WHERE family_id = ?", [
      record.family_id,
    ]);
    const err = new Error("Refresh token reuse detected. Session family revoked.");
    err.status = 401;
    throw err;
  }

  if (new Date(record.expires_at).getTime() < Date.now()) {
    await db.query("UPDATE refresh_tokens SET revoked = 1 WHERE id = ?", [record.id]);
    const err = new Error("Refresh token expired.");
    err.status = 401;
    throw err;
  }

  const next = await issueRefreshToken(record.user_id, record.family_id);
  const nextHash = sha256(next.rawToken);

  await db.query(
    "UPDATE refresh_tokens SET revoked = 1, replaced_by_hash = ? WHERE id = ?",
    [nextHash, record.id],
  );

  return {
    userId: record.user_id,
    refreshToken: next.rawToken,
    expiresAt: next.expiresAt,
  };
}

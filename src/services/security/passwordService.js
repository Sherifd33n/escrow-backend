import crypto from "crypto";
import bcrypt from "bcryptjs";

/**
 * Password Hashing Service (PRD Section 24.1 — Argon2id with legacy bcrypt migration).
 *
 * Uses Node.js 24 native crypto.argon2('argon2id') with OWASP-recommended parameters
 * (m=19456 KiB, t=2, p=1, tagLength=32) encoded in standard PHC format:
 *   $argon2id$v=19$m=19456,t=2,p=1$<salt_b64>$<hash_b64>
 *
 * Existing bcryptjs ($2a$/$2b$) hashes remain 100% verifiable and are transparently
 * upgraded to Argon2id on the user's next successful login.
 */

const ARGON2_PARAMS = {
  memory: 19456, // 19 MiB
  passes: 2,
  parallelism: 1,
  tagLength: 32,
};

function argon2Derive(password, nonce, params = ARGON2_PARAMS) {
  return new Promise((resolve, reject) => {
    crypto.argon2(
      "argon2id",
      {
        message: Buffer.from(String(password), "utf8"),
        nonce,
        parallelism: params.parallelism,
        tagLength: params.tagLength,
        memory: params.memory,
        passes: params.passes,
      },
      (err, derivedKey) => {
        if (err) return reject(err);
        resolve(derivedKey);
      },
    );
  });
}

export async function hashPassword(plainPassword) {
  if (typeof crypto.argon2 === "function") {
    const nonce = crypto.randomBytes(16);
    const derived = await argon2Derive(plainPassword, nonce, ARGON2_PARAMS);
    const saltB64 = nonce.toString("base64").replace(/=+$/, "");
    const hashB64 = derived.toString("base64").replace(/=+$/, "");
    return `$argon2id$v=19$m=${ARGON2_PARAMS.memory},t=${ARGON2_PARAMS.passes},p=${ARGON2_PARAMS.parallelism}$${saltB64}$${hashB64}`;
  }
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(plainPassword, salt);
}

export async function verifyPassword(plainPassword, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;

  if (storedHash.startsWith("$argon2id$")) {
    if (typeof crypto.argon2 !== "function") return false;
    const parts = storedHash.split("$");
    // ["", "argon2id", "v=19", "m=...,t=...,p=...", saltB64, hashB64]
    if (parts.length !== 6) return false;
    const paramMap = Object.fromEntries(
      parts[3].split(",").map((kv) => {
        const [k, v] = kv.split("=");
        return [k, Number(v)];
      }),
    );
    const nonce = Buffer.from(parts[4], "base64");
    const expected = Buffer.from(parts[5], "base64");
    const derived = await argon2Derive(plainPassword, nonce, {
      memory: paramMap.m || ARGON2_PARAMS.memory,
      passes: paramMap.t || ARGON2_PARAMS.passes,
      parallelism: paramMap.p || ARGON2_PARAMS.parallelism,
      tagLength: expected.length,
    });
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  // Legacy bcryptjs hash compatibility
  return bcrypt.compare(plainPassword, storedHash);
}

export function needsPasswordUpgrade(storedHash) {
  return (
    typeof crypto.argon2 === "function" &&
    typeof storedHash === "string" &&
    !storedHash.startsWith("$argon2id$")
  );
}

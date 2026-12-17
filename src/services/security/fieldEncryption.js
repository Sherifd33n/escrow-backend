import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

function getEncryptionKey() {
  const rawKey = process.env.FIELD_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!rawKey) {
    throw new Error("FIELD_ENCRYPTION_KEY (or fallback JWT_SECRET) is required for field encryption.");
  }
  return crypto.createHash("sha256").update(String(rawKey)).digest();
}

/**
 * Encrypts sensitive Restricted PII / bank details using AES-256-GCM.
 * Returns a versioned string: "v1:<ivHex>:<authTagHex>:<cipherHex>"
 */
export function encryptField(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === "") {
    return null;
  }
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const encrypted = Buffer.concat([
    cipher.update(String(plaintext), "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts a versioned AES-256-GCM field payload.
 * Passes through legacy plaintext values safely if they do not carry the "v1:" prefix.
 */
export function decryptField(ciphertext) {
  if (!ciphertext || typeof ciphertext !== "string") {
    return ciphertext ?? null;
  }
  if (!ciphertext.startsWith("v1:")) {
    return ciphertext;
  }
  const parts = ciphertext.split(":");
  if (parts.length !== 4) {
    throw new Error("Malformed encrypted field payload.");
  }
  const [, ivHex, authTagHex, dataHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivHex, "hex"),
    { authTagLength: AUTH_TAG_LENGTH },
  );
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Computes a deterministic SHA-256 hex digest for tamper-evident hashing.
 */
export function sha256Hex(value) {
  const str = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return crypto.createHash("sha256").update(str).digest("hex");
}


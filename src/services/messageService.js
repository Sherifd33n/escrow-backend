import db from "../config/db.js";
import { sha256Hex } from "./security/fieldEncryption.js";

/**
 * Immutable Transaction Messaging Service (PRD Section 22.1, COM-001..COM-003).
 *
 * COM-002 (M): Messages cannot be overwritten; edits append a visible revision.
 *              Deletion is soft with retention.
 * COM-003 (S): Contact-detail sharing is not blocked; warns that off-platform
 *              payment forfeits protection.
 */

const OFF_PLATFORM_PATTERN =
  /(\bwhatsapp\b|\btelegram\b|\bpay me directly\b|\bdirect transfer\b|\boutside lumbrr\b|\b@\w+\.\w+\b|\+?\d{10,15})/i;

export function detectOffPlatformWarning(body) {
  if (!body || typeof body !== "string") return null;
  if (OFF_PLATFORM_PATTERN.test(body)) {
    return "Reminder: Off-platform payments are not tracked or protected by Lumbrr (COM-003).";
  }
  return null;
}

export async function postTransactionMessage({
  transactionId,
  milestoneId = null,
  senderId,
  body,
  parentMessageId = null,
}) {
  if (!transactionId || !senderId || !body || !String(body).trim()) {
    throw new Error("transactionId, senderId, and message body are required.");
  }

  const trimmed = String(body).trim();
  const contentHash = sha256Hex({ transactionId, milestoneId, senderId, body: trimmed });
  const warning = detectOffPlatformWarning(trimmed);

  const [res] = await db.getPool().query(
    `
      INSERT INTO transaction_messages (
        transaction_id, milestone_id, sender_id, parent_message_id,
        body, content_hash, off_platform_warning
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [
      transactionId,
      milestoneId,
      senderId,
      parentMessageId,
      trimmed,
      contentHash,
      warning,
    ],
  );

  return {
    id: res.insertId,
    transactionId,
    milestoneId,
    senderId,
    body: trimmed,
    contentHash,
    warning,
  };
}

export async function listTransactionMessages(transactionId) {
  return db.query(
    `
      SELECT tm.*, u.name AS sender_name, u.role AS sender_role
      FROM transaction_messages tm
      LEFT JOIN users u ON u.id = tm.sender_id
      WHERE tm.transaction_id = ?
      ORDER BY tm.id ASC
    `,
    [transactionId],
  );
}


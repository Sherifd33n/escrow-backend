import db from "../../config/db.js";
import { recordAuditLog } from "../security/auditLogService.js";

/**
 * Webhook Inbox & Dead-Letter Queue Service (PRD Section 13.7, WH-001..WH-005).
 *
 * WH-001 (M): Timestamp tolerance (default 5 minutes) + replay rejection by event ID.
 * WH-002 (M): Persist raw webhook before processing (inbox pattern).
 * WH-005 (M): Dead-letter queue with replay capability for Operations.
 */

const DEFAULT_TOLERANCE_SECONDS = 300; // 5 minutes

export function isTimestampWithinTolerance(eventTimestampIsoOrUnix, toleranceSeconds = DEFAULT_TOLERANCE_SECONDS) {
  if (!eventTimestampIsoOrUnix) return true; // Skip only if partner omits timestamp header
  const tsMs =
    typeof eventTimestampIsoOrUnix === "number"
      ? eventTimestampIsoOrUnix < 1e12
        ? eventTimestampIsoOrUnix * 1000
        : eventTimestampIsoOrUnix
      : Date.parse(eventTimestampIsoOrUnix);
  if (!Number.isFinite(tsMs)) return false;
  return Math.abs(Date.now() - tsMs) <= toleranceSeconds * 1000;
}

/**
 * Persists a raw webhook into webhook_inbox (deduplicated on provider + event_id).
 */
export async function ingestWebhookEvent({
  provider,
  eventId,
  eventType,
  rawPayload,
  signatureVerified = false,
  eventTimestamp = null,
}) {
  if (!provider || !eventId) {
    throw new Error("ingestWebhookEvent requires provider and eventId.");
  }

  if (eventTimestamp && !isTimestampWithinTolerance(eventTimestamp)) {
    return { accepted: false, reason: "timestamp_out_of_tolerance" };
  }

  const existing = await db.query(
    "SELECT id, status FROM webhook_inbox WHERE provider = ? AND event_id = ? LIMIT 1",
    [provider, String(eventId)],
  );
  if (existing.length) {
    return {
      accepted: true,
      duplicate: true,
      inboxId: existing[0].id,
      status: existing[0].status,
    };
  }

  const [res] = await db.getPool().query(
    `
      INSERT INTO webhook_inbox (provider, event_id, event_type, raw_payload, signature_verified, status)
      VALUES (?, ?, ?, ?, ?, 'received')
    `,
    [
      provider,
      String(eventId),
      eventType || "unknown",
      typeof rawPayload === "string" ? rawPayload : JSON.stringify(rawPayload),
      signatureVerified ? 1 : 0,
    ],
  );

  return { accepted: true, duplicate: false, inboxId: res.insertId, status: "received" };
}

export async function markWebhookProcessed(inboxId) {
  await db.query(
    "UPDATE webhook_inbox SET status = 'processed', processed_at = CURRENT_TIMESTAMP WHERE id = ?",
    [inboxId],
  );
}

/**
 * Moves a failed webhook event into webhook_dlq for Operations investigation & replay (WH-005).
 */
export async function sendWebhookToDeadLetter({ inboxId, provider, eventId, eventType, rawPayload, errorMessage }) {
  if (inboxId) {
    await db.query("UPDATE webhook_inbox SET status = 'dead_letter' WHERE id = ?", [inboxId]);
  }
  const [res] = await db.getPool().query(
    `
      INSERT INTO webhook_dlq (inbox_id, provider, event_id, event_type, raw_payload, error_message, status)
      VALUES (?, ?, ?, ?, ?, ?, 'open')
    `,
    [
      inboxId || null,
      provider,
      String(eventId),
      eventType || "unknown",
      typeof rawPayload === "string" ? rawPayload : JSON.stringify(rawPayload),
      String(errorMessage || "Unknown processing error"),
    ],
  );
  return { dlqId: res.insertId };
}

export async function listDeadLetterWebhooks({ status = "open", limit = 50 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (status === "all") {
    return db.query("SELECT * FROM webhook_dlq ORDER BY id DESC LIMIT ?", [safeLimit]);
  }
  return db.query(
    "SELECT * FROM webhook_dlq WHERE status = ? ORDER BY id DESC LIMIT ?",
    [status, safeLimit],
  );
}

export async function markDeadLetterReplayed({ dlqId, actorId, actorRole, note }) {
  await db.query(
    `
      UPDATE webhook_dlq
      SET status = 'replayed', replayed_by = ?, replayed_at = CURRENT_TIMESTAMP, replay_note = ?
      WHERE id = ?
    `,
    [actorId, note || null, dlqId],
  );
  await recordAuditLog({
    actorId,
    actorRole: actorRole || "admin",
    action: "webhook.dlq_replayed",
    resourceType: "webhook_dlq",
    resourceId: dlqId,
    reason: note || "Manual DLQ replay",
  });
  return { dlqId, status: "replayed" };
}


import crypto from "crypto";
import db from "../../config/db.js";

const GENESIS_HASH = "0".repeat(64);

function computeAuditHash(prevHash, payload) {
  const canonical = JSON.stringify({
    prevHash,
    actorId: payload.actorId ?? null,
    actorRole: payload.actorRole ?? null,
    action: payload.action,
    resourceType: payload.resourceType,
    resourceId: String(payload.resourceId ?? ""),
    reason: payload.reason ?? null,
    before: payload.before ?? null,
    after: payload.after ?? null,
    requestId: payload.requestId ?? null,
    createdAtIso: payload.createdAtIso,
  });
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

/**
 * Append-only, hash-chained audit log writer (ADM-002, STATE-002, PERM-004, Sec 24.1).
 * Never updates or deletes rows.
 */
export async function recordAuditLog(
  {
    actorId = null,
    actorRole = "system",
    action,
    resourceType,
    resourceId = null,
    reason = null,
    before = null,
    after = null,
    requestId = null,
    ipAddress = null,
  },
  externalConn = null,
) {
  if (!action || !resourceType) {
    throw new Error("recordAuditLog requires action and resourceType.");
  }

  const pool = db.getPool();
  const conn = externalConn || (await pool.getConnection());
  const manageTx = !externalConn;

  try {
    if (manageTx) await conn.beginTransaction();

    const [latest] = await conn.query(
      "SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1 FOR UPDATE",
    );
    const prevHash = latest.length ? latest[0].entry_hash : GENESIS_HASH;
    const createdAtIso = new Date().toISOString();
    const resolvedRequestId = requestId || crypto.randomUUID();

    const entryHash = computeAuditHash(prevHash, {
      actorId,
      actorRole,
      action,
      resourceType,
      resourceId,
      reason,
      before,
      after,
      requestId: resolvedRequestId,
      createdAtIso,
    });

    const [result] = await conn.query(
      `
        INSERT INTO audit_logs (
          actor_id, actor_role, action, resource_type, resource_id,
          reason, before_json, after_json, request_id, ip_address,
          prev_hash, entry_hash, created_at_iso
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        actorId,
        actorRole,
        action,
        resourceType,
        resourceId !== null && resourceId !== undefined ? String(resourceId) : null,
        reason,
        before !== null && before !== undefined ? JSON.stringify(before) : null,
        after !== null && after !== undefined ? JSON.stringify(after) : null,
        resolvedRequestId,
        ipAddress,
        prevHash,
        entryHash,
        createdAtIso,
      ],
    );

    if (manageTx) await conn.commit();

    return {
      id: result.insertId,
      requestId: resolvedRequestId,
      prevHash,
      entryHash,
      createdAtIso,
    };
  } catch (err) {
    if (manageTx) await conn.rollback();
    throw err;
  } finally {
    if (manageTx) conn.release();
  }
}

/**
 * Verifies the cryptographic hash chain across stored audit_logs rows.
 */
export async function verifyAuditChain({ limit = 1000 } = {}) {
  const rows = await db.query(
    `SELECT * FROM audit_logs ORDER BY id ASC LIMIT ?`,
    [Number(limit) || 1000],
  );

  let expectedPrev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prev_hash !== expectedPrev) {
      return {
        valid: false,
        checked: rows.length,
        brokenAtId: row.id,
        reason: "prev_hash mismatch",
      };
    }

    const before =
      typeof row.before_json === "string"
        ? JSON.parse(row.before_json)
        : row.before_json;
    const after =
      typeof row.after_json === "string"
        ? JSON.parse(row.after_json)
        : row.after_json;

    const recomputed = computeAuditHash(row.prev_hash, {
      actorId: row.actor_id,
      actorRole: row.actor_role,
      action: row.action,
      resourceType: row.resource_type,
      resourceId: row.resource_id,
      reason: row.reason,
      before,
      after,
      requestId: row.request_id,
      createdAtIso: row.created_at_iso,
    });

    if (recomputed !== row.entry_hash) {
      return {
        valid: false,
        checked: rows.length,
        brokenAtId: row.id,
        reason: "entry_hash tamper detected",
      };
    }
    expectedPrev = row.entry_hash;
  }

  return {
    valid: true,
    checked: rows.length,
    latestHash: expectedPrev,
  };
}

/**
 * Query audit logs with filtering for Admin Audit Explorer (PRD Sec 20.1 #20).
 */
export async function queryAuditLogs({
  resourceType,
  resourceId,
  action,
  actorId,
  limit = 50,
  offset = 0,
} = {}) {
  const where = [];
  const params = [];

  if (resourceType) {
    where.push("resource_type = ?");
    params.push(resourceType);
  }
  if (resourceId) {
    where.push("resource_id = ?");
    params.push(String(resourceId));
  }
  if (action) {
    where.push("action = ?");
    params.push(action);
  }
  if (actorId) {
    where.push("actor_id = ?");
    params.push(Number(actorId));
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const safeOffset = Math.max(0, Number(offset) || 0);

  return db.query(
    `SELECT * FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...params, safeLimit, safeOffset],
  );
}


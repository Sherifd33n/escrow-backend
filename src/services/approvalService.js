import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Maker-Checker / Dual-Approval Engine (PERM-002, FEE-003, SET-003, Sec 20.2).
 * Enforces that no single staff member can both request and approve a sensitive action.
 */

export const APPROVAL_ACTION_TYPES = Object.freeze({
  MANUAL_REFUND: "manual_refund",
  PAYOUT_OVERRIDE: "payout_override",
  FEE_POLICY_CHANGE: "fee_policy_change",
  LIFT_COMPLIANCE_HOLD: "lift_compliance_hold",
  DISPUTE_HIGH_VALUE: "dispute_high_value",
  ROLE_CHANGE: "role_change",
  ADMIN_STATE_CORRECTION: "admin_state_correction",
});

export async function createApprovalRequest({
  actionType,
  resourceType,
  resourceId,
  payload,
  reason,
  requestedBy,
  requestedByRole,
  amountMinor = null,
  currency = null,
}) {
  if (!actionType || !resourceType || !requestedBy || !reason) {
    throw new Error(
      "createApprovalRequest requires actionType, resourceType, requestedBy, and reason.",
    );
  }

  const [res] = await db.getPool().query(
    `
      INSERT INTO approval_requests (
        action_type, resource_type, resource_id, payload_json, reason,
        amount_minor, currency, requested_by, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `,
    [
      actionType,
      resourceType,
      resourceId !== undefined && resourceId !== null ? String(resourceId) : null,
      JSON.stringify(payload || {}),
      reason,
      amountMinor,
      currency,
      requestedBy,
    ],
  );

  await recordAuditLog({
    actorId: requestedBy,
    actorRole: requestedByRole || "admin",
    action: `approval.requested.${actionType}`,
    resourceType,
    resourceId,
    reason,
    after: { approvalId: res.insertId, payload, amountMinor, currency },
  });

  return { id: res.insertId, status: "pending" };
}

/**
 * Approve or reject a pending dual-approval request.
 * Strictly blocks self-approval (PERM-002).
 */
export async function decideApprovalRequest({
  approvalId,
  approverId,
  approverRole,
  decision, // 'approved' | 'rejected'
  decisionReason,
}) {
  if (!["approved", "rejected"].includes(decision)) {
    throw new Error("Decision must be 'approved' or 'rejected'.");
  }

  const pool = db.getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      "SELECT * FROM approval_requests WHERE id = ? FOR UPDATE",
      [approvalId],
    );
    if (!rows.length) {
      const err = new Error("Approval request not found.");
      err.status = 404;
      throw err;
    }

    const reqRow = rows[0];
    if (reqRow.status !== "pending") {
      const err = new Error(`Approval request is already ${reqRow.status}.`);
      err.status = 409;
      throw err;
    }

    if (Number(reqRow.requested_by) === Number(approverId)) {
      const err = new Error(
        "Separation of duties violation: requester cannot approve their own request (PERM-002).",
      );
      err.status = 403;
      throw err;
    }

    await conn.query(
      `
        UPDATE approval_requests
        SET status = ?, approved_by = ?, decision_reason = ?, decided_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
      [decision, approverId, decisionReason || null, approvalId],
    );

    await recordAuditLog(
      {
        actorId: approverId,
        actorRole: approverRole || "admin",
        action: `approval.${decision}.${reqRow.action_type}`,
        resourceType: reqRow.resource_type,
        resourceId: reqRow.resource_id,
        reason: decisionReason || reqRow.reason,
        before: { status: "pending" },
        after: { status: decision, approvedBy: approverId },
      },
      conn,
    );

    await conn.commit();

    return {
      ...reqRow,
      status: decision,
      approved_by: approverId,
      decision_reason: decisionReason || null,
      payload:
        typeof reqRow.payload_json === "string"
          ? JSON.parse(reqRow.payload_json)
          : reqRow.payload_json,
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function listApprovalRequests({ status = "pending", limit = 50 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (status === "all") {
    return db.query(
      `
        SELECT ar.*, u1.name AS requester_name, u1.email AS requester_email,
               u2.name AS approver_name, u2.email AS approver_email
        FROM approval_requests ar
        LEFT JOIN users u1 ON u1.id = ar.requested_by
        LEFT JOIN users u2 ON u2.id = ar.approved_by
        ORDER BY ar.id DESC LIMIT ?
      `,
      [safeLimit],
    );
  }
  return db.query(
    `
      SELECT ar.*, u1.name AS requester_name, u1.email AS requester_email,
             u2.name AS approver_name, u2.email AS approver_email
      FROM approval_requests ar
      LEFT JOIN users u1 ON u1.id = ar.requested_by
      LEFT JOIN users u2 ON u2.id = ar.approved_by
      WHERE ar.status = ?
      ORDER BY ar.id DESC LIMIT ?
    `,
    [status, safeLimit],
  );
}


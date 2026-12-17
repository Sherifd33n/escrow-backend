import db from "../config/db.js";
import { createApprovalRequest, APPROVAL_ACTION_TYPES } from "./approvalService.js";
import { createSettlementInstruction } from "./settlementService.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Dedicated Refund Management Ops Service (PRD Section 13.8, 20.1 #6).
 * - Refunds go to the original payment method where possible.
 * - Refunds are never silently netted against other balances.
 * - Full or partial refunds require an approved decision and audit record.
 */

export async function createRefundRequest({
  transactionId,
  milestoneId = null,
  recipientClientId,
  refundType = "full", // 'full' | 'partial'
  principalMinor,
  feeRefundMinor = 0,
  currency = "USD",
  originalPaymentRef = null,
  reasonCode,
  reasonNote = null,
  requestedBy,
  requestedByRole = "ops_finance_analyst",
}) {
  if (!transactionId || !recipientClientId || !Number.isInteger(principalMinor) || principalMinor <= 0) {
    throw new Error("Invalid refund request parameters.");
  }
  if (!reasonCode) {
    throw new Error("reasonCode is required for every refund request.");
  }

  const totalRefundMinor = principalMinor + Number(feeRefundMinor || 0);
  const [res] = await db.getPool().query(
    `
      INSERT INTO refund_requests (
        transaction_id, milestone_id, recipient_client_id, refund_type,
        principal_minor, fee_refund_minor, total_refund_minor, currency,
        original_payment_ref, reason_code, reason_note, requested_by, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval')
    `,
    [
      transactionId,
      milestoneId,
      recipientClientId,
      refundType,
      principalMinor,
      Number(feeRefundMinor || 0),
      totalRefundMinor,
      String(currency).toUpperCase(),
      originalPaymentRef,
      reasonCode,
      reasonNote,
      requestedBy,
    ],
  );

  const refundId = res.insertId;

  await createApprovalRequest({
    actionType: APPROVAL_ACTION_TYPES.MANUAL_REFUND,
    resourceType: "refund_request",
    resourceId: refundId,
    payload: {
      refundId,
      transactionId,
      milestoneId,
      recipientClientId,
      totalRefundMinor,
      currency,
    },
    reason: `${reasonCode}: ${reasonNote || "Refund request"}`,
    requestedBy,
    requestedByRole,
    amountMinor: totalRefundMinor,
    currency,
  });

  await recordAuditLog({
    actorId: requestedBy,
    actorRole: requestedByRole,
    action: "refund.requested",
    resourceType: "refund_request",
    resourceId: refundId,
    reason: reasonCode,
    after: { transactionId, principalMinor, feeRefundMinor, totalRefundMinor, currency },
  });

  return { id: refundId, status: "pending_approval", totalRefundMinor };
}

/**
 * Execute an approved refund via the idempotent settlement engine (SET-001).
 */
export async function executeApprovedRefund({ refundId, approverId, approverRole }) {
  const rows = await db.query("SELECT * FROM refund_requests WHERE id = ? LIMIT 1", [refundId]);
  if (!rows.length) throw new Error("Refund request not found.");
  const r = rows[0];

  if (Number(r.requested_by) === Number(approverId)) {
    const err = new Error("Separation of duties: requester cannot approve/execute their own refund.");
    err.status = 403;
    throw err;
  }

  const settlement = await createSettlementInstruction({
    transactionId: r.transaction_id,
    milestoneId: r.milestone_id,
    instructionType: "refund",
    recipientUserId: r.recipient_client_id,
    grossAmountMinor: Number(r.total_refund_minor),
    feeAmountMinor: 0,
    currency: r.currency,
    holdHours: 0,
    idempotencyKey: `refund-exec-${r.id}`,
    requestedBy: approverId,
    requestedByRole: approverRole,
  });

  await db.query(
    "UPDATE refund_requests SET status = 'executed', approved_by = ?, settlement_id = ?, executed_at = CURRENT_TIMESTAMP WHERE id = ?",
    [approverId, settlement.id, refundId],
  );

  return { refundId, status: "executed", settlementId: settlement.id };
}

export async function listRefundRequests({ status = "pending_approval", limit = 50 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (status === "all") {
    return db.query("SELECT * FROM refund_requests ORDER BY id DESC LIMIT ?", [safeLimit]);
  }
  return db.query(
    "SELECT * FROM refund_requests WHERE status = ? ORDER BY id DESC LIMIT ?",
    [status, safeLimit],
  );
}

/**
 * Resolve an open reconciliation break case with mandatory reason code (Sec 13.9).
 */
export async function resolveReconciliationCase({ caseId, reasonCode, actorId, actorRole }) {
  if (!reasonCode) throw new Error("Mandatory reasonCode is required to close a reconciliation break.");
  await db.query(
    `
      UPDATE reconciliation_cases
      SET status = 'resolved', reason_code = ?, owner_id = ?, resolved_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [reasonCode, actorId, caseId],
  );
  await recordAuditLog({
    actorId,
    actorRole: actorRole || "ops_finance_analyst",
    action: "reconciliation.case_resolved",
    resourceType: "reconciliation_case",
    resourceId: caseId,
    reason: reasonCode,
  });
  return { caseId, status: "resolved", reasonCode };
}


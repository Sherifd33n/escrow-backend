import db from "../config/db.js";
import { createApprovalRequest, APPROVAL_ACTION_TYPES } from "./approvalService.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Settlement & Release Instruction Engine (PRD Section 13.5, SET-001..SET-004).
 *
 * SET-001 (M): Every release or refund instruction carries a unique idempotency key.
 * SET-002 (M): Release requires milestone approved, hold period elapsed, no active hold.
 * SET-003 (M): Settlements above configurable threshold require dual finance approval.
 * SET-004 (M): Duplicate settlement requests return the existing result.
 */

const DEFAULT_HOLD_HOURS = Number(process.env.SETTLEMENT_HOLD_HOURS ?? 24);
const DUAL_APPROVAL_THRESHOLD_MINOR = Number(
  process.env.DUAL_APPROVAL_THRESHOLD_MINOR ?? 1_000_000, // $10,000.00 default
);

export async function createSettlementInstruction({
  transactionId,
  milestoneId = null,
  instructionType = "payout", // 'payout' | 'refund'
  recipientUserId,
  grossAmountMinor,
  feeAmountMinor = 0,
  currency = "USD",
  holdHours = DEFAULT_HOLD_HOURS,
  idempotencyKey,
  requestedBy,
  requestedByRole = "system",
}) {
  if (!transactionId || !recipientUserId || !Number.isInteger(grossAmountMinor) || grossAmountMinor <= 0) {
    throw new Error("Invalid settlement instruction parameters.");
  }

  const key =
    idempotencyKey ||
    `settle:${instructionType}:tx-${transactionId}:m-${milestoneId || "all"}`;

  // SET-004: Idempotent replay check
  const existing = await db.query(
    "SELECT * FROM settlement_instructions WHERE idempotency_key = ? LIMIT 1",
    [key],
  );
  if (existing.length) {
    return { ...existing[0], idempotentReplay: true };
  }

  const netAmountMinor = Math.max(0, grossAmountMinor - Number(feeAmountMinor || 0));
  const releaseEligibleAt = new Date(Date.now() + Number(holdHours) * 3600 * 1000);
  const needsDualApproval = netAmountMinor >= DUAL_APPROVAL_THRESHOLD_MINOR;

  const [res] = await db.getPool().query(
    `
      INSERT INTO settlement_instructions (
        idempotency_key, transaction_id, milestone_id, instruction_type,
        recipient_user_id, gross_amount_minor, fee_amount_minor, net_amount_minor,
        currency, hold_until, requires_dual_approval, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      key,
      transactionId,
      milestoneId,
      instructionType,
      recipientUserId,
      grossAmountMinor,
      feeAmountMinor,
      netAmountMinor,
      String(currency).toUpperCase(),
      releaseEligibleAt,
      needsDualApproval ? 1 : 0,
      needsDualApproval ? "awaiting_approval" : "payout_pending",
    ],
  );

  const settlementId = res.insertId;

  if (needsDualApproval && requestedBy) {
    await createApprovalRequest({
      actionType:
        instructionType === "refund"
          ? APPROVAL_ACTION_TYPES.MANUAL_REFUND
          : APPROVAL_ACTION_TYPES.PAYOUT_OVERRIDE,
      resourceType: "settlement_instruction",
      resourceId: settlementId,
      payload: { settlementId, transactionId, milestoneId, netAmountMinor, currency },
      reason: `High-value ${instructionType} above dual-approval threshold (SET-003)`,
      requestedBy,
      requestedByRole,
      amountMinor: netAmountMinor,
      currency,
    });
  }

  await recordAuditLog({
    actorId: requestedBy || null,
    actorRole: requestedByRole,
    action: `settlement.${instructionType}_created`,
    resourceType: "settlement_instruction",
    resourceId: settlementId,
    after: {
      transactionId,
      milestoneId,
      netAmountMinor,
      currency,
      holdUntil: releaseEligibleAt.toISOString(),
      requiresDualApproval: needsDualApproval,
    },
  });

  return {
    id: settlementId,
    idempotency_key: key,
    status: needsDualApproval ? "awaiting_approval" : "payout_pending",
    hold_until: releaseEligibleAt.toISOString(),
    requires_dual_approval: needsDualApproval,
    idempotentReplay: false,
  };
}

export async function listSettlementInstructions({ status = "all", limit = 50 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (status === "all") {
    return db.query("SELECT * FROM settlement_instructions ORDER BY id DESC LIMIT ?", [safeLimit]);
  }
  return db.query(
    "SELECT * FROM settlement_instructions WHERE status = ? ORDER BY id DESC LIMIT ?",
    [status, safeLimit],
  );
}


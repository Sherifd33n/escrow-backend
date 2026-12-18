import db from "../config/db.js";
import { createApprovalRequest, APPROVAL_ACTION_TYPES } from "./approvalService.js";
import { createSettlementInstruction } from "./settlementService.js";
import { recordAuditLog } from "./security/auditLogService.js";
import { ensureLedgerAccount, postDoubleEntryJournal, LEDGER_ACCOUNT_TYPES } from "./ledgerService.js";
import { fromMinorUnits } from "../core/currency.js";
import { convertToUsd } from "./exchangeRateService.js";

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
 * Execute an approved refund via the idempotent settlement engine (SET-001),
 * credit the client's wallet balance, post a balanced double-entry ledger reversal,
 * and notify the client.
 */
export async function executeApprovedRefund({ refundId, approverId, approverRole }) {
  const rows = await db.query("SELECT * FROM refund_requests WHERE id = ? LIMIT 1", [refundId]);
  if (!rows.length) throw new Error("Refund request not found.");
  const r = rows[0];

  if (r.status === "executed") {
    return {
      refundId,
      status: "executed",
      settlementId: r.settlement_id,
      alreadyExecuted: true,
    };
  }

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

  const refundCurrency = String(r.currency || "USD").toUpperCase();
  const refundMajor = Number(fromMinorUnits(Number(r.total_refund_minor), refundCurrency));
  const fxResult =
    refundCurrency === "USD"
      ? { usdAmount: refundMajor, rateUsed: 1 }
      : await convertToUsd(refundMajor, refundCurrency);
  const refundUsd = Number(fxResult.usdAmount);

  const pool = db.getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock refund row to prevent double-crediting under concurrent requests
    const [locked] = await conn.query(
      "SELECT status FROM refund_requests WHERE id = ? FOR UPDATE",
      [refundId],
    );
    if (locked[0]?.status === "executed") {
      await conn.rollback();
      return {
        refundId,
        status: "executed",
        settlementId: settlement.id,
        alreadyExecuted: true,
      };
    }

    // Credit client's wallet (creating wallet row if absent)
    let [wallets] = await conn.query(
      "SELECT id, balance, currency FROM wallets WHERE user_id = ? FOR UPDATE",
      [r.recipient_client_id],
    );
    let walletId;
    let balanceBefore = 0;
    let walletCurrency = "USD";

    if (!wallets.length) {
      const [wIns] = await conn.query(
        "INSERT INTO wallets (user_id, balance, currency) VALUES (?, 0, 'USD')",
        [r.recipient_client_id],
      );
      walletId = wIns.insertId;
    } else {
      walletId = wallets[0].id;
      balanceBefore = Number(wallets[0].balance || 0);
      walletCurrency = wallets[0].currency || "USD";
    }

    const balanceAfter = Number((balanceBefore + refundUsd).toFixed(2));
    await conn.query("UPDATE wallets SET balance = ? WHERE id = ?", [balanceAfter, walletId]);

    await conn.query(
      `INSERT INTO wallet_transactions
       (wallet_id, type, amount, currency, description, reference, balance_before, balance_after, metadata, status)
       VALUES (?, 'escrow_refund', ?, ?, ?, ?, ?, ?, ?, 'completed')`,
      [
        walletId,
        refundUsd,
        walletCurrency,
        `Approved refund for Transaction #${r.transaction_id} (${r.reason_code})`,
        `REFUND-OPS-${r.id}`,
        balanceBefore,
        balanceAfter,
        JSON.stringify({
          refundId: r.id,
          transactionId: r.transaction_id,
          originalAmountMajor: refundMajor,
          originalCurrency: refundCurrency,
          settlementId: settlement.id,
        }),
      ],
    );

    await conn.query(
      "UPDATE refund_requests SET status = 'executed', approved_by = ?, settlement_id = ?, executed_at = CURRENT_TIMESTAMP WHERE id = ?",
      [approverId, settlement.id, refundId],
    );

    // Notify client so refund appears in their portal immediately
    try {
      await conn.query(
        `INSERT INTO notifications (user_id, type, title, message, channel, metadata)
         VALUES (?, 'refund', 'Refund Credited to Wallet', ?, 'in_app', ?)`,
        [
          r.recipient_client_id,
          `Your approved refund of ${refundMajor} ${refundCurrency} ($${refundUsd.toFixed(2)} USD) for Transaction #${r.transaction_id} has been credited to your wallet.`,
          JSON.stringify({
            refundId: r.id,
            transactionId: r.transaction_id,
            amountUsd: refundUsd,
            originalCurrency: refundCurrency,
          }),
        ],
      );
    } catch (notifErr) {
      console.warn("[RefundOps] Client notification insert failed:", notifErr.message);
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  // Post balanced double-entry ledger reversal (idempotent)
  try {
    const safeguardedAcc = await ensureLedgerAccount({
      code: "SAFEGUARDED_CLIENT_FUNDS",
      name: "Safeguarded Client Funds Liability",
      accountType: LEDGER_ACCOUNT_TYPES.LIABILITY,
      currency: refundCurrency,
    });
    const refundClearingAcc = await ensureLedgerAccount({
      code: "CLIENT_REFUND_CLEARING",
      name: "Client Refund Clearing",
      accountType: LEDGER_ACCOUNT_TYPES.LIABILITY,
      currency: refundCurrency,
    });
    await postDoubleEntryJournal({
      idempotencyKey: `refund-ledger-${r.id}`,
      businessEventId: `refund:${r.id}`,
      moneyState: "REFUNDED",
      transactionId: r.transaction_id,
      currency: refundCurrency,
      description: `Dual-control refund #${r.id} executed for Transaction #${r.transaction_id}`,
      createdBy: approverId,
      entries: [
        { accountId: safeguardedAcc, direction: "debit", amountMinor: Number(r.total_refund_minor) },
        { accountId: refundClearingAcc, direction: "credit", amountMinor: Number(r.total_refund_minor) },
      ],
    });
  } catch (ledgerErr) {
    console.error("[RefundOps] Double-entry ledger posting failed:", ledgerErr.message);
  }

  await recordAuditLog({
    actorId: approverId,
    actorRole: approverRole || "ops_finance_approver",
    action: "refund.executed",
    resourceType: "refund_request",
    resourceId: refundId,
    reason: r.reason_code,
    after: {
      settlementId: settlement.id,
      creditedWalletUsd: refundUsd,
      originalAmountMinor: Number(r.total_refund_minor),
      currency: refundCurrency,
    },
  });

  return {
    refundId,
    status: "executed",
    settlementId: settlement.id,
    creditedWalletUsd: refundUsd,
  };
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


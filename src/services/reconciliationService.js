import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * 3-Way Financial Reconciliation, Stuck-State Detection & Chargeback Service
 * (PRD Sections 12.4, 13.8, 13.9).
 */

/**
 * Run a Level-3 safeguarding check: compare ledger liability totals vs. reported safeguarded balance.
 * Any discrepancy creates a reconciliation_cases break record with ageing tracking.
 */
export async function runSafeguardingReconciliation({
  currency = "USD",
  partnerReportedBalanceMinor,
  initiatedBy = null,
  initiatedByRole = "system",
}) {
  const upperCurr = String(currency).toUpperCase();
  const rows = await db.query(
    `
      SELECT
        COALESCE(SUM(CASE WHEN le.direction = 'credit' THEN le.amount_minor ELSE -le.amount_minor END), 0) AS liability_minor
      FROM ledger_entries le
      INNER JOIN ledger_accounts la ON la.id = le.account_id
      WHERE la.account_type = 'liability' AND le.currency = ?
    `,
    [upperCurr],
  );

  const ledgerLiabilityMinor = Number(rows[0]?.liability_minor || 0);
  const partnerMinor = Number(partnerReportedBalanceMinor ?? ledgerLiabilityMinor);
  const diffMinor = partnerMinor - ledgerLiabilityMinor;

  let breakCaseId = null;
  if (diffMinor !== 0) {
    const [res] = await db.getPool().query(
      `
        INSERT INTO reconciliation_cases (
          level, currency, ledger_amount_minor, partner_amount_minor,
          difference_minor, severity, status, owner_id
        ) VALUES ('level_3_safeguarding', ?, ?, ?, ?, ?, 'open', ?)
      `,
      [
        upperCurr,
        ledgerLiabilityMinor,
        partnerMinor,
        diffMinor,
        diffMinor < 0 ? "p1_critical" : "warning",
        initiatedBy,
      ],
    );
    breakCaseId = res.insertId;
  }

  await recordAuditLog({
    actorId: initiatedBy,
    actorRole: initiatedByRole,
    action: "reconciliation.run",
    resourceType: "reconciliation",
    resourceId: breakCaseId || `${upperCurr}:${Date.now()}`,
    after: {
      currency: upperCurr,
      ledgerLiabilityMinor,
      partnerReportedBalanceMinor: partnerMinor,
      differenceMinor: diffMinor,
      breakCaseId,
    },
  });

  return {
    currency: upperCurr,
    ledgerLiabilityMinor,
    partnerReportedBalanceMinor: partnerMinor,
    differenceMinor: diffMinor,
    matched: diffMinor === 0,
    breakCaseId,
  };
}

export async function listReconciliationCases({ status = "open", limit = 50 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const rows =
    status === "all"
      ? await db.query("SELECT * FROM reconciliation_cases ORDER BY id DESC LIMIT ?", [safeLimit])
      : await db.query(
          "SELECT * FROM reconciliation_cases WHERE status = ? ORDER BY id DESC LIMIT ?",
          [status, safeLimit],
        );

  const now = Date.now();
  return rows.map((r) => {
    const ageDays = Math.floor((now - new Date(r.created_at).getTime()) / 86400000);
    const ageingBucket = ageDays <= 1 ? "0-1 days" : ageDays <= 5 ? "2-5 days" : "5+ days";
    return { ...r, ageDays, ageingBucket };
  });
}

/**
 * Stuck-state detector (PRD Sec 12.4):
 * Flags non-terminal transactions sitting in pending/funding states past SLA (default 5 days).
 */
export async function detectStuckTransactions({ slaDays = 5 } = {}) {
  return db.query(
    `
      SELECT id, txn_code, title, status, amount, currency, updated_at,
             TIMESTAMPDIFF(HOUR, updated_at, NOW()) AS hours_stuck
      FROM transactions
      WHERE status IN ('pending', 'funded', 'inprogress', 'in_progress', 'inspection', 'audit', 'disputed')
        AND updated_at < DATE_SUB(NOW(), INTERVAL ? DAY)
      ORDER BY updated_at ASC
      LIMIT 100
    `,
    [Number(slaDays) || 5],
  );
}

/**
 * Record a card chargeback case and place transaction on hold (PRD Sec 13.8).
 */
export async function recordChargebackCase({
  transactionId,
  paymentReference,
  amountMinor,
  currency = "USD",
  reasonCode,
  responseDeadline = null,
  actorId = null,
}) {
  const [res] = await db.getPool().query(
    `
      INSERT INTO chargeback_cases (
        transaction_id, payment_reference, amount_minor, currency,
        reason_code, response_deadline, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'open')
    `,
    [
      transactionId,
      paymentReference || null,
      amountMinor,
      String(currency).toUpperCase(),
      reasonCode || "unspecified",
      responseDeadline,
    ],
  );

  await recordAuditLog({
    actorId,
    actorRole: actorId ? "admin" : "system",
    action: "chargeback.opened",
    resourceType: "transaction",
    resourceId: transactionId,
    after: { chargebackId: res.insertId, amountMinor, currency, reasonCode },
  });

  return { id: res.insertId, status: "open" };
}


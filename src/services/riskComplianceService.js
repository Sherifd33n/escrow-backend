import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";
import { listTransactionMessages } from "./messageService.js";

/**
 * Phase 2 Risk Scoring, Compliance Operations (EDD / SAR / Sanctions Holds),
 * and Logged Communication Oversight (PRD Sec 16.1, 20.1 #11/#12/#14, 20.2, PRIV-001).
 */

/**
 * Rule-based + statistical transaction risk assessment (Phase 2, Sec 16.1).
 * Excludes all protected attributes (AI-010 / Sec 23.2).
 * Produces transparent score (0-100) and explainable reasons; actions remain human/policy-driven.
 */
export function evaluateTransactionRisk({
  amountMinor,
  currency = "USD",
  milestonesCount = 1,
  timelineDays = 14,
  accountAgeDays = 30,
  priorDisputeCount = 0,
  priorLateMilestones = 0,
}) {
  let score = 0;
  const reasons = [];

  const isHighValue =
    (currency === "NGN" && amountMinor >= 10_000_000_00) ||
    (currency !== "NGN" && amountMinor >= 1_000_000); // >= $10,000

  if (isHighValue && accountAgeDays < 14) {
    score += 35;
    reasons.push("High transaction value on a newly created account (< 14 days).");
  } else if (isHighValue) {
    score += 15;
    reasons.push("High transaction value triggers enhanced review threshold.");
  }

  if (timelineDays > 0 && timelineDays < 2 && amountMinor >= 200_000) {
    score += 20;
    reasons.push("Compressed delivery timeline relative to transaction value.");
  }

  if (milestonesCount === 1 && isHighValue) {
    score += 15;
    reasons.push("Single milestone on high-value engagement (higher delivery concentration risk).");
  }

  if (priorDisputeCount >= 2) {
    score += 25;
    reasons.push(`Counterparty has ${priorDisputeCount} prior disputed transactions.`);
  } else if (priorDisputeCount === 1) {
    score += 10;
    reasons.push("Counterparty has 1 prior disputed transaction.");
  }

  if (priorLateMilestones >= 3) {
    score += 15;
    reasons.push(`Repeated milestone lateness (${priorLateMilestones} overdue milestones).`);
  }

  score = Math.min(100, score);
  const tier = score >= 60 ? "high" : score >= 30 ? "medium" : "low";
  return {
    riskScore: score,
    riskTier: tier,
    reasons,
    recommendedAction:
      tier === "high"
        ? "manual_compliance_review"
        : tier === "medium"
          ? "standard_monitoring"
          : "auto_proceed",
  };
}

/**
 * Open a Compliance Case (EDD, Sanctions/PEP alert, or SAR/STR escalation, Sec 20.1 #11).
 */
export async function openComplianceCase({
  caseType = "edd", // 'edd' | 'sanctions_pep' | 'sar_str' | 'fraud_hold'
  userId = null,
  transactionId = null,
  summary,
  riskScore = 0,
  imposedBy,
  imposedByRole = "ops_risk",
}) {
  if (!summary || !imposedBy) {
    throw new Error("Compliance case requires summary and imposedBy.");
  }

  const [res] = await db.getPool().query(
    `
      INSERT INTO compliance_cases (
        case_type, user_id, transaction_id, summary, risk_score,
        imposed_by, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'open')
    `,
    [caseType, userId, transactionId, summary, Number(riskScore || 0), imposedBy],
  );

  await recordAuditLog({
    actorId: imposedBy,
    actorRole: imposedByRole,
    action: `compliance.case_opened.${caseType}`,
    resourceType: transactionId ? "transaction" : "user",
    resourceId: transactionId || userId || res.insertId,
    reason: summary,
    after: { caseId: res.insertId, caseType, riskScore },
  });

  return { id: res.insertId, caseType, status: "open" };
}

/**
 * Lift a compliance hold — strictly enforces Sec 20.2:
 * "Cannot be the person who imposed it" (senior compliance / different approver).
 */
export async function liftComplianceHold({
  caseId,
  liftedBy,
  liftedByRole = "ops_risk",
  resolutionNote,
}) {
  if (!resolutionNote) {
    throw new Error("resolutionNote is required to lift a compliance hold.");
  }

  const rows = await db.query("SELECT * FROM compliance_cases WHERE id = ? LIMIT 1", [caseId]);
  if (!rows.length) {
    const err = new Error("Compliance case not found.");
    err.status = 404;
    throw err;
  }

  const c = rows[0];
  if (Number(c.imposed_by) === Number(liftedBy)) {
    const err = new Error(
      "Separation of duties violation: compliance hold cannot be lifted by the person who imposed it (Sec 20.2).",
    );
    err.status = 403;
    throw err;
  }

  await db.query(
    `
      UPDATE compliance_cases
      SET status = 'cleared', lifted_by = ?, resolution_note = ?, resolved_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [liftedBy, resolutionNote, caseId],
  );

  await recordAuditLog({
    actorId: liftedBy,
    actorRole: liftedByRole,
    action: "compliance.hold_lifted",
    resourceType: "compliance_case",
    resourceId: caseId,
    reason: resolutionNote,
    before: { status: c.status, imposedBy: c.imposed_by },
    after: { status: "cleared", liftedBy },
  });

  return { caseId, status: "cleared" };
}

export async function listComplianceCases({ status = "open", limit = 50 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  if (status === "all") {
    return db.query("SELECT * FROM compliance_cases ORDER BY id DESC LIMIT ?", [safeLimit]);
  }
  return db.query(
    "SELECT * FROM compliance_cases WHERE status = ? ORDER BY id DESC LIMIT ?",
    [status, safeLimit],
  );
}

/**
 * Logged, Justified Staff Access to Transaction Messages (COM-001, PRIV-001, Sec 20.1 #14).
 * Requires an explicit justification and logs every read to communication_access_logs + audit_logs.
 */
export async function viewTransactionMessagesWithOversight({
  transactionId,
  staffUserId,
  staffRole,
  justification,
  ipAddress = null,
}) {
  if (!justification || String(justification).trim().length < 8) {
    const err = new Error(
      "Explicit justification (minimum 8 characters) is required to access transaction messages (COM-001 / PRIV-001).",
    );
    err.status = 400;
    throw err;
  }

  await db.query(
    `
      INSERT INTO communication_access_logs (transaction_id, staff_user_id, staff_role, justification, ip_address)
      VALUES (?, ?, ?, ?, ?)
    `,
    [transactionId, staffUserId, staffRole || "ops_support", justification.trim(), ipAddress],
  );

  await recordAuditLog({
    actorId: staffUserId,
    actorRole: staffRole || "ops_support",
    action: "comms.staff_access",
    resourceType: "transaction",
    resourceId: transactionId,
    reason: justification.trim(),
    ipAddress,
  });

  const messages = await listTransactionMessages(transactionId);
  return { transactionId, justification: justification.trim(), messages };
}


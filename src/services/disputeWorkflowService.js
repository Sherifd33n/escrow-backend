import db from "../config/db.js";
import { sha256Hex } from "./security/fieldEncryption.js";
import { recordAuditLog } from "./security/auditLogService.js";
import { assertNoConflictOfInterest } from "../core/rbac.js";

/**
 * Full Dispute Workflow, Immutable Evidence & Appeals Engine (PRD Section 21, DSP-001..DSP-007).
 *
 * DSP-001 (M): Disputes raised within review window / 14 days default.
 * DSP-002 (M): Evidence is SHA-256 hashed and immutable after submission; additional evidence appended.
 * DSP-003 (M): SLA targets — 1 business day first response; 10 business days median resolution.
 * DSP-004 (M): Decision record includes facts found, clauses applied, amounts, reasoning, officer ID, approver.
 * DSP-005 (S): Appeals limited to 'procedural_error' or 'new_material_evidence'; max 1 appeal per party;
 *              reviewed by a different senior officer.
 */

export const DISPUTE_CATEGORIES = Object.freeze([
  "non_delivery",
  "acceptance_criteria_unmet",
  "late_delivery",
  "scope_disagreement",
  "unresponsive_party",
  "unauthorised_scope_change",
  "quality_security_defect",
  "ip_confidentiality_breach",
  "suspected_fraud",
  "payment_issue",
]);

export const DISPUTE_STAGES = Object.freeze({
  RESPONSE_WINDOW: "response_window_5d",
  DIRECT_NEGOTIATION: "direct_negotiation_3d",
  MEDIATION: "mediation",
  OFFICER_REVIEW: "officer_review",
  DECIDED: "decided",
  APPEAL_WINDOW: "appeal_window",
  SENIOR_REVIEW: "senior_review",
  CLOSED: "closed",
});

export const APPEAL_GROUNDS = Object.freeze([
  "procedural_error",
  "new_material_evidence",
]);

/**
 * Append immutable, SHA-256 hashed evidence to a dispute (DSP-002).
 * Never overwrites prior evidence rows.
 */
export async function appendDisputeEvidence({
  disputeId,
  submittedBy,
  partyRole, // 'client' | 'provider' | 'officer'
  summary,
  attachments = [],
  agreementClauseRef = null,
}) {
  if (!disputeId || !submittedBy || !summary) {
    throw new Error("disputeId, submittedBy, and summary are required.");
  }

  const submittedAtUtc = new Date().toISOString();
  const evidenceHash = sha256Hex({
    disputeId,
    submittedBy,
    partyRole,
    summary,
    attachments,
    agreementClauseRef,
    submittedAtUtc,
  });

  const [res] = await db.getPool().query(
    `
      INSERT INTO dispute_evidence_items (
        dispute_id, submitted_by, party_role, summary,
        attachments_json, agreement_clause_ref, evidence_hash, submitted_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      disputeId,
      submittedBy,
      partyRole || "party",
      summary,
      JSON.stringify(attachments || []),
      agreementClauseRef,
      evidenceHash,
      submittedAtUtc,
    ],
  );

  await recordAuditLog({
    actorId: submittedBy,
    actorRole: partyRole || "party",
    action: "dispute.evidence_appended",
    resourceType: "dispute",
    resourceId: disputeId,
    after: { evidenceItemId: res.insertId, evidenceHash },
  });

  return { id: res.insertId, evidenceHash, submittedAtUtc };
}

export async function listDisputeEvidence(disputeId) {
  return db.query(
    "SELECT * FROM dispute_evidence_items WHERE dispute_id = ? ORDER BY id ASC",
    [disputeId],
  );
}

/**
 * File a formal Dispute Appeal (DSP-005).
 * Enforces: valid grounds only + max 1 appeal per party per dispute.
 */
export async function fileDisputeAppeal({
  disputeId,
  appellantId,
  appellantRole,
  grounds, // 'procedural_error' | 'new_material_evidence'
  explanation,
  newEvidenceRefs = [],
}) {
  if (!APPEAL_GROUNDS.includes(grounds)) {
    const err = new Error(
      `Invalid appeal grounds "${grounds}". Allowed: ${APPEAL_GROUNDS.join(", ")} (DSP-005).`,
    );
    err.status = 400;
    throw err;
  }
  if (!explanation || String(explanation).trim().length < 10) {
    const err = new Error("Detailed explanation (minimum 10 characters) is required for an appeal.");
    err.status = 400;
    throw err;
  }

  const prior = await db.query(
    "SELECT id FROM dispute_appeals WHERE dispute_id = ? AND appellant_id = ? LIMIT 1",
    [disputeId, appellantId],
  );
  if (prior.length) {
    const err = new Error("Maximum of one appeal per party is allowed for a dispute (DSP-005).");
    err.status = 409;
    throw err;
  }

  const [res] = await db.getPool().query(
    `
      INSERT INTO dispute_appeals (
        dispute_id, appellant_id, grounds, explanation, new_evidence_json, status
      ) VALUES (?, ?, ?, ?, ?, 'open')
    `,
    [disputeId, appellantId, grounds, explanation.trim(), JSON.stringify(newEvidenceRefs || [])],
  );

  await recordAuditLog({
    actorId: appellantId,
    actorRole: appellantRole || "party",
    action: "dispute.appeal_filed",
    resourceType: "dispute",
    resourceId: disputeId,
    reason: grounds,
    after: { appealId: res.insertId, grounds },
  });

  return { id: res.insertId, disputeId, grounds, status: "open" };
}

/**
 * Resolve a Dispute Appeal by a DIFFERENT Senior Officer (Sec 21.2 / DSP-005).
 */
export async function decideDisputeAppeal({
  appealId,
  seniorOfficerId,
  seniorOfficerRole,
  originalOfficerId = null,
  transaction = null,
  decision, // 'upheld' | 'overturned' | 'remanded'
  reasoning,
}) {
  if (!["upheld", "overturned", "remanded"].includes(decision)) {
    throw new Error("Appeal decision must be upheld, overturned, or remanded.");
  }
  if (originalOfficerId && Number(originalOfficerId) === Number(seniorOfficerId)) {
    const err = new Error(
      "Appeal must be reviewed by a different senior officer than the original deciding officer (Sec 21.2).",
    );
    err.status = 403;
    throw err;
  }
  if (transaction) {
    assertNoConflictOfInterest(seniorOfficerId, transaction);
  }

  await db.query(
    `
      UPDATE dispute_appeals
      SET status = ?, senior_officer_id = ?, decision_reasoning = ?, decided_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [decision, seniorOfficerId, reasoning || null, appealId],
  );

  await recordAuditLog({
    actorId: seniorOfficerId,
    actorRole: seniorOfficerRole || "ops_dispute",
    action: `dispute.appeal_${decision}`,
    resourceType: "dispute_appeal",
    resourceId: appealId,
    reason: reasoning || null,
  });

  return { appealId, status: decision, seniorOfficerId };
}

/**
 * Dispute SLA Breach Detector (DSP-003):
 * Flags open disputes exceeding 10-day resolution SLA.
 */
export async function listSlaBreachedDisputes({ slaDays = 10 } = {}) {
  return db.query(
    `
      SELECT d.id, d.transaction_id, d.reason, d.status, d.created_at,
             TIMESTAMPDIFF(DAY, d.created_at, NOW()) AS days_open
      FROM disputes d
      WHERE d.status NOT IN ('resolved', 'closed', 'dismissed')
        AND d.created_at < DATE_SUB(NOW(), INTERVAL ? DAY)
      ORDER BY d.created_at ASC
      LIMIT 100
    `,
    [Number(slaDays) || 10],
  );
}


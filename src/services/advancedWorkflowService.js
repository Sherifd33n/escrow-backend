import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Phase 3 Advanced Workflows:
 * - Partial Milestone Approval by scored acceptance criteria (MIL-009)
 * - Partial Funding Tranches (Sec 13.4 — off by default, explicit Safeguarded vs Unfunded tracking)
 * - Third-Party E-Signature Envelope Adapter (AGR-008, OD-08)
 * - Video Meeting Links & Consented Text Notes (Sec 22.1)
 */

/**
 * Pure calculator for Partial Milestone Approval (MIL-009).
 * Only valid when the agreement explicitly permits partial acceptance by criterion.
 */
export function calculatePartialApprovalMinor({
  milestoneAmountMinor,
  agreementPermitsPartial = false,
  criteriaScores = [], // [{ criterionId, weight, passed: boolean }]
}) {
  if (!agreementPermitsPartial) {
    const err = new Error(
      "Partial milestone approval is only allowed when permitted by the accepted agreement (MIL-009).",
    );
    err.status = 400;
    throw err;
  }
  if (!Array.isArray(criteriaScores) || criteriaScores.length === 0) {
    throw new Error("At least one scored criterion is required for partial approval.");
  }

  const totalWeight = criteriaScores.reduce((acc, c) => acc + Number(c.weight || 1), 0);
  const passedWeight = criteriaScores
    .filter((c) => Boolean(c.passed))
    .reduce((acc, c) => acc + Number(c.weight || 1), 0);

  const approvedRatio = totalWeight > 0 ? passedWeight / totalWeight : 0;
  const approvedAmountMinor = Math.round(milestoneAmountMinor * approvedRatio);
  const heldOrUnapprovedMinor = milestoneAmountMinor - approvedAmountMinor;

  return {
    milestoneAmountMinor,
    approvedRatio: Number(approvedRatio.toFixed(4)),
    approvedAmountMinor,
    heldOrUnapprovedMinor,
    passedCount: criteriaScores.filter((c) => c.passed).length,
    totalCount: criteriaScores.length,
  };
}

/**
 * Pure calculator for Partial Funding Tranches (Sec 13.4, FUND-002).
 */
export function buildPartialFundingSchedule({
  totalAmountMinor,
  initialPct = 30, // e.g., 30% upfront tranche
  currency = "USD",
}) {
  if (!Number.isInteger(totalAmountMinor) || totalAmountMinor <= 0) {
    throw new Error("totalAmountMinor must be a positive integer.");
  }
  if (initialPct <= 0 || initialPct >= 100) {
    throw new Error("initialPct must be between 1 and 99.");
  }
  const initialTrancheMinor = Math.round((totalAmountMinor * initialPct) / 100);
  const remainingUnfundedMinor = totalAmountMinor - initialTrancheMinor;
  return {
    currency,
    totalAmountMinor,
    initialPct,
    tranches: [
      { trancheNumber: 1, label: "Initial Funding Tranche", amountMinor: initialTrancheMinor, status: "funding_required" },
      { trancheNumber: 2, label: "Balance Tranche", amountMinor: remainingUnfundedMinor, status: "scheduled" },
    ],
  };
}

export async function createFundingTranches({
  transactionId,
  totalAmountMinor,
  initialPct = 30,
  currency = "USD",
  actorId,
}) {
  const schedule = buildPartialFundingSchedule({ totalAmountMinor, initialPct, currency });
  for (const t of schedule.tranches) {
    await db.query(
      `
        INSERT INTO funding_tranches (transaction_id, tranche_number, label, amount_minor, currency, status)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      [transactionId, t.trancheNumber, t.label, t.amountMinor, currency, t.status],
    );
  }
  await recordAuditLog({
    actorId,
    actorRole: "client",
    action: "funding.partial_schedule_created",
    resourceType: "transaction",
    resourceId: transactionId,
    after: schedule,
  });
  return schedule;
}

/**
 * Create a Third-Party E-Signature Envelope record (AGR-008, e.g., eIDAS / DocuSign).
 */
export async function createEsignEnvelope({
  agreementVersionId,
  transactionId,
  provider = "internal_click_accept", // 'internal_click_accept' | 'eidas_qualified' | 'docusign'
  signers = [],
  requestedBy,
}) {
  const [res] = await db.getPool().query(
    `
      INSERT INTO agreement_esign_envelopes (
        agreement_version_id, transaction_id, esign_provider, signers_json, status
      ) VALUES (?, ?, ?, ?, 'sent')
    `,
    [agreementVersionId, transactionId, provider, JSON.stringify(signers)],
  );
  await recordAuditLog({
    actorId: requestedBy,
    actorRole: "client",
    action: "agreement.esign_envelope_created",
    resourceType: "agreement_version",
    resourceId: agreementVersionId,
    after: { envelopeId: res.insertId, provider },
  });
  return { id: res.insertId, provider, status: "sent" };
}

/**
 * Save third-party video meeting link & text notes (Sec 22.1: notes saved, not recordings unless consented).
 */
export async function saveMeetingNotes({
  transactionId,
  meetingUrl,
  notes,
  recordingConsentConfirmed = false,
  createdBy,
}) {
  if (!transactionId || !notes) {
    throw new Error("transactionId and notes are required.");
  }
  const [res] = await db.getPool().query(
    `
      INSERT INTO transaction_meeting_notes (
        transaction_id, meeting_url, notes, recording_consent_confirmed, created_by
      ) VALUES (?, ?, ?, ?, ?)
    `,
    [transactionId, meetingUrl || null, notes, recordingConsentConfirmed ? 1 : 0, createdBy],
  );
  return { id: res.insertId, transactionId, recordingConsentConfirmed: Boolean(recordingConsentConfirmed) };
}


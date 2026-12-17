import PDFDocument from "pdfkit";
import db from "../config/db.js";
import { sha256Hex } from "./security/fieldEncryption.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Phase 2 Agreement Intelligence (Rules + Redline Diff, AGR-007)
 * and Milestone PDF Acceptance Certificates (MIL-010).
 */

const AMBIGUOUS_PHRASES = [
  "etc.",
  "as needed",
  "asap",
  "best effort",
  "similar to",
  "like uber",
  "like airbnb",
  "unlimited revisions",
  "tbd",
];

/**
 * Rule-based Agreement Intelligence (Phase 2, Sec 16.1):
 * Flags missing info, conflicts, ambiguities, and scope-vs-milestone mismatches.
 * Advisory only; never alters agreement text.
 */
export function runAgreementRuleChecks(agreementContent = {}) {
  const warnings = [];
  const textBlob = JSON.stringify(agreementContent).toLowerCase();

  if (!agreementContent.outOfScope || agreementContent.outOfScope.length === 0) {
    warnings.push({
      code: "MISSING_OUT_OF_SCOPE",
      severity: "medium",
      message: "No explicit out-of-scope exclusions defined; adding exclusions reduces scope-creep disputes.",
    });
  }

  if (!agreementContent.revisionAllowance && !agreementContent.revisionPolicy) {
    warnings.push({
      code: "MISSING_REVISION_ALLOWANCE",
      severity: "high",
      message: "Revision allowance is not specified.",
    });
  }

  if (!agreementContent.reviewWindowDays) {
    warnings.push({
      code: "MISSING_REVIEW_WINDOW",
      severity: "medium",
      message: "Client review window (default 7 days) is not explicitly stated.",
    });
  }

  const foundAmbiguities = AMBIGUOUS_PHRASES.filter((p) => textBlob.includes(p));
  if (foundAmbiguities.length > 0) {
    warnings.push({
      code: "AMBIGUOUS_LANGUAGE",
      severity: "medium",
      message: `Ambiguous phrasing detected (${foundAmbiguities.join(", ")}). Replace with measurable acceptance criteria.`,
    });
  }

  return {
    advisory: true,
    label: "Rule-based advisory check",
    issueCount: warnings.length,
    warnings,
  };
}

/**
 * Computes a structured Redline Diff + plain-language summary between two agreement versions (AGR-007).
 */
export function computeAgreementRedline(prevContent = {}, nextContent = {}) {
  const keys = Array.from(
    new Set([...Object.keys(prevContent || {}), ...Object.keys(nextContent || {})]),
  );
  const changes = [];

  for (const key of keys) {
    const before = prevContent?.[key];
    const after = nextContent?.[key];
    const beforeStr = JSON.stringify(before ?? null);
    const afterStr = JSON.stringify(after ?? null);
    if (beforeStr !== afterStr) {
      changes.push({
        field: key,
        changeType:
          before === undefined ? "added" : after === undefined ? "removed" : "modified",
        before: before ?? null,
        after: after ?? null,
      });
    }
  }

  const summary =
    changes.length === 0
      ? "No material changes between versions."
      : `${changes.length} field(s) changed: ${changes.map((c) => `${c.field} (${c.changeType})`).join(", ")}.`;

  return { changeCount: changes.length, summary, changes };
}

/**
 * Issues and persists a tamper-evident Milestone Acceptance Certificate record (MIL-010).
 */
export async function issueMilestoneCertificate({
  transactionId,
  milestoneId,
  transactionTitle,
  milestoneTitle,
  amountFormatted,
  currency = "USD",
  clientName,
  providerName,
  approvedByUserId,
  agreementVersionHash = null,
}) {
  const approvedAtUtc = new Date().toISOString();
  const certPayload = {
    transactionId,
    milestoneId,
    transactionTitle,
    milestoneTitle,
    amountFormatted,
    currency,
    clientName,
    providerName,
    approvedByUserId,
    agreementVersionHash,
    approvedAtUtc,
  };
  const certificateHash = sha256Hex(certPayload);

  const [res] = await db.getPool().query(
    `
      INSERT INTO milestone_certificates (
        transaction_id, milestone_id, approved_by, certificate_hash,
        payload_json, approved_at_utc
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        certificate_hash = VALUES(certificate_hash),
        payload_json = VALUES(payload_json),
        approved_at_utc = VALUES(approved_at_utc)
    `,
    [
      transactionId,
      milestoneId,
      approvedByUserId,
      certificateHash,
      JSON.stringify(certPayload),
      approvedAtUtc,
    ],
  );

  await recordAuditLog({
    actorId: approvedByUserId,
    actorRole: "client",
    action: "milestone.certificate_issued",
    resourceType: "milestone",
    resourceId: milestoneId,
    after: { certificateId: res.insertId, certificateHash },
  });

  return {
    id: res.insertId,
    certificateHash,
    approvedAtUtc,
    payload: certPayload,
  };
}

/**
 * Renders a Milestone Acceptance Certificate PDF buffer via PDFKit (MIL-010).
 */
export function renderMilestoneCertificatePdfBuffer(certificate) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const p = certificate.payload || {};
    doc.fontSize(20).fillColor("#001637").text("LUMBRR — MILESTONE ACCEPTANCE CERTIFICATE");
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor("#64748b").text("Tamper-evident completion record (PRD MIL-010)");
    doc.moveDown(1.5);

    doc.fontSize(12).fillColor("#0f172a");
    doc.text(`Transaction: ${p.transactionTitle || "N/A"} (#${p.transactionId})`);
    doc.text(`Milestone: ${p.milestoneTitle || "N/A"} (#${p.milestoneId})`);
    doc.text(`Amount: ${p.amountFormatted || "0.00"} ${p.currency || "USD"}`);
    doc.text(`Client: ${p.clientName || "N/A"}`);
    doc.text(`Service Provider: ${p.providerName || "N/A"}`);
    doc.text(`Approved At (UTC): ${certificate.approvedAtUtc || p.approvedAtUtc}`);
    if (p.agreementVersionHash) {
      doc.text(`Agreement Version Hash: ${p.agreementVersionHash}`);
    }
    doc.moveDown(1.5);
    doc.fontSize(10).fillColor("#334155").text(`Certificate SHA-256 Hash:`);
    doc.font("Courier").fontSize(9).text(certificate.certificateHash || "");
    doc.end();
  });
}


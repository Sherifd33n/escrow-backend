import PDFDocument from "pdfkit";
import db from "../config/db.js";
import { sha256Hex } from "./security/fieldEncryption.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Versioned Immutable Agreement Service (PRD Section 14, AGR-001..AGR-009).
 *
 * AGR-002 (M): Each edit creates a new version with author, timestamp, diff, content_hash.
 * AGR-003 (M): Acceptance records capture user ID, org, role, UTC timestamp, IP, user agent, version, hash, consent text.
 * AGR-004 (M): Accepted versions are read-only; editing an accepted version returns 409 and requires an Amendment (AGR-005).
 * AGR-006 (M): Rule engine blocks milestone sum !== total, missing criteria, dates in the past.
 * AGR-009 (M): AI-produced text is flagged as draft suggestion until both parties accept.
 */

export function validateAgreementRules({
  totalAmountMinor,
  milestones = [],
  fundingModel,
  allowOverrideMissingCriteria = false,
}) {
  const errors = [];
  if (!fundingModel) {
    errors.push("Missing funding model (AGR-006).");
  }
  if (!Array.isArray(milestones) || milestones.length === 0) {
    errors.push("Agreement must include at least one milestone/deliverable (Stage 2).");
  } else {
    const sumMinor = milestones.reduce(
      (acc, m) => acc + Number(m.amountMinor || 0),
      0,
    );
    if (
      Number.isInteger(totalAmountMinor) &&
      totalAmountMinor > 0 &&
      sumMinor !== totalAmountMinor
    ) {
      errors.push(
        `Milestone sum (${sumMinor}) does not equal total price (${totalAmountMinor}) (AGR-006).`,
      );
    }

    const now = Date.now();
    for (let i = 0; i < milestones.length; i++) {
      const m = milestones[i];
      if (!allowOverrideMissingCriteria && (!m.criteria || m.criteria.length === 0)) {
        errors.push(`Milestone ${i + 1} is missing acceptance criteria (AGR-006).`);
      }
      if (m.dueDate && Date.parse(m.dueDate) < now - 60_000) {
        errors.push(`Milestone ${i + 1} due date cannot be in the past (AGR-006).`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Create a new immutable agreement version (or formal Amendment if already mutually accepted).
 */
export async function createAgreementVersion({
  transactionId,
  authorId,
  authorRole = "client",
  content,
  diffSummary = null,
  isAmendment = false,
  isAiDraft = false,
  feeSnapshot = null,
  agreementTimezone = "UTC",
}) {
  const pool = db.getPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [existing] = await conn.query(
      "SELECT * FROM agreement_versions WHERE transaction_id = ? ORDER BY version_number DESC LIMIT 1 FOR UPDATE",
      [transactionId],
    );

    if (existing.length && existing[0].status === "accepted" && !isAmendment) {
      const err = new Error(
        "Accepted agreement is immutable. Submit a formal Amendment (change request) instead (AGR-004, AGR-005).",
      );
      err.status = 409;
      throw err;
    }

    const nextVersion = existing.length ? Number(existing[0].version_number) + 1 : 1;
    const amendmentNumber = isAmendment
      ? (existing.length ? Number(existing[0].amendment_number || 0) : 0) + 1
      : 0;

    const canonicalPayload = {
      transactionId,
      versionNumber: nextVersion,
      amendmentNumber,
      agreementTimezone,
      feeSnapshot,
      content,
    };
    const contentHash = sha256Hex(canonicalPayload);

    // Mark prior in_review versions superseded (resets acceptances per Stage 5)
    await conn.query(
      "UPDATE agreement_versions SET status = 'superseded' WHERE transaction_id = ? AND status IN ('draft', 'in_review')",
      [transactionId],
    );

    const [res] = await conn.query(
      `
        INSERT INTO agreement_versions (
          transaction_id, version_number, amendment_number, author_id,
          content_json, diff_summary, content_hash, fee_snapshot_json,
          agreement_timezone, is_ai_draft, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_review')
      `,
      [
        transactionId,
        nextVersion,
        amendmentNumber,
        authorId,
        JSON.stringify(content),
        diffSummary,
        contentHash,
        feeSnapshot ? JSON.stringify(feeSnapshot) : null,
        agreementTimezone,
        isAiDraft ? 1 : 0,
      ],
    );

    await recordAuditLog(
      {
        actorId: authorId,
        actorRole,
        action: isAmendment ? "agreement.amendment_created" : "agreement.version_created",
        resourceType: "transaction",
        resourceId: transactionId,
        after: { agreementVersionId: res.insertId, versionNumber: nextVersion, contentHash },
      },
      conn,
    );

    await conn.commit();
    return {
      id: res.insertId,
      transactionId,
      versionNumber: nextVersion,
      amendmentNumber,
      contentHash,
      status: "in_review",
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Records a party's acceptance against a specific version & content hash (AGR-003).
 * Moves agreement to 'accepted' only when BOTH buyer and seller accept the exact same hash.
 */
export async function acceptAgreementVersion({
  agreementVersionId,
  expectedContentHash,
  userId,
  organisationId = null,
  role,
  ipAddress = null,
  userAgent = null,
  consentText = "I have read and agree to this version of the Lumbrr Service Agreement.",
}) {
  const pool = db.getPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [vRows] = await conn.query(
      "SELECT * FROM agreement_versions WHERE id = ? FOR UPDATE",
      [agreementVersionId],
    );
    if (!vRows.length) {
      const err = new Error("Agreement version not found.");
      err.status = 404;
      throw err;
    }
    const ver = vRows[0];

    if (ver.status !== "in_review" && ver.status !== "accepted") {
      const err = new Error(`Cannot accept agreement in status "${ver.status}".`);
      err.status = 409;
      throw err;
    }

    if (expectedContentHash && expectedContentHash !== ver.content_hash) {
      const err = new Error(
        "Agreement hash mismatch: a newer version exists. Please review and accept the latest version.",
      );
      err.status = 409;
      throw err;
    }

    const acceptedAtUtc = new Date().toISOString();
    await conn.query(
      `
        INSERT INTO agreement_acceptances (
          agreement_version_id, transaction_id, user_id, organisation_id,
          signer_role, content_hash, consent_text, ip_address, user_agent, accepted_at_utc
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          content_hash = VALUES(content_hash),
          ip_address = VALUES(ip_address),
          user_agent = VALUES(user_agent),
          accepted_at_utc = VALUES(accepted_at_utc)
      `,
      [
        ver.id,
        ver.transaction_id,
        userId,
        organisationId,
        role || "party",
        ver.content_hash,
        consentText,
        ipAddress,
        userAgent,
        acceptedAtUtc,
      ],
    );

    const [txRows] = await conn.query(
      "SELECT buyer_id, seller_id FROM transactions WHERE id = ? LIMIT 1",
      [ver.transaction_id],
    );
    const [accRows] = await conn.query(
      "SELECT user_id FROM agreement_acceptances WHERE agreement_version_id = ? AND content_hash = ?",
      [ver.id, ver.content_hash],
    );

    const acceptedIds = new Set(accRows.map((r) => Number(r.user_id)));
    const mutuallyAccepted =
      txRows.length > 0 &&
      acceptedIds.has(Number(txRows[0].buyer_id)) &&
      acceptedIds.has(Number(txRows[0].seller_id));

    if (mutuallyAccepted && ver.status !== "accepted") {
      await conn.query(
        "UPDATE agreement_versions SET status = 'accepted', mutually_accepted_at = CURRENT_TIMESTAMP WHERE id = ?",
        [ver.id],
      );
    }

    await recordAuditLog(
      {
        actorId: userId,
        actorRole: role || "party",
        action: mutuallyAccepted
          ? "agreement.mutually_accepted"
          : "agreement.party_accepted",
        resourceType: "transaction",
        resourceId: ver.transaction_id,
        after: {
          agreementVersionId: ver.id,
          versionNumber: ver.version_number,
          contentHash: ver.content_hash,
          mutuallyAccepted,
        },
        ipAddress,
      },
      conn,
    );

    await conn.commit();
    return {
      agreementVersionId: ver.id,
      versionNumber: ver.version_number,
      contentHash: ver.content_hash,
      mutuallyAccepted,
      acceptedAtUtc,
    };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function getAgreementHistory(transactionId) {
  const versions = await db.query(
    "SELECT * FROM agreement_versions WHERE transaction_id = ? ORDER BY version_number DESC",
    [transactionId],
  );
  const acceptances = await db.query(
    "SELECT * FROM agreement_acceptances WHERE transaction_id = ? ORDER BY id ASC",
    [transactionId],
  );
  return { versions, acceptances };
}

/**
 * Generates an immutable Agreement Snapshot PDF with SHA-256 verification page (PRD AGR-004).
 */
export async function renderAgreementSnapshotPdfBuffer(agreementVersionId) {
  const versions = await db.query(
    "SELECT * FROM agreement_versions WHERE id = ? LIMIT 1",
    [Number(agreementVersionId)],
  );
  if (!versions.length) {
    const err = new Error("Agreement version not found.");
    err.status = 404;
    throw err;
  }
  const ver = versions[0];
  const acceptances = await db.query(
    "SELECT * FROM agreement_acceptances WHERE agreement_version_id = ? ORDER BY id ASC",
    [ver.id],
  );

  let parsedContent = {};
  try {
    parsedContent =
      typeof ver.content_json === "string"
        ? JSON.parse(ver.content_json)
        : ver.content_json || {};
  } catch {
    parsedContent = { raw: String(ver.content_json || "") };
  }

  const buffer = await new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: "A4" });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(20).fillColor("#0B2545").text("LUMBRR AGREEMENT SNAPSHOT");
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor("#475569")
      .text(
        `Transaction #${ver.transaction_id}  |  Version v${ver.version_number}${ver.amendment_number ? ` (Amendment #${ver.amendment_number})` : ""}  |  Status: ${String(ver.status || "").toUpperCase()}`,
      );
    doc.moveDown(1);

    doc.fontSize(13).fillColor("#0B2545").text("1. Agreement Terms & Scope");
    doc.moveDown(0.4);
    doc
      .fontSize(10)
      .fillColor("#1e293b")
      .text(JSON.stringify(parsedContent, null, 2), { width: 490 });
    doc.moveDown(1);

    doc.fontSize(13).fillColor("#0B2545").text("2. Cryptographic Verification & Audit Trail (AGR-003 / AGR-004)");
    doc.moveDown(0.4);
    doc.fontSize(9.5).fillColor("#334155");
    doc.text(`Agreement Version ID: ${ver.id}`);
    doc.text(`SHA-256 Content Hash: ${ver.content_hash}`);
    doc.text(`Agreement Timezone: ${ver.agreement_timezone || "UTC"}`);
    doc.text(`AI Draft Flag: ${ver.is_ai_draft ? "Yes (AI-assisted draft)" : "No"}`);
    doc.text(`Created At (UTC): ${ver.created_at ? new Date(ver.created_at).toISOString() : "N/A"}`);
    doc.moveDown(0.6);

    doc.fontSize(11).fillColor("#0B2545").text(`Acceptance Records (${acceptances.length})`);
    doc.moveDown(0.3);
    if (acceptances.length === 0) {
      doc.fontSize(9.5).fillColor("#64748b").text("No party acceptances recorded yet for this version.");
    } else {
      for (const acc of acceptances) {
        doc
          .fontSize(9)
          .fillColor("#1e293b")
          .text(
            `• User #${acc.user_id} (${acc.role}) | Accepted UTC: ${acc.accepted_at_utc || acc.created_at} | IP: ${acc.ip_address || "N/A"} | Hash: ${acc.content_hash}`,
          );
        if (acc.consent_text) {
          doc.fontSize(8.5).fillColor("#475569").text(`  Consent: "${acc.consent_text}"`);
        }
        doc.moveDown(0.2);
      }
    }

    doc.end();
  });

  return { buffer, version: ver };
}


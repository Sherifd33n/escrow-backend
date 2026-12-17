import express from "express";
import authMiddleware from "../middleware/auth.js";
import { PERMISSIONS, requirePermission } from "../core/rbac.js";
import {
  createRetainerSchedule,
  updateRetainerStatus,
  listUserRetainers,
} from "../services/retainerService.js";
import {
  createRefundRequest,
  executeApprovedRefund,
  listRefundRequests,
  resolveReconciliationCase,
} from "../services/refundOpsService.js";
import {
  evaluateTransactionRisk,
  openComplianceCase,
  liftComplianceHold,
  listComplianceCases,
  viewTransactionMessagesWithOversight,
} from "../services/riskComplianceService.js";
import {
  DISPUTE_CATEGORIES,
  appendDisputeEvidence,
  listDisputeEvidence,
  fileDisputeAppeal,
  decideDisputeAppeal,
  listSlaBreachedDisputes,
} from "../services/disputeWorkflowService.js";
import {
  runAgreementRuleChecks,
  computeAgreementRedline,
  issueMilestoneCertificate,
  renderMilestoneCertificatePdfBuffer,
} from "../services/agreementIntelligenceService.js";
import {
  PUBLISHED_SCORING_FORMULA,
  getProviderTrustProfile,
  fileSuspensionAppeal,
} from "../services/trustScoringService.js";

const router = express.Router();

// Public published trust scoring formula (TRS-001) & dispute categories (Sec 21.3)
router.get("/trust/formula", (_req, res) => {
  res.json({ formula: PUBLISHED_SCORING_FORMULA, disputeCategories: DISPUTE_CATEGORIES });
});

router.use(authMiddleware);

// ── Retainers (Sec 7.3) ─────────────────────────────────────────────────────
router.post("/retainers", async (req, res, next) => {
  try {
    const result = await createRetainerSchedule({
      transactionId: req.body?.transaction_id || null,
      clientId: req.user.id,
      providerId: Number(req.body?.provider_id),
      title: req.body?.title,
      amountMinor: Number(req.body?.amount_minor),
      currency: req.body?.currency || "USD",
      cadence: req.body?.cadence || "monthly",
      maxCycles: req.body?.max_cycles || null,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.get("/retainers", async (req, res, next) => {
  try {
    const retainers = await listUserRetainers(req.user.id);
    res.json({ retainers });
  } catch (err) {
    next(err);
  }
});

router.patch("/retainers/:id/status", async (req, res, next) => {
  try {
    const result = await updateRetainerStatus({
      retainerId: Number(req.params.id),
      status: req.body?.status,
      actorId: req.user.id,
      actorRole: req.user.role,
      reason: req.body?.reason,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ── Agreement Intelligence, Redline Diff & Milestone PDF Certificates ───────
router.post("/agreements/check-rules", (req, res) => {
  res.json(runAgreementRuleChecks(req.body?.content || {}));
});

router.post("/agreements/redline", (req, res) => {
  res.json(computeAgreementRedline(req.body?.previous || {}, req.body?.next || {}));
});

router.post("/milestones/:id/certificate", async (req, res, next) => {
  try {
    const cert = await issueMilestoneCertificate({
      transactionId: Number(req.body?.transaction_id),
      milestoneId: Number(req.params.id),
      transactionTitle: req.body?.transaction_title,
      milestoneTitle: req.body?.milestone_title,
      amountFormatted: req.body?.amount_formatted,
      currency: req.body?.currency || "USD",
      clientName: req.body?.client_name || req.user.name,
      providerName: req.body?.provider_name,
      approvedByUserId: req.user.id,
      agreementVersionHash: req.body?.agreement_version_hash || null,
    });

    if (req.query.format === "pdf") {
      const pdfBuf = await renderMilestoneCertificatePdfBuffer(cert);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="lumbrr-milestone-${req.params.id}-certificate.pdf"`,
      );
      return res.send(pdfBuf);
    }

    res.status(201).json(cert);
  } catch (err) {
    next(err);
  }
});

// ── Full Dispute Evidence & Appeals (DSP-002, DSP-005) ──────────────────────
router.post("/disputes/:id/evidence", async (req, res, next) => {
  try {
    const item = await appendDisputeEvidence({
      disputeId: Number(req.params.id),
      submittedBy: req.user.id,
      partyRole: req.user.role,
      summary: req.body?.summary,
      attachments: req.body?.attachments || [],
      agreementClauseRef: req.body?.agreement_clause_ref || null,
    });
    res.status(201).json(item);
  } catch (err) {
    next(err);
  }
});

router.get("/disputes/:id/evidence", async (req, res, next) => {
  try {
    const items = await listDisputeEvidence(Number(req.params.id));
    res.json({ evidence: items });
  } catch (err) {
    next(err);
  }
});

router.post("/disputes/:id/appeal", async (req, res, next) => {
  try {
    const appeal = await fileDisputeAppeal({
      disputeId: Number(req.params.id),
      appellantId: req.user.id,
      appellantRole: req.user.role,
      grounds: req.body?.grounds,
      explanation: req.body?.explanation,
      newEvidenceRefs: req.body?.new_evidence_refs || [],
    });
    res.status(201).json(appeal);
  } catch (err) {
    next(err);
  }
});

// ── Provider Trust Score & Suspension Appeals (TRS-001..TRS-003) ────────────
router.get("/trust/provider/:id", async (req, res, next) => {
  try {
    const profile = await getProviderTrustProfile(Number(req.params.id));
    res.json(profile);
  } catch (err) {
    next(err);
  }
});

router.post("/trust/suspension-appeal", async (req, res, next) => {
  try {
    const appeal = await fileSuspensionAppeal({
      userId: req.user.id,
      reasonCode: req.body?.reason_code,
      explanation: req.body?.explanation,
      evidence: req.body?.evidence || [],
    });
    res.status(201).json(appeal);
  } catch (err) {
    next(err);
  }
});

// ── Ops / Compliance / Refund / Risk / Comms Oversight ──────────────────────
router.post(
  "/ops/risk/evaluate",
  requirePermission(PERMISSIONS.OPS_VIEW_TX),
  (req, res) => {
    res.json(evaluateTransactionRisk(req.body || {}));
  },
);

router.get(
  "/ops/refunds",
  requirePermission(PERMISSIONS.OPS_VIEW_LEDGER),
  async (req, res, next) => {
    try {
      const refunds = await listRefundRequests({
        status: req.query.status || "pending_approval",
      });
      res.json({ refunds });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/refunds",
  requirePermission(PERMISSIONS.OPS_REQUEST_FINANCE_ACTION),
  async (req, res, next) => {
    try {
      const result = await createRefundRequest({
        transactionId: Number(req.body?.transaction_id),
        milestoneId: req.body?.milestone_id ? Number(req.body.milestone_id) : null,
        recipientClientId: Number(req.body?.recipient_client_id),
        refundType: req.body?.refund_type || "full",
        principalMinor: Number(req.body?.principal_minor),
        feeRefundMinor: Number(req.body?.fee_refund_minor || 0),
        currency: req.body?.currency || "USD",
        originalPaymentRef: req.body?.original_payment_ref || null,
        reasonCode: req.body?.reason_code,
        reasonNote: req.body?.reason_note || null,
        requestedBy: req.user.id,
        requestedByRole: req.user.role,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/refunds/:id/execute",
  requirePermission(PERMISSIONS.OPS_APPROVE_FINANCE_ACTION),
  async (req, res, next) => {
    try {
      const result = await executeApprovedRefund({
        refundId: Number(req.params.id),
        approverId: req.user.id,
        approverRole: req.user.role,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/reconciliation/:id/resolve",
  requirePermission(PERMISSIONS.OPS_INITIATE_RECONCILIATION),
  async (req, res, next) => {
    try {
      const result = await resolveReconciliationCase({
        caseId: Number(req.params.id),
        reasonCode: req.body?.reason_code,
        actorId: req.user.id,
        actorRole: req.user.role,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/compliance/cases",
  requirePermission(PERMISSIONS.OPS_MANAGE_HOLDS),
  async (req, res, next) => {
    try {
      const cases = await listComplianceCases({ status: req.query.status || "open" });
      res.json({ cases });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/compliance/cases",
  requirePermission(PERMISSIONS.OPS_MANAGE_HOLDS),
  async (req, res, next) => {
    try {
      const result = await openComplianceCase({
        caseType: req.body?.case_type || "edd",
        userId: req.body?.user_id ? Number(req.body.user_id) : null,
        transactionId: req.body?.transaction_id ? Number(req.body.transaction_id) : null,
        summary: req.body?.summary,
        riskScore: req.body?.risk_score || 0,
        imposedBy: req.user.id,
        imposedByRole: req.user.role,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/compliance/cases/:id/lift",
  requirePermission(PERMISSIONS.OPS_MANAGE_HOLDS),
  async (req, res, next) => {
    try {
      const result = await liftComplianceHold({
        caseId: Number(req.params.id),
        liftedBy: req.user.id,
        liftedByRole: req.user.role,
        resolutionNote: req.body?.resolution_note,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/comms/transaction/:txId/inspect",
  requirePermission(PERMISSIONS.OPS_VIEW_TX),
  async (req, res, next) => {
    try {
      const result = await viewTransactionMessagesWithOversight({
        transactionId: Number(req.params.txId),
        staffUserId: req.user.id,
        staffRole: req.user.role,
        justification: req.body?.justification,
        ipAddress: req.ip,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/disputes/appeals/:id/decide",
  requirePermission(PERMISSIONS.OPS_RESOLVE_DISPUTE),
  async (req, res, next) => {
    try {
      const result = await decideDisputeAppeal({
        appealId: Number(req.params.id),
        seniorOfficerId: req.user.id,
        seniorOfficerRole: req.user.role,
        originalOfficerId: req.body?.original_officer_id || null,
        decision: req.body?.decision,
        reasoning: req.body?.reasoning,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/disputes/sla-breaches",
  requirePermission(PERMISSIONS.OPS_RESOLVE_DISPUTE),
  async (req, res, next) => {
    try {
      const breached = await listSlaBreachedDisputes({
        slaDays: Number(req.query.sla_days || 10),
      });
      res.json({ breachedDisputes: breached });
    } catch (err) {
      next(err);
    }
  },
);

export default router;


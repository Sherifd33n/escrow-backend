import express from "express";
import authMiddleware from "../middleware/auth.js";
import {
  executeAdvisoryAiCall,
  recordAiFeedback,
  checkAiBudget,
} from "../services/ai/aiGatewayService.js";
import {
  upsertProviderProfile,
  searchProviderDirectory,
  addToShortlist,
  listClientShortlist,
} from "../services/providerDirectoryService.js";
import {
  calculatePartialApprovalMinor,
  createFundingTranches,
  createEsignEnvelope,
  saveMeetingNotes,
} from "../services/advancedWorkflowService.js";

const router = express.Router();

router.use(authMiddleware);

// ── Central AI Gateway (AI-001..AI-009) ─────────────────────────────────────
router.post("/ai/advisory", async (req, res, next) => {
  try {
    const result = await executeAdvisoryAiCall({
      userId: req.user.id,
      feature: req.body?.feature || "scoping",
      rawInput: req.body?.input || "",
      modelName: req.body?.model_name,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post("/ai/feedback", async (req, res, next) => {
  try {
    const result = await recordAiFeedback({
      logId: Number(req.body?.log_id),
      userId: req.user.id,
      rating: req.body?.rating,
      comment: req.body?.comment || null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get("/ai/budget", async (req, res, next) => {
  try {
    const budget = await checkAiBudget(req.user.id, req.query.feature || "all");
    res.json(budget);
  } catch (err) {
    next(err);
  }
});

// ── Model B Provider Directory & Shortlist (Sec 17, 18) ─────────────────────
router.put("/directory/profile", async (req, res, next) => {
  try {
    const profile = await upsertProviderProfile({
      userId: req.user.id,
      headline: req.body?.headline,
      category: req.body?.category,
      skills: req.body?.skills || [],
      certifications: req.body?.certifications || [],
      portfolioLinks: req.body?.portfolio_links || [],
      availability: req.body?.availability || "available",
      typicalRateMinor: req.body?.typical_rate_minor || null,
      currency: req.body?.currency || "USD",
    });
    res.json(profile);
  } catch (err) {
    next(err);
  }
});

router.get("/directory/providers", async (req, res, next) => {
  try {
    const skills = req.query.skills
      ? String(req.query.skills).split(",").map((s) => s.trim()).filter(Boolean)
      : [];
    const providers = await searchProviderDirectory({
      category: req.query.category || null,
      skills,
      availability: req.query.availability || null,
      limit: req.query.limit,
    });
    res.json({ providers });
  } catch (err) {
    next(err);
  }
});

router.post("/directory/shortlist", async (req, res, next) => {
  try {
    const result = await addToShortlist({
      clientId: req.user.id,
      providerId: Number(req.body?.provider_id),
      note: req.body?.note || null,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.get("/directory/shortlist", async (req, res, next) => {
  try {
    const shortlist = await listClientShortlist(req.user.id);
    res.json({ shortlist });
  } catch (err) {
    next(err);
  }
});

// ── Partial Approvals, Partial Funding, E-Sign & Meeting Notes ──────────────
router.post("/milestones/partial-approval/calculate", (req, res, next) => {
  try {
    const result = calculatePartialApprovalMinor({
      milestoneAmountMinor: Number(req.body?.milestone_amount_minor),
      agreementPermitsPartial: Boolean(req.body?.agreement_permits_partial),
      criteriaScores: req.body?.criteria_scores || [],
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post("/funding/partial-tranches", async (req, res, next) => {
  try {
    const schedule = await createFundingTranches({
      transactionId: Number(req.body?.transaction_id),
      totalAmountMinor: Number(req.body?.total_amount_minor),
      initialPct: Number(req.body?.initial_pct || 30),
      currency: req.body?.currency || "USD",
      actorId: req.user.id,
    });
    res.status(201).json(schedule);
  } catch (err) {
    next(err);
  }
});

router.post("/agreements/esign", async (req, res, next) => {
  try {
    const env = await createEsignEnvelope({
      agreementVersionId: Number(req.body?.agreement_version_id),
      transactionId: Number(req.body?.transaction_id),
      provider: req.body?.provider || "internal_click_accept",
      signers: req.body?.signers || [],
      requestedBy: req.user.id,
    });
    res.status(201).json(env);
  } catch (err) {
    next(err);
  }
});

router.post("/meetings/notes", async (req, res, next) => {
  try {
    const saved = await saveMeetingNotes({
      transactionId: Number(req.body?.transaction_id),
      meetingUrl: req.body?.meeting_url || null,
      notes: req.body?.notes,
      recordingConsentConfirmed: Boolean(req.body?.recording_consent_confirmed),
      createdBy: req.user.id,
    });
    res.status(201).json(saved);
  } catch (err) {
    next(err);
  }
});

export default router;


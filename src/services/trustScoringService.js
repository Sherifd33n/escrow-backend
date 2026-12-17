import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Fair Provider Trust & Performance Scoring Engine (PRD Section 23.2, TRS-001..TRS-005).
 *
 * Permitted inputs ONLY:
 *   completion rate, on-time milestone rate, revision rate, fault-weighted dispute rate,
 *   normalised Bayesian-smoothed client ratings, verification depth, transaction history length.
 *
 * Excluded attributes: nationality, ethnicity, gender, age, religion, language/accent, location.
 */

const BAYESIAN_PRIOR_MEAN = 4.2;
const BAYESIAN_PRIOR_WEIGHT = 5;
const NEW_PROVIDER_MIN_CLOSED = 3;

export const PUBLISHED_SCORING_FORMULA = Object.freeze({
  version: "1.0",
  smallSampleThreshold: NEW_PROVIDER_MIN_CLOSED,
  bayesianPrior: { mean: BAYESIAN_PRIOR_MEAN, weight: BAYESIAN_PRIOR_WEIGHT },
  weights: {
    completionRate: 0.3,
    onTimeRate: 0.2,
    bayesianRating: 0.25,
    disputeFreeScore: 0.15,
    verificationDepth: 0.1,
  },
  excludedAttributes: [
    "nationality",
    "ethnicity",
    "gender",
    "age",
    "religion",
    "language",
    "location",
  ],
});

/**
 * Pure Bayesian trust score computation (TRS-001, TRS-002).
 */
export function computeProviderTrustScore({
  closedTransactions = 0,
  completedTransactions = 0,
  totalMilestones = 0,
  onTimeMilestones = 0,
  ratingSum = 0,
  ratingCount = 0,
  providerFaultDisputes = 0,
  verificationTier = "basic", // 'basic' | 'verified' | 'enhanced'
}) {
  const isNew = closedTransactions < NEW_PROVIDER_MIN_CLOSED;

  // Bayesian smoothed rating (1-5 scale -> 0-100)
  const smoothedRating =
    (BAYESIAN_PRIOR_WEIGHT * BAYESIAN_PRIOR_MEAN + Number(ratingSum || 0)) /
    (BAYESIAN_PRIOR_WEIGHT + Number(ratingCount || 0));
  const ratingScore = (smoothedRating / 5) * 100;

  const completionRate =
    closedTransactions > 0 ? (completedTransactions / closedTransactions) * 100 : 100;
  const onTimeRate =
    totalMilestones > 0 ? (onTimeMilestones / totalMilestones) * 100 : 100;
  const disputeFreeScore =
    closedTransactions > 0
      ? Math.max(0, 100 - (providerFaultDisputes / closedTransactions) * 100)
      : 100;
  const verificationScore =
    verificationTier === "enhanced" ? 100 : verificationTier === "verified" ? 75 : 40;

  const w = PUBLISHED_SCORING_FORMULA.weights;
  const compositeScore = Math.round(
    completionRate * w.completionRate +
      onTimeRate * w.onTimeRate +
      ratingScore * w.bayesianRating +
      disputeFreeScore * w.disputeFreeScore +
      verificationScore * w.verificationDepth,
  );

  return {
    displayLabel: isNew ? "New" : `${compositeScore}/100`,
    isNew,
    compositeScore: isNew ? null : compositeScore,
    smoothedRating: Number(smoothedRating.toFixed(2)),
    factors: {
      closedTransactions,
      completionRate: Number(completionRate.toFixed(1)),
      onTimeRate: Number(onTimeRate.toFixed(1)),
      disputeFreeScore: Number(disputeFreeScore.toFixed(1)),
      verificationTier,
    },
    formulaVersion: PUBLISHED_SCORING_FORMULA.version,
  };
}

/**
 * Fetches live provider stats from DB and computes their transparent trust score.
 */
export async function getProviderTrustProfile(providerId) {
  const [txStats] = await db.getPool().query(
    `
      SELECT
        COUNT(CASE WHEN status IN ('completed', 'cancelled', 'disputed') THEN 1 END) AS closed_cnt,
        COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed_cnt
      FROM transactions
      WHERE seller_id = ?
    `,
    [providerId],
  );

  const [revStats] = await db.getPool().query(
    `SELECT COALESCE(SUM(rating), 0) AS rating_sum, COUNT(*) AS rating_cnt FROM reviews WHERE reviewee_id = ?`,
    [providerId],
  );

  const [userRows] = await db.getPool().query(
    `SELECT kyc_tier, portfolio_verified FROM users WHERE id = ? LIMIT 1`,
    [providerId],
  );

  const tierNum = Number(userRows[0]?.kyc_tier || 1);
  const portfolioVerified = Boolean(userRows[0]?.portfolio_verified);
  const verificationTier =
    tierNum >= 2 && portfolioVerified ? "enhanced" : tierNum >= 2 ? "verified" : "basic";

  return computeProviderTrustScore({
    closedTransactions: Number(txStats[0]?.closed_cnt || 0),
    completedTransactions: Number(txStats[0]?.completed_cnt || 0),
    ratingSum: Number(revStats[0]?.rating_sum || 0),
    ratingCount: Number(revStats[0]?.rating_cnt || 0),
    verificationTier,
  });
}

/**
 * File a Provider Suspension Appeal (TRS-003 — 5-business-day response SLA).
 */
export async function fileSuspensionAppeal({ userId, reasonCode, explanation, evidence = [] }) {
  if (!userId || !reasonCode || !explanation) {
    throw new Error("userId, reasonCode, and explanation are required.");
  }
  const slaDueAt = new Date(Date.now() + 7 * 86400 * 1000); // ~5 business days
  const [res] = await db.getPool().query(
    `
      INSERT INTO suspension_appeals (user_id, reason_code, explanation, evidence_json, sla_due_at, status)
      VALUES (?, ?, ?, ?, ?, 'open')
    `,
    [userId, reasonCode, explanation, JSON.stringify(evidence || []), slaDueAt],
  );
  await recordAuditLog({
    actorId: userId,
    actorRole: "provider",
    action: "suspension.appeal_filed",
    resourceType: "user",
    resourceId: userId,
    reason: reasonCode,
    after: { appealId: res.insertId, slaDueAt: slaDueAt.toISOString() },
  });
  return { id: res.insertId, status: "open", slaDueAt: slaDueAt.toISOString() };
}


import db from "../config/db.js";
import { computeProviderTrustScore } from "./trustScoringService.js";

/**
 * Model B Provider Directory, Shortlist & Explainable Matching (PRD Sec 16.1, 17, 18, AI-010).
 *
 * - Secondary to Direct Transactions; converges on the exact same transaction engine.
 * - Ranking uses ONLY competency, skill relevance, availability, and reliability.
 * - Explicitly excludes all protected attributes (AI-010).
 */

export async function upsertProviderProfile({
  userId,
  headline,
  category = "software",
  skills = [],
  certifications = [],
  portfolioLinks = [],
  availability = "available", // 'available' | 'limited' | 'unavailable'
  typicalRateMinor = null,
  currency = "USD",
}) {
  await db.query(
    `
      INSERT INTO provider_profiles (
        user_id, headline, category, skills_json, certifications_json,
        portfolio_links_json, availability, typical_rate_minor, currency
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        headline = VALUES(headline),
        category = VALUES(category),
        skills_json = VALUES(skills_json),
        certifications_json = VALUES(certifications_json),
        portfolio_links_json = VALUES(portfolio_links_json),
        availability = VALUES(availability),
        typical_rate_minor = VALUES(typical_rate_minor),
        currency = VALUES(currency),
        updated_at = CURRENT_TIMESTAMP
    `,
    [
      userId,
      String(headline || "").trim(),
      category,
      JSON.stringify(Array.isArray(skills) ? skills : []),
      JSON.stringify(Array.isArray(certifications) ? certifications : []),
      JSON.stringify(Array.isArray(portfolioLinks) ? portfolioLinks : []),
      availability,
      typicalRateMinor ? Number(typicalRateMinor) : null,
      String(currency).toUpperCase(),
    ],
  );

  return { userId, headline, category, availability };
}

/**
 * Pure explainable provider matching scorer (Sec 16.1, AI-010).
 */
export function scoreProviderMatch({
  requiredSkills = [],
  requiredCategory = null,
  providerSkills = [],
  providerCategory = null,
  availability = "available",
  trustProfile = null,
}) {
  const reqSet = requiredSkills.map((s) => String(s).toLowerCase().trim()).filter(Boolean);
  const provSet = new Set(providerSkills.map((s) => String(s).toLowerCase().trim()));

  const matchedSkills = reqSet.filter((s) => provSet.has(s));
  const skillScore = reqSet.length > 0 ? (matchedSkills.length / reqSet.length) * 50 : 25;
  const categoryScore = requiredCategory && providerCategory === requiredCategory ? 20 : 0;
  const availabilityScore =
    availability === "available" ? 15 : availability === "limited" ? 8 : 0;
  const reliabilityScore =
    trustProfile && !trustProfile.isNew && trustProfile.compositeScore !== null
      ? (trustProfile.compositeScore / 100) * 15
      : 10; // neutral prior for New providers (TRS-002)

  const totalScore = Math.round(
    skillScore + categoryScore + availabilityScore + reliabilityScore,
  );

  const matchFactors = [
    matchedSkills.length > 0
      ? `Matches ${matchedSkills.length}/${reqSet.length} requested skill(s): ${matchedSkills.join(", ")}`
      : "General category alignment",
    `Availability: ${availability}`,
    trustProfile?.isNew
      ? "New provider (small-sample protection applied)"
      : `Reliability score: ${trustProfile?.displayLabel || "N/A"}`,
  ];

  return { matchScore: totalScore, matchedSkills, matchFactors };
}

export async function searchProviderDirectory({
  category = null,
  skills = [],
  availability = null,
  limit = 25,
} = {}) {
  const where = ["u.is_active = 1"];
  const params = [];

  if (category) {
    where.push("pp.category = ?");
    params.push(category);
  }
  if (availability) {
    where.push("pp.availability = ?");
    params.push(availability);
  }

  const rows = await db.query(
    `
      SELECT pp.*, u.name, u.kyc_tier, u.portfolio_verified
      FROM provider_profiles pp
      INNER JOIN users u ON u.id = pp.user_id
      WHERE ${where.join(" AND ")}
      LIMIT ?
    `,
    [...params, Math.min(100, Number(limit) || 25)],
  );

  return rows
    .map((r) => {
      const provSkills =
        typeof r.skills_json === "string" ? JSON.parse(r.skills_json) : r.skills_json || [];
      const trust = computeProviderTrustScore({
        closedTransactions: 0,
        verificationTier: r.kyc_tier >= 2 && r.portfolio_verified ? "enhanced" : r.kyc_tier >= 2 ? "verified" : "basic",
      });
      const match = scoreProviderMatch({
        requiredSkills: skills,
        requiredCategory: category,
        providerSkills: provSkills,
        providerCategory: r.category,
        availability: r.availability,
        trustProfile: trust,
      });
      return {
        userId: r.user_id,
        name: r.name,
        headline: r.headline,
        category: r.category,
        skills: provSkills,
        availability: r.availability,
        typicalRateMinor: r.typical_rate_minor,
        currency: r.currency,
        trust,
        ...match,
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);
}

export async function addToShortlist({ clientId, providerId, note = null }) {
  await db.query(
    `
      INSERT INTO provider_shortlists (client_id, provider_id, note)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE note = VALUES(note)
    `,
    [clientId, providerId, note],
  );
  return { clientId, providerId, shortlisted: true };
}

export async function listClientShortlist(clientId) {
  return db.query(
    `
      SELECT ps.*, u.name AS provider_name, pp.headline, pp.category, pp.availability
      FROM provider_shortlists ps
      INNER JOIN users u ON u.id = ps.provider_id
      LEFT JOIN provider_profiles pp ON pp.user_id = ps.provider_id
      WHERE ps.client_id = ?
      ORDER BY ps.id DESC
    `,
    [clientId],
  );
}


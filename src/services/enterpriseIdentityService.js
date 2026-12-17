import db from "../config/db.js";
import { ORG_ROLES } from "../core/rbac.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Enterprise Identity — SAML/OIDC SSO & SCIM Provisioning Service (PRD Section 19 — Phase 4).
 */

export async function upsertOrgSsoConfig({
  organisationId,
  protocol = "oidc", // 'saml' | 'oidc'
  issuerUrl,
  ssoUrl,
  allowedDomains = [],
  enabled = true,
  actorId,
}) {
  if (!["saml", "oidc"].includes(protocol)) {
    throw new Error("SSO protocol must be saml or oidc.");
  }
  if (!organisationId || !issuerUrl || !ssoUrl) {
    throw new Error("organisationId, issuerUrl, and ssoUrl are required.");
  }

  await db.query(
    `
      INSERT INTO org_sso_configs (
        organisation_id, protocol, issuer_url, sso_url, allowed_domains_json, enabled
      ) VALUES (?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        protocol = VALUES(protocol),
        issuer_url = VALUES(issuer_url),
        sso_url = VALUES(sso_url),
        allowed_domains_json = VALUES(allowed_domains_json),
        enabled = VALUES(enabled),
        updated_at = CURRENT_TIMESTAMP
    `,
    [
      organisationId,
      protocol,
      issuerUrl,
      ssoUrl,
      JSON.stringify(allowedDomains),
      enabled ? 1 : 0,
    ],
  );

  await recordAuditLog({
    actorId,
    actorRole: "org_admin",
    action: "enterprise.sso_configured",
    resourceType: "organisation",
    resourceId: organisationId,
    after: { protocol, issuerUrl, allowedDomains, enabled },
  });

  return { organisationId, protocol, enabled };
}

/**
 * SCIM 2.0 Provisioning Hook — adds or updates a member in an organisation.
 */
export async function provisionScimMember({
  organisationId,
  userId,
  role = ORG_ROLES.MEMBER,
  actorId = null,
}) {
  await db.query(
    `
      INSERT INTO organisation_members (organisation_id, user_id, role, status)
      VALUES (?, ?, ?, 'active')
      ON DUPLICATE KEY UPDATE role = VALUES(role), status = 'active'
    `,
    [organisationId, userId, role],
  );
  await recordAuditLog({
    actorId,
    actorRole: "scim_system",
    action: "scim.member_provisioned",
    resourceType: "organisation",
    resourceId: organisationId,
    after: { userId, role },
  });
  return { organisationId, userId, role, status: "active" };
}

/**
 * SCIM 2.0 Deprovisioning Hook — suspends an organisation member immediately.
 */
export async function deprovisionScimMember({ organisationId, userId, actorId = null }) {
  await db.query(
    "UPDATE organisation_members SET status = 'suspended' WHERE organisation_id = ? AND user_id = ?",
    [organisationId, userId],
  );
  await recordAuditLog({
    actorId,
    actorRole: "scim_system",
    action: "scim.member_deprovisioned",
    resourceType: "organisation",
    resourceId: organisationId,
    after: { userId, status: "suspended" },
  });
  return { organisationId, userId, status: "suspended" };
}


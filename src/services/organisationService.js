import db from "../config/db.js";
import { ORG_ROLES } from "../core/rbac.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Basic Phase 1 Organisation & Agency Account Service (PRD Sec 7.1, 9, 19).
 */

export async function createOrganisation({
  name,
  type = "client_org", // 'client_org' | 'agency'
  country = "NG",
  registrationNumber = null,
  ownerUserId,
}) {
  if (!name || !ownerUserId) {
    throw new Error("Organisation name and ownerUserId are required.");
  }

  const pool = db.getPool();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [orgRes] = await conn.query(
      `
        INSERT INTO organisations (name, org_type, country, registration_number, created_by)
        VALUES (?, ?, ?, ?, ?)
      `,
      [name.trim(), type, country, registrationNumber, ownerUserId],
    );
    const orgId = orgRes.insertId;

    await conn.query(
      `
        INSERT INTO organisation_members (organisation_id, user_id, role, status)
        VALUES (?, ?, ?, 'active')
      `,
      [orgId, ownerUserId, ORG_ROLES.OWNER],
    );

    await recordAuditLog(
      {
        actorId: ownerUserId,
        actorRole: "client",
        action: "organisation.created",
        resourceType: "organisation",
        resourceId: orgId,
        after: { name: name.trim(), type, country },
      },
      conn,
    );

    await conn.commit();
    return { id: orgId, name: name.trim(), org_type: type, country };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function addOrganisationMember({
  organisationId,
  actorUserId,
  targetUserId,
  role = ORG_ROLES.MEMBER,
  spendLimitMinor = null,
}) {
  if (!Object.values(ORG_ROLES).includes(role)) {
    throw new Error(`Invalid organisation role: ${role}`);
  }

  const membership = await db.query(
    `SELECT role FROM organisation_members WHERE organisation_id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
    [organisationId, actorUserId],
  );
  if (
    !membership.length ||
    ![ORG_ROLES.OWNER, ORG_ROLES.ADMIN].includes(membership[0].role)
  ) {
    const err = new Error("Only organisation owners or admins can add members.");
    err.status = 403;
    throw err;
  }

  await db.query(
    `
      INSERT INTO organisation_members (organisation_id, user_id, role, spend_limit_minor, status)
      VALUES (?, ?, ?, ?, 'active')
      ON DUPLICATE KEY UPDATE role = VALUES(role), spend_limit_minor = VALUES(spend_limit_minor), status = 'active'
    `,
    [organisationId, targetUserId, role, spendLimitMinor],
  );

  await recordAuditLog({
    actorId: actorUserId,
    actorRole: membership[0].role,
    action: "organisation.member_added",
    resourceType: "organisation",
    resourceId: organisationId,
    after: { targetUserId, role, spendLimitMinor },
  });

  return { organisationId, userId: targetUserId, role, spendLimitMinor };
}

export async function getUserOrganisations(userId) {
  return db.query(
    `
      SELECT o.*, om.role AS member_role, om.spend_limit_minor
      FROM organisations o
      INNER JOIN organisation_members om ON om.organisation_id = o.id
      WHERE om.user_id = ? AND om.status = 'active'
      ORDER BY o.id DESC
    `,
    [userId],
  );
}


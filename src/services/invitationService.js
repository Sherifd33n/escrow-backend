import crypto from "crypto";
import db from "../config/db.js";
import { sha256Hex } from "./security/fieldEncryption.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Single-Use Hashed Provider Invitation Service (PRD Stage 3).
 * - Link token is hashed at rest (SHA-256), single-use, bound to invited email.
 * - Default 7-day expiry (configurable).
 * - Provider cannot view transaction data before accepting and passing email match.
 */

const DEFAULT_EXPIRY_DAYS = 7;

export async function createProviderInvitation({
  transactionId,
  invitedEmail,
  invitedBy,
  expiryDays = DEFAULT_EXPIRY_DAYS,
}) {
  if (!transactionId || !invitedEmail || !invitedBy) {
    throw new Error("transactionId, invitedEmail, and invitedBy are required.");
  }

  const normalizedEmail = String(invitedEmail).trim().toLowerCase();
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = sha256Hex(rawToken);
  const expiresAt = new Date(Date.now() + Number(expiryDays) * 86400 * 1000);

  // Revoke any previous pending invitations for the same transaction
  await db.query(
    "UPDATE transaction_invitations SET status = 'revoked' WHERE transaction_id = ? AND status = 'pending'",
    [transactionId],
  );

  const [res] = await db.getPool().query(
    `
      INSERT INTO transaction_invitations (
        transaction_id, invited_email, token_hash, invited_by, expires_at, status
      ) VALUES (?, ?, ?, ?, ?, 'pending')
    `,
    [transactionId, normalizedEmail, tokenHash, invitedBy, expiresAt],
  );

  await recordAuditLog({
    actorId: invitedBy,
    actorRole: "client",
    action: "invitation.created",
    resourceType: "transaction",
    resourceId: transactionId,
    after: { invitationId: res.insertId, invitedEmail: normalizedEmail, expiresAt },
  });

  const baseUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
  return {
    invitationId: res.insertId,
    invitedEmail: normalizedEmail,
    expiresAt: expiresAt.toISOString(),
    inviteLink: `${baseUrl}/invite?token=${rawToken}`,
    rawToken,
  };
}

/**
 * Accepts a single-use invitation, enforcing email match & expiry (Stage 3).
 */
export async function acceptProviderInvitation({ rawToken, acceptingUser }) {
  if (!rawToken || !acceptingUser?.id || !acceptingUser?.email) {
    throw new Error("Invitation token and authenticated user are required.");
  }

  const tokenHash = sha256Hex(rawToken);
  const pool = db.getPool();
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      "SELECT * FROM transaction_invitations WHERE token_hash = ? FOR UPDATE",
      [tokenHash],
    );
    if (!rows.length) {
      const err = new Error("Invalid invitation token.");
      err.status = 404;
      throw err;
    }

    const inv = rows[0];
    if (inv.status !== "pending") {
      const err = new Error(`Invitation is already ${inv.status}.`);
      err.status = 409;
      throw err;
    }

    if (new Date(inv.expires_at).getTime() < Date.now()) {
      await conn.query(
        "UPDATE transaction_invitations SET status = 'expired' WHERE id = ?",
        [inv.id],
      );
      await conn.commit();
      const err = new Error("Invitation link has expired. Ask the client to re-issue.");
      err.status = 410;
      throw err;
    }

    if (String(acceptingUser.email).trim().toLowerCase() !== inv.invited_email) {
      const err = new Error(
        "Invitee email does not match your registered account email. Ask the transaction owner to re-invite.",
      );
      err.status = 403;
      throw err;
    }

    await conn.query(
      `
        UPDATE transaction_invitations
        SET status = 'accepted', accepted_by = ?, accepted_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `,
      [acceptingUser.id, inv.id],
    );

    await conn.query(
      "UPDATE transactions SET seller_id = ? WHERE id = ?",
      [acceptingUser.id, inv.transaction_id],
    );

    await recordAuditLog(
      {
        actorId: acceptingUser.id,
        actorRole: acceptingUser.role || "provider",
        action: "invitation.accepted",
        resourceType: "transaction",
        resourceId: inv.transaction_id,
        after: { invitationId: inv.id, acceptedBy: acceptingUser.id },
      },
      conn,
    );

    await conn.commit();
    return { transactionId: inv.transaction_id, status: "accepted" };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function revokeProviderInvitation({ invitationId, actorId }) {
  await db.query(
    "UPDATE transaction_invitations SET status = 'revoked' WHERE id = ? AND status = 'pending'",
    [invitationId],
  );
  await recordAuditLog({
    actorId,
    actorRole: "client",
    action: "invitation.revoked",
    resourceType: "transaction_invitation",
    resourceId: invitationId,
  });
  return { invitationId, status: "revoked" };
}


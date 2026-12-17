import db from "../config/db.js";
import { validateCorridor } from "../core/currency.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Recurring Maintenance / Retainer Engagement Service (PRD Section 7.3 — Phase 2).
 * Supports recurring fixed-amount agreements billed on a defined cadence.
 */

export const RETAINER_CADENCES = Object.freeze({
  WEEKLY: "weekly",
  BIWEEKLY: "biweekly",
  MONTHLY: "monthly",
  QUARTERLY: "quarterly",
});

function computeNextBillingDate(cadence, fromDate = new Date()) {
  const next = new Date(fromDate);
  if (cadence === RETAINER_CADENCES.WEEKLY) next.setUTCDate(next.getUTCDate() + 7);
  else if (cadence === RETAINER_CADENCES.BIWEEKLY) next.setUTCDate(next.getUTCDate() + 14);
  else if (cadence === RETAINER_CADENCES.QUARTERLY) next.setUTCMonth(next.getUTCMonth() + 3);
  else next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

export async function createRetainerSchedule({
  transactionId,
  clientId,
  providerId,
  title,
  amountMinor,
  currency = "USD",
  cadence = RETAINER_CADENCES.MONTHLY,
  maxCycles = null,
}) {
  if (!Object.values(RETAINER_CADENCES).includes(cadence)) {
    throw new Error(`Unsupported retainer cadence: ${cadence}`);
  }
  const corridor = validateCorridor({ currency, amountMinor });
  if (!corridor.allowed) {
    const err = new Error(corridor.reason);
    err.status = 400;
    throw err;
  }

  const nextBillingAt = computeNextBillingDate(cadence);
  const [res] = await db.getPool().query(
    `
      INSERT INTO retainer_schedules (
        transaction_id, client_id, provider_id, title,
        amount_minor, currency, cadence, max_cycles,
        completed_cycles, next_billing_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'active')
    `,
    [
      transactionId || null,
      clientId,
      providerId,
      String(title || "Maintenance Retainer").trim(),
      amountMinor,
      String(currency).toUpperCase(),
      cadence,
      maxCycles ? Number(maxCycles) : null,
      nextBillingAt,
    ],
  );

  await recordAuditLog({
    actorId: clientId,
    actorRole: "client",
    action: "retainer.created",
    resourceType: "retainer_schedule",
    resourceId: res.insertId,
    after: { amountMinor, currency, cadence, nextBillingAt: nextBillingAt.toISOString() },
  });

  return {
    id: res.insertId,
    status: "active",
    nextBillingAt: nextBillingAt.toISOString(),
  };
}

export async function updateRetainerStatus({ retainerId, status, actorId, actorRole, reason }) {
  if (!["active", "paused", "cancelled"].includes(status)) {
    throw new Error("Retainer status must be active, paused, or cancelled.");
  }
  await db.query(
    "UPDATE retainer_schedules SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
    [status, retainerId],
  );
  await recordAuditLog({
    actorId,
    actorRole: actorRole || "client",
    action: `retainer.${status}`,
    resourceType: "retainer_schedule",
    resourceId: retainerId,
    reason: reason || null,
  });
  return { id: retainerId, status };
}

export async function listUserRetainers(userId) {
  return db.query(
    `SELECT * FROM retainer_schedules WHERE client_id = ? OR provider_id = ? ORDER BY id DESC`,
    [userId, userId],
  );
}


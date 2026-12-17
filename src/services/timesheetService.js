import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Time-and-Materials / Hourly Engagements & Weekly Timesheets (PRD MIL-011, Sec 7.3 — Phase 4).
 */

/**
 * Pure calculator enforcing weekly hour cap and integer minor-unit billing (MIL-011).
 */
export function calculateTimesheetMinor({
  hoursLogged,
  hourlyRateMinor,
  weeklyCapHours = null,
}) {
  const hours = Number(hoursLogged);
  if (!Number.isFinite(hours) || hours <= 0) {
    throw new Error("hoursLogged must be a positive number.");
  }
  if (!Number.isInteger(hourlyRateMinor) || hourlyRateMinor <= 0) {
    throw new Error("hourlyRateMinor must be a positive integer.");
  }
  if (weeklyCapHours !== null && weeklyCapHours !== undefined && hours > Number(weeklyCapHours)) {
    const err = new Error(
      `Logged hours (${hours}h) exceed agreed weekly cap (${weeklyCapHours}h) (MIL-011).`,
    );
    err.status = 400;
    throw err;
  }

  return {
    hoursLogged: hours,
    hourlyRateMinor,
    amountMinor: Math.round(hours * hourlyRateMinor),
  };
}

export async function submitWeeklyTimesheet({
  transactionId,
  providerId,
  weekStartDate, // YYYY-MM-DD
  hoursLogged,
  hourlyRateMinor,
  weeklyCapHours = null,
  currency = "USD",
  notes = "",
}) {
  const calc = calculateTimesheetMinor({ hoursLogged, hourlyRateMinor, weeklyCapHours });

  const [res] = await db.getPool().query(
    `
      INSERT INTO timesheets (
        transaction_id, provider_id, week_start_date, hours_logged,
        hourly_rate_minor, weekly_cap_hours, amount_minor, currency, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted')
    `,
    [
      transactionId,
      providerId,
      weekStartDate,
      calc.hoursLogged,
      calc.hourlyRateMinor,
      weeklyCapHours,
      calc.amountMinor,
      String(currency).toUpperCase(),
      notes,
    ],
  );

  await recordAuditLog({
    actorId: providerId,
    actorRole: "provider",
    action: "timesheet.submitted",
    resourceType: "transaction",
    resourceId: transactionId,
    after: { timesheetId: res.insertId, weekStartDate, ...calc, currency },
  });

  return { id: res.insertId, status: "submitted", ...calc };
}

export async function reviewWeeklyTimesheet({
  timesheetId,
  reviewerId,
  decision, // 'approved' | 'rejected'
  note = null,
}) {
  if (!["approved", "rejected"].includes(decision)) {
    throw new Error("Decision must be approved or rejected.");
  }
  await db.query(
    `
      UPDATE timesheets
      SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    [decision, reviewerId, note, timesheetId],
  );
  await recordAuditLog({
    actorId: reviewerId,
    actorRole: "client",
    action: `timesheet.${decision}`,
    resourceType: "timesheet",
    resourceId: timesheetId,
    reason: note,
  });
  return { timesheetId, status: decision };
}


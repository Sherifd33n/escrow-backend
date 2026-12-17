import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Full Enterprise Workspace Service (PRD Section 19 — Phase 4).
 * - Departments & cost centres with monthly spend limits
 * - Configurable spend controls & blocked vendor enforcement
 * - Rule: An approver cannot approve their own request (Sec 19)
 * - PO number & budget code capture
 * - Consolidated CSV spend reporting
 */

export async function createDepartment({
  organisationId,
  name,
  costCentreCode,
  monthlyLimitMinor = null,
  currency = "USD",
  actorId,
}) {
  if (!organisationId || !name || !costCentreCode) {
    throw new Error("organisationId, name, and costCentreCode are required.");
  }
  const [res] = await db.getPool().query(
    `
      INSERT INTO org_departments (organisation_id, name, cost_centre_code, monthly_limit_minor, currency)
      VALUES (?, ?, ?, ?, ?)
    `,
    [
      organisationId,
      name.trim(),
      costCentreCode.trim().toUpperCase(),
      monthlyLimitMinor ? Number(monthlyLimitMinor) : null,
      String(currency).toUpperCase(),
    ],
  );
  await recordAuditLog({
    actorId,
    actorRole: "org_admin",
    action: "enterprise.department_created",
    resourceType: "organisation",
    resourceId: organisationId,
    after: { departmentId: res.insertId, name, costCentreCode, monthlyLimitMinor },
  });
  return { id: res.insertId, name, costCentreCode };
}

/**
 * Pure Enterprise Spend Control & Approval Policy Evaluator (Sec 19).
 */
export function evaluateEnterpriseSpendPolicy({
  amountMinor,
  perTransactionLimitMinor = null,
  departmentMonthlySpentMinor = 0,
  departmentMonthlyLimitMinor = null,
  approvalThresholdMinor = null,
  vendorStatus = "approved", // 'approved' | 'blocked'
  requesterId,
  approverId = null,
}) {
  const violations = [];
  if (vendorStatus === "blocked") {
    violations.push("Vendor is blocked by organisation policy (Sec 19).");
  }
  if (perTransactionLimitMinor && amountMinor > perTransactionLimitMinor) {
    violations.push(
      `Amount (${amountMinor}) exceeds per-transaction spend limit (${perTransactionLimitMinor}).`,
    );
  }
  if (
    departmentMonthlyLimitMinor &&
    departmentMonthlySpentMinor + amountMinor > departmentMonthlyLimitMinor
  ) {
    violations.push("Transaction exceeds department monthly spend limit.");
  }
  if (approverId && requesterId && Number(approverId) === Number(requesterId)) {
    violations.push("An approver cannot approve their own request (Sec 19 Rule).");
  }

  const requiresApproval =
    Boolean(approvalThresholdMinor) && amountMinor >= approvalThresholdMinor;

  return {
    allowed: violations.length === 0,
    requiresApproval,
    violations,
  };
}

export async function setOrgVendorStatus({
  organisationId,
  vendorUserId,
  status = "approved", // 'approved' | 'blocked'
  note = null,
  actorId,
}) {
  if (!["approved", "blocked"].includes(status)) {
    throw new Error("Vendor status must be approved or blocked.");
  }
  await db.query(
    `
      INSERT INTO org_vendors (organisation_id, vendor_user_id, status, note)
      VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note), updated_at = CURRENT_TIMESTAMP
    `,
    [organisationId, vendorUserId, status, note],
  );
  await recordAuditLog({
    actorId,
    actorRole: "org_admin",
    action: `enterprise.vendor_${status}`,
    resourceType: "organisation",
    resourceId: organisationId,
    after: { vendorUserId, status, note },
  });
  return { organisationId, vendorUserId, status };
}

export async function createPurchaseOrder({
  organisationId,
  departmentId = null,
  transactionId = null,
  poNumber,
  budgetCode = null,
  amountMinor,
  currency = "USD",
  createdBy,
}) {
  if (!organisationId || !poNumber || !Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("organisationId, poNumber, and positive integer amountMinor are required.");
  }
  const [res] = await db.getPool().query(
    `
      INSERT INTO org_purchase_orders (
        organisation_id, department_id, transaction_id, po_number,
        budget_code, amount_minor, currency, created_by, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open')
    `,
    [
      organisationId,
      departmentId,
      transactionId,
      poNumber.trim().toUpperCase(),
      budgetCode,
      amountMinor,
      String(currency).toUpperCase(),
      createdBy,
    ],
  );
  return { id: res.insertId, poNumber: poNumber.trim().toUpperCase(), status: "open" };
}

/**
 * Generates a CSV spend report for Enterprise Finance export (Sec 19).
 */
export function buildSpendReportCsv(rows = []) {
  const header = "po_number,department_id,budget_code,amount_minor,currency,status,created_at";
  const lines = rows.map((r) =>
    [
      r.po_number || "",
      r.department_id || "",
      r.budget_code || "",
      r.amount_minor ?? 0,
      r.currency || "USD",
      r.status || "",
      r.created_at ? new Date(r.created_at).toISOString() : "",
    ]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(","),
  );
  return [header, ...lines].join("\n");
}


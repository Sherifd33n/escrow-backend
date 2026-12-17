import db from "../config/db.js";
import { createApprovalRequest, APPROVAL_ACTION_TYPES } from "./approvalService.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Data-Driven Fee Configuration Engine (PRD Section 13.6, FEE-001..FEE-004).
 *
 * Policy precedence (most specific wins):
 *   transaction > organisation > segment > currency > country > global
 */

const SCOPE_PRIORITY = Object.freeze({
  transaction: 6,
  organisation: 5,
  segment: 4,
  currency: 3,
  country: 2,
  global: 1,
});

/**
 * Resolve the active fee policy for a transaction context (FEE-001, FEE-002).
 */
export async function resolveFeePolicy({
  transactionId = null,
  organisationId = null,
  segment = null,
  currency = "USD",
  country = null,
} = {}) {
  const rows = await db.query(
    `
      SELECT * FROM fee_policies
      WHERE status = 'active'
        AND effective_from <= CURRENT_TIMESTAMP
        AND (effective_to IS NULL OR effective_to > CURRENT_TIMESTAMP)
      ORDER BY version DESC, id DESC
    `,
  );

  const matching = rows.filter((p) => {
    if (p.scope_type === "global") return true;
    if (p.scope_type === "country" && country && p.scope_value === country) return true;
    if (p.scope_type === "currency" && currency && p.scope_value === String(currency).toUpperCase()) return true;
    if (p.scope_type === "segment" && segment && p.scope_value === segment) return true;
    if (p.scope_type === "organisation" && organisationId && String(p.scope_value) === String(organisationId)) return true;
    if (p.scope_type === "transaction" && transactionId && String(p.scope_value) === String(transactionId)) return true;
    return false;
  });

  if (!matching.length) {
    // Safe fallback if no policy seeded yet
    return {
      id: null,
      version: 1,
      scope_type: "global",
      fee_type: "percentage",
      percentage_bps: 350, // 3.50%
      fixed_minor: 0,
      min_minor: 0,
      max_minor: null,
      payer_mode: "client",
      client_share_bps: 10000,
      provider_share_bps: 0,
    };
  }

  matching.sort(
    (a, b) =>
      (SCOPE_PRIORITY[b.scope_type] || 0) - (SCOPE_PRIORITY[a.scope_type] || 0) ||
      Number(b.version) - Number(a.version),
  );

  return matching[0];
}

/**
 * Computes itemized fee breakdown in integer minor units (FEE-004).
 */
export function calculateFeesMinor({ grossAmountMinor, policy }) {
  if (!Number.isInteger(grossAmountMinor) || grossAmountMinor < 0) {
    throw new Error("grossAmountMinor must be a non-negative integer.");
  }

  let totalFeeMinor = 0;
  if (policy.fee_type === "fixed") {
    totalFeeMinor = Number(policy.fixed_minor || 0);
  } else {
    totalFeeMinor =
      Math.round((grossAmountMinor * Number(policy.percentage_bps || 0)) / 10000) +
      Number(policy.fixed_minor || 0);
  }

  if (policy.min_minor && totalFeeMinor < Number(policy.min_minor)) {
    totalFeeMinor = Number(policy.min_minor);
  }
  if (policy.max_minor && totalFeeMinor > Number(policy.max_minor)) {
    totalFeeMinor = Number(policy.max_minor);
  }

  const clientShareBps =
    policy.payer_mode === "provider"
      ? 0
      : policy.payer_mode === "split"
        ? Number(policy.client_share_bps ?? 5000)
        : 10000;

  const clientFeeMinor = Math.round((totalFeeMinor * clientShareBps) / 10000);
  const providerFeeMinor = totalFeeMinor - clientFeeMinor;

  return {
    policyId: policy.id,
    policyVersion: policy.version,
    grossAmountMinor,
    totalFeeMinor,
    clientFeeMinor,
    providerFeeMinor,
    totalClientPayableMinor: grossAmountMinor + clientFeeMinor,
    netProviderPayoutMinor: Math.max(0, grossAmountMinor - providerFeeMinor),
  };
}

/**
 * Propose a new fee policy (requires second admin approval via maker-checker, FEE-003).
 */
export async function proposeFeePolicyChange({
  scopeType = "global",
  scopeValue = null,
  feeType = "percentage",
  percentageBps = 350,
  fixedMinor = 0,
  minMinor = 0,
  maxMinor = null,
  payerMode = "client",
  clientShareBps = 10000,
  effectiveFrom = null,
  reason,
  requestedBy,
  requestedByRole,
}) {
  return createApprovalRequest({
    actionType: APPROVAL_ACTION_TYPES.FEE_POLICY_CHANGE,
    resourceType: "fee_policy",
    resourceId: `${scopeType}:${scopeValue || "default"}`,
    payload: {
      scopeType,
      scopeValue,
      feeType,
      percentageBps,
      fixedMinor,
      minMinor,
      maxMinor,
      payerMode,
      clientShareBps,
      effectiveFrom,
    },
    reason: reason || "Fee policy update",
    requestedBy,
    requestedByRole,
  });
}

/**
 * Activates a fee policy after dual-approval completes (FEE-003).
 */
export async function activateApprovedFeePolicy({ payload, approverId, approverRole, requestedBy }) {
  const [latest] = await db.getPool().query(
    `SELECT COALESCE(MAX(version), 0) AS max_ver FROM fee_policies WHERE scope_type = ? AND (scope_value <=> ?)`,
    [payload.scopeType, payload.scopeValue ?? null],
  );
  const nextVersion = Number(latest[0]?.max_ver || 0) + 1;

  const [res] = await db.getPool().query(
    `
      INSERT INTO fee_policies (
        scope_type, scope_value, version, fee_type, percentage_bps,
        fixed_minor, min_minor, max_minor, payer_mode, client_share_bps,
        provider_share_bps, effective_from, status, created_by, approved_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), 'active', ?, ?)
    `,
    [
      payload.scopeType,
      payload.scopeValue ?? null,
      nextVersion,
      payload.feeType || "percentage",
      Number(payload.percentageBps || 0),
      Number(payload.fixedMinor || 0),
      Number(payload.minMinor || 0),
      payload.maxMinor !== null && payload.maxMinor !== undefined ? Number(payload.maxMinor) : null,
      payload.payerMode || "client",
      Number(payload.clientShareBps ?? 10000),
      10000 - Number(payload.clientShareBps ?? 10000),
      payload.effectiveFrom || null,
      requestedBy,
      approverId,
    ],
  );

  await recordAuditLog({
    actorId: approverId,
    actorRole: approverRole || "admin",
    action: "fee_policy.activated",
    resourceType: "fee_policy",
    resourceId: res.insertId,
    after: { ...payload, version: nextVersion },
  });

  return { id: res.insertId, version: nextVersion };
}

export async function listFeePolicies() {
  return db.query("SELECT * FROM fee_policies ORDER BY id DESC LIMIT 100");
}

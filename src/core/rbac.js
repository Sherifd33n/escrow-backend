/**
 * Granular RBAC & Separation-of-Duties Engine (PRD Section 9 & 20.2).
 * PERM-001 (M): Default deny; every API call is authorised server-side.
 * PERM-003 (M): Staff cannot act on transactions where they are a party.
 */

export const PLATFORM_ROLES = Object.freeze({
  CLIENT: "client",
  PROVIDER: "provider",
  ADMIN: "admin", // legacy super-admin mapped to platform_admin
  OPS_SUPPORT: "ops_support",
  OPS_VERIFICATION: "ops_verification",
  OPS_FINANCE_ANALYST: "ops_finance_analyst",
  OPS_FINANCE_APPROVER: "ops_finance_approver",
  OPS_DISPUTE: "ops_dispute",
  OPS_RISK: "ops_risk",
  PLATFORM_ADMIN: "platform_admin",
  AUDITOR: "auditor",
});

export const ORG_ROLES = Object.freeze({
  OWNER: "owner",
  ADMIN: "admin",
  APPROVER: "approver",
  MEMBER: "member",
  FINANCE: "finance",
  AUDITOR: "auditor",
});

export const PERMISSIONS = Object.freeze({
  // Transactions & Milestones
  TX_CREATE: "transaction.create",
  TX_VIEW: "transaction.view",
  MILESTONE_APPROVE: "milestone.approve",
  MILESTONE_SUBMIT: "milestone.submit",

  // Org Management
  ORG_MANAGE_MEMBERS: "org.manage_members",
  ORG_VIEW_FINANCE: "org.view_finance",
  ORG_VIEW_AUDIT: "org.view_audit",

  // Ops / Admin
  OPS_VIEW_TX: "ops.view_transactions",
  OPS_REVIEW_KYC: "ops.review_kyc",
  OPS_VIEW_LEDGER: "ops.view_ledger",
  OPS_INITIATE_RECONCILIATION: "ops.initiate_reconciliation",
  OPS_REQUEST_FINANCE_ACTION: "ops.request_finance_action",
  OPS_APPROVE_FINANCE_ACTION: "ops.approve_finance_action",
  OPS_RESOLVE_DISPUTE: "ops.resolve_dispute",
  OPS_MANAGE_HOLDS: "ops.manage_holds",
  OPS_MANAGE_FEES: "ops.manage_fees",
  OPS_MANAGE_ROLES: "ops.manage_roles",
  OPS_VIEW_AUDIT_LOGS: "ops.view_audit_logs",
  OPS_REPLAY_WEBHOOKS: "ops.replay_webhooks",
});

const ROLE_PERMISSION_MAP = Object.freeze({
  [PLATFORM_ROLES.CLIENT]: [
    PERMISSIONS.TX_CREATE,
    PERMISSIONS.TX_VIEW,
    PERMISSIONS.MILESTONE_APPROVE,
  ],
  [PLATFORM_ROLES.PROVIDER]: [
    PERMISSIONS.TX_VIEW,
    PERMISSIONS.MILESTONE_SUBMIT,
  ],
  [PLATFORM_ROLES.OPS_SUPPORT]: [PERMISSIONS.OPS_VIEW_TX],
  [PLATFORM_ROLES.OPS_VERIFICATION]: [
    PERMISSIONS.OPS_VIEW_TX,
    PERMISSIONS.OPS_REVIEW_KYC,
  ],
  [PLATFORM_ROLES.OPS_FINANCE_ANALYST]: [
    PERMISSIONS.OPS_VIEW_TX,
    PERMISSIONS.OPS_VIEW_LEDGER,
    PERMISSIONS.OPS_INITIATE_RECONCILIATION,
    PERMISSIONS.OPS_REQUEST_FINANCE_ACTION,
  ],
  [PLATFORM_ROLES.OPS_FINANCE_APPROVER]: [
    PERMISSIONS.OPS_VIEW_TX,
    PERMISSIONS.OPS_VIEW_LEDGER,
    PERMISSIONS.OPS_APPROVE_FINANCE_ACTION,
  ],
  [PLATFORM_ROLES.OPS_DISPUTE]: [
    PERMISSIONS.OPS_VIEW_TX,
    PERMISSIONS.OPS_RESOLVE_DISPUTE,
  ],
  [PLATFORM_ROLES.OPS_RISK]: [
    PERMISSIONS.OPS_VIEW_TX,
    PERMISSIONS.OPS_MANAGE_HOLDS,
    PERMISSIONS.OPS_VIEW_AUDIT_LOGS,
  ],
  [PLATFORM_ROLES.AUDITOR]: [
    PERMISSIONS.OPS_VIEW_TX,
    PERMISSIONS.OPS_VIEW_LEDGER,
    PERMISSIONS.OPS_VIEW_AUDIT_LOGS,
  ],
  [PLATFORM_ROLES.PLATFORM_ADMIN]: Object.values(PERMISSIONS),
  // Backward compatibility: legacy `admin` has platform_admin permissions,
  // while maker-checker still enforces approver_id !== requester_id.
  [PLATFORM_ROLES.ADMIN]: Object.values(PERMISSIONS),
});

export function isStaffRole(role) {
  return [
    PLATFORM_ROLES.ADMIN,
    PLATFORM_ROLES.PLATFORM_ADMIN,
    PLATFORM_ROLES.OPS_SUPPORT,
    PLATFORM_ROLES.OPS_VERIFICATION,
    PLATFORM_ROLES.OPS_FINANCE_ANALYST,
    PLATFORM_ROLES.OPS_FINANCE_APPROVER,
    PLATFORM_ROLES.OPS_DISPUTE,
    PLATFORM_ROLES.OPS_RISK,
    PLATFORM_ROLES.AUDITOR,
  ].includes(role);
}

/**
 * Default-deny permission evaluator (PERM-001).
 */
export function hasPermission(role, permission) {
  if (!role || !permission) return false;
  const allowed = ROLE_PERMISSION_MAP[role];
  if (!allowed) return false;
  return allowed.includes(permission);
}

/**
 * Express middleware enforcing default-deny RBAC (PERM-001).
 */
export function requirePermission(permission) {
  return (req, res, next) => {
    const role = req.user?.role;
    if (!hasPermission(role, permission)) {
      return res.status(403).json({
        error: "Forbidden: insufficient permissions.",
        requiredPermission: permission,
      });
    }
    return next();
  };
}

/**
 * Conflict-of-interest guard (PERM-003):
 * Staff cannot act on transactions where they are buyer or seller.
 */
export function assertNoConflictOfInterest(staffUserId, transaction) {
  if (!staffUserId || !transaction) return;
  const uid = Number(staffUserId);
  if (uid === Number(transaction.buyer_id) || uid === Number(transaction.seller_id)) {
    const err = new Error(
      "Conflict of interest: staff members cannot act on transactions where they are a party (PERM-003).",
    );
    err.status = 403;
    throw err;
  }
}


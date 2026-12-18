/**
 * middleware/admin.js
 *
 * Restricts /api/admin/* routes to admin and platform operations staff roles.
 * Must be applied AFTER authMiddleware so req.user is already populated.
 *
 * Least-privilege enforcement:
 * - All authorised staff roles (including read-only auditor & ops_support) may
 *   perform GET reads so they can open and inspect the Admin Panel.
 * - Mutating legacy /api/admin/* actions (POST/PUT/PATCH/DELETE) require
 *   admin or platform_admin (except dispute resolution/review, which also allows
 *   ops_dispute). Granular staff actions live on /api/platform/ops/* via rbac.js.
 */
const STAFF_ROLES = new Set([
  "admin",
  "platform_admin",
  "ops_support",
  "ops_verification",
  "ops_finance_analyst",
  "ops_finance_approver",
  "ops_dispute",
  "ops_risk",
  "auditor",
]);

const FULL_ADMIN_ROLES = new Set(["admin", "platform_admin"]);

export default function adminOnly(req, res, next) {
  if (!req.user || !STAFF_ROLES.has(req.user.role)) {
    return res.status(403).json({
      error: "Access denied. Admins and authorised platform staff only.",
    });
  }

  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    const isFullAdmin = FULL_ADMIN_ROLES.has(req.user.role);
    const isDisputeOfficerOnDispute =
      req.user.role === "ops_dispute" && req.path.startsWith("/disputes");

    if (!isFullAdmin && !isDisputeOfficerOnDispute) {
      return res.status(403).json({
        error: `Role '${req.user.role}' has read-only access on this admin endpoint.`,
      });
    }
  }

  next();
}

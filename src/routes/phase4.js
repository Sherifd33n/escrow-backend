import express from "express";
import authMiddleware from "../middleware/auth.js";
import db from "../config/db.js";
import { PERMISSIONS, requirePermission } from "../core/rbac.js";
import {
  createDepartment,
  evaluateEnterpriseSpendPolicy,
  setOrgVendorStatus,
  createPurchaseOrder,
  buildSpendReportCsv,
} from "../services/enterpriseService.js";
import {
  upsertOrgSsoConfig,
  provisionScimMember,
  deprovisionScimMember,
} from "../services/enterpriseIdentityService.js";
import {
  submitWeeklyTimesheet,
  reviewWeeklyTimesheet,
} from "../services/timesheetService.js";
import {
  upsertMarketConfig,
  listMarketConfigs,
} from "../services/marketExpansionService.js";

const router = express.Router();

router.use(authMiddleware);

// ── Enterprise Workspace (Sec 19) ───────────────────────────────────────────
router.post("/enterprise/departments", async (req, res, next) => {
  try {
    const dept = await createDepartment({
      organisationId: Number(req.body?.organisation_id),
      name: req.body?.name,
      costCentreCode: req.body?.cost_centre_code,
      monthlyLimitMinor: req.body?.monthly_limit_minor || null,
      currency: req.body?.currency || "USD",
      actorId: req.user.id,
    });
    res.status(201).json(dept);
  } catch (err) {
    next(err);
  }
});

router.post("/enterprise/spend-check", (req, res) => {
  res.json(evaluateEnterpriseSpendPolicy({ ...(req.body || {}), requesterId: req.body?.requester_id || req.user.id }));
});

router.put("/enterprise/vendors", async (req, res, next) => {
  try {
    const result = await setOrgVendorStatus({
      organisationId: Number(req.body?.organisation_id),
      vendorUserId: Number(req.body?.vendor_user_id),
      status: req.body?.status || "approved",
      note: req.body?.note || null,
      actorId: req.user.id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post("/enterprise/purchase-orders", async (req, res, next) => {
  try {
    const po = await createPurchaseOrder({
      organisationId: Number(req.body?.organisation_id),
      departmentId: req.body?.department_id ? Number(req.body.department_id) : null,
      transactionId: req.body?.transaction_id ? Number(req.body.transaction_id) : null,
      poNumber: req.body?.po_number,
      budgetCode: req.body?.budget_code || null,
      amountMinor: Number(req.body?.amount_minor),
      currency: req.body?.currency || "USD",
      createdBy: req.user.id,
    });
    res.status(201).json(po);
  } catch (err) {
    next(err);
  }
});

router.get("/enterprise/:orgId/departments", async (req, res, next) => {
  try {
    const rows = await db.query(
      "SELECT * FROM org_departments WHERE organisation_id = ? ORDER BY id DESC LIMIT 200",
      [Number(req.params.orgId)],
    );
    res.json({ departments: rows });
  } catch (err) {
    next(err);
  }
});

router.get("/enterprise/:orgId/purchase-orders", async (req, res, next) => {
  try {
    const rows = await db.query(
      "SELECT * FROM org_purchase_orders WHERE organisation_id = ? ORDER BY id DESC LIMIT 200",
      [Number(req.params.orgId)],
    );
    res.json({ purchaseOrders: rows });
  } catch (err) {
    next(err);
  }
});

router.get("/enterprise/:orgId/spend-report.csv", async (req, res, next) => {
  try {
    const rows = await db.query(
      "SELECT * FROM org_purchase_orders WHERE organisation_id = ? ORDER BY id DESC LIMIT 1000",
      [Number(req.params.orgId)],
    );
    const csv = buildSpendReportCsv(rows);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="org-${req.params.orgId}-spend-report.csv"`,
    );
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

// ── Enterprise SSO & SCIM (Sec 19) ──────────────────────────────────────────
router.put("/enterprise/sso", async (req, res, next) => {
  try {
    const cfg = await upsertOrgSsoConfig({
      organisationId: Number(req.body?.organisation_id),
      protocol: req.body?.protocol || "oidc",
      issuerUrl: req.body?.issuer_url,
      ssoUrl: req.body?.sso_url,
      allowedDomains: req.body?.allowed_domains || [],
      enabled: req.body?.enabled !== false,
      actorId: req.user.id,
    });
    res.json(cfg);
  } catch (err) {
    next(err);
  }
});

router.post("/enterprise/scim/provision", async (req, res, next) => {
  try {
    const result = await provisionScimMember({
      organisationId: Number(req.body?.organisation_id),
      userId: Number(req.body?.user_id),
      role: req.body?.role || "member",
      actorId: req.user.id,
    });
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post("/enterprise/scim/deprovision", async (req, res, next) => {
  try {
    const result = await deprovisionScimMember({
      organisationId: Number(req.body?.organisation_id),
      userId: Number(req.body?.user_id),
      actorId: req.user.id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ── Hourly / Time-Based Timesheets (MIL-011) ────────────────────────────────
router.get("/timesheets", async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT ts.* FROM timesheets ts
       LEFT JOIN transactions t ON t.id = ts.transaction_id
       WHERE ts.provider_id = ? OR t.buyer_id = ? OR t.seller_id = ?
       ORDER BY ts.id DESC LIMIT 200`,
      [req.user.id, req.user.id, req.user.id],
    );
    res.json({ timesheets: rows });
  } catch (err) {
    next(err);
  }
});

router.post("/timesheets", async (req, res, next) => {
  try {
    const ts = await submitWeeklyTimesheet({
      transactionId: Number(req.body?.transaction_id),
      providerId: req.user.id,
      weekStartDate: req.body?.week_start_date,
      hoursLogged: req.body?.hours_logged,
      hourlyRateMinor: Number(req.body?.hourly_rate_minor),
      weeklyCapHours: req.body?.weekly_cap_hours ?? null,
      currency: req.body?.currency || "USD",
      notes: req.body?.notes || "",
    });
    res.status(201).json(ts);
  } catch (err) {
    next(err);
  }
});

router.post("/timesheets/:id/review", async (req, res, next) => {
  try {
    const result = await reviewWeeklyTimesheet({
      timesheetId: Number(req.params.id),
      reviewerId: req.user.id,
      decision: req.body?.decision,
      note: req.body?.note || null,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ── Global Market Expansion Registry (Sec 25.3, CUR-010) ────────────────────
router.get("/markets", async (_req, res, next) => {
  try {
    const markets = await listMarketConfigs();
    res.json({ markets });
  } catch (err) {
    next(err);
  }
});

router.put(
  "/ops/markets",
  requirePermission(PERMISSIONS.OPS_MANAGE_ROLES),
  async (req, res, next) => {
    try {
      const cfg = await upsertMarketConfig({
        countryCode: req.body?.country_code,
        currency: req.body?.currency || "USD",
        dataResidencyRegion: req.body?.data_residency_region || "eu-west-1",
        localTaxRateBps: req.body?.local_tax_rate_bps || 0,
        requiresQualifiedEsign: Boolean(req.body?.requires_qualified_esign),
        adrProvider: req.body?.adr_provider || null,
        enabledMethods: req.body?.enabled_methods || ["card", "bank_transfer"],
        status: req.body?.status || "planned",
        actorId: req.user.id,
        actorRole: req.user.role,
      });
      res.json(cfg);
    } catch (err) {
      next(err);
    }
  },
);

export default router;


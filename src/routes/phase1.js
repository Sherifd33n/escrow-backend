import express from "express";
import db from "../config/db.js";
import authMiddleware from "../middleware/auth.js";
import {
  PERMISSIONS,
  PLATFORM_ROLES,
  requirePermission,
} from "../core/rbac.js";
import {
  ENABLED_CORRIDORS,
  toMinorUnits,
  validateCorridor,
  buildFxDisclosure,
} from "../core/currency.js";
import { MONEY_STATES, MONEY_STATE_META } from "../core/moneyStates.js";
import {
  enrollUserTotp,
  verifyAndActivateUserTotp,
  isUserTotpActive,
} from "../services/security/totpService.js";
import {
  queryAuditLogs,
  verifyAuditChain,
  recordAuditLog,
} from "../services/security/auditLogService.js";
import {
  createOrganisation,
  addOrganisationMember,
  getUserOrganisations,
} from "../services/organisationService.js";
import {
  listApprovalRequests,
  decideApprovalRequest,
  APPROVAL_ACTION_TYPES,
} from "../services/approvalService.js";
import {
  resolveFeePolicy,
  calculateFeesMinor,
  proposeFeePolicyChange,
  activateApprovedFeePolicy,
  listFeePolicies,
} from "../services/feePolicyService.js";
import {
  createProviderInvitation,
  acceptProviderInvitation,
  revokeProviderInvitation,
} from "../services/invitationService.js";
import {
  validateAgreementRules,
  createAgreementVersion,
  acceptAgreementVersion,
  getAgreementHistory,
  renderAgreementSnapshotPdfBuffer,
} from "../services/agreementService.js";
import { verifyLedgerChain } from "../services/ledgerService.js";
import { listSettlementInstructions } from "../services/settlementService.js";
import {
  runSafeguardingReconciliation,
  listReconciliationCases,
  detectStuckTransactions,
} from "../services/reconciliationService.js";
import {
  listDeadLetterWebhooks,
  markDeadLetterReplayed,
} from "../services/payments/webhookInboxService.js";
import {
  postTransactionMessage,
  listTransactionMessages,
} from "../services/messageService.js";

const router = express.Router();

// Public corridor & money-state metadata (CUR-003, FIN-001)
router.get("/corridors", (_req, res) => {
  res.json({
    corridors: ENABLED_CORRIDORS,
    moneyStates: MONEY_STATES,
    moneyStateMeta: MONEY_STATE_META,
  });
});

router.use(authMiddleware);

// ── TOTP MFA (Sec 24.1) ─────────────────────────────────────────────────────
router.get("/mfa/totp/status", async (req, res, next) => {
  try {
    const active = await isUserTotpActive(req.user.id);
    res.json({ active: Boolean(active) });
  } catch (err) {
    next(err);
  }
});

router.post("/mfa/totp/enroll", async (req, res, next) => {
  try {
    const result = await enrollUserTotp(req.user.id, req.user.email);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post("/mfa/totp/verify", async (req, res, next) => {
  try {
    const result = await verifyAndActivateUserTotp(req.user.id, req.body?.code);
    if (!result.verified) return res.status(400).json(result);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ── Organisations (Sec 7.1, 19) ─────────────────────────────────────────────
router.post("/organisations", async (req, res, next) => {
  try {
    const org = await createOrganisation({
      name: req.body?.name,
      type: req.body?.org_type || "client_org",
      country: req.body?.country || "NG",
      registrationNumber: req.body?.registration_number || null,
      ownerUserId: req.user.id,
    });
    res.status(201).json(org);
  } catch (err) {
    next(err);
  }
});

router.get("/organisations", async (req, res, next) => {
  try {
    const orgs = await getUserOrganisations(req.user.id);
    res.json({ organisations: orgs });
  } catch (err) {
    next(err);
  }
});

router.post("/organisations/:id/members", async (req, res, next) => {
  try {
    const member = await addOrganisationMember({
      organisationId: Number(req.params.id),
      actorUserId: req.user.id,
      targetUserId: Number(req.body?.user_id),
      role: req.body?.role || "member",
      spendLimitMinor:
        req.body?.spend_limit_minor !== undefined
          ? Number(req.body.spend_limit_minor)
          : null,
    });
    res.status(201).json(member);
  } catch (err) {
    next(err);
  }
});

// ── Fee & FX Quote (FEE-002, CUR-003, CUR-004) ──────────────────────────────
router.post("/fees/quote", async (req, res, next) => {
  try {
    const currency = String(req.body?.currency || "USD").toUpperCase();
    const amountMinor = Number.isInteger(req.body?.amount_minor)
      ? req.body.amount_minor
      : toMinorUnits(req.body?.amount || 0, currency);

    const corridorCheck = validateCorridor({ currency, amountMinor });
    if (!corridorCheck.allowed) {
      return res.status(400).json({ error: corridorCheck.reason });
    }

    const policy = await resolveFeePolicy({
      organisationId: req.body?.organisation_id || null,
      currency,
      country: req.body?.country || null,
    });
    const feeBreakdown = calculateFeesMinor({ grossAmountMinor: amountMinor, policy });
    const fxDisclosure = buildFxDisclosure({
      agreementCurrency: currency,
      agreementAmountMinor: feeBreakdown.totalClientPayableMinor,
      payerCurrency: String(req.body?.payer_currency || currency).toUpperCase(),
      rate: Number(req.body?.rate || 1),
      spreadBps: Number(req.body?.spread_bps || 0),
    });

    res.json({ feeBreakdown, fxDisclosure });
  } catch (err) {
    next(err);
  }
});

// ── Single-Use Hashed Provider Invitations (Stage 3) ────────────────────────
router.get("/invitations/transaction/:txId", async (req, res, next) => {
  try {
    const rows = await db.query(
      `SELECT id, transaction_id, invited_email, status, expires_at, accepted_by, accepted_at, created_at
       FROM provider_invitations
       WHERE transaction_id = ?
       ORDER BY id DESC LIMIT 50`,
      [Number(req.params.txId)],
    );
    res.json({ invitations: rows });
  } catch (err) {
    next(err);
  }
});

router.post("/invitations", async (req, res, next) => {
  try {
    const inv = await createProviderInvitation({
      transactionId: Number(req.body?.transaction_id),
      invitedEmail: req.body?.invited_email,
      invitedBy: req.user.id,
      expiryDays: Number(req.body?.expiry_days || 7),
    });
    res.status(201).json(inv);
  } catch (err) {
    next(err);
  }
});

router.post("/invitations/accept", async (req, res, next) => {
  try {
    const result = await acceptProviderInvitation({
      rawToken: req.body?.token,
      acceptingUser: req.user,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post("/invitations/:id/revoke", async (req, res, next) => {
  try {
    const result = await revokeProviderInvitation({
      invitationId: Number(req.params.id),
      actorId: req.user.id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// ── Versioned Immutable Agreements (Sec 14) ─────────────────────────────────
router.post("/agreements", async (req, res, next) => {
  try {
    const validation = validateAgreementRules({
      totalAmountMinor: req.body?.total_amount_minor,
      milestones: req.body?.milestones || [],
      fundingModel: req.body?.funding_model || "full",
      allowOverrideMissingCriteria: Boolean(req.body?.override_missing_criteria),
    });
    if (!validation.valid) {
      return res.status(400).json({ error: "Agreement validation failed", details: validation.errors });
    }

    const version = await createAgreementVersion({
      transactionId: Number(req.body?.transaction_id),
      authorId: req.user.id,
      authorRole: req.user.role,
      content: req.body?.content || {},
      diffSummary: req.body?.diff_summary || null,
      isAmendment: Boolean(req.body?.is_amendment),
      isAiDraft: Boolean(req.body?.is_ai_draft),
      feeSnapshot: req.body?.fee_snapshot || null,
      agreementTimezone: req.body?.agreement_timezone || "UTC",
    });
    res.status(201).json(version);
  } catch (err) {
    next(err);
  }
});

router.post("/agreements/:id/accept", async (req, res, next) => {
  try {
    const result = await acceptAgreementVersion({
      agreementVersionId: Number(req.params.id),
      expectedContentHash: req.body?.content_hash || null,
      userId: req.user.id,
      organisationId: req.body?.organisation_id || null,
      role: req.user.role,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"] || null,
      consentText: req.body?.consent_text,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.get("/agreements/transaction/:txId", async (req, res, next) => {
  try {
    const history = await getAgreementHistory(Number(req.params.txId));
    res.json(history);
  } catch (err) {
    next(err);
  }
});

router.get("/agreements/:id/pdf", async (req, res, next) => {
  try {
    const { buffer, version } = await renderAgreementSnapshotPdfBuffer(Number(req.params.id));
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Agreement-Hash", version.content_hash || "");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="lumbrr-agreement-tx${version.transaction_id}-v${version.version_number}.pdf"`,
    );
    return res.send(buffer);
  } catch (err) {
    next(err);
  }
});

// ── Immutable Transaction Messages (COM-002, COM-003) ───────────────────────
router.post("/messages", async (req, res, next) => {
  try {
    const msg = await postTransactionMessage({
      transactionId: Number(req.body?.transaction_id),
      milestoneId: req.body?.milestone_id ? Number(req.body.milestone_id) : null,
      senderId: req.user.id,
      body: req.body?.body,
      parentMessageId: req.body?.parent_message_id ? Number(req.body.parent_message_id) : null,
    });
    res.status(201).json(msg);
  } catch (err) {
    next(err);
  }
});

router.get("/messages/transaction/:txId", async (req, res, next) => {
  try {
    const messages = await listTransactionMessages(Number(req.params.txId));
    res.json({ messages });
  } catch (err) {
    next(err);
  }
});

// ── Admin / Ops Phase 1 Modules (RBAC-Protected) ────────────────────────────
router.get(
  "/ops/audit-logs",
  requirePermission(PERMISSIONS.OPS_VIEW_AUDIT_LOGS),
  async (req, res, next) => {
    try {
      const logs = await queryAuditLogs({
        resourceType: req.query.resource_type,
        resourceId: req.query.resource_id,
        action: req.query.action,
        actorId: req.query.actor_id,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/audit-logs/verify",
  requirePermission(PERMISSIONS.OPS_VIEW_AUDIT_LOGS),
  async (_req, res, next) => {
    try {
      const result = await verifyAuditChain();
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/approvals",
  requirePermission(PERMISSIONS.OPS_APPROVE_FINANCE_ACTION),
  async (req, res, next) => {
    try {
      const approvals = await listApprovalRequests({
        status: req.query.status || "pending",
      });
      res.json({ approvals });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/approvals/:id/decide",
  requirePermission(PERMISSIONS.OPS_APPROVE_FINANCE_ACTION),
  async (req, res, next) => {
    try {
      const decided = await decideApprovalRequest({
        approvalId: Number(req.params.id),
        approverId: req.user.id,
        approverRole: req.user.role,
        decision: req.body?.decision,
        decisionReason: req.body?.reason,
      });

      // Auto-activate approved fee policy (FEE-003)
      if (
        decided.status === "approved" &&
        decided.action_type === APPROVAL_ACTION_TYPES.FEE_POLICY_CHANGE
      ) {
        const activated = await activateApprovedFeePolicy({
          payload: decided.payload,
          approverId: req.user.id,
          approverRole: req.user.role,
          requestedBy: decided.requested_by,
        });
        return res.json({ approval: decided, activatedFeePolicy: activated });
      }

      res.json({ approval: decided });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/fee-policies",
  requirePermission(PERMISSIONS.OPS_MANAGE_FEES),
  async (_req, res, next) => {
    try {
      const policies = await listFeePolicies();
      res.json({ policies });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/fee-policies/propose",
  requirePermission(PERMISSIONS.OPS_MANAGE_FEES),
  async (req, res, next) => {
    try {
      const proposal = await proposeFeePolicyChange({
        scopeType: req.body?.scope_type,
        scopeValue: req.body?.scope_value,
        feeType: req.body?.fee_type,
        percentageBps: req.body?.percentage_bps,
        fixedMinor: req.body?.fixed_minor,
        minMinor: req.body?.min_minor,
        maxMinor: req.body?.max_minor,
        payerMode: req.body?.payer_mode,
        clientShareBps: req.body?.client_share_bps,
        effectiveFrom: req.body?.effective_from,
        reason: req.body?.reason,
        requestedBy: req.user.id,
        requestedByRole: req.user.role,
      });
      res.status(201).json(proposal);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/ledger/verify",
  requirePermission(PERMISSIONS.OPS_VIEW_LEDGER),
  async (_req, res, next) => {
    try {
      const result = await verifyLedgerChain();
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/reconciliation",
  requirePermission(PERMISSIONS.OPS_VIEW_LEDGER),
  async (req, res, next) => {
    try {
      const cases = await listReconciliationCases({
        status: req.query.status || "open",
      });
      res.json({ cases });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/reconciliation/run",
  requirePermission(PERMISSIONS.OPS_INITIATE_RECONCILIATION),
  async (req, res, next) => {
    try {
      const result = await runSafeguardingReconciliation({
        currency: req.body?.currency || "USD",
        partnerReportedBalanceMinor: req.body?.partner_reported_balance_minor,
        initiatedBy: req.user.id,
        initiatedByRole: req.user.role,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/stuck-transactions",
  requirePermission(PERMISSIONS.OPS_VIEW_TX),
  async (req, res, next) => {
    try {
      const stuck = await detectStuckTransactions({
        slaDays: Number(req.query.sla_days || 5),
      });
      res.json({ stuckTransactions: stuck });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/settlements",
  requirePermission(PERMISSIONS.OPS_VIEW_LEDGER),
  async (req, res, next) => {
    try {
      const settlements = await listSettlementInstructions({
        status: req.query.status || "all",
      });
      res.json({ settlements });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/ops/webhook-dlq",
  requirePermission(PERMISSIONS.OPS_REPLAY_WEBHOOKS),
  async (req, res, next) => {
    try {
      const events = await listDeadLetterWebhooks({
        status: req.query.status || "open",
      });
      res.json({ events });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/ops/webhook-dlq/:id/replay",
  requirePermission(PERMISSIONS.OPS_REPLAY_WEBHOOKS),
  async (req, res, next) => {
    try {
      const result = await markDeadLetterReplayed({
        dlqId: Number(req.params.id),
        actorId: req.user.id,
        actorRole: req.user.role,
        note: req.body?.note,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

// ── Executive Dashboard Metrics (§20.3 — GTV strictly separate from Revenue) ─
router.get(
  "/ops/metrics/executive",
  requirePermission(PERMISSIONS.OPS_VIEW_LEDGER),
  async (_req, res, next) => {
    try {
      const [txSummary] = await db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','draft','rejected') THEN amount ELSE 0 END), 0) AS gtv_usd,
          COALESCE(SUM(CASE WHEN status IN ('funded','inprogress','in_progress','inspection','audit','disputed') THEN amount ELSE 0 END), 0) AS safeguarded_usd,
          COALESCE(SUM(CASE WHEN status IN ('approved','settling') THEN amount ELSE 0 END), 0) AS awaiting_settlement_usd,
          COALESCE(SUM(CASE WHEN status = 'refunded' THEN amount ELSE 0 END), 0) AS total_refunds_usd,
          COALESCE(SUM(CASE WHEN status = 'disputed' THEN amount ELSE 0 END), 0) AS disputed_value_usd,
          SUM(CASE WHEN status = 'disputed' THEN 1 ELSE 0 END) AS disputed_count,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count,
          COUNT(*) AS total_count
        FROM transactions
      `);

      const [feeSummary] = await db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN le.direction = 'credit' THEN le.amount_minor ELSE -le.amount_minor END), 0) AS gross_fee_revenue_minor
        FROM ledger_entries le
        INNER JOIN ledger_accounts la ON la.id = le.account_id
        WHERE la.account_type = 'revenue'
      `);

      const [expenseSummary] = await db.query(`
        SELECT
          COALESCE(SUM(CASE WHEN le.direction = 'debit' THEN le.amount_minor ELSE -le.amount_minor END), 0) AS payment_costs_minor
        FROM ledger_entries le
        INNER JOIN ledger_accounts la ON la.id = le.account_id
        WHERE la.account_type = 'expense'
      `);

      const gtvUsd = Number(txSummary?.gtv_usd || 0);
      const grossRevenueUsd = Number(feeSummary?.gross_fee_revenue_minor || 0) / 100;
      const costsUsd = Number(expenseSummary?.payment_costs_minor || 0) / 100;
      const netRevenueUsd = Math.max(0, grossRevenueUsd - costsUsd);
      const totalCount = Number(txSummary?.total_count || 0);
      const completedCount = Number(txSummary?.completed_count || 0);

      res.json({
        gtvUsd,
        grossPlatformRevenueUsd: grossRevenueUsd,
        netPlatformRevenueUsd: netRevenueUsd,
        safeguardedFundsUsd: Number(txSummary?.safeguarded_usd || 0),
        awaitingSettlementUsd: Number(txSummary?.awaiting_settlement_usd || 0),
        totalRefundsUsd: Number(txSummary?.total_refunds_usd || 0),
        disputedCount: Number(txSummary?.disputed_count || 0),
        disputedValueUsd: Number(txSummary?.disputed_value_usd || 0),
        successfulSettlementRatePct:
          totalCount > 0 ? Number(((completedCount / totalCount) * 100).toFixed(1)) : 0,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ── Staff & Permission Management (§20.1 #21, PERM-004) ─────────────────────
router.get(
  "/ops/staff",
  requirePermission(PERMISSIONS.OPS_MANAGE_ROLES),
  async (_req, res, next) => {
    try {
      const users = await db.query(
        `SELECT id, name, email, role, is_active, two_factor_enabled, created_at
         FROM users
         ORDER BY FIELD(role, 'platform_admin','admin','ops_finance_approver','ops_finance_analyst','ops_risk','ops_dispute','ops_verification','ops_support','auditor') DESC, id DESC
         LIMIT 100`,
      );
      res.json({ users, availableRoles: Object.values(PLATFORM_ROLES) });
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  "/ops/staff/:id/role",
  requirePermission(PERMISSIONS.OPS_MANAGE_ROLES),
  async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      const nextRole = String(req.body?.role || "").trim();
      const reason = String(req.body?.reason || "Role updated by platform admin").trim();
      const validRoles = Object.values(PLATFORM_ROLES);
      if (!validRoles.includes(nextRole)) {
        return res.status(400).json({ error: `Invalid role. Allowed: ${validRoles.join(", ")}` });
      }
      if (targetId === req.user.id) {
        return res.status(400).json({ error: "Cannot change your own role (separation of duties)." });
      }
      const existing = await db.query("SELECT id, email, role FROM users WHERE id = ? LIMIT 1", [targetId]);
      if (!existing.length) return res.status(404).json({ error: "User not found." });
      const prevRole = existing[0].role;

      await db.query("UPDATE users SET role = ? WHERE id = ?", [nextRole, targetId]);
      await recordAuditLog({
        actorId: req.user.id,
        actorRole: req.user.role,
        action: "staff.role_changed",
        resourceType: "user",
        resourceId: String(targetId),
        reason,
        before: { role: prevRole },
        after: { role: nextRole },
        ipAddress: req.ip,
      });
      res.json({ id: targetId, previousRole: prevRole, role: nextRole });
    } catch (err) {
      next(err);
    }
  },
);

// ── Customer Support Read-Only View-As (§20.1 #15, PRIV-001) ────────────────
router.post(
  "/ops/support/impersonate/:userId",
  requirePermission(PERMISSIONS.OPS_VIEW_TX),
  async (req, res, next) => {
    try {
      const targetUserId = Number(req.params.userId);
      const justification = String(req.body?.justification || "").trim();
      if (justification.length < 5) {
        return res.status(400).json({ error: "Written justification (min 5 chars) is required for read-only View-As access." });
      }
      const [profile] = await db.query(
        "SELECT id, name, email, role, is_verified, is_active, kyc_tier, two_factor_enabled, created_at FROM users WHERE id = ? LIMIT 1",
        [targetUserId],
      );
      if (!profile) return res.status(404).json({ error: "User not found." });
      const [wallet] = await db.query("SELECT balance, updated_at FROM wallets WHERE user_id = ? LIMIT 1", [targetUserId]);
      const recentTransactions = await db.query(
        "SELECT id, txn_code, title, amount, currency, status, created_at FROM transactions WHERE buyer_id = ? OR seller_id = ? ORDER BY id DESC LIMIT 15",
        [targetUserId, targetUserId],
      );

      await recordAuditLog({
        actorId: req.user.id,
        actorRole: req.user.role,
        action: "support.read_only_view_as",
        resourceType: "user",
        resourceId: String(targetUserId),
        reason: justification,
        after: { mode: "read_only", viewedTxCount: recentTransactions.length },
        ipAddress: req.ip,
      });

      res.json({
        mode: "read_only",
        logged: true,
        user: profile,
        wallet: wallet || { balance: 0 },
        recentTransactions,
      });
    } catch (err) {
      next(err);
    }
  },
);

// ── Notification Delivery Logs (§20.1 #18, NOT-004) ─────────────────────────
router.get(
  "/ops/notifications/logs",
  requirePermission(PERMISSIONS.OPS_VIEW_TX),
  async (req, res, next) => {
    try {
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
      const logs = await db.query(
        `SELECT n.id, n.user_id, u.email, n.type, n.title, n.is_read, n.created_at
         FROM notifications n
         LEFT JOIN users u ON u.id = n.user_id
         ORDER BY n.id DESC
         LIMIT ?`,
        [limit],
      );
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  },
);

// ── Privacy & DSAR Rights (PRD §24.2, PRIV-002) ─────────────────────────────
router.get("/privacy/export", async (req, res, next) => {
  try {
    const uid = req.user.id;
    const [profile] = await db.query(
      "SELECT id, name, email, role, phone, is_verified, kyc_tier, two_factor_enabled, created_at FROM users WHERE id = ? LIMIT 1",
      [uid],
    );
    const [wallet] = await db.query("SELECT balance, updated_at FROM wallets WHERE user_id = ? LIMIT 1", [uid]);
    const txs = await db.query(
      "SELECT id, txn_code, title, amount, currency, status, created_at FROM transactions WHERE buyer_id = ? OR seller_id = ? ORDER BY id DESC LIMIT 500",
      [uid, uid],
    );
    const sessions = await db.query(
      "SELECT id, device, location, created_at FROM user_sessions WHERE user_id = ? ORDER BY id DESC LIMIT 100",
      [uid],
    );
    const notifs = await db.query(
      "SELECT id, type, title, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 200",
      [uid],
    );

    await recordAuditLog({
      actorId: uid,
      actorRole: req.user.role,
      action: "privacy.dsar_export",
      resourceType: "user",
      resourceId: String(uid),
      ipAddress: req.ip,
    });

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="lumbrr-dsar-export-user-${uid}.json"`);
    res.json({
      exportedAtUtc: new Date().toISOString(),
      dataSubject: profile || null,
      wallet: wallet || null,
      transactions: txs,
      sessions,
      notifications: notifs,
    });
  } catch (err) {
    next(err);
  }
});

router.post("/privacy/delete-request", async (req, res, next) => {
  try {
    const uid = req.user.id;
    const reason = String(req.body?.reason || "User requested data erasure (PRIV-002)").trim();

    const activeTxs = await db.query(
      "SELECT COUNT(*) AS cnt FROM transactions WHERE (buyer_id = ? OR seller_id = ?) AND status NOT IN ('cancelled','draft')",
      [uid, uid],
    );
    const openHolds = await db.query(
      "SELECT COUNT(*) AS cnt FROM compliance_cases WHERE user_id = ? AND status = 'open'",
      [uid],
    );
    const hasRetentionDuty = Number(activeTxs[0]?.cnt || 0) > 0 || Number(openHolds[0]?.cnt || 0) > 0;

    if (hasRetentionDuty) {
      // PRIV-002: Honour deletion subject to statutory financial/AML retention duties — restrict & flag
      await db.query("UPDATE users SET is_active = 0 WHERE id = ?", [uid]);
      await db.query("DELETE FROM user_sessions WHERE user_id = ?", [uid]);
      await recordAuditLog({
        actorId: uid,
        actorRole: req.user.role,
        action: "privacy.erasure_restricted_legal_retention",
        resourceType: "user",
        resourceId: String(uid),
        reason,
        after: { restricted: true, legalRetentionApplied: true, transactionCount: Number(activeTxs[0]?.cnt || 0) },
        ipAddress: req.ip,
      });
      return res.json({
        status: "restricted_under_legal_retention",
        message:
          "Your account has been restricted and deactivated. Because financial/compliance records exist under statutory retention duties (PRIV-002), those records are flagged and retained in restricted form until the retention window expires.",
      });
    }

    await db.query("UPDATE users SET is_active = 0, deleted_at = NOW() WHERE id = ?", [uid]);
    await db.query("DELETE FROM user_sessions WHERE user_id = ?", [uid]);
    await recordAuditLog({
      actorId: uid,
      actorRole: req.user.role,
      action: "privacy.erasure_completed",
      resourceType: "user",
      resourceId: String(uid),
      reason,
      after: { deleted: true },
      ipAddress: req.ip,
    });
    res.json({
      status: "erasure_completed",
      message: "Your deletion request has been processed and your account has been deactivated.",
    });
  } catch (err) {
    next(err);
  }
});

export default router;


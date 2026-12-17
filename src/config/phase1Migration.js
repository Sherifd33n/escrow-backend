/**
 * Additive, idempotent Phase 1 (PRD Step 1) database migrations.
 * Safe to run on every boot; does not alter or drop any existing tables.
 */

export async function runPhase1Migrations(conn) {
  try {
    // 1. Append-only hash-chained audit logs (ADM-002, STATE-002, PERM-004)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`audit_logs\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`actor_id\` INT DEFAULT NULL,
        \`actor_role\` VARCHAR(50) NOT NULL DEFAULT 'system',
        \`action\` VARCHAR(120) NOT NULL,
        \`resource_type\` VARCHAR(80) NOT NULL,
        \`resource_id\` VARCHAR(120) DEFAULT NULL,
        \`reason\` TEXT DEFAULT NULL,
        \`before_json\` JSON DEFAULT NULL,
        \`after_json\` JSON DEFAULT NULL,
        \`request_id\` VARCHAR(64) NOT NULL,
        \`ip_address\` VARCHAR(64) DEFAULT NULL,
        \`prev_hash\` CHAR(64) NOT NULL,
        \`entry_hash\` CHAR(64) NOT NULL,
        \`created_at_iso\` VARCHAR(40) NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_audit_resource\` (\`resource_type\`, \`resource_id\`),
        INDEX \`idx_audit_actor\` (\`actor_id\`),
        INDEX \`idx_audit_action\` (\`action\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 2. TOTP / WebAuthn MFA secrets (Sec 24.1)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`user_mfa_secrets\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL UNIQUE,
        \`mfa_type\` ENUM('totp', 'webauthn') NOT NULL DEFAULT 'totp',
        \`secret_encrypted\` TEXT NOT NULL,
        \`verified\` TINYINT(1) NOT NULL DEFAULT 0,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 3. Basic Organisation & Agency Accounts (Sec 7.1, 9, 19)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`organisations\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`name\` VARCHAR(255) NOT NULL,
        \`org_type\` ENUM('client_org', 'agency') NOT NULL DEFAULT 'client_org',
        \`country\` VARCHAR(10) NOT NULL DEFAULT 'NG',
        \`registration_number\` VARCHAR(120) DEFAULT NULL,
        \`created_by\` INT NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_org_creator\` (\`created_by\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`organisation_members\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`organisation_id\` INT NOT NULL,
        \`user_id\` INT NOT NULL,
        \`role\` ENUM('owner', 'admin', 'approver', 'member', 'finance', 'auditor') NOT NULL DEFAULT 'member',
        \`spend_limit_minor\` BIGINT DEFAULT NULL,
        \`status\` ENUM('active', 'invited', 'suspended') NOT NULL DEFAULT 'active',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_org_user\` (\`organisation_id\`, \`user_id\`),
        FOREIGN KEY (\`organisation_id\`) REFERENCES \`organisations\` (\`id\`) ON DELETE CASCADE,
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 4. Maker-Checker Dual Approval Queue (PERM-002, FEE-003, SET-003)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`approval_requests\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`action_type\` VARCHAR(80) NOT NULL,
        \`resource_type\` VARCHAR(80) NOT NULL,
        \`resource_id\` VARCHAR(120) DEFAULT NULL,
        \`payload_json\` JSON NOT NULL,
        \`reason\` TEXT NOT NULL,
        \`amount_minor\` BIGINT DEFAULT NULL,
        \`currency\` VARCHAR(3) DEFAULT NULL,
        \`requested_by\` INT NOT NULL,
        \`approved_by\` INT DEFAULT NULL,
        \`decision_reason\` TEXT DEFAULT NULL,
        \`status\` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
        \`decided_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_appr_status\` (\`status\`),
        INDEX \`idx_appr_requester\` (\`requested_by\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 5. Double-Entry Hash-Chained Ledger (LED-001..LED-005)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`ledger_accounts\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`code\` VARCHAR(80) NOT NULL,
        \`name\` VARCHAR(160) NOT NULL,
        \`account_type\` ENUM('asset', 'liability', 'revenue', 'expense', 'suspense') NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`owner_type\` VARCHAR(40) NOT NULL DEFAULT 'platform',
        \`owner_id\` INT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_ledger_acc\` (\`code\`, \`currency\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`ledger_journals\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`business_event_id\` VARCHAR(120) NOT NULL,
        \`idempotency_key\` VARCHAR(160) NOT NULL UNIQUE,
        \`transaction_id\` INT DEFAULT NULL,
        \`money_state\` VARCHAR(40) DEFAULT NULL,
        \`currency\` VARCHAR(3) NOT NULL,
        \`description\` VARCHAR(255) NOT NULL,
        \`fx_meta_json\` JSON DEFAULT NULL,
        \`created_by\` INT DEFAULT NULL,
        \`prev_hash\` CHAR(64) NOT NULL,
        \`entry_hash\` CHAR(64) NOT NULL,
        \`created_at_iso\` VARCHAR(40) NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_lj_tx\` (\`transaction_id\`),
        INDEX \`idx_lj_event\` (\`business_event_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`ledger_entries\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`journal_id\` BIGINT NOT NULL,
        \`account_id\` INT NOT NULL,
        \`direction\` ENUM('debit', 'credit') NOT NULL,
        \`amount_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_le_journal\` (\`journal_id\`),
        INDEX \`idx_le_account\` (\`account_id\`),
        FOREIGN KEY (\`journal_id\`) REFERENCES \`ledger_journals\` (\`id\`) ON DELETE RESTRICT,
        FOREIGN KEY (\`account_id\`) REFERENCES \`ledger_accounts\` (\`id\`) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`ledger_checkpoints\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`last_journal_id\` BIGINT NOT NULL,
        \`checkpoint_hash\` CHAR(64) NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 6. Data-Driven Fee Policies (FEE-001..FEE-004)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`fee_policies\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`scope_type\` ENUM('global', 'country', 'currency', 'segment', 'organisation', 'transaction') NOT NULL DEFAULT 'global',
        \`scope_value\` VARCHAR(120) DEFAULT NULL,
        \`version\` INT NOT NULL DEFAULT 1,
        \`fee_type\` ENUM('percentage', 'fixed', 'tiered') NOT NULL DEFAULT 'percentage',
        \`percentage_bps\` INT NOT NULL DEFAULT 350,
        \`fixed_minor\` BIGINT NOT NULL DEFAULT 0,
        \`min_minor\` BIGINT NOT NULL DEFAULT 0,
        \`max_minor\` BIGINT DEFAULT NULL,
        \`payer_mode\` ENUM('client', 'provider', 'split') NOT NULL DEFAULT 'client',
        \`client_share_bps\` INT NOT NULL DEFAULT 10000,
        \`provider_share_bps\` INT NOT NULL DEFAULT 0,
        \`effective_from\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`effective_to\` TIMESTAMP NULL DEFAULT NULL,
        \`status\` ENUM('draft', 'active', 'retired') NOT NULL DEFAULT 'active',
        \`created_by\` INT DEFAULT NULL,
        \`approved_by\` INT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_fp_scope\` (\`scope_type\`, \`scope_value\`, \`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Seed default global fee policy if table is empty
    const [fpCount] = await conn.query("SELECT COUNT(*) AS cnt FROM fee_policies");
    if (Number(fpCount[0]?.cnt || 0) === 0) {
      await conn.query(`
        INSERT INTO fee_policies (scope_type, scope_value, version, fee_type, percentage_bps, payer_mode, client_share_bps, provider_share_bps, status)
        VALUES ('global', NULL, 1, 'percentage', 350, 'client', 10000, 0, 'active')
      `);
    }

    // 7. Webhook Inbox & Dead-Letter Queue (WH-001..WH-005)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`webhook_inbox\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`provider\` VARCHAR(40) NOT NULL,
        \`event_id\` VARCHAR(160) NOT NULL,
        \`event_type\` VARCHAR(120) NOT NULL,
        \`raw_payload\` LONGTEXT NOT NULL,
        \`signature_verified\` TINYINT(1) NOT NULL DEFAULT 0,
        \`status\` ENUM('received', 'processed', 'dead_letter') NOT NULL DEFAULT 'received',
        \`received_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`processed_at\` TIMESTAMP NULL DEFAULT NULL,
        UNIQUE KEY \`uniq_wh_provider_event\` (\`provider\`, \`event_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`webhook_dlq\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`inbox_id\` BIGINT DEFAULT NULL,
        \`provider\` VARCHAR(40) NOT NULL,
        \`event_id\` VARCHAR(160) NOT NULL,
        \`event_type\` VARCHAR(120) NOT NULL,
        \`raw_payload\` LONGTEXT NOT NULL,
        \`error_message\` TEXT NOT NULL,
        \`status\` ENUM('open', 'replayed', 'dismissed') NOT NULL DEFAULT 'open',
        \`replayed_by\` INT DEFAULT NULL,
        \`replayed_at\` TIMESTAMP NULL DEFAULT NULL,
        \`replay_note\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_dlq_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 8. Single-Use Hashed Provider Invitations (Stage 3)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`transaction_invitations\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`invited_email\` VARCHAR(255) NOT NULL,
        \`token_hash\` CHAR(64) NOT NULL UNIQUE,
        \`invited_by\` INT NOT NULL,
        \`accepted_by\` INT DEFAULT NULL,
        \`status\` ENUM('pending', 'accepted', 'expired', 'revoked') NOT NULL DEFAULT 'pending',
        \`expires_at\` TIMESTAMP NOT NULL,
        \`accepted_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_inv_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 9. Versioned Immutable Agreements & Acceptances (Sec 14, AGR-001..AGR-009)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`agreement_versions\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`version_number\` INT NOT NULL DEFAULT 1,
        \`amendment_number\` INT NOT NULL DEFAULT 0,
        \`author_id\` INT NOT NULL,
        \`content_json\` JSON NOT NULL,
        \`diff_summary\` TEXT DEFAULT NULL,
        \`content_hash\` CHAR(64) NOT NULL,
        \`fee_snapshot_json\` JSON DEFAULT NULL,
        \`agreement_timezone\` VARCHAR(64) NOT NULL DEFAULT 'UTC',
        \`is_ai_draft\` TINYINT(1) NOT NULL DEFAULT 0,
        \`status\` ENUM('draft', 'in_review', 'accepted', 'superseded', 'rejected', 'expired') NOT NULL DEFAULT 'in_review',
        \`mutually_accepted_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_agr_tx\` (\`transaction_id\`, \`version_number\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`agreement_acceptances\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`agreement_version_id\` INT NOT NULL,
        \`transaction_id\` INT NOT NULL,
        \`user_id\` INT NOT NULL,
        \`organisation_id\` INT DEFAULT NULL,
        \`signer_role\` VARCHAR(40) NOT NULL,
        \`content_hash\` CHAR(64) NOT NULL,
        \`consent_text\` TEXT NOT NULL,
        \`ip_address\` VARCHAR(64) DEFAULT NULL,
        \`user_agent\` VARCHAR(255) DEFAULT NULL,
        \`accepted_at_utc\` VARCHAR(40) NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_agr_acc\` (\`agreement_version_id\`, \`user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 10. Settlement Instructions, Reconciliation & Chargebacks (Sec 13.5, 13.8, 13.9)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`settlement_instructions\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`idempotency_key\` VARCHAR(160) NOT NULL UNIQUE,
        \`transaction_id\` INT NOT NULL,
        \`milestone_id\` INT DEFAULT NULL,
        \`instruction_type\` ENUM('payout', 'refund') NOT NULL DEFAULT 'payout',
        \`recipient_user_id\` INT NOT NULL,
        \`gross_amount_minor\` BIGINT NOT NULL,
        \`fee_amount_minor\` BIGINT NOT NULL DEFAULT 0,
        \`net_amount_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`hold_until\` TIMESTAMP NULL DEFAULT NULL,
        \`requires_dual_approval\` TINYINT(1) NOT NULL DEFAULT 0,
        \`retry_count\` INT NOT NULL DEFAULT 0,
        \`partner_reference\` VARCHAR(160) DEFAULT NULL,
        \`status\` ENUM('awaiting_approval', 'payout_pending', 'payout_sent', 'payout_confirmed', 'payout_failed', 'cancelled') NOT NULL DEFAULT 'payout_pending',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_settle_tx\` (\`transaction_id\`),
        INDEX \`idx_settle_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`reconciliation_cases\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`level\` ENUM('level_1_ledger_partner', 'level_2_partner_bank', 'level_3_safeguarding') NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`ledger_amount_minor\` BIGINT NOT NULL,
        \`partner_amount_minor\` BIGINT NOT NULL,
        \`difference_minor\` BIGINT NOT NULL,
        \`severity\` ENUM('warning', 'p1_critical') NOT NULL DEFAULT 'warning',
        \`reason_code\` VARCHAR(80) DEFAULT NULL,
        \`owner_id\` INT DEFAULT NULL,
        \`status\` ENUM('open', 'investigating', 'resolved') NOT NULL DEFAULT 'open',
        \`resolved_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_recon_status\` (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`chargeback_cases\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`payment_reference\` VARCHAR(160) DEFAULT NULL,
        \`amount_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`reason_code\` VARCHAR(120) DEFAULT NULL,
        \`response_deadline\` TIMESTAMP NULL DEFAULT NULL,
        \`status\` ENUM('open', 'evidence_submitted', 'won', 'lost') NOT NULL DEFAULT 'open',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_cb_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 11. Non-Editable Transaction Messages (COM-002, COM-003)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`transaction_messages\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`milestone_id\` INT DEFAULT NULL,
        \`sender_id\` INT NOT NULL,
        \`parent_message_id\` BIGINT DEFAULT NULL,
        \`body\` TEXT NOT NULL,
        \`content_hash\` CHAR(64) NOT NULL,
        \`off_platform_warning\` VARCHAR(255) DEFAULT NULL,
        \`soft_deleted_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_tm_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 12. Rotating Refresh Tokens (§24.1 Sessions)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`refresh_tokens\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`token_hash\` CHAR(64) NOT NULL UNIQUE,
        \`family_id\` VARCHAR(64) NOT NULL,
        \`revoked\` TINYINT(1) DEFAULT 0,
        \`replaced_by_hash\` CHAR(64) DEFAULT NULL,
        \`expires_at\` DATETIME NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_rt_user\` (\`user_id\`),
        INDEX \`idx_rt_family\` (\`family_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    console.log("Migration: Phase 1 PRD tables checked/created.");
  } catch (err) {
    console.error("Migration failed for Phase 1 PRD tables:", err);
  }
}


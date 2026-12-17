/**
 * Additive, idempotent Phase 2 (PRD Step 2) database migrations.
 * Safe to run on every boot; does not alter or drop existing tables.
 */

export async function runPhase2Migrations(conn) {
  try {
    // 1. Recurring / Retainer Engagements (Sec 7.3)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`retainer_schedules\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT DEFAULT NULL,
        \`client_id\` INT NOT NULL,
        \`provider_id\` INT NOT NULL,
        \`title\` VARCHAR(255) NOT NULL,
        \`amount_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`cadence\` ENUM('weekly', 'biweekly', 'monthly', 'quarterly') NOT NULL DEFAULT 'monthly',
        \`max_cycles\` INT DEFAULT NULL,
        \`completed_cycles\` INT NOT NULL DEFAULT 0,
        \`next_billing_at\` TIMESTAMP NOT NULL,
        \`status\` ENUM('active', 'paused', 'cancelled', 'completed') NOT NULL DEFAULT 'active',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_ret_client\` (\`client_id\`),
        INDEX \`idx_ret_provider\` (\`provider_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 2. Refund Management Ops Queue (Sec 13.8, 20.1 #6)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`refund_requests\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`milestone_id\` INT DEFAULT NULL,
        \`recipient_client_id\` INT NOT NULL,
        \`refund_type\` ENUM('full', 'partial') NOT NULL DEFAULT 'full',
        \`principal_minor\` BIGINT NOT NULL,
        \`fee_refund_minor\` BIGINT NOT NULL DEFAULT 0,
        \`total_refund_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`original_payment_ref\` VARCHAR(160) DEFAULT NULL,
        \`reason_code\` VARCHAR(80) NOT NULL,
        \`reason_note\` TEXT DEFAULT NULL,
        \`requested_by\` INT NOT NULL,
        \`approved_by\` INT DEFAULT NULL,
        \`settlement_id\` BIGINT DEFAULT NULL,
        \`status\` ENUM('pending_approval', 'approved', 'executed', 'rejected') NOT NULL DEFAULT 'pending_approval',
        \`executed_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_ref_status\` (\`status\`),
        INDEX \`idx_ref_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 3. Compliance Operations — EDD / Sanctions / SAR/STR (Sec 20.1 #11, 20.2)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`compliance_cases\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`case_type\` ENUM('edd', 'sanctions_pep', 'sar_str', 'fraud_hold') NOT NULL DEFAULT 'edd',
        \`user_id\` INT DEFAULT NULL,
        \`transaction_id\` INT DEFAULT NULL,
        \`summary\` TEXT NOT NULL,
        \`risk_score\` INT NOT NULL DEFAULT 0,
        \`imposed_by\` INT NOT NULL,
        \`lifted_by\` INT DEFAULT NULL,
        \`resolution_note\` TEXT DEFAULT NULL,
        \`status\` ENUM('open', 'escalated', 'cleared', 'reported') NOT NULL DEFAULT 'open',
        \`resolved_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_cc_status\` (\`status\`),
        INDEX \`idx_cc_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 4. Logged Staff Communication Oversight (COM-001, PRIV-001, Sec 20.1 #14)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`communication_access_logs\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`staff_user_id\` INT NOT NULL,
        \`staff_role\` VARCHAR(50) NOT NULL,
        \`justification\` TEXT NOT NULL,
        \`ip_address\` VARCHAR(64) DEFAULT NULL,
        \`accessed_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_cal_tx\` (\`transaction_id\`),
        INDEX \`idx_cal_staff\` (\`staff_user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 5. Immutable Hashed Dispute Evidence & Appeals (DSP-002, DSP-005)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`dispute_evidence_items\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`dispute_id\` INT NOT NULL,
        \`submitted_by\` INT NOT NULL,
        \`party_role\` VARCHAR(40) NOT NULL,
        \`summary\` TEXT NOT NULL,
        \`attachments_json\` JSON DEFAULT NULL,
        \`agreement_clause_ref\` VARCHAR(120) DEFAULT NULL,
        \`evidence_hash\` CHAR(64) NOT NULL,
        \`submitted_at_utc\` VARCHAR(40) NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_dei_dispute\` (\`dispute_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`dispute_appeals\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`dispute_id\` INT NOT NULL,
        \`appellant_id\` INT NOT NULL,
        \`grounds\` ENUM('procedural_error', 'new_material_evidence') NOT NULL,
        \`explanation\` TEXT NOT NULL,
        \`new_evidence_json\` JSON DEFAULT NULL,
        \`senior_officer_id\` INT DEFAULT NULL,
        \`decision_reasoning\` TEXT DEFAULT NULL,
        \`status\` ENUM('open', 'upheld', 'overturned', 'remanded') NOT NULL DEFAULT 'open',
        \`decided_at\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_dispute_party_appeal\` (\`dispute_id\`, \`appellant_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 6. Milestone Acceptance Certificates (MIL-010)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`milestone_certificates\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`milestone_id\` INT NOT NULL UNIQUE,
        \`approved_by\` INT NOT NULL,
        \`certificate_hash\` CHAR(64) NOT NULL,
        \`payload_json\` JSON NOT NULL,
        \`approved_at_utc\` VARCHAR(40) NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 7. Provider Suspension Appeals (TRS-003)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`suspension_appeals\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`reason_code\` VARCHAR(80) NOT NULL,
        \`explanation\` TEXT NOT NULL,
        \`evidence_json\` JSON DEFAULT NULL,
        \`sla_due_at\` TIMESTAMP NOT NULL,
        \`reviewed_by\` INT DEFAULT NULL,
        \`decision_note\` TEXT DEFAULT NULL,
        \`status\` ENUM('open', 'approved', 'rejected') NOT NULL DEFAULT 'open',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_sa_user\` (\`user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    console.log("Migration: Phase 2 PRD tables checked/created.");
  } catch (err) {
    console.error("Migration failed for Phase 2 PRD tables:", err);
  }
}


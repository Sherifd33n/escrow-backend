/**
 * Additive, idempotent Phase 3 (PRD Step 3) database migrations.
 * Safe to run on every boot; does not alter or drop existing tables.
 */

export async function runPhase3Migrations(conn) {
  try {
    // 1. Central AI Gateway Governance Logs (AI-001..AI-009)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`ai_gateway_logs\` (
        \`id\` BIGINT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`feature\` VARCHAR(60) NOT NULL,
        \`model_version\` VARCHAR(120) NOT NULL,
        \`input_hash\` CHAR(64) NOT NULL,
        \`redactions_json\` JSON DEFAULT NULL,
        \`estimated_cost_micros\` BIGINT NOT NULL DEFAULT 0,
        \`advisory_label\` VARCHAR(60) NOT NULL DEFAULT 'AI-generated, advisory',
        \`feedback_rating\` ENUM('helpful', 'unhelpful', 'inaccurate', 'hallucination') DEFAULT NULL,
        \`feedback_comment\` TEXT DEFAULT NULL,
        \`status\` ENUM('completed', 'blocked', 'failed') NOT NULL DEFAULT 'completed',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_aigw_user\` (\`user_id\`, \`created_at\`),
        INDEX \`idx_aigw_feature\` (\`feature\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 2. Model B Provider Directory & Shortlists (Sec 17, 18)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`provider_profiles\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL UNIQUE,
        \`headline\` VARCHAR(255) NOT NULL DEFAULT '',
        \`category\` VARCHAR(80) NOT NULL DEFAULT 'software',
        \`skills_json\` JSON DEFAULT NULL,
        \`certifications_json\` JSON DEFAULT NULL,
        \`portfolio_links_json\` JSON DEFAULT NULL,
        \`availability\` ENUM('available', 'limited', 'unavailable') NOT NULL DEFAULT 'available',
        \`typical_rate_minor\` BIGINT DEFAULT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_pp_cat_avail\` (\`category\`, \`availability\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`provider_shortlists\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`client_id\` INT NOT NULL,
        \`provider_id\` INT NOT NULL,
        \`note\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_shortlist\` (\`client_id\`, \`provider_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 3. Partial Funding Tranches (Sec 13.4, FUND-002)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`funding_tranches\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`tranche_number\` INT NOT NULL,
        \`label\` VARCHAR(120) NOT NULL,
        \`amount_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`status\` ENUM('scheduled', 'funding_required', 'safeguarded', 'overdue') NOT NULL DEFAULT 'scheduled',
        \`due_date\` TIMESTAMP NULL DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_ft_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 4. Third-Party E-Signature Envelopes (AGR-008, OD-08)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`agreement_esign_envelopes\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`agreement_version_id\` INT NOT NULL,
        \`transaction_id\` INT NOT NULL,
        \`esign_provider\` VARCHAR(60) NOT NULL DEFAULT 'internal_click_accept',
        \`external_envelope_id\` VARCHAR(160) DEFAULT NULL,
        \`signers_json\` JSON NOT NULL,
        \`status\` ENUM('sent', 'completed', 'declined', 'voided') NOT NULL DEFAULT 'sent',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_esign_agr\` (\`agreement_version_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 5. Video Meeting Links & Consented Text Notes (Sec 22.1)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`transaction_meeting_notes\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`meeting_url\` VARCHAR(500) DEFAULT NULL,
        \`notes\` TEXT NOT NULL,
        \`recording_consent_confirmed\` TINYINT(1) NOT NULL DEFAULT 0,
        \`created_by\` INT NOT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_tmn_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    console.log("Migration: Phase 3 PRD tables checked/created.");
  } catch (err) {
    console.error("Migration failed for Phase 3 PRD tables:", err);
  }
}


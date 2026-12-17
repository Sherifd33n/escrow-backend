/**
 * Additive, idempotent Phase 4 (PRD Step 4) database migrations.
 * Safe to run on every boot; does not alter or drop existing tables.
 */

export async function runPhase4Migrations(conn) {
  try {
    // 1. Enterprise Departments & Cost Centres (Sec 19)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`org_departments\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`organisation_id\` INT NOT NULL,
        \`name\` VARCHAR(160) NOT NULL,
        \`cost_centre_code\` VARCHAR(60) NOT NULL,
        \`monthly_limit_minor\` BIGINT DEFAULT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_dept_org\` (\`organisation_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 2. Enterprise Vendor Allow/Block Registry (Sec 19)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`org_vendors\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`organisation_id\` INT NOT NULL,
        \`vendor_user_id\` INT NOT NULL,
        \`status\` ENUM('approved', 'blocked') NOT NULL DEFAULT 'approved',
        \`note\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY \`uniq_org_vendor\` (\`organisation_id\`, \`vendor_user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 3. Enterprise Procurement / Purchase Orders (Sec 19)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`org_purchase_orders\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`organisation_id\` INT NOT NULL,
        \`department_id\` INT DEFAULT NULL,
        \`transaction_id\` INT DEFAULT NULL,
        \`po_number\` VARCHAR(80) NOT NULL,
        \`budget_code\` VARCHAR(80) DEFAULT NULL,
        \`amount_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`created_by\` INT NOT NULL,
        \`status\` ENUM('open', 'closed', 'cancelled') NOT NULL DEFAULT 'open',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_po_org\` (\`organisation_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 4. Enterprise SAML / OIDC SSO Configurations (Sec 19)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`org_sso_configs\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`organisation_id\` INT NOT NULL UNIQUE,
        \`protocol\` ENUM('saml', 'oidc') NOT NULL DEFAULT 'oidc',
        \`issuer_url\` VARCHAR(500) NOT NULL,
        \`sso_url\` VARCHAR(500) NOT NULL,
        \`allowed_domains_json\` JSON DEFAULT NULL,
        \`enabled\` TINYINT(1) NOT NULL DEFAULT 1,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 5. Hourly / Time-and-Materials Weekly Timesheets (MIL-011)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`timesheets\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`transaction_id\` INT NOT NULL,
        \`provider_id\` INT NOT NULL,
        \`week_start_date\` DATE NOT NULL,
        \`hours_logged\` DECIMAL(6, 2) NOT NULL,
        \`hourly_rate_minor\` BIGINT NOT NULL,
        \`weekly_cap_hours\` DECIMAL(6, 2) DEFAULT NULL,
        \`amount_minor\` BIGINT NOT NULL,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`notes\` TEXT DEFAULT NULL,
        \`reviewed_by\` INT DEFAULT NULL,
        \`review_note\` TEXT DEFAULT NULL,
        \`reviewed_at\` TIMESTAMP NULL DEFAULT NULL,
        \`status\` ENUM('draft', 'submitted', 'approved', 'rejected') NOT NULL DEFAULT 'submitted',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_ts_tx\` (\`transaction_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 6. Global Market Expansion & Data Residency Configs (Sec 25.3, CUR-010)
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`market_configs\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`country_code\` VARCHAR(10) NOT NULL UNIQUE,
        \`currency\` VARCHAR(3) NOT NULL DEFAULT 'USD',
        \`data_residency_region\` VARCHAR(60) NOT NULL DEFAULT 'eu-west-1',
        \`local_tax_rate_bps\` INT NOT NULL DEFAULT 0,
        \`requires_qualified_esign\` TINYINT(1) NOT NULL DEFAULT 0,
        \`adr_provider\` VARCHAR(160) DEFAULT NULL,
        \`enabled_methods_json\` JSON DEFAULT NULL,
        \`status\` ENUM('planned', 'active', 'restricted') NOT NULL DEFAULT 'planned',
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    console.log("Migration: Phase 4 PRD tables checked/created.");
  } catch (err) {
    console.error("Migration failed for Phase 4 PRD tables:", err);
  }
}


import db from "../config/db.js";
import { recordAuditLog } from "./security/auditLogService.js";

/**
 * Global Market Expansion & Data Residency Registry (PRD Section 25.3, CUR-010 — Phase 4).
 */

export async function upsertMarketConfig({
  countryCode,
  currency = "USD",
  dataResidencyRegion = "eu-west-1",
  localTaxRateBps = 0,
  requiresQualifiedEsign = false,
  adrProvider = null,
  enabledMethods = ["card", "bank_transfer"],
  status = "planned", // 'planned' | 'active' | 'restricted'
  actorId,
  actorRole = "platform_admin",
}) {
  const code = String(countryCode || "").toUpperCase();
  if (!code || code.length < 2) {
    throw new Error("Valid ISO countryCode is required.");
  }

  await db.query(
    `
      INSERT INTO market_configs (
        country_code, currency, data_residency_region, local_tax_rate_bps,
        requires_qualified_esign, adr_provider, enabled_methods_json, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        currency = VALUES(currency),
        data_residency_region = VALUES(data_residency_region),
        local_tax_rate_bps = VALUES(local_tax_rate_bps),
        requires_qualified_esign = VALUES(requires_qualified_esign),
        adr_provider = VALUES(adr_provider),
        enabled_methods_json = VALUES(enabled_methods_json),
        status = VALUES(status),
        updated_at = CURRENT_TIMESTAMP
    `,
    [
      code,
      String(currency).toUpperCase(),
      dataResidencyRegion,
      Number(localTaxRateBps || 0),
      requiresQualifiedEsign ? 1 : 0,
      adrProvider,
      JSON.stringify(enabledMethods),
      status,
    ],
  );

  await recordAuditLog({
    actorId,
    actorRole,
    action: "market.config_updated",
    resourceType: "market_config",
    resourceId: code,
    after: { currency, dataResidencyRegion, localTaxRateBps, status },
  });

  return { countryCode: code, currency, dataResidencyRegion, status };
}

export async function listMarketConfigs() {
  return db.query("SELECT * FROM market_configs ORDER BY country_code ASC");
}


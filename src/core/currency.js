/**
 * Multi-Currency & Minor-Unit Engine (LED-001, CUR-001..CUR-008).
 * Money is stored as integer minor units with ISO 4217 currency; no floating point.
 */

export const CURRENCY_EXPONENTS = Object.freeze({
  USD: 2,
  NGN: 2,
  GBP: 2,
  EUR: 2,
  CAD: 2,
  AUD: 2,
  JPY: 0,
  KWD: 3,
});

/**
 * Enabled Launch Corridor Matrix (CUR-003, OD-02, OD-03).
 * Collection currencies, payout currencies, countries, methods, and limits (minor units).
 */
export const ENABLED_CORRIDORS = Object.freeze({
  NGN: {
    enabled: true,
    collectionMethods: ["card", "bank_transfer"],
    payoutCountries: ["NG"],
    minMinor: 100000, // ₦1,000.00
    maxMinor: 5000000000, // ₦50,000,000.00
  },
  USD: {
    enabled: true,
    collectionMethods: ["card", "bank_transfer"],
    payoutCountries: ["NG", "US", "GB", "EU", "CA"],
    minMinor: 1000, // $10.00
    maxMinor: 100000000, // $1,000,000.00
  },
  GBP: {
    enabled: true,
    collectionMethods: ["card", "bank_transfer"],
    payoutCountries: ["GB", "NG"],
    minMinor: 1000,
    maxMinor: 100000000,
  },
  EUR: {
    enabled: true,
    collectionMethods: ["card", "bank_transfer"],
    payoutCountries: ["EU", "NG"],
    minMinor: 1000,
    maxMinor: 100000000,
  },
  CAD: {
    enabled: true,
    collectionMethods: ["card", "bank_transfer"],
    payoutCountries: ["CA", "NG"],
    minMinor: 1000,
    maxMinor: 100000000,
  },
});

export function getCurrencyExponent(currency) {
  const code = String(currency || "USD").toUpperCase();
  if (!(code in CURRENCY_EXPONENTS)) {
    throw new Error(`Unsupported ISO 4217 currency: ${code}`);
  }
  return CURRENCY_EXPONENTS[code];
}

/**
 * Converts a major-unit decimal/string (e.g. 125.50 USD) to integer minor units (12550).
 */
export function toMinorUnits(majorAmount, currency = "USD") {
  const exp = getCurrencyExponent(currency);
  const factor = 10 ** exp;
  const num = Number(majorAmount);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary amount: ${majorAmount}`);
  }
  return Math.round(num * factor);
}

/**
 * Converts integer minor units back to a fixed major-unit decimal string for display.
 */
export function fromMinorUnits(minorAmount, currency = "USD") {
  const exp = getCurrencyExponent(currency);
  const factor = 10 ** exp;
  const intVal = Number(minorAmount);
  if (!Number.isInteger(intVal)) {
    throw new Error(`Minor amount must be an integer, received: ${minorAmount}`);
  }
  return (intVal / factor).toFixed(exp);
}

/**
 * Validates whether a currency & amount is permitted by the corridor matrix (CUR-003).
 */
export function validateCorridor({ currency, amountMinor }) {
  const code = String(currency || "").toUpperCase();
  const cfg = ENABLED_CORRIDORS[code];
  if (!cfg || !cfg.enabled) {
    return {
      allowed: false,
      reason: `Currency "${code}" is not enabled in the current launch corridor matrix (CUR-003).`,
    };
  }
  if (amountMinor !== undefined && amountMinor !== null) {
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
      return { allowed: false, reason: "Amount must be a positive integer in minor units." };
    }
    if (amountMinor < cfg.minMinor) {
      return {
        allowed: false,
        reason: `Minimum amount for ${code} is ${fromMinorUnits(cfg.minMinor, code)} ${code}.`,
      };
    }
    if (amountMinor > cfg.maxMinor) {
      return {
        allowed: false,
        reason: `Maximum amount for ${code} is ${fromMinorUnits(cfg.maxMinor, code)} ${code}.`,
      };
    }
  }
  return { allowed: true, corridor: cfg };
}

/**
 * Builds pre-payment FX disclosure payload (CUR-004, CUR-005).
 */
export function buildFxDisclosure({
  agreementCurrency,
  agreementAmountMinor,
  payerCurrency,
  rate,
  spreadBps = 0,
  rateSource = "partner_indicative",
  isIndicative = true,
  fxRiskBearer = "client",
}) {
  const payerMinor =
    agreementCurrency === payerCurrency
      ? agreementAmountMinor
      : toMinorUnits(
          Number(fromMinorUnits(agreementAmountMinor, agreementCurrency)) *
            Number(rate),
          payerCurrency,
        );

  return {
    agreementCurrency,
    agreementAmountMinor,
    agreementAmountFormatted: fromMinorUnits(agreementAmountMinor, agreementCurrency),
    payerCurrency,
    payerAmountMinor: payerMinor,
    payerAmountFormatted: fromMinorUnits(payerMinor, payerCurrency),
    appliedRate: agreementCurrency === payerCurrency ? 1 : Number(rate),
    spreadBps,
    rateSource,
    isIndicative,
    label: isIndicative ? "Indicative rate" : "Executed partner rate",
    fxRiskBearer,
    timestampUtc: new Date().toISOString(),
  };
}


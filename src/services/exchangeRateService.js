const API_KEY = process.env.EXCHANGE_RATE_API_KEY;

let cachedRates = null;
let lastFetched = 0;

const CACHE_TIME = 30 * 60 * 1000; // 30 minutes
const SUPPORTED_RATE_CURRENCIES = ["USD", "NGN", "GBP", "EUR", "CAD"];

export const getUsdRates = async () => {
  const now = Date.now();

  if (cachedRates && now - lastFetched < CACHE_TIME) {
    return cachedRates;
  }

  try {
    const response = await fetch(
      `https://v6.exchangerate-api.com/v6/${API_KEY}/latest/USD`,
    );

    const data = await response.json();

    if (data.result !== "success" || !data.conversion_rates) {
      throw new Error(data["error-type"] || "Exchange rate lookup failed");
    }

    const filtered = { USD: 1 };
    for (const code of SUPPORTED_RATE_CURRENCIES) {
      if (data.conversion_rates[code]) {
        filtered[code] = Number(data.conversion_rates[code]);
      }
    }

    cachedRates = filtered;
    lastFetched = now;

    return cachedRates;
  } catch (err) {
    console.error("Exchange Rate Error:", err.message);

    if (cachedRates) {
      return cachedRates;
    }

    throw err;
  }
};

export const getUsdToNgnRate = async () => {
  const rates = await getUsdRates();
  return rates.NGN;
};

/**
 * Converts an amount in any supported corridor currency (NGN, GBP, EUR, CAD, USD)
 * into USD for USD-denominated wallet debits (CUR-001, CUR-005).
 */
export const convertToUsd = async (amount, fromCurrency = "USD") => {
  const code = String(fromCurrency || "USD").toUpperCase();
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error(`Invalid amount for FX conversion: ${amount}`);
  }
  if (code === "USD") {
    return { usdAmount: Number(numericAmount.toFixed(2)), rateUsed: 1, fromCurrency: "USD" };
  }
  const rates = await getUsdRates();
  const ratePerUsd = rates[code];
  if (!ratePerUsd || ratePerUsd <= 0) {
    throw new Error(`Exchange rate unavailable for currency: ${code}`);
  }
  const usdAmount = Number((numericAmount / ratePerUsd).toFixed(2));
  return { usdAmount, rateUsed: ratePerUsd, fromCurrency: code };
};

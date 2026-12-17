import express from "express";
import { getUsdRates } from "../services/exchangeRateService.js";

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const rates = await getUsdRates();

    res.json({
      success: true,
      usdToNgn: rates.NGN,
      rates,
      lastUpdated: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err);

    res.status(500).json({
      success: false,
      message: "Unable to fetch exchange rate.",
    });
  }
});

export default router;

import crypto from "crypto";
import * as paystack from "../paystackService.js";

/**
 * Payment Provider Abstraction Layer (PRD Section 13.1, 13.7).
 * Allows plugging in multiple licensed custody/payment partners per corridor.
 *
 * Required interface:
 *   createPaymentSession, getPayment, refund, createPayout,
 *   getPayout, verifyWebhook, getBalances, listSettlements
 */

export class PaymentProviderBase {
  constructor(name) {
    this.name = name;
  }
  async createPaymentSession() { throw new Error(`${this.name}: createPaymentSession not implemented`); }
  async getPayment() { throw new Error(`${this.name}: getPayment not implemented`); }
  async refund() { throw new Error(`${this.name}: refund not implemented`); }
  async createPayout() { throw new Error(`${this.name}: createPayout not implemented`); }
  async getPayout() { throw new Error(`${this.name}: getPayout not implemented`); }
  verifyWebhook() { throw new Error(`${this.name}: verifyWebhook not implemented`); }
  async getBalances() { throw new Error(`${this.name}: getBalances not implemented`); }
  async listSettlements() { throw new Error(`${this.name}: listSettlements not implemented`); }
}

export class PaystackProvider extends PaymentProviderBase {
  constructor() {
    super("paystack");
  }

  async createPaymentSession({ email, amountMinor, currency = "NGN", reference, callbackUrl, metadata }) {
    if (typeof paystack.initializePayment === "function") {
      return paystack.initializePayment({
        email,
        amount: amountMinor,
        currency,
        reference,
        callback_url: callbackUrl,
        metadata,
      });
    }
    throw new Error("paystackService.initializePayment unavailable");
  }

  async getPayment(reference) {
    if (typeof paystack.verifyTransaction === "function") {
      return paystack.verifyTransaction(reference);
    }
    if (typeof paystack.verifyPayment === "function") {
      return paystack.verifyPayment(reference);
    }
    throw new Error("paystackService verify method unavailable");
  }

  verifyWebhook({ rawBody, signature, secret = process.env.PAYSTACK_WEBHOOK_SECRET || process.env.PAYSTACK_SECRET_KEY }) {
    if (!rawBody || !signature || !secret) return false;
    const expected = crypto
      .createHmac("sha512", secret)
      .update(rawBody)
      .digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(String(signature), "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
}

const providerRegistry = new Map([["paystack", new PaystackProvider()]]);

export function registerPaymentProvider(name, instance) {
  providerRegistry.set(String(name).toLowerCase(), instance);
}

export function getPaymentProvider(name = "paystack") {
  const provider = providerRegistry.get(String(name).toLowerCase());
  if (!provider) {
    throw new Error(`Payment provider "${name}" is not registered.`);
  }
  return provider;
}


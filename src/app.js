import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import authRoutes from "./routes/auth.js";
import usersRoutes from "./routes/users.js";
import transactionsRoutes from "./routes/transactions.js";
import walletRoutes from "./routes/wallet.js";
import adminRoutes from "./routes/admin.js";
import errorHandler from "./middleware/errorHandler.js";

import exchangeRateRoutes from "./routes/exchangeRate.js";
import notificationsRoutes from "./routes/notifications.js";
import subscriptionsRoutes from "./routes/subscriptions.js";
import aiRoutes from "./routes/ai.js";
import auditJobsRoutes from "./routes/auditJobs.js";
import paymentsRoutes from "./routes/payments.js";
import bankAccountsRoutes from "./routes/bankAccounts.js";
import withdrawalsRoutes from "./routes/withdrawals.js";
import v1EscrowsRoutes from "./routes/v1/escrows.js";
import apiKeysRoutes from "./routes/apiKeys.js";
import phase1Routes from "./routes/phase1.js";
import phase2Routes from "./routes/phase2.js";
import phase3Routes from "./routes/phase3.js";
import phase4Routes from "./routes/phase4.js";
import contactRoutes from "./routes/contact.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const isDev = process.env.NODE_ENV !== "production";

const devOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
];

const prodFrontendUrl = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.replace(/\/$/, "")
  : null;

if (!prodFrontendUrl) {
  console.warn("[CORS Warning]: FRONTEND_URL environment variable is not set.");
}

// Always include FRONTEND_URL if set, plus localhost origins in dev
const allowedOrigins = [
  ...(isDev ? devOrigins : []),
  ...(prodFrontendUrl ? [prodFrontendUrl] : []),
];

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        (isDev &&
          (origin.startsWith("http://localhost:") ||
            origin.startsWith("http://127.0.0.1:")))
      ) {
        return callback(null, true);
      }
      callback(
        new Error(`CORS policy error: Origin ${origin} is not allowed.`),
      );
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "x-paystack-signature", "x-mfa-code"],
    credentials: true,
  }),
);

// Security Hardening Headers (PRD §24.1 — CSP, HSTS, clickjacking, MIME sniffing)
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
  res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'");
  next();
});

// Capture raw body for HMAC signature verification (e.g. Paystack webhooks)
app.use(
  express.json({
    limit: "50mb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
import filesRoutes from "./routes/files.js";

app.use(express.urlencoded({ extended: true, limit: "50mb" }));
app.use("/uploads", filesRoutes);
app.use("/api/files", filesRoutes);

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/transactions", transactionsRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/payments", paymentsRoutes);
app.use("/api/bank-accounts", bankAccountsRoutes);
app.use("/api/withdrawals", withdrawalsRoutes);

// B2B Developer Platform & v1 Escrow API
app.use("/api/developer/keys", apiKeysRoutes);
app.use("/api/v1/escrows", v1EscrowsRoutes);
app.use("/api/contact", contactRoutes);

// Phase 1–4 Platform Core (mount more specific versioned prefixes first)
app.use("/api/platform/v4", phase4Routes);
app.use("/api/platform/v3", phase3Routes);
app.use("/api/platform/v2", phase2Routes);
app.use("/api/platform", phase1Routes);

// Root check
app.get("/", (req, res) => {
  res.json({
    message: "Escrow API is running.",
    version: "2026-08-23-paystack-integration",
    nodeEnv: process.env.NODE_ENV,
    frontendUrl: process.env.FRONTEND_URL,
  });
});

// Exchange rate
app.use("/api/exchange-rate", exchangeRateRoutes);

// Notifications
app.use("/api/notifications", notificationsRoutes);

// Subscriptions & AI
app.use("/api/subscriptions", subscriptionsRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/audit-jobs", auditJobsRoutes);

// Error handling
app.use(errorHandler);

export default app;


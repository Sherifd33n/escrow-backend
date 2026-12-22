import express from "express";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import db from "../config/db.js";
import {
  hashPassword,
  verifyPassword,
  needsPasswordUpgrade,
} from "../services/security/passwordService.js";
import {
  issueRefreshToken,
  rotateRefreshToken,
} from "../services/security/refreshTokenService.js";
import authMiddleware from "../middleware/auth.js";
import { sendOTPEmail, sendPasswordResetLink } from "../utils/mailer.js";
import { notify } from "../services/notificationService.js";
import { NOTIFICATION_TYPE } from "../constants/notificationTypes.js";
import { getRequestLocation } from "../utils/location.js";
import { authLimiter, otpLimiter } from "../middleware/rateLimiter.js";

const router = express.Router();

function parseUserAgent(ua) {
  if (!ua) return "Unknown Device";
  if (
    ua.includes("Mobile") ||
    ua.includes("Mobi") ||
    ua.includes("Android") ||
    ua.includes("iPhone")
  ) {
    if (ua.includes("iPhone")) return "iPhone";
    if (ua.includes("Android")) return "Android Phone";
    return "Mobile Device";
  }
  if (ua.includes("Macintosh") || ua.includes("Mac OS X")) return "MacBook";
  if (ua.includes("Windows")) return "Windows PC";
  if (ua.includes("Linux")) return "Linux PC";
  return "Desktop PC";
}

// Helper to generate 6-digit OTP using cryptographically secure random integers
function generateOTP() {
  return crypto.randomInt(100000, 999999).toString();
}

// 1. Signup Route
router.post("/signup", authLimiter, async (req, res, next) => {
  const { name, password, role } = req.body;
  const email = req.body.email?.trim().toLowerCase();

  if (!name || !email || !password || !role) {
    return res.status(400).json({
      error:
        "Please provide all required fields (name, email, password, role).",
    });
  }

  // Only allow these roles during registration
  const allowedRoles = ["client", "provider"];

  if (!allowedRoles.includes(role)) {
    return res.status(400).json({
      error: "Invalid role.",
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      error: "Password must be at least 8 characters long.",
    });
  }

  try {
    // Check if user already exists
    const existing = await db.query("SELECT id FROM users WHERE email = ?", [
      email,
    ]);
    if (existing.length > 0) {
      return res
        .status(400)
        .json({ error: "An account with this email already exists." });
    }

    // Hash password (Argon2id)
    const passwordHash = await hashPassword(password);

    // Start transaction for user creation & wallet creation
    const conn = await db.getPool().getConnection();
    try {
      await conn.beginTransaction();

      // Create user
      const [userResult] = await conn.query(
        "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)",
        [name, email, passwordHash, role],
      );

      if (!userResult.insertId) {
        throw new Error("Failed to create user.");
      }
      const userId = userResult.insertId;

      // Create wallet for the new user
      await conn.query(
        "INSERT INTO wallets (user_id, balance) VALUES (?, 0.00)",
        [userId],
      );

      // No subscription is created at registration — users must complete a verified
      // payment to activate a paid plan. getUserEntitlements() handles subStatus='none'.

      // Generate OTP
      const otpCode = generateOTP();
      const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES || "10");
      const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

      await conn.query(
        "UPDATE otp_codes SET used = 1 WHERE user_id = ? AND type = 'signup'",
        [userId],
      );

      // Save the new OTP
      await conn.query(
        "INSERT INTO otp_codes (user_id, code, type, expires_at) VALUES (?, ?, ?, ?)",
        [userId, otpCode, "signup", expiresAt],
      );

      await conn.commit();

      // Send verification email
      try {
        await sendOTPEmail(email, otpCode, "signup");
      } catch (err) {
        console.error("Failed to send signup OTP:", err);
      }

      // Send OTP Sent notification (email already sent via sendOTPEmail above)
      notify({
        userId,
        type: NOTIFICATION_TYPE.OTP_SENT,
        data: {
          code: otpCode,
          expiry: expiryMinutes,
        },
        email: false,
        sms: true,
        push: true,
      }).catch((err) =>
        console.error("Failed to trigger OTP Sent notification:", err),
      );

      // Return details needed by frontend to verify OTP
      res.status(201).json({
        message: "Registration successful. OTP sent.",
        user: { id: userId, name, email, role, is_verified: 0 },
      });
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  } catch (error) {
    next(error);
  }
});

// 2. Login Route
router.post("/login", authLimiter, async (req, res, next) => {
  const { password } = req.body;
  const email = req.body.email?.trim().toLowerCase();

  if (!email || !password) {
    return res
      .status(400)
      .json({ error: "Please provide email and password." });
  }

  try {
    // Find user
    const users = await db.query(
      "SELECT id, name, email, role, password_hash, is_verified, is_active, deleted_at, kyc_tier, two_factor_enabled, notif_email, notif_sms, notif_push, public_profile, marketing_comms, phone, phone_verified, portfolio_url, portfolio_verified, portfolio_verified_at, portfolio_status, portfolio_rejection_reason FROM users WHERE email = ?",
      [email],
    );
    if (users.length === 0) {
      return res.status(401).json({ error: "Invalid credentials." });
    }

    const user = users[0];

    if (user.is_active === 0 || user.deleted_at !== null) {
      return res.status(403).json({
        error: "Your account has been deactivated or suspended.",
      });
    }

    // Check password (Argon2id + legacy bcrypt compatibility)
    const isMatch = await verifyPassword(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid credentials." });
    }

    // Transparently upgrade legacy bcrypt hash to Argon2id on successful login
    if (needsPasswordUpgrade(user.password_hash)) {
      hashPassword(password)
        .then((upgradedHash) =>
          db.query("UPDATE users SET password_hash = ? WHERE id = ?", [
            upgradedHash,
            user.id,
          ]),
        )
        .catch((err) => console.error("[Auth] Argon2id upgrade skipped:", err.message));
    }

    // Check verification status
    if (!user.is_verified) {
      // Send a new OTP on login if not verified
      const otpCode = generateOTP();
      const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES || "10");
      const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

      await db.query(
        "UPDATE otp_codes SET used = 1 WHERE user_id = ? AND type = 'signup'",
        [user.id],
      );

      await db.query(
        "INSERT INTO otp_codes (user_id, code, type, expires_at) VALUES (?, ?, ?, ?)",
        [user.id, otpCode, "signup", expiresAt],
      );

      try {
        await sendOTPEmail(user.email, otpCode, "signup");
      } catch (err) {
        console.error("Failed to send login OTP:", err);
      }

      notify({
        userId: user.id,
        type: NOTIFICATION_TYPE.OTP_SENT,
        data: {
          code: otpCode,
          expiry: expiryMinutes,
        },
        email: false,
        sms: true,
        push: true,
      }).catch((err) =>
        console.error("Failed to trigger OTP Sent notification:", err),
      );

      return res.status(403).json({
        error: "Please verify your email address. OTP has been sent.",
        unverified: true,
        user: { id: user.id, email: user.email },
      });
    }

    // 2FA Guard: If two_factor_enabled is active, require second factor before issuing token
    if (user.two_factor_enabled === 1 || user.two_factor_enabled === true) {
      const otpCode = generateOTP();
      const expiryMinutes = 5;
      const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

      await db.query(
        "UPDATE otp_codes SET used = 1 WHERE user_id = ? AND type = 'login_2fa'",
        [user.id],
      );

      await db.query(
        "INSERT INTO otp_codes (user_id, code, type, expires_at) VALUES (?, ?, 'login_2fa', ?)",
        [user.id, otpCode, expiresAt],
      );

      try {
        await sendOTPEmail(user.email, otpCode, "login_2fa");
      } catch (err) {
        console.error("Failed to send 2FA OTP email:", err);
      }

      return res.json({
        twoFactorRequired: true,
        user: { id: user.id, email: user.email },
      });
    }

    // Create database session record
    const tokenJti = crypto.randomUUID();
    const ua = req.headers["user-agent"] || "";
    const device = parseUserAgent(ua);
    const ip =
      req.headers["x-forwarded-for"]?.split(",")[0].trim() ||
      req.ip ||
      req.socket.remoteAddress ||
      "127.0.0.1";
    const location = getRequestLocation(req);

    await db.query(
      "INSERT INTO user_sessions (user_id, token_jti, device, ip_address, location) VALUES (?, ?, ?, ?, ?)",
      [user.id, tokenJti, device, ip, location],
    );

    // Send Security Alert notification on login
    notify({
      userId: user.id,
      type: NOTIFICATION_TYPE.SECURITY_ALERT,
      data: {
        device,
        time: new Date().toLocaleString(),
      },
      email: true,
      sms: true,
      push: true,
    }).catch((err) =>
      console.error("Failed to trigger Security Alert notification:", err),
    );

    // Generate JWT token including `jti` claim + rotating refresh token (§24.1)
    const token = jwt.sign(
      { id: user.id, role: user.role, jti: tokenJti },
      process.env.JWT_SECRET,
      {
        expiresIn: process.env.JWT_EXPIRES_IN || "7d",
      },
    );

    let refreshToken = null;
    try {
      const issued = await issueRefreshToken(user.id);
      refreshToken = issued.rawToken;
    } catch (rtErr) {
      console.warn("[Auth] Refresh token issue warning:", rtErr.message);
    }

    res.json({
      token,
      ...(refreshToken ? { refreshToken } : {}),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        is_verified: user.is_verified,
        kyc_tier: user.kyc_tier,
        two_factor_enabled: user.two_factor_enabled,
        notif_email: user.notif_email,
        notif_sms: user.notif_sms,
        notif_push: user.notif_push,
        public_profile: user.public_profile,
        marketing_comms: user.marketing_comms,
        phone: user.phone,
        phone_verified: user.phone_verified,
        portfolio_url: user.portfolio_url || "",
        portfolio_verified: Boolean(user.portfolio_verified),
        portfolio_verified_at: user.portfolio_verified_at,
        portfolio_status: user.portfolio_status || (user.portfolio_verified ? "approved" : "none"),
        portfolio_rejection_reason: user.portfolio_rejection_reason,
      },
    });
  } catch (error) {
    next(error);
  }
});

// 2.1 Verify 2FA Login Code Route
router.post("/verify-2fa", otpLimiter, async (req, res, next) => {
  const { userId, code } = req.body;

  if (!userId || !code) {
    return res
      .status(400)
      .json({ error: "Please provide user ID and verification code." });
  }

  try {
    const otps = await db.query(
      `SELECT *
       FROM otp_codes
       WHERE user_id = ?
         AND code = ?
         AND type = 'login_2fa'
         AND used = 0
         AND expires_at > UTC_TIMESTAMP()
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, code],
    );

    if (otps.length === 0) {
      return res
        .status(400)
        .json({ error: "Invalid or expired 2FA verification code." });
    }

    const otp = otps[0];
    await db.query("UPDATE otp_codes SET used = 1 WHERE id = ?", [otp.id]);

    const users = await db.query("SELECT * FROM users WHERE id = ?", [userId]);
    const user = users[0];

    if (!user || user.is_active === 0 || user.deleted_at !== null) {
      return res.status(403).json({ error: "Account deactivated or not found." });
    }

    // Create database session record after successful 2FA
    const tokenJti = crypto.randomUUID();
    const ua = req.headers["user-agent"] || "";
    const device = parseUserAgent(ua);
    const ip =
      req.headers["x-forwarded-for"]?.split(",")[0].trim() ||
      req.ip ||
      req.socket.remoteAddress ||
      "127.0.0.1";
    const location = getRequestLocation(req);

    await db.query(
      "INSERT INTO user_sessions (user_id, token_jti, device, ip_address, location) VALUES (?, ?, ?, ?, ?)",
      [user.id, tokenJti, device, ip, location],
    );

    notify({
      userId: user.id,
      type: NOTIFICATION_TYPE.SECURITY_ALERT,
      data: {
        device: `${device} (2FA Verified)`,
        time: new Date().toLocaleString(),
      },
      email: true,
      sms: true,
      push: true,
    }).catch((err) =>
      console.error("Failed to trigger Security Alert notification:", err),
    );

    const token = jwt.sign(
      { id: user.id, role: user.role, jti: tokenJti },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" },
    );

    res.json({
      message: "2FA verification successful.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        is_verified: user.is_verified,
        kyc_tier: user.kyc_tier,
        two_factor_enabled: user.two_factor_enabled,
        notif_email: user.notif_email,
        notif_sms: user.notif_sms,
        notif_push: user.notif_push,
        public_profile: user.public_profile,
        marketing_comms: user.marketing_comms,
        phone: user.phone,
        phone_verified: user.phone_verified,
        portfolio_url: user.portfolio_url || "",
        portfolio_verified: Boolean(user.portfolio_verified),
        portfolio_verified_at: user.portfolio_verified_at,
        portfolio_status: user.portfolio_status || (user.portfolio_verified ? "approved" : "none"),
        portfolio_rejection_reason: user.portfolio_rejection_reason,
      },
    });
  } catch (error) {
    next(error);
  }
});

// 3. Verify OTP Route
router.post("/verify-otp", otpLimiter, async (req, res, next) => {
  const { userId, code } = req.body;

  if (!userId || !code) {
    return res
      .status(400)
      .json({ error: "Please provide user ID and verification code." });
  }

  try {    // Find the matching OTP
    const otps = await db.query(
      `SELECT *
     FROM otp_codes
     WHERE user_id = ?
       AND code = ?
       AND used = 0
       AND expires_at > UTC_TIMESTAMP()
     ORDER BY created_at DESC
     LIMIT 1`,
      [userId, code],
    );

    if (otps.length === 0) {
      return res
        .status(400)
        .json({ error: "Invalid or expired verification code." });
    }

    const otp = otps[0];

    // Transaction to update OTP used status and mark user verified
    const conn = await db.getPool().getConnection();
    try {
      await conn.beginTransaction();

      await conn.query("UPDATE otp_codes SET used = 1 WHERE id = ?", [otp.id]);

      if (otp.type === "signup") {
        await conn.query("UPDATE users SET is_verified = 1 WHERE id = ?", [
          userId,
        ]);
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    // Get updated user details
    const users = await db.query("SELECT * FROM users WHERE id = ?", [userId]);
    const user = users[0];

    if (otp.type === "signup" && user) {
      notify({
        userId: user.id,
        type: NOTIFICATION_TYPE.WELCOME,
        data: {
          name: user.name,
        },
        email: true,
        sms: true,
        push: true,
      }).catch((err) =>
        console.error("Failed to trigger Welcome notification:", err),
      );
    }

    if (!user) {
      return res.status(404).json({
        error: "User not found.",
      });
    }

    // Create database session record
    const tokenJti = crypto.randomUUID();
    const ua = req.headers["user-agent"] || "";
    const device = parseUserAgent(ua);
    const ip =
      req.headers["x-forwarded-for"]?.split(",")[0].trim() ||
      req.ip ||
      req.socket.remoteAddress ||
      "127.0.0.1";
    const location = getRequestLocation(req);

    await db.query(
      "INSERT INTO user_sessions (user_id, token_jti, device, ip_address, location) VALUES (?, ?, ?, ?, ?)",
      [user.id, tokenJti, device, ip, location],
    );

    // Send Security Alert notification on OTP login
    notify({
      userId: user.id,
      type: NOTIFICATION_TYPE.SECURITY_ALERT,
      data: {
        device,
        time: new Date().toLocaleString(),
      },
      email: true,
      sms: true,
      push: true,
    }).catch((err) =>
      console.error("Failed to trigger Security Alert notification:", err),
    );

    // Generate JWT token including `jti` claim
    const token = jwt.sign(
      { id: user.id, role: user.role, jti: tokenJti },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" },
    );

    res.json({
      message: "OTP verified successfully.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        is_verified: user.is_verified,
        kyc_tier: user.kyc_tier,
        two_factor_enabled: user.two_factor_enabled,
        notif_email: user.notif_email,
        notif_sms: user.notif_sms,
        notif_push: user.notif_push,
        public_profile: user.public_profile,
        marketing_comms: user.marketing_comms,
        phone: user.phone,
        phone_verified: user.phone_verified,
        portfolio_url: user.portfolio_url || "",
        portfolio_verified: Boolean(user.portfolio_verified),
        portfolio_verified_at: user.portfolio_verified_at,
        portfolio_status: user.portfolio_status || (user.portfolio_verified ? "approved" : "none"),
        portfolio_rejection_reason: user.portfolio_rejection_reason,
      },
    });
  } catch (error) {
    next(error);
  }
});

// 4. Resend OTP Route
router.post("/resend-otp", otpLimiter, async (req, res, next) => {
  const { userId } = req.body;

  if (!userId) {
    return res.status(400).json({ error: "Please provide user ID." });
  }

  try {
    const users = await db.query("SELECT email FROM users WHERE id = ?", [
      userId,
    ]);
    if (users.length === 0) {
      return res.status(404).json({ error: "User not found." });
    }

    const email = users[0].email;
    const otpCode = generateOTP();
    const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES || "10");
    const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

    // Invalidate existing active OTPs
    await db.query(
      "UPDATE otp_codes SET used = 1 WHERE user_id = ? AND type = 'signup'",
      [userId],
    );

    // Create new OTP
    await db.query(
      "INSERT INTO otp_codes (user_id, code, type, expires_at) VALUES (?, ?, ?, ?)",
      [userId, otpCode, "signup", expiresAt],
    );

    // Send email
    try {
      await sendOTPEmail(email, otpCode, "signup");
    } catch (err) {
      console.error("Failed to resend OTP:", err);
    }

    notify({
      userId,
      type: NOTIFICATION_TYPE.OTP_SENT,
      data: {
        code: otpCode,
        expiry: expiryMinutes,
      },
      email: false,
      sms: true,
      push: true,
    }).catch((err) =>
      console.error("Failed to trigger OTP Sent notification:", err),
    );

    res.json({ message: "A new verification code has been sent." });
  } catch (error) {
    next(error);
  }
});

// 5. Forgot Password Route
router.post("/forgot-password", authLimiter, async (req, res, next) => {
  const email = req.body.email?.trim().toLowerCase();

  if (!email) {
    return res.status(400).json({ error: "Please provide email address." });
  }

  try {
    const users = await db.query("SELECT id FROM users WHERE email = ?", [
      email,
    ]);
    if (users.length === 0) {
      // Avoid enumerating users — always return success
      return res.json({
        message: "If the email exists, a reset link has been sent.",
      });
    }

    const userId = users[0].id;

    // Generate a secure random token (64 hex chars)
    const resetToken = crypto.randomBytes(32).toString("hex");
    const expiryMinutes = 30; // links valid for 30 minutes
    const expiresAt = new Date(Date.now() + expiryMinutes * 60 * 1000);

    // Invalidate any existing forgot-password tokens for this user
    await db.query(
      "UPDATE otp_codes SET used = 1 WHERE user_id = ? AND type = 'forgot'",
      [userId],
    );

    // Insert the new token
    await db.query(
      "INSERT INTO otp_codes (user_id, code, type, expires_at) VALUES (?, ?, ?, ?)",
      [userId, resetToken, "forgot", expiresAt],
    );

    // Build the reset link
    const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5174";
    const resetLink = `${frontendUrl}?reset_token=${resetToken}&reset_email=${encodeURIComponent(email)}`;

    // Send the link via email
    try {
      await sendPasswordResetLink(email, resetLink, expiryMinutes);
    } catch (err) {
      console.error("Failed to send password reset email:", err);
    }

    notify({
      userId,
      type: NOTIFICATION_TYPE.PASSWORD_RESET,
      data: {
        link: resetLink,
        expiry: expiryMinutes,
      },
      email: false,
      sms: true,
      push: true,
    }).catch((err) =>
      console.error("Failed to trigger Password Reset notification:", err),
    );

    res.json({ message: "If the email exists, a reset link has been sent." });
  } catch (error) {
    next(error);
  }
});

// 6. Reset Password Route
router.post("/reset-password", authLimiter, async (req, res, next) => {
  const { token, newPassword } = req.body;

  if (!token || !newPassword) {
    return res
      .status(400)
      .json({ error: "Please provide the reset token and a new password." });
  }

  if (newPassword.length < 8) {
    return res.status(400).json({
      error: "Password must be at least 8 characters long.",
    });
  }

  try {
    // Find the valid token
    const otps = await db.query(
      "SELECT * FROM otp_codes WHERE code = ? AND type = 'forgot' AND used = 0 AND expires_at > UTC_TIMESTAMP() ORDER BY created_at DESC LIMIT 1",
      [token],
    );

    if (otps.length === 0) {
      return res.status(400).json({
        error:
          "This reset link is invalid or has expired. Please request a new one.",
      });
    }

    const otp = otps[0];
    const userId = otp.user_id;

    // Hash the new password (Argon2id)
    const passwordHash = await hashPassword(newPassword);

    // Update password and mark token as used
    const conn = await db.getPool().getConnection();
    try {
      await conn.beginTransaction();
      await conn.query("UPDATE users SET password_hash = ? WHERE id = ?", [
        passwordHash,
        userId,
      ]);
      await conn.query("DELETE FROM user_sessions WHERE user_id = ?", [userId]);
      await conn.query(
        "UPDATE otp_codes SET used = 1 WHERE user_id = ? AND type = 'forgot'",
        [userId],
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }

    notify({
      userId,
      type: NOTIFICATION_TYPE.SECURITY_ALERT,
      data: {
        device: "Password Reset Link",
        time: new Date().toLocaleString(),
      },
      email: true,
      sms: true,
      push: true,
    }).catch((err) =>
      console.error("Failed to trigger Security Alert notification:", err),
    );

    res.json({ message: "Password has been reset successfully." });
  } catch (error) {
    next(error);
  }
});

// 7. Get Current User Route (Me)
router.get("/me", authMiddleware, (req, res) => {
  res.json(req.user);
});

// 8. Logout Route (Revokes current session in user_sessions)
router.post("/logout", authMiddleware, async (req, res, next) => {
  try {
    if (req.sessionJti) {
      await db.query(
        "DELETE FROM user_sessions WHERE user_id = ? AND token_jti = ?",
        [req.user.id, req.sessionJti]
      );
    } else {
      await db.query("DELETE FROM user_sessions WHERE user_id = ?", [req.user.id]);
    }
    await db.query("UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?", [req.user.id]).catch(() => {});
    res.json({ message: "Logged out successfully." });
  } catch (error) {
    next(error);
  }
});

// 9. Rotating Refresh Token Route (§24.1 Sessions)
router.post("/refresh", authLimiter, async (req, res, next) => {
  try {
    const rotated = await rotateRefreshToken(req.body?.refreshToken);
    const users = await db.query(
      "SELECT id, role, is_active, deleted_at FROM users WHERE id = ? LIMIT 1",
      [rotated.userId],
    );
    if (!users.length || users[0].is_active === 0 || users[0].deleted_at !== null) {
      return res.status(403).json({ error: "Account is inactive or suspended." });
    }
    const tokenJti = crypto.randomUUID();
    const token = jwt.sign(
      { id: users[0].id, role: users[0].role, jti: tokenJti },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || "7d" },
    );
    res.json({
      token,
      refreshToken: rotated.refreshToken,
      refreshExpiresAt: rotated.expiresAt,
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

export default router;

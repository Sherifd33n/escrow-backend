import express from "express";
import db from "../config/db.js";
import { contactLimiter } from "../middleware/rateLimiter.js";
import { sendContactMessageEmail } from "../utils/mailer.js";

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Remove control characters and trim. Single-line fields also lose line breaks
// (important for anything that may end up in an email header or subject).
function clean(value, { multiline = false } = {}) {
  if (typeof value !== "string") return "";
  let v = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (!multiline) v = v.replace(/[\r\n\t]+/g, " ");
  return v.trim();
}

// POST /api/contact
router.post("/", contactLimiter, async (req, res, next) => {
  try {
    // Honeypot: real users never see or fill this field, bots usually do.
    // Pretend it worked so the bot learns nothing.
    if (req.body.website) {
      return res.status(201).json({ message: "Message sent." });
    }

    const firstName = clean(req.body.first_name);
    const lastName = clean(req.body.last_name);
    const email = clean(req.body.email).toLowerCase();
    const topic = clean(req.body.topic);
    const message = clean(req.body.message, { multiline: true });

    const errors = {};

    if (!firstName) errors.first_name = "First name is required.";
    else if (firstName.length > 100) errors.first_name = "First name is too long.";

    if (!lastName) errors.last_name = "Last name is required.";
    else if (lastName.length > 100) errors.last_name = "Last name is too long.";

    if (!email) errors.email = "Email address is required.";
    else if (email.length > 254 || !EMAIL_RE.test(email))
      errors.email = "Please enter a valid email address.";

    if (!topic) errors.topic = "Please tell us what you need help with.";
    else if (topic.length > 150) errors.topic = "Topic must be 150 characters or fewer.";

    if (!message) errors.message = "Message is required.";
    else if (message.length < 10)
      errors.message = "Please write at least 10 characters.";
    else if (message.length > 5000)
      errors.message = "Message must be 5000 characters or fewer.";

   if (Object.keys(errors).length > 0) {
  return res
    .status(400)
    .json({ error: Object.values(errors)[0], errors });
}

    const ip = req.ip || req.socket.remoteAddress || null;
    const userAgent = (req.headers["user-agent"] || "").slice(0, 255);

    await db.query(
      `INSERT INTO contact_messages
         (first_name, last_name, email, topic, message, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [firstName, lastName, email, topic, message, ip, userAgent],
    );

    try {
      await sendContactMessageEmail({
        firstName,
        lastName,
        email,
        topic,
        message,
      });
    } catch (mailErr) {
      console.error("[Contact] Email forwarding failed (message still saved in DB):", mailErr.message);
    }

    res.status(201).json({
      message: "Thanks! Your message has been sent. We'll get back to you soon.",
    });
  } catch (error) {
    next(error);
  }
});

export default router;

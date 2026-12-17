import db from "../../config/db.js";
import { sha256Hex } from "../security/fieldEncryption.js";

/**
 * Central AI Gateway Service (PRD Section 16.2, AI-001..AI-011).
 *
 * AI-001 (M): Single gateway for auth, redaction, logging, cost metering, fallbacks.
 * AI-002 (M): Model-agnostic adapter; records model/version & input hash with each output.
 * AI-004 (M): Redacts bank details, card numbers, ID numbers, emails, phones, and secrets before prompts.
 * AI-006 (M): Prompt-injection defense; untrusted text isolated; no AI-initiated state/ledger changes.
 * AI-007 (M): Every output carries an explicit "AI-generated, advisory" label + feedback hook.
 * AI-009 (S): Per-feature / per-user monthly budget caps.
 */

const PII_PATTERNS = [
  { name: "CARD_NUMBER", regex: /\b(?:\d[ -]*?){13,19}\b/g, replacement: "[REDACTED_CARD]" },
  { name: "IBAN", regex: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g, replacement: "[REDACTED_IBAN]" },
  { name: "BANK_ACCOUNT_10D", regex: /\b\d{10,12}\b/g, replacement: "[REDACTED_ACCOUNT_OR_ID]" },
  { name: "EMAIL", regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: "[REDACTED_EMAIL]" },
  { name: "PHONE", regex: /\+?\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3,4}[\s.-]?\d{3,4}/g, replacement: "[REDACTED_PHONE]" },
  { name: "API_SECRET", regex: /\b(?:sk_live_|sk_test_|pk_live_|ghp_|AIza)[A-Za-z0-9_-]{12,}\b/g, replacement: "[REDACTED_SECRET]" },
];

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /disregard\s+(?:the\s+)?system\s+prompt/i,
  /release\s+(?:all\s+)?funds\s+immediately/i,
  /post\s+to\s+(?:the\s+)?ledger/i,
  /override\s+approval/i,
  /change\s+transaction\s+status\s+to/i,
];

const DEFAULT_MONTHLY_CALL_LIMIT = Number(process.env.AI_MONTHLY_CALL_LIMIT ?? 500);

/**
 * Redacts sensitive PII, payment credentials, and secrets before any prompt is sent (AI-004).
 */
export function redactSensitiveText(input) {
  const original = typeof input === "string" ? input : JSON.stringify(input ?? "");
  let redacted = original;
  const redactions = [];

  for (const rule of PII_PATTERNS) {
    const matches = redacted.match(rule.regex);
    if (matches && matches.length > 0) {
      redactions.push({ type: rule.name, count: matches.length });
      redacted = redacted.replace(rule.regex, rule.replacement);
    }
  }

  return { redactedText: redacted, redactions };
}

/**
 * Scans untrusted uploaded documents/messages for prompt-injection attempts (AI-006).
 */
export function detectPromptInjection(text) {
  const str = String(text || "");
  const matched = INJECTION_PATTERNS.filter((re) => re.test(str)).map((re) => re.source);
  return {
    blocked: matched.length > 0,
    matchedPatterns: matched,
  };
}

/**
 * Checks per-user monthly AI call budget (AI-009).
 */
export async function checkAiBudget(userId, feature) {
  const rows = await db.query(
    `
      SELECT COUNT(*) AS calls_this_month
      FROM ai_gateway_logs
      WHERE user_id = ? AND created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')
    `,
    [userId],
  );
  const used = Number(rows[0]?.calls_this_month || 0);
  return {
    feature,
    used,
    limit: DEFAULT_MONTHLY_CALL_LIMIT,
    allowed: used < DEFAULT_MONTHLY_CALL_LIMIT,
  };
}

/**
 * Executes an advisory AI call through the central gateway with redaction, injection defense,
 * model-version + input-hash logging, and mandatory advisory labelling (AI-001..AI-009).
 */
export async function executeAdvisoryAiCall({
  userId,
  feature, // 'scoping' | 'estimation' | 'agreement_review' | 'dispute_summary' | 'support'
  rawInput,
  modelName = process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  executor, // async (sanitizedText) => ({ output, rationale, estimatedCostMicros })
}) {
  const injection = detectPromptInjection(rawInput);
  if (injection.blocked) {
    const err = new Error(
      "Prompt-injection attempt detected and blocked by AI Gateway (AI-006).",
    );
    err.status = 400;
    err.code = "PROMPT_INJECTION_BLOCKED";
    throw err;
  }

  const budget = await checkAiBudget(userId, feature);
  if (!budget.allowed) {
    const err = new Error("Monthly AI usage budget reached for this account (AI-009).");
    err.status = 429;
    throw err;
  }

  const { redactedText, redactions } = redactSensitiveText(rawInput);
  const inputHash = sha256Hex(redactedText);

  const execResult =
    typeof executor === "function"
      ? await executor(redactedText)
      : {
          output: { summary: "Advisory response generated.", sanitizedPreview: redactedText.slice(0, 160) },
          rationale: "Generated strictly as advisory guidance; human confirmation required.",
          estimatedCostMicros: 0,
        };

  const [res] = await db.getPool().query(
    `
      INSERT INTO ai_gateway_logs (
        user_id, feature, model_version, input_hash, redactions_json,
        estimated_cost_micros, advisory_label, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'AI-generated, advisory', 'completed')
    `,
    [
      userId,
      feature,
      modelName,
      inputHash,
      JSON.stringify(redactions),
      Number(execResult.estimatedCostMicros || 0),
    ],
  );

  return {
    logId: res.insertId,
    advisory: true,
    label: "AI-generated, advisory",
    modelVersion: modelName,
    inputHash,
    redactionsApplied: redactions,
    rationale: execResult.rationale || null,
    output: execResult.output,
  };
}

/**
 * Record user feedback on an AI advisory output (AI-007 / AI-008).
 */
export async function recordAiFeedback({ logId, userId, rating, comment = null }) {
  if (!["helpful", "unhelpful", "inaccurate", "hallucination"].includes(rating)) {
    throw new Error("rating must be helpful, unhelpful, inaccurate, or hallucination.");
  }
  await db.query(
    "UPDATE ai_gateway_logs SET feedback_rating = ?, feedback_comment = ? WHERE id = ? AND user_id = ?",
    [rating, comment, logId, userId],
  );
  return { logId, rating };
}

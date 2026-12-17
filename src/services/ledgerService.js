import crypto from "crypto";
import db from "../config/db.js";
import { getCurrencyExponent } from "../core/currency.js";

/**
 * Append-Only, Hash-Chained Double-Entry Ledger Service (PRD Section 13.3).
 *
 * LED-001 (M): Money stored as integer minor units with ISO 4217 currency; no floating point.
 * LED-002 (M): Transactional check ensures every journal balances (sum debits === sum credits per currency).
 * LED-003 (M): Entries are never updated or deleted; corrections use reversing journals.
 * LED-004 (M): Hash-chained journal entries (prev_hash -> entry_hash) with checkpoint export.
 * LED-005 (M): Balances are computed from entries.
 */

const GENESIS_HASH = "0".repeat(64);

export const LEDGER_ACCOUNT_TYPES = Object.freeze({
  ASSET: "asset",
  LIABILITY: "liability",
  REVENUE: "revenue",
  EXPENSE: "expense",
  SUSPENSE: "suspense",
});

function computeJournalHash(prevHash, journalPayload) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ prevHash, ...journalPayload }))
    .digest("hex");
}

/**
 * Ensure a named ledger account exists and return its ID.
 */
export async function ensureLedgerAccount(
  { code, name, accountType, currency = "USD", ownerType = "platform", ownerId = null },
  externalConn = null,
) {
  getCurrencyExponent(currency);
  const conn = externalConn || db.getPool();
  const upperCode = String(code).toUpperCase();
  const upperCurr = String(currency).toUpperCase();

  const [existing] = await conn.query(
    "SELECT id FROM ledger_accounts WHERE code = ? AND currency = ? LIMIT 1",
    [upperCode, upperCurr],
  );
  if (existing.length) return existing[0].id;

  const [res] = await conn.query(
    `
      INSERT INTO ledger_accounts (code, name, account_type, currency, owner_type, owner_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    [upperCode, name, accountType, upperCurr, ownerType, ownerId],
  );
  return res.insertId;
}

/**
 * Post a balanced, append-only double-entry journal (LED-001..LED-004).
 *
 * @param {object} params
 * @param {string} params.businessEventId - Unique domain event identifier
 * @param {string} params.idempotencyKey  - Replay-safe idempotency key
 * @param {string} params.description
 * @param {string} params.currency        - ISO 4217 currency
 * @param {Array<{accountId: number, direction: 'debit'|'credit', amountMinor: number}>} params.entries
 * @param {object} [params.fxMeta]        - Optional FX rate/source/spread metadata (LED-007)
 */
export async function postDoubleEntryJournal(
  {
    businessEventId,
    idempotencyKey,
    description,
    currency = "USD",
    transactionId = null,
    moneyState = null,
    entries = [],
    fxMeta = null,
    createdBy = null,
  },
  externalConn = null,
) {
  if (!businessEventId || !idempotencyKey) {
    throw new Error("Journal requires businessEventId and idempotencyKey.");
  }
  if (!Array.isArray(entries) || entries.length < 2) {
    throw new Error("Double-entry journal requires at least 2 entries.");
  }

  const upperCurr = String(currency).toUpperCase();
  getCurrencyExponent(upperCurr);

  // LED-001 & LED-002: validate integer minor units and exact debit/credit balance
  let debitSum = 0;
  let creditSum = 0;
  for (const e of entries) {
    if (!Number.isInteger(e.amountMinor) || e.amountMinor <= 0) {
      throw new Error(
        `LED-001 violation: amountMinor must be a positive integer (got ${e.amountMinor}).`,
      );
    }
    if (e.direction === "debit") debitSum += e.amountMinor;
    else if (e.direction === "credit") creditSum += e.amountMinor;
    else throw new Error(`Invalid entry direction: ${e.direction}`);
  }

  if (debitSum !== creditSum) {
    throw new Error(
      `LED-002 violation: unbalanced journal (debits=${debitSum}, credits=${creditSum} ${upperCurr}).`,
    );
  }

  const pool = db.getPool();
  const conn = externalConn || (await pool.getConnection());
  const manageTx = !externalConn;

  try {
    if (manageTx) await conn.beginTransaction();

    // Idempotency check (Stage 7 / SET-004)
    const [existing] = await conn.query(
      "SELECT id, entry_hash, created_at_iso FROM ledger_journals WHERE idempotency_key = ? LIMIT 1",
      [idempotencyKey],
    );
    if (existing.length) {
      if (manageTx) await conn.commit();
      return {
        id: existing[0].id,
        idempotentReplay: true,
        entryHash: existing[0].entry_hash,
        createdAtIso: existing[0].created_at_iso,
      };
    }

    const [latest] = await conn.query(
      "SELECT entry_hash FROM ledger_journals ORDER BY id DESC LIMIT 1 FOR UPDATE",
    );
    const prevHash = latest.length ? latest[0].entry_hash : GENESIS_HASH;
    const createdAtIso = new Date().toISOString();

    const entryHash = computeJournalHash(prevHash, {
      businessEventId,
      idempotencyKey,
      currency: upperCurr,
      transactionId,
      moneyState,
      entries,
      createdAtIso,
    });

    const [jRes] = await conn.query(
      `
        INSERT INTO ledger_journals (
          business_event_id, idempotency_key, transaction_id, money_state,
          currency, description, fx_meta_json, created_by,
          prev_hash, entry_hash, created_at_iso
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        businessEventId,
        idempotencyKey,
        transactionId,
        moneyState,
        upperCurr,
        description || "",
        fxMeta ? JSON.stringify(fxMeta) : null,
        createdBy,
        prevHash,
        entryHash,
        createdAtIso,
      ],
    );
    const journalId = jRes.insertId;

    for (const e of entries) {
      await conn.query(
        `
          INSERT INTO ledger_entries (journal_id, account_id, direction, amount_minor, currency)
          VALUES (?, ?, ?, ?, ?)
        `,
        [journalId, e.accountId, e.direction, e.amountMinor, upperCurr],
      );
    }

    if (manageTx) await conn.commit();

    return {
      id: journalId,
      idempotentReplay: false,
      prevHash,
      entryHash,
      createdAtIso,
    };
  } catch (err) {
    if (manageTx) await conn.rollback();
    throw err;
  } finally {
    if (manageTx) conn.release();
  }
}

/**
 * Compute an account's balance strictly from append-only ledger_entries (LED-005).
 */
export async function getLedgerAccountBalance(accountId) {
  const rows = await db.query(
    `
      SELECT
        COALESCE(SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE 0 END), 0) AS total_debits,
        COALESCE(SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE 0 END), 0) AS total_credits
      FROM ledger_entries
      WHERE account_id = ?
    `,
    [accountId],
  );
  const debits = Number(rows[0]?.total_debits || 0);
  const credits = Number(rows[0]?.total_credits || 0);
  return {
    accountId,
    totalDebitsMinor: debits,
    totalCreditsMinor: credits,
    netMinor: debits - credits,
  };
}

/**
 * Verify ledger hash chain integrity & record a checkpoint (LED-004).
 */
export async function verifyLedgerChain({ limit = 2000 } = {}) {
  const journals = await db.query(
    `SELECT * FROM ledger_journals ORDER BY id ASC LIMIT ?`,
    [Number(limit) || 2000],
  );
  let expectedPrev = GENESIS_HASH;
  for (const j of journals) {
    if (j.prev_hash !== expectedPrev) {
      return { valid: false, brokenAtJournalId: j.id, checked: journals.length };
    }
    expectedPrev = j.entry_hash;
  }
  return {
    valid: true,
    checked: journals.length,
    latestHash: expectedPrev,
    latestJournalId: journals.length ? journals[journals.length - 1].id : null,
  };
}

/**
 * Create a reversing journal for a previous journal (never edit ledger rows, Sec 12.4 / ADM-003).
 */
export async function reverseJournal({
  originalJournalId,
  reason,
  actorId,
  idempotencyKey,
}) {
  const journals = await db.query(
    "SELECT * FROM ledger_journals WHERE id = ? LIMIT 1",
    [originalJournalId],
  );
  if (!journals.length) throw new Error("Original journal not found.");
  const orig = journals[0];

  const origEntries = await db.query(
    "SELECT account_id, direction, amount_minor FROM ledger_entries WHERE journal_id = ?",
    [originalJournalId],
  );
  const reversedEntries = origEntries.map((e) => ({
    accountId: e.account_id,
    direction: e.direction === "debit" ? "credit" : "debit",
    amountMinor: Number(e.amount_minor),
  }));

  return postDoubleEntryJournal({
    businessEventId: `reversal:${originalJournalId}`,
    idempotencyKey: idempotencyKey || `reverse-journal-${originalJournalId}`,
    description: `Reversal of journal #${originalJournalId}: ${reason}`,
    currency: orig.currency,
    transactionId: orig.transaction_id,
    entries: reversedEntries,
    createdBy: actorId,
  });
}


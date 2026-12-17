/**
 * Mandatory Money State Vocabulary (PRD Section 13.2, FIN-001, FIN-002).
 *
 * FIN-001 (M): UI and API must show these states exactly; the words "secured",
 *   "protected" or "safeguarded" appear only after the Safeguarded ledger event.
 * FIN-002 (M): No status label may be derived solely from a redirect, a client-side
 *   callback, or a webhook not yet confirmed via the partner API.
 */

export const MONEY_STATES = Object.freeze({
  PROMISED: "Promised",
  INITIATED: "Initiated",
  RECEIVED: "Received",
  SAFEGUARDED: "Safeguarded",
  ALLOCATED: "Allocated",
  ELIGIBLE_FOR_RELEASE: "Eligible for release",
  RELEASED: "Released",
  PAID_OUT: "Paid out",
  REFUNDED: "Refunded",
});

export const MONEY_STATE_META = Object.freeze({
  [MONEY_STATES.PROMISED]: {
    code: "promised",
    label: "Promised",
    canShowSafeguardedClaim: false,
    ledgerSignal: "Off-ledger commitment record",
  },
  [MONEY_STATES.INITIATED]: {
    code: "initiated",
    label: "Initiated",
    canShowSafeguardedClaim: false,
    ledgerSignal: "Pending payment record; no balance effect",
  },
  [MONEY_STATES.RECEIVED]: {
    code: "received",
    label: "Received",
    canShowSafeguardedClaim: false,
    ledgerSignal: "Cash received posting",
  },
  [MONEY_STATES.SAFEGUARDED]: {
    code: "safeguarded",
    label: "Safeguarded",
    canShowSafeguardedClaim: true,
    ledgerSignal: "Client-funds liability recognised",
  },
  [MONEY_STATES.ALLOCATED]: {
    code: "allocated",
    label: "Allocated",
    canShowSafeguardedClaim: true,
    ledgerSignal: "Sub-ledger allocation",
  },
  [MONEY_STATES.ELIGIBLE_FOR_RELEASE]: {
    code: "eligible_for_release",
    label: "Eligible for release",
    canShowSafeguardedClaim: true,
    ledgerSignal: "Payable-to-provider recognised",
  },
  [MONEY_STATES.RELEASED]: {
    code: "released",
    label: "Released",
    canShowSafeguardedClaim: false,
    ledgerSignal: "Payout in transit",
  },
  [MONEY_STATES.PAID_OUT]: {
    code: "paid_out",
    label: "Paid out",
    canShowSafeguardedClaim: false,
    ledgerSignal: "Payout settled",
  },
  [MONEY_STATES.REFUNDED]: {
    code: "refunded",
    label: "Refunded",
    canShowSafeguardedClaim: false,
    ledgerSignal: "Refund settled",
  },
});

/**
 * Returns true only if the money state has reached Safeguarded (FIN-001).
 */
export function isMoneySafeguarded(moneyState) {
  return Boolean(MONEY_STATE_META[moneyState]?.canShowSafeguardedClaim);
}


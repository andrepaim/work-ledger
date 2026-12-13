import { currentLinkTo } from "./evidence.ts";
import { activeAllocations, type Ledger, netAmount } from "./ledger.ts";
import { centavos, sum } from "./money.ts";
import type { MoneyRow } from "./money-moved.ts";
import { paymentJob } from "./totals.ts";

/**
 * The part of each movement paid for this work. A reimbursement is money moved but earns nothing, so take it
 * out of the net payment. Keep the amount that actually moved beside the part that counts.
 */
export function forWork(ledger: Ledger, job: string, rows: readonly MoneyRow[]) {
  const refunds = new Set(
    ledger.obligations.filter((each) => each.purpose.kind === "reimbursement").map((each) => each.id),
  );
  const passThrough = activeAllocations(ledger).filter((each) => refunds.has(each.obligation));
  return rows.flatMap((row) => {
    const linked = currentLinkTo(ledger, row.movement)?.payment;
    const payment = ledger.payments.find((each) => each.id === linked);
    if (payment === undefined || paymentJob(ledger, payment) !== job) return [];
    const repaid = sum(passThrough.filter((each) => each.payment === payment.id).map((each) => each.amount));
    const amount = centavos(netAmount(ledger, payment) - repaid);
    return amount === 0 ? [] : [{ ...row, bankAmount: row.movement.amount, movement: { ...row.movement, amount } }];
  });
}

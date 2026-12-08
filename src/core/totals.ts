import {
  activeAllocations,
  available,
  type Ledger,
  netAmount,
  openBalance,
  type Payment,
  type Purpose,
} from "./ledger.ts";
import { type Centavos, sum } from "./money.ts";

/**
 * Payments in one direction, split by what they were allocated to. Contract price, service, reimbursement and "to
 * identify" add up to the total, which is net of refunds. A reimbursement is money passing through, not money earned.
 */
export type Flow = {
  readonly total: Centavos;
  readonly contract: Centavos;
  readonly service: Centavos;
  readonly reimbursement: Centavos;
  /** The part of the payments not allocated to any obligation. */
  readonly toIdentify: Centavos;
  /** The part of the total known only from someone's statement, with no bank movement behind it. */
  readonly declared: Centavos;
};

/** One job as one business sees it. What was paid is shown beside what was received and is not netted against it. */
export type JobTotals = {
  readonly received: Flow;
  readonly paid: Flow;
  /** What the business paid up front for the job and has not yet been reimbursed. */
  readonly advancesToRecover: Centavos;
};

/** The totals of the payments confirmed to the job. A payment whose job is not confirmed is in no job's totals. */
export function jobTotals(ledger: Ledger, business: string, job: string): JobTotals {
  const payments = ledger.payments.filter((payment) => payment.job === job);
  const advances = ledger.obligations.filter(
    (obligation) =>
      obligation.job === job && obligation.creditor === business && obligation.purpose.kind === "reimbursement",
  );
  return {
    received: flow(
      ledger,
      payments.filter((payment) => payment.receiver === business),
    ),
    paid: flow(
      ledger,
      payments.filter((payment) => payment.payer === business),
    ),
    advancesToRecover: sum(advances.map((obligation) => openBalance(ledger, obligation))),
  };
}

function flow(ledger: Ledger, payments: readonly Payment[]): Flow {
  const ids = new Set(payments.map((payment) => payment.id));
  const allocatedTo = (kind: Purpose["kind"]): Centavos => {
    const ofKind = new Set(ledger.obligations.filter((each) => each.purpose.kind === kind).map((each) => each.id));
    const allocations = activeAllocations(ledger).filter(
      (each) => ids.has(each.payment) && ofKind.has(each.obligation),
    );
    return sum(allocations.map((each) => each.amount));
  };
  return {
    total: sum(payments.map((payment) => netAmount(ledger, payment))),
    contract: allocatedTo("contract"),
    service: allocatedTo("service"),
    reimbursement: allocatedTo("reimbursement"),
    toIdentify: sum(payments.map((payment) => available(ledger, payment))),
    declared: sum(
      payments.filter((payment) => payment.origin === "statement").map((payment) => netAmount(ledger, payment)),
    ),
  };
}

/** The jobs the ledger knows, each once, in the order it first appears among the payments and then the obligations. */
export function jobs(ledger: Ledger): readonly string[] {
  const named = [...ledger.payments, ...ledger.obligations].flatMap((entry) => entry.job ?? []);
  return [...new Set(named)];
}

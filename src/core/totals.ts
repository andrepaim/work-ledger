import {
  activeAllocations,
  available,
  type Item,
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

/**
 * The job `payment` counts for: the job it was confirmed to belong to, when it has one; otherwise the job of the first
 * item of `ledger`, in the order kept, that has one of the payment's documents in its evidence; otherwise none. So a
 * payment said from a document's page counts for the job of the document's item whether the item was confirmed before
 * or after, and for none once that item is taken out. The ledger's own rules, `allocate` and `assignJob`, read only the
 * job confirmed.
 */
export function paymentJob(ledger: Ledger, payment: Payment): string | undefined {
  return (
    payment.job ?? ledger.items.find(({ evidence }) => payment.documents.some((hash) => evidence.includes(hash)))?.job
  );
}

/** The totals of the payments that count for the job (`paymentJob`). A payment that counts for none is in no totals. */
export function jobTotals(ledger: Ledger, business: string, job: string): JobTotals {
  const payments = ledger.payments.filter((payment) => paymentJob(ledger, payment) === job);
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

/**
 * Whether anything is recorded for `job` as `side` sees it: a payment that counts for the job (`paymentJob`) of which
 * `side` is the payer or the receiver, or an obligation of the job of which it is the debtor or the creditor. Until
 * something is, the job's totals as `side` sees them say nothing, and a page shows none of them rather than zeros.
 */
export function recordedFor(ledger: Ledger, side: string, job: string): boolean {
  return (
    ledger.payments.some(
      (each) => paymentJob(ledger, each) === job && (each.payer === side || each.receiver === side),
    ) || ledger.obligations.some((each) => each.job === job && (each.debtor === side || each.creditor === side))
  );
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

/**
 * The jobs the ledger knows, each once, in the order it first appears among the jobs the payments count for
 * (`paymentJob`), then the obligations', then the items'.
 */
export function jobs(ledger: Ledger): readonly string[] {
  const named = [
    ...ledger.payments.map((payment) => paymentJob(ledger, payment)),
    ...[...ledger.obligations, ...ledger.items].map(({ job }) => job),
  ];
  return [...new Set(named.flatMap((job) => job ?? []))];
}

/** The items recorded for one job, as its page lists them, and what they add up to. */
export type JobItems = { readonly items: readonly Item[]; readonly total: Centavos };

/**
 * The items of the ledger whose job is `job`: the most recent day first and those with no day after them, items of the
 * same day, and those with none, in the order they are kept; and their sum. An item says nothing about who paid for it.
 */
export function jobItems(ledger: Ledger, job: string): JobItems {
  const ofJob = ledger.items.filter((item) => item.job === job);
  // A day is `YYYY-MM-DD`, so the order of its text is the order of the days; no day is the empty text, which comes
  // before every day, and so after them once the order is reversed.
  const dayOf = (item: Item) => item.day ?? "";
  const days = [...new Set(ofJob.map(dayOf))].toSorted().toReversed();
  const items = days.flatMap((day) => ofJob.filter((item) => dayOf(item) === day));
  return { items, total: sum(items.map((item) => item.amount)) };
}

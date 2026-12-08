import {
  type Allocation,
  allocate,
  emptyLedger,
  type Ledger,
  type Obligation,
  type Payment,
  recordObligation,
  recordPayment,
} from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Outcome } from "../../src/core/outcome.ts";

// Builders for test data. Every party, job, amount and item they produce is invented.

export const reais = (value: number) => centavos(Math.round(value * 100));

/** The value of an outcome the test expects to be accepted. */
export function accepted<Value>(outcome: Outcome<Value, unknown>): Value {
  if (!outcome.ok) {
    throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return outcome.value;
}

/** A bank-confirmed payment from the client to the contractor for the kitchen job, unless `fields` says otherwise. */
export function paid(id: string, amount: number, fields: Partial<Payment> = {}): Payment {
  return {
    id,
    payer: "client",
    receiver: "contractor",
    amount: reais(amount),
    job: "kitchen",
    origin: "bank",
    ...fields,
  };
}

/** A contract amount the client owes the contractor for the kitchen job, unless `fields` says otherwise. */
export function owed(id: string, amount: number, fields: Partial<Obligation> = {}): Obligation {
  const purpose: Obligation["purpose"] = { kind: "contract" };
  return { id, debtor: "client", creditor: "contractor", amount: reais(amount), job: "kitchen", purpose, ...fields };
}

/** An allocation named after the payment and the obligation it links, unless `id` says otherwise. */
export function allocation(
  payment: Payment,
  obligation: Obligation,
  amount: number,
  id = `${payment.id}-to-${obligation.id}`,
): Allocation {
  return { id, payment: payment.id, obligation: obligation.id, amount: reais(amount) };
}

export function ledgerOf(
  payments: readonly Payment[],
  obligations: readonly Obligation[],
  allocations: readonly Allocation[] = [],
): Ledger {
  const withPayments = payments.reduce((ledger, payment) => accepted(recordPayment(ledger, payment)), emptyLedger);
  const withObligations = obligations.reduce(
    (ledger, obligation) => accepted(recordObligation(ledger, obligation)),
    withPayments,
  );
  return allocations.reduce((ledger, each) => accepted(allocate(ledger, each)), withObligations);
}

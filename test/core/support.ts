import fc from "fast-check";
import type { ImportRequest, Movement } from "../../src/core/bank.ts";
import {
  type Allocation,
  allocate,
  emptyLedger,
  type Item,
  type Ledger,
  type Obligation,
  type Payment,
  recordItem,
  recordObligation,
  recordPayment,
} from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Outcome } from "../../src/core/outcome.ts";
import { perTest } from "../per-test.ts";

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

/**
 * A purchase of `amount` reais for the kitchen job, described after its identifier, with nothing known of its day, its
 * supplier or the readings behind it, unless `fields` says otherwise.
 */
export function bought(id: string, amount: number, fields: Partial<Item> = {}): Item {
  return {
    id,
    job: "kitchen",
    amount: reais(amount),
    description: `Invented ${id}`,
    day: undefined,
    supplierName: undefined,
    supplierTaxNumber: undefined,
    evidence: [],
    ...fields,
  };
}

/**
 * The receipts of the invented Friday, posted in the kitchen group: R$ 480 of gravel and R$ 320 of sand, bought on the
 * Thursday from an invented depot, which the two reimbursements point at.
 */
export const gravelReceipt = perTest(() =>
  bought("gravel-receipt", 480, {
    description: "Brita 2 m³",
    day: "2026-01-08",
    supplierName: "Depósito Exemplo Ltda",
    supplierTaxNumber: "00000000000000",
  }),
);
export const sandReceipt = perTest(() =>
  bought("sand-receipt", 320, {
    description: "Areia média 2 m³",
    day: "2026-01-08",
    supplierName: "Depósito Exemplo Ltda",
  }),
);

/** A ledger holding the items, then the payments, the obligations and the allocations, each recorded in turn. */
export function ledgerOf(
  payments: readonly Payment[],
  obligations: readonly Obligation[],
  allocations: readonly Allocation[] = [],
  items: readonly Item[] = [],
): Ledger {
  const withItems = items.reduce((ledger, item) => accepted(recordItem(ledger, item)), emptyLedger);
  const withPayments = payments.reduce((ledger, payment) => accepted(recordPayment(ledger, payment)), withItems);
  const withObligations = obligations.reduce(
    (ledger, obligation) => accepted(recordObligation(ledger, obligation)),
    withPayments,
  );
  return allocations.reduce((ledger, each) => accepted(allocate(ledger, each)), withObligations);
}

/** The identifiers Saldo gives the invented Friday's transactions: R$ 800,00 and R$ 5.000,00 received, and a bill paid. */
export const fridayTransactions = {
  transfer: "00000000-0000-4000-8000-000000000103",
  stage: "00000000-0000-4000-8000-000000000104",
  bill: "00000000-0000-4000-8000-000000000105",
} as const;

/**
 * The movements the bank connector makes of the invented Friday's recorded answer, in
 * test/connectors/fixtures/saldo/transactions-friday.json: R$ 800,00 and R$ 5.000,00 received, and a bill paid.
 * test/connectors/saldo.test.ts holds the connector to them.
 */
export const fridayMovements = perTest((): readonly [Movement, Movement, Movement] => [
  {
    source: "saldo",
    transaction: fridayTransactions.transfer,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-09T17:40:01.051Z",
    amount: centavos(800_00),
    direction: "in",
    description: "Pix recebido de Cliente Inventado",
    bankDescription: "PIX RECEBIDO CLIENTE INVENTADO",
    counterparty: "Cliente Inventado",
  },
  {
    source: "saldo",
    transaction: fridayTransactions.stage,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-09T17:52:13.207Z",
    amount: centavos(5_000_00),
    direction: "in",
    description: "Etapa 1 da cozinha",
    bankDescription: "PIX RECEBIDO CLIENTE INVENTADO",
    counterparty: "Cliente Inventado",
  },
  {
    source: "saldo",
    transaction: fridayTransactions.bill,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-09T21:05:30.000Z",
    amount: centavos(89_90),
    direction: "out",
    description: "Pagamento de boleto inventado",
    bankDescription: "PAGAMENTO DE BOLETO INVENTADO",
    counterparty: undefined,
  },
]);

/**
 * A request to import `movements` as read from Saldo for the Friday's week, 5 to 11 January 2026, on every account,
 * asked on the Saturday after a synchronisation, unless `fields` says otherwise.
 */
export function reading(
  id: string,
  movements: readonly Movement[],
  fields: Partial<ImportRequest> = {},
): ImportRequest {
  return {
    id,
    source: "saldo",
    from: "2026-01-05",
    to: "2026-01-11",
    accounts: [],
    at: "2026-01-10T12:00:00.000Z",
    availableUpTo: "2026-01-10T11:58:41.507112+00:00",
    rows: movements.length,
    leftOut: { forecast: 0, pending: 0, otherCurrency: 0 },
    movements,
    ...fields,
  };
}

/** The day `index` days after Monday 5 January 2026, for the first ten days. */
const dayOf = (index: number) => `2026-01-${String(5 + index).padStart(2, "0")}`;

/** Whether a movement falls on the days and accounts a request asks for. */
export function asksFor(request: Pick<ImportRequest, "from" | "to" | "accounts">, movement: Movement): boolean {
  const day = movement.date.slice(0, 10);
  const onAccount = request.accounts.length === 0 || request.accounts.includes(movement.account);
  return request.from <= day && day <= request.to && onAccount;
}

/** A movement among six transactions on two accounts over ten days, each with few possible contents. */
const someMovement: fc.Arbitrary<Movement> = fc
  .record({
    transaction: fc.nat(5).map((n) => `t${n}`),
    account: fc.constantFrom("checking", "savings"),
    day: fc.nat(9).map(dayOf),
    amount: fc.constantFrom(800_00, 5_000_00).map(centavos),
    direction: fc.constantFrom("in" as const, "out" as const),
    description: fc.constantFrom("Pix recebido", "Etapa 1"),
    bankDescription: fc.constantFrom("PIX RECEBIDO", "PIX"),
    counterparty: fc.option(fc.constant("Cliente Inventado"), { nil: undefined }),
  })
  .map(({ day, ...fields }) => ({ source: "saldo" as const, date: `${day}T12:00:00.000Z`, ...fields }));

/**
 * A request to import a consistent reading: a range of days within the ten, some of the two accounts or all, and
 * movements that fall in them with each transaction once. Ranges and accounts of different readings overlap often.
 */
export const someReading: fc.Arbitrary<ImportRequest> = fc
  .record({
    first: fc.nat(9),
    last: fc.nat(9),
    accounts: fc.subarray(["checking", "savings"]),
    movements: fc.array(someMovement, { maxLength: 8 }),
    availableUpTo: fc.option(fc.constant("2026-01-15T09:00:00.000Z"), { nil: undefined }),
  })
  .map(({ first, last, accounts, movements, availableUpTo }) => {
    const scope = { from: dayOf(Math.min(first, last)), to: dayOf(Math.max(first, last)), accounts };
    const read = movements
      .filter((movement) => asksFor(scope, movement))
      .filter((movement, index, all) => all.findIndex((other) => other.transaction === movement.transaction) === index);
    return reading("pending", read, { ...scope, availableUpTo, at: "2026-01-15T12:00:00.000Z" });
  });

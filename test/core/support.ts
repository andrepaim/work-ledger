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
import type { OwnerSaid } from "../../src/core/money-moved.ts";
import type { Outcome } from "../../src/core/outcome.ts";
import { perTest } from "../per-test.ts";

// Builders for test data. Every party, job, amount and item they produce is invented.

export const reais = (value: number) => centavos(Math.round(value * 100));

/**
 * What the owner said of a bank with no own record among the people: that no movement is to or from the business
 * itself, as `ownerSaid` says of any such bank (`accept-own-record-between-accounts`).
 */
export const nothingSaid: OwnerSaid = () => false;

/** The value of an outcome the test expects to be accepted. */
export function accepted<Value>(outcome: Outcome<Value, unknown>): Value {
  if (!outcome.ok) {
    throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return outcome.value;
}

/**
 * A bank-confirmed payment from the client to the contractor for the kitchen job, with no document read to show it,
 * unless `fields` says otherwise.
 */
export function paid(id: string, amount: number, fields: Partial<Payment> = {}): Payment {
  return {
    id,
    payer: "client",
    receiver: "contractor",
    amount: reais(amount),
    job: "kitchen",
    origin: "bank",
    documents: [],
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
    accountKind: "bank",
    rail: "PIX",
    classification: "income",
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
    accountKind: "bank",
    rail: "PIX",
    classification: "income",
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
    accountKind: "bank",
    rail: "BOLETO",
    classification: "expense",
  },
]);

/**
 * The identifiers Saldo gives the invented Saturday morning's transactions, after the Friday: an investment redeemed,
 * the card's bill paid, a transfer to the owner's savings and a purchase on the card.
 */
export const saturdayTransactions = {
  redemption: "00000000-0000-4000-8000-000000000110",
  cardBill: "00000000-0000-4000-8000-000000000111",
  toSavings: "00000000-0000-4000-8000-000000000112",
  fuel: "00000000-0000-4000-8000-000000000113",
} as const;

/**
 * The movements the bank connector makes of the rows of the invented Saturday morning in the same recorded answer:
 * R$ 1.000,00 of an investment redeemed, which Saldo does not classify; R$ 300,00 paid of the card's bill; R$ 500,00
 * moved to the owner's savings in the same bank; and R$ 45,00 of fuel bought on the card, whose rail the bank does not
 * name. None has a counterparty.
 */
export const saturdayMovements = perTest((): readonly [Movement, Movement, Movement, Movement] => [
  {
    source: "saldo",
    transaction: saturdayTransactions.redemption,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-10T08:30:00.000Z",
    amount: centavos(1_000_00),
    direction: "in",
    description: "Resgate de aplicação inventada",
    bankDescription: "RESGATE APLICACAO INVENTADA",
    counterparty: undefined,
    accountKind: "bank",
    rail: "RESGATE_APLIC_FINANCEIRA",
    classification: undefined,
  },
  {
    source: "saldo",
    transaction: saturdayTransactions.cardBill,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-10T08:45:00.000Z",
    amount: centavos(300_00),
    direction: "out",
    description: "Pagamento da fatura do cartão inventado",
    bankDescription: "PAGAMENTO FATURA CARTAO INVENTADO",
    counterparty: undefined,
    accountKind: "bank",
    rail: "PAGAMENTO_FATURA",
    classification: "debt_payment",
  },
  {
    source: "saldo",
    transaction: saturdayTransactions.toSavings,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-10T09:00:00.000Z",
    amount: centavos(500_00),
    direction: "out",
    description: "Transferência para a poupança inventada",
    bankDescription: "TRANSF MESMA TITULARIDADE INVENTADA",
    counterparty: undefined,
    accountKind: "bank",
    rail: "TRANSFERENCIA_MESMA_INSTITUICAO",
    classification: "internal_transfer",
  },
  {
    source: "saldo",
    transaction: saturdayTransactions.fuel,
    account: "00000000-0000-4000-8000-0000000000a2",
    date: "2026-01-10T10:20:00.000Z",
    amount: centavos(45_00),
    direction: "out",
    description: "Posto Inventado",
    bankDescription: "POSTO INVENTADO",
    counterparty: undefined,
    accountKind: "card",
    rail: undefined,
    classification: "expense",
  },
]);

/** The pending purchase in the invented Saldo response, kept apart from the posted movements. */
export const pendingCard = perTest(
  (): Movement => ({
    source: "saldo",
    transaction: "00000000-0000-4000-8000-000000000101",
    account: "00000000-0000-4000-8000-0000000000a2",
    date: "2026-01-06T14:22:10.318Z",
    amount: centavos(152_90),
    direction: "out",
    description: "Loja de Materiais Inventada",
    bankDescription: "LOJA DE MATERIAIS INVENTADA",
    counterparty: undefined,
    accountKind: "card",
    rail: undefined,
    classification: "expense",
  }),
);

/** The posted movements in the recorded answer, in their original order. */
export const weekMovements = perTest((): readonly Movement[] => [...fridayMovements(), ...saturdayMovements()]);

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
    pendingCards: [],
    ...fields,
  };
}

/** `movement` as it was kept before the kind of its account, its rail and its classification were read: with none. */
export function beforeFacts(movement: Movement): Movement {
  return { ...movement, accountKind: undefined, rail: undefined, classification: undefined };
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
    accountKind: fc.constantFrom("bank" as const, "card" as const, undefined),
    rail: fc.constantFrom("PIX", "", undefined),
    classification: fc.constantFrom("income", "internal_transfer", undefined),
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

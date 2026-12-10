import fc from "fast-check";
import { type Bank, emptyBank, type ImportRequest, type Movement, recordImport } from "../../src/core/bank.ts";
import { centavos } from "../../src/core/money.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { accepted, reading, weekMovements } from "../core/support.ts";

// What the money page is built from: the invented Friday's week as the bank brings it, with a few more invented
// movements for the cases it lacks. Every identifier, account, text and amount here is invented.

/** A bank that kept `movements`, read in one import of the Friday's week, 5 to 11 January 2026, unless `fields` say. */
export function bankOf(movements: readonly Movement[], fields: Partial<ImportRequest> = {}): Bank {
  return accepted(recordImport(emptyBank, reading("saturday", movements, fields)));
}

/** Records that hold only `bank`. */
export function recordsWith(bank: Bank): Records {
  return { ...emptyRecords, bank };
}

/** The invented week: the Friday's three movements and the Saturday morning's four. */
export function week(): Bank {
  return bankOf(weekMovements());
}

/** An invented movement on the bank account, received by PIX as income, unless `fields` say otherwise. */
export function invented(transaction: string, fields: Partial<Movement> = {}): Movement {
  return {
    source: "saldo",
    transaction,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-10T12:00:00.000Z",
    amount: centavos(100_00),
    direction: "in",
    description: "Movimento inventado",
    bankDescription: "MOVIMENTO INVENTADO",
    counterparty: undefined,
    accountKind: "bank",
    rail: "PIX",
    classification: "income",
    ...fields,
  };
}

/** The R$ 300,00 of the card's bill as the card's account shows it: money in, said by the rail, not classified. */
export function cardSide(): Movement {
  return invented("00000000-0000-4000-8000-000000000120", {
    account: "00000000-0000-4000-8000-0000000000a2",
    date: "2026-01-10T08:46:00.000Z",
    amount: centavos(300_00),
    description: "Pagamento recebido",
    bankDescription: "PAGAMENTO RECEBIDO",
    accountKind: "card",
    rail: "PAGAMENTO_FATURA",
    classification: undefined,
  });
}

/** R$ 2.000,00 put into an investment, whose rail the bank does not name. */
export function invested(): Movement {
  return invented("00000000-0000-4000-8000-000000000121", {
    date: "2026-01-10T09:10:00.000Z",
    amount: centavos(2_000_00),
    direction: "out",
    description: "Aplicação inventada",
    bankDescription: "Aplicação inventada",
    rail: undefined,
    classification: "investment",
  });
}

/** R$ 150,00 received from a named client at 22:30 of the Friday in São Paulo, 01:30 of the Saturday in UTC. */
export function lateFriday(): Movement {
  return invented("00000000-0000-4000-8000-000000000122", {
    date: "2026-01-10T01:30:00.000Z",
    amount: centavos(150_00),
    description: "Pix recebido à noite",
    bankDescription: "PIX RECEBIDO CLIENTE NOTURNO",
    counterparty: "Cliente Noturno",
  });
}

/** Invented movements in January 2026, each described by its place among them, with any facts. */
export const someMovements = fc
  .array(
    fc.record({
      day: fc.integer({ min: 1, max: 31 }),
      second: fc.integer({ min: 0, max: 86_399 }),
      millisecond: fc.integer({ min: 0, max: 999 }),
      amount: fc.integer({ min: 1, max: 1_000_000_00 }),
      direction: fc.constantFrom("in" as const, "out" as const),
      accountKind: fc.constantFrom("bank" as const, "card" as const, undefined),
      rail: fc.constantFrom("PIX", "PAGAMENTO_FATURA", "RESGATE_APLIC_FINANCEIRA", undefined),
      classification: fc.constantFrom("income", "debt_payment", "internal_transfer", "investment", undefined),
      counterparty: fc.constantFrom("Cliente", "Fornecedor", undefined),
    }),
    { maxLength: 12 },
  )
  .map((list) =>
    list.map(({ day, second, millisecond, amount: value, ...facts }, index) =>
      invented(`t${index}`, {
        ...facts,
        date: new Date(Date.UTC(2026, 0, day, 0, 0, second, millisecond)).toISOString(),
        amount: centavos(value),
        description: `Movimento ${index}`,
      }),
    ),
  );

/** A period the owner may ask for, as the address writes it: a preset, Total, or two days in order around January. */
export const someQuery = fc.oneof(
  fc.constantFrom("?periodo=dia", "?periodo=semana", "?periodo=15dias", "?periodo=mes", "?periodo=total"),
  fc.tuple(fc.integer({ min: -2, max: 33 }), fc.integer({ min: -2, max: 33 })).map(([first, last]) => {
    const dayOf = (offset: number) => new Date(Date.UTC(2026, 0, offset)).toISOString().slice(0, 10);
    return `?de=${dayOf(Math.min(first, last))}&ate=${dayOf(Math.max(first, last))}`;
  }),
);

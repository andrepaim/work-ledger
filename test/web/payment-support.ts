import type { Movement } from "../../src/core/bank.ts";
import { centavos } from "../../src/core/money.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { bankOf, invented } from "./money-support.ts";
import { depotTax, street } from "./registration-support.ts";
import { codeOf, contents } from "./support.ts";

// Paying the invented depot's receipt for the gravel, of R$ 480,00 on 14 January 2026, from its page, on the invented
// street, beside a bank of invented movements near it. Every name, number, id and amount here is invented.

/** A movement of the gravel's R$ 480,00 at noon in São Paulo of `day` of January 2026, out, unless `fields` say. */
export const near = (transaction: string, day: number, fields: Partial<Movement> = {}): Movement =>
  invented(transaction, {
    date: `2026-01-${String(day).padStart(2, "0")}T15:00:00.000Z`,
    amount: centavos(480_00),
    direction: "out",
    description: "Pagamento",
    bankDescription: "PAGAMENTO PIX",
    classification: "expense",
    ...fields,
  });

/**
 * The bank near the receipt: the PIX to the depot the day after it, as the bank names it; one with no name two days
 * after; and money of the same amount that came in from the market on its day, which the receipt names no payer of.
 */
export const nearBank = () => [
  near("pix-depot", 15, { counterparty: "DEPOSITO EXEMPLO" }),
  near("unnamed", 16),
  near("from-market", 14, { direction: "in", counterparty: "Mercado Central", classification: "income" }),
];

/** The street, its bank holding `movements`, all of January imported, unless `fields` say other records. */
export function payable(movements: readonly Movement[] = nearBank(), fields: Partial<Records> = {}): Records {
  return { ...street(), bank: bankOf(movements, { from: "2026-01-01", to: "2026-01-31" }), ...fields };
}

/** The address of the gravel's receipt's page. */
export const receiptAt = `/documentos/${contents.gravel}`;

/** The code a form names the movement `transaction` of Saldo by. */
export const movementOf = (transaction: string) => codeOf(JSON.stringify(["saldo", transaction]));

/** The question that waits to record the depot under its tax number, which touches the receipt's receiver. */
export const depotQuestion: Proposal = {
  id: "who-is-who:depot",
  state: "suggested",
  version: 1,
  changes: [{ kind: "record-person", person: { id: "person:deposito", name: "Depósito", identifiers: [depotTax] } }],
  decisions: [],
};

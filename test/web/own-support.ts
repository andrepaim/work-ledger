import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Identifier, Person } from "../../src/core/people.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { bankOf, invented } from "./money-support.ts";

// The business's owner as the bank writes her: an invented Dona Inventada, who paid herself twice under her short name
// and once under her long one, beside a market the business buys from and a client who pays it. Every name, number,
// amount and id here is invented.

export const short: Identifier = { kind: "name", value: "dona inventada" };
export const long: Identifier = { kind: "name", value: "dona maria inventada" };
export const market: Identifier = { kind: "name", value: "mercado central" };

/** The question of who is who asking whether the owner's two names at the bank are one person. */
export const sameQuestion: Proposal = {
  id: "who-is-who:dona",
  state: "suggested",
  version: 1,
  changes: [
    {
      kind: "record-person",
      person: { id: "person:dona", name: "DONA INVENTADA", identifiers: [short, long] },
    },
  ],
  decisions: [],
};

/** A question of who is who that gives the market's key to a person recorded. */
export const givingQuestion: Proposal = {
  id: "who-is-who:mercado",
  state: "suggested",
  version: 1,
  changes: [{ kind: "add-identifier", person: "person:cliente", identifier: market }],
  decisions: [],
};

export const client: Person = {
  id: "person:cliente",
  name: "Cliente Inventado",
  identifiers: [{ kind: "name", value: "cliente inventado" }],
};

/** The business's own record, named Dona Inventada, holding `identifiers`. */
export const ownRecordOf = (...identifiers: readonly Identifier[]): Person => ({
  id: ownSide,
  name: "Dona Inventada",
  identifiers,
});

/**
 * The bank: two transfers to the owner's short name, one from her long name, a purchase at the market and the client's
 * payment; the client recorded; and `proposals`, by default the question of her two names and the market's.
 */
export function ownedBank(proposals: readonly Proposal[] = [sameQuestion, givingQuestion]): Records {
  return {
    ...emptyRecords,
    bank: bankOf([
      invented("t-1", { counterparty: "DONA INVENTADA", amount: centavos(1_500_00), direction: "out" }),
      invented("t-2", { counterparty: "Dona Inventada", amount: centavos(700_00), direction: "out" }),
      invented("t-3", { counterparty: "DONA MARIA INVENTADA", amount: centavos(2_000_00) }),
      invented("t-4", { counterparty: "MERCADO CENTRAL", amount: centavos(89_90), direction: "out" }),
      invented("t-5", { counterparty: "CLIENTE INVENTADO", amount: centavos(5_000_00) }),
    ]),
    people: [client],
    proposals,
  };
}

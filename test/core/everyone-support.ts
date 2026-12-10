import fc from "fast-check";
import type { Appearance } from "../../src/core/appearances.ts";
import { centavos } from "../../src/core/money.ts";
import { type Identifier, type People, type Person, recordPerson } from "../../src/core/people.ts";
import { kitchen } from "../connectors/wacli-support.ts";
import { hashOf } from "./conversation-support.ts";
import type { Generated } from "./reading-support.ts";
import { accepted } from "./support.ts";

// Invented people and the invented ways they appear in the chat, the bank and the documents, for the tests of everyone
// and of its entries. Every id, name, tax number and amount is invented.

export const contractorChat: Identifier = {
  kind: "chat-sender",
  source: "wacli",
  value: "5500000000001@s.whatsapp.net",
};
export const helperChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000004@s.whatsapp.net" };
export const depotName: Identifier = { kind: "name", value: "deposito exemplo" };
export const depotTax: Identifier = { kind: "tax-number", value: "00000000000191" };
export const clientName: Identifier = { kind: "name", value: "cliente inventado" };
export const worksName: Identifier = { kind: "name", value: "obras inventadas" };
export const builderName: Identifier = { kind: "name", value: "construtora inventada" };
export const builderTax: Identifier = { kind: "tax-number", value: "00000000000272" };

/** Someone in the chat under `sender`, shown with `names`. */
export const inChat = (sender: Identifier, ...names: readonly string[]): Appearance => ({
  in: "chat",
  identifiers: [sender],
  names,
  messages: 1,
  first: "2026-01-09T15:05:10Z",
  last: "2026-01-09T15:05:10Z",
  conversations: [kitchen],
});

/** A counterparty of the bank under the key `key`, written as `names`. */
export const inBank = (key: Identifier, ...names: readonly string[]): Appearance => ({
  in: "bank",
  identifiers: [key],
  names,
  movements: 1,
  cameIn: centavos(0),
  wentOut: centavos(480_00),
  first: "2026-01-09T17:40:01.051Z",
  last: "2026-01-09T17:40:01.051Z",
});

/** A party of the documents under `identifiers`, read as `names`. */
export const inDocuments = (
  identifiers: readonly [Identifier, ...Identifier[]],
  ...names: readonly string[]
): Appearance => ({
  in: "documents",
  identifiers,
  names,
  taxNumber: identifiers[0].kind === "tax-number" ? identifiers[0].value : undefined,
  asReceiver: 1,
  asPayer: 0,
  files: [hashOf(1)],
});

/** The people recorded in turn, each of which must be accepted. */
export const peopleOf = (...persons: readonly Person[]): People =>
  persons.reduce<People>((people, person) => accepted(recordPerson(people, person)), []);

// A small pool of identifiers, so that appearances share them often and people hold some of them.

export const chats: readonly Identifier[] = [contractorChat, helperChat];
export const names: readonly Identifier[] = [depotName, clientName, worksName, builderName];
export const taxes: readonly Identifier[] = [depotTax, builderTax, { kind: "tax-number", value: "00000000011" }];
export const pool: readonly Identifier[] = [...chats, ...names, ...taxes];

export const someNames = (fewest: number) =>
  fc.array(fc.constantFrom("Depósito Exemplo", "Cliente Inventado", "Obras Inventadas"), {
    minLength: fewest,
    maxLength: 2,
  });

/**
 * The appearances of a world in the fixed order of the list, the chat, the bank, the documents, each way of appearing
 * once in its place, as `appearancesOf` gives them; a party of the documents under a tax number carries some keys of
 * names too.
 */
export const someAppearances = fc
  .record({
    chat: fc.uniqueArray(fc.record({ under: fc.constantFrom(...chats), names: someNames(0) }), {
      selector: (each) => each.under.value,
      maxLength: 2,
    }),
    bank: fc.uniqueArray(fc.record({ under: fc.constantFrom(...names), names: someNames(1) }), {
      selector: (each) => each.under.value,
      maxLength: 4,
    }),
    documents: fc.uniqueArray(
      fc.oneof(
        fc.record({ under: fc.constantFrom(...taxes), keys: fc.subarray([...names]), names: someNames(0) }),
        fc.record({ under: fc.constantFrom(...names), keys: fc.constant([]), names: someNames(1) }),
      ),
      { selector: (each) => each.under.value, maxLength: 5 },
    ),
  })
  .map(({ chat, bank, documents }) => [
    ...chat.map(({ under, names: shown }) => inChat(under, ...shown)),
    ...bank.map(({ under, names: shown }) => inBank(under, ...shown)),
    ...documents.map(({ under, keys, names: shown }) => inDocuments([under, ...keys], ...shown)),
  ]);

/**
 * Which of four people holds each identifier of the pool, if any: two in three are nobody's, so that about one world in
 * twelve has appearances of nobody's joined only through another, and one in five an ambiguous appearance.
 */
export const someHolders = fc.array(
  fc.oneof({ arbitrary: fc.constant(undefined), weight: 2 }, { arbitrary: fc.nat(3), weight: 1 }),
  { minLength: pool.length, maxLength: pool.length },
);

/** Four people recorded in turn, each holding the identifiers of the pool `holders` gives them, maybe none. */
export const peopleHolding = (holders: Generated<typeof someHolders>): People =>
  peopleOf(
    ...[3, 1, 0, 2].map((n) => ({
      id: `p${n}`,
      name: `Pessoa ${n}`,
      identifiers: pool.filter((_, at) => holders[at] === n),
    })),
  );

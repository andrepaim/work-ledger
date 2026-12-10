import {
  emptyConversations,
  type Message,
  recordAttachment,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import { recordReading } from "../../src/core/kept-readings.ts";
import { centavos } from "../../src/core/money.ts";
import type { Identifier, Person } from "../../src/core/people.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { chatReading, fetchedFile } from "../core/conversation-support.ts";
import { readFile } from "../core/reading-support.ts";
import { accepted } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { codeOf, contents, gravel, readingOf, sand } from "./support.ts";

// Who can be registered as a person from Pessoas: an invented street of people and shops. Every name, number, id and
// amount here is invented.

const chat = (value: string): Identifier => ({ kind: "chat-sender", source: "wacli", value });

export const strangerChat = "5500000000033@s.whatsapp.net";
export const quietChat = "5500000000044@s.whatsapp.net";

export const fulana: Person = {
  id: "person:fulana",
  name: "Fulana Exemplo",
  identifiers: [{ kind: "name", value: "fulana exemplo" }],
};

/** The question of who is who that waits to record the stranger of the chat. */
export const strangerQuestion: Proposal = {
  id: "who-is-who:stranger",
  state: "suggested",
  version: 1,
  changes: [
    { kind: "record-person", person: { id: "person:vizinho", name: "Vizinho", identifiers: [chat(strangerChat)] } },
  ],
  decisions: [],
};

/** A message of words, the `n`th, from `sender` under `senderName`. */
const said = (n: number, sender: string, senderName: string | undefined): Message => ({
  ...sand,
  message: `3EB0STREET${n}`,
  at: "2026-01-09T11:00:00Z",
  sender,
  senderName,
  text: "Bom dia",
  attachment: undefined,
});

/**
 * The street: Fulana recorded, appearing nowhere; in the chat, the contractor, who sent the gravel's photo, a stranger
 * a question waits to record, and a sender who never showed a name; at the bank, a petrol station twice, a market, and
 * the depot whose receipt for the gravel was read, with its tax number.
 */
export function street(): Records {
  const messages = [gravel, said(1, strangerChat, undefined), said(2, quietChat, undefined)];
  const imported = accepted(recordConversationImport(emptyConversations, chatReading("import-1", messages)));
  const conversations = accepted(recordAttachment(imported, fetchedFile(gravel, contents.gravel)));
  return {
    ...emptyRecords,
    conversations,
    readings: accepted(recordReading([], conversations, readFile(contents.gravel, readingOf()))),
    proposals: [strangerQuestion],
    bank: bankOf([
      invented("t-1", { counterparty: "Auto Posto Avenida", amount: centavos(129_90), direction: "out" }),
      invented("t-2", { counterparty: "AUTO POSTO AVENIDA", amount: centavos(50_00), direction: "out" }),
      invented("t-3", { counterparty: "Mercado Central" }),
      invented("t-4", { counterparty: "DEPOSITO EXEMPLO", amount: centavos(480_00), direction: "out" }),
    ]),
    people: [fulana],
  };
}

/** The depot's tax number, as its receipt was read. */
export const depotTax: Identifier = { kind: "tax-number", value: "00000000000000" };

/** The street with the depot's tax number held by one person and its name by another, so its receipt may be either's. */
export function twoDepots(): Records {
  return {
    ...street(),
    people: [
      fulana,
      { id: "person:matriz", name: "Depósito Matriz", identifiers: [depotTax] },
      { id: "person:filial", name: "Depósito Filial", identifiers: [{ kind: "name", value: "deposito exemplo" }] },
    ],
  };
}

/** The key of the entry of nobody's listed under `identifier`. */
export const keyOfNobody = (identifier: Identifier) => `n:${JSON.stringify(identifier, ["kind", "source", "value"])}`;

/** The keys of the street's entries, and the id each entry of nobody's would be registered under. */
export const streetKeys = {
  fulana: "p:person:fulana",
  contractor: keyOfNobody(chat(String(gravel.sender))),
  stranger: keyOfNobody(chat(strangerChat)),
  quiet: keyOfNobody(chat(quietChat)),
  post: keyOfNobody({ kind: "name", value: "auto posto avenida" }),
  market: keyOfNobody({ kind: "name", value: "mercado central" }),
  depot: keyOfNobody({ kind: "name", value: "deposito exemplo" }),
  ambiguous: `a:${JSON.stringify(depotTax, ["kind", "source", "value"])}`,
} as const;

/** The id of the person the entry of nobody's under `key` is registered as: `person:` and its first identifier. */
export const personIdOf = (key: string) => `person:${key.slice("n:".length)}`;

/** The address of the entry whose key is `key`. */
export const entryAt = (key: string, query = "") => `/pessoas/${codeOf(key)}${query}`;

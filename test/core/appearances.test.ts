import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Appearance, appearancesOf, knownAs } from "../../src/core/appearances.ts";
import { type Bank, emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import {
  type Conversations,
  emptyConversations,
  type Message,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { centavos } from "../../src/core/money.ts";
import { type Identifier, type People, type Person, recordPerson } from "../../src/core/people.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import { fridayMessages, kitchen } from "../connectors/wacli-support.ts";
import { perTest } from "../per-test.ts";
import { chatReading, hashOf, someChatReading, supplier } from "./conversation-support.ts";
import {
  failedFile,
  type Generated,
  printed,
  readFile,
  receipt,
  someDraft,
  unsupportedFile,
} from "./reading-support.ts";
import { accepted, fridayMovements, reading, someReading } from "./support.ts";

// The invented Friday in the kitchen group, the invented week of the bank and invented documents read, and the people
// someone says appear in them. Every id, name, tax number, amount and hash is invented.

const contractorChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000001@s.whatsapp.net" };
const supplierChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000003@s.whatsapp.net" };
const clientName: Identifier = { kind: "name", value: "cliente inventado" };
const depotName: Identifier = { kind: "name", value: "deposito exemplo" };
const depotTax: Identifier = { kind: "tax-number", value: "00000000000000" };
const builderTax: Identifier = { kind: "tax-number", value: "00000000000272" };

const imported = (conversations: Conversations, ...reads: Parameters<typeof recordConversationImport>[1][]) =>
  reads.reduce((each, read) => accepted(recordConversationImport(each, read)), conversations);
const banked = (...reads: Parameters<typeof recordImport>[1][]) =>
  reads.reduce<Bank>((each, read) => accepted(recordImport(each, read)), emptyBank);

const friday = perTest(() => imported(emptyConversations, chatReading("saturday", fridayMessages)));
const week = perTest(() => banked(reading("saturday", fridayMovements())));

/** The message at `index` of the Friday, from the contractor unless `fields` says otherwise. */
const fridayMessage = (index: number, fields: Partial<Message>): Message => ({
  ...(fridayMessages[index] as Message),
  ...fields,
});

/** A movement of the Friday's week, like the stage's transfer unless `fields` says otherwise. */
const moved = (transaction: string, fields: Partial<Movement>): Movement => ({
  ...fridayMovements()[1],
  transaction,
  ...fields,
});

const read = (value: string) => ({ state: "read", value, excerpt: value }) as const;
const absent = { state: "absent" } as const;

/** A party of a document, with its name and tax number read when given, else absent. */
const party = (name?: string, taxNumber?: string) => ({
  name: name === undefined ? absent : read(name),
  taxNumber: taxNumber === undefined ? absent : read(taxNumber),
});

/** The record of the file `n` read as the invented receipt with `receiver` and `payer`. */
const document = (n: number, receiver: Draft["receiver"], payer: Draft["payer"] = party()): ReadingRecord =>
  readFile(hashOf(n), accepted(checkedReading({ ...receipt, receiver, payer } satisfies Draft)));

const people = (...persons: readonly Person[]): People =>
  persons.reduce<People>((each, person) => accepted(recordPerson(each, person)), []);

const nothingElse = { messages: 0, movements: 0, parties: 0 };

describe("accept-appearances: everyone who appears in what is kept, once per way of appearing, in a fixed order", () => {
  it("lists the contractor once in the chat, with the names, messages, instants and conversations, and not the owner", () => {
    expect(appearancesOf(friday(), emptyBank, [])).toEqual({
      appearances: [
        {
          in: "chat",
          identifiers: [contractorChat],
          names: ["Empreiteiro Inventado"],
          messages: 6,
          first: "2026-01-09T15:05:10Z",
          last: "2026-01-09T16:03:10Z",
          conversations: [kitchen],
        },
      ],
      unidentified: nothingElse,
    });
  });

  it("lists nothing when nothing is kept", () => {
    expect(appearancesOf(emptyConversations, emptyBank, [])).toEqual({ appearances: [], unidentified: nothingElse });
  });

  it("leaves out a message no longer in its conversation", () => {
    const monday = imported(friday(), chatReading("monday", fridayMessages.slice(1)));
    const [chat] = appearancesOf(monday, emptyBank, []).appearances;

    expect(chat).toMatchObject({ messages: 5, first: "2026-01-09T15:05:42Z" });
  });

  it("counts apart the messages of a sender with no id, and not the owner's", () => {
    const nobody = fridayMessage(2, { message: "3EB00000000000000020", sender: undefined, senderName: undefined });
    const ownerWithout = fridayMessage(3, { message: "3EB00000000000000021", sender: undefined });
    const nameless = fridayMessage(2, { message: "3EB00000000000000022", sender: undefined, senderName: "Alguém" });
    const kept = imported(
      emptyConversations,
      chatReading("saturday", [...fridayMessages, nobody, ownerWithout, nameless]),
    );
    const { appearances, unidentified } = appearancesOf(kept, emptyBank, []);

    expect(appearances).toHaveLength(1);
    expect(appearances[0]).toMatchObject({ messages: 6 });
    expect(unidentified).toEqual({ ...nothingElse, messages: 2 });
  });

  it("gives the names a sender was shown with, each once, the most recent first, and the conversations in the order of their first message, whatever order they were kept in", () => {
    const evening = { from: "2026-01-09T16:00:00Z" };
    const morning = { to: "2026-01-09T16:00:00Z" };
    const renamed = (message: Message) => (message.fromOwner ? message : { ...message, senderName: "Seu Inventado" });
    const unnamed = (message: Message) =>
      message.message === "3EB00000000000000007" ? { ...message, senderName: undefined } : message;
    const early = fridayMessage(0, {
      message: "3EB00000000000000030",
      conversation: supplier,
      at: "2026-01-09T14:00:00Z",
    });
    const kept = imported(
      emptyConversations,
      chatReading("evening", fridayMessages.filter((each) => each.at >= evening.from).map(renamed), evening),
      chatReading("morning", fridayMessages.filter((each) => each.at < morning.to).map(unnamed), morning),
      chatReading("supplier", [early], { conversation: supplier }),
    );

    expect(kept.observations[1]?.message.senderName).toBe("Seu Inventado");
    expect(appearancesOf(kept, emptyBank, []).appearances).toEqual([
      {
        in: "chat",
        identifiers: [contractorChat],
        names: ["Seu Inventado", "Empreiteiro Inventado"],
        messages: 7,
        first: "2026-01-09T14:00:00Z",
        last: "2026-01-09T16:03:10Z",
        conversations: [supplier, kitchen],
      },
    ]);
  });

  it("lists each counterparty of the bank once under the key of its name, with what came in and went out, and counts apart those with no counterparty or one with no key", () => {
    const refund = moved("t-refund", {
      date: "2026-01-10T09:00:00.000Z",
      amount: centavos(100_00),
      direction: "out",
      counterparty: "CLIENTE INVENTADO LTDA",
    });
    const sand = moved("t-sand", {
      date: "2026-01-08T10:00:00.000Z",
      direction: "out",
      counterparty: "Depósito Exemplo",
    });
    const hidden = moved("t-hidden", { counterparty: "***" });
    const bank = banked(reading("saturday", [...fridayMovements(), refund, sand, hidden]));

    expect(appearancesOf(emptyConversations, bank, [])).toEqual({
      appearances: [
        {
          in: "bank",
          identifiers: [clientName],
          names: ["Cliente Inventado", "CLIENTE INVENTADO LTDA"],
          movements: 3,
          cameIn: centavos(5_800_00),
          wentOut: centavos(100_00),
          first: "2026-01-09T17:40:01.051Z",
          last: "2026-01-10T09:00:00.000Z",
        },
        {
          in: "bank",
          identifiers: [depotName],
          names: ["Depósito Exemplo"],
          movements: 1,
          cameIn: centavos(0),
          wentOut: centavos(5_000_00),
          first: "2026-01-08T10:00:00.000Z",
          last: "2026-01-08T10:00:00.000Z",
        },
      ],
      unidentified: { ...nothingElse, movements: 2 },
    });
  });

  it("leaves out a movement the bank no longer brings, and takes the texts and dates in the order of the dates, whatever order they were kept in", () => {
    const later = moved("t-later", { date: "2026-01-10T09:00:00.000Z", counterparty: "CLIENTE INVENTADO LTDA" });
    const bank = banked(
      reading("weekend", [later], { from: "2026-01-10", to: "2026-01-11" }),
      reading("week", fridayMovements(), { to: "2026-01-09" }),
      reading("again", fridayMovements().slice(1), { to: "2026-01-09" }),
    );

    expect(bank.observations[0]?.movement).toBe(later);
    expect(appearancesOf(emptyConversations, bank, []).appearances).toEqual([
      {
        in: "bank",
        identifiers: [clientName],
        names: ["Cliente Inventado", "CLIENTE INVENTADO LTDA"],
        movements: 2,
        cameIn: centavos(10_000_00),
        wentOut: centavos(0),
        first: "2026-01-09T17:52:13.207Z",
        last: "2026-01-10T09:00:00.000Z",
      },
    ]);
  });

  it("lists each party of the documents read under its tax number, else under the key of its name, and counts apart a party with neither", () => {
    const readings = [
      document(1, party("Depósito Exemplo Ltda", "00.000.000/0000-00")),
      document(2, party("DEPOSITO EXEMPLO", "00000000000000"), party("Cliente Inventado")),
      failedFile(hashOf(5)),
      document(3, party("Depósito Exemplo", undefined), party("***")),
      unsupportedFile(hashOf(6)),
      document(
        4,
        { name: { state: "unreadable" }, taxNumber: { state: "unreadable" } },
        party("***", "00000000000272"),
      ),
    ];

    expect(appearancesOf(emptyConversations, emptyBank, readings)).toEqual({
      appearances: [
        {
          in: "documents",
          identifiers: [depotTax, depotName],
          names: ["Depósito Exemplo Ltda", "DEPOSITO EXEMPLO"],
          taxNumber: "00000000000000",
          asReceiver: 2,
          asPayer: 0,
          files: [hashOf(1), hashOf(2)],
        },
        {
          in: "documents",
          identifiers: [builderTax],
          names: ["***"],
          taxNumber: "00000000000272",
          asReceiver: 0,
          asPayer: 1,
          files: [hashOf(4)],
        },
        {
          in: "documents",
          identifiers: [clientName],
          names: ["Cliente Inventado"],
          taxNumber: undefined,
          asReceiver: 0,
          asPayer: 1,
          files: [hashOf(2)],
        },
        {
          in: "documents",
          identifiers: [depotName],
          names: ["Depósito Exemplo"],
          taxNumber: undefined,
          asReceiver: 1,
          asPayer: 0,
          files: [hashOf(3)],
        },
      ],
      unidentified: { ...nothingElse, parties: 3 },
    });
  });

  it("gives a tax number read with two names the key of each, and a file once however often its parties are the same", () => {
    const readings = [
      document(1, party("Construtora Inventada", "00000000000272"), party("Construtora Inventada", "00000000000272")),
      document(2, party("Obras Inventadas S/A", "00000000000272")),
      document(3, party("OBRAS INVENTADAS", "00000000000272")),
    ];
    const [documents] = appearancesOf(emptyConversations, emptyBank, readings).appearances;

    expect(documents).toEqual({
      in: "documents",
      identifiers: [
        builderTax,
        { kind: "name", value: "construtora inventada" },
        { kind: "name", value: "obras inventadas" },
      ],
      names: ["Construtora Inventada", "Obras Inventadas S/A", "OBRAS INVENTADAS"],
      taxNumber: "00000000000272",
      asReceiver: 3,
      asPayer: 1,
      files: [hashOf(1), hashOf(2), hashOf(3)],
    });
  });

  it("lists the chat first, then the bank, then the documents, each the most frequent first, then by key", () => {
    const others = [
      fridayMessage(2, { message: "3EB00000000000000040", sender: supplierChat.value, senderName: "Fornecedor" }),
      fridayMessage(2, { message: "3EB00000000000000041", sender: "5500000000000@s.whatsapp.net", senderName: "A" }),
    ];
    const conversations = imported(emptyConversations, chatReading("saturday", [...fridayMessages, ...others]));
    const bank = banked(
      reading("saturday", [
        moved("t1", { counterparty: "Zeta Inventada" }),
        moved("t2", { counterparty: "Alfa Inventada" }),
        moved("t3", { counterparty: "Zeta Inventada" }),
        moved("t4", { counterparty: "Beta Inventada" }),
      ]),
    );
    const readings = [
      document(1, party("Zeta Inventada"), party("Zeta Inventada")),
      document(2, party("Alfa Inventada")),
      document(3, party(undefined, "00000000000272")),
    ];
    const listed = appearancesOf(conversations, bank, readings).appearances;

    expect(listed.map((each) => [each.in, each.identifiers[0].value])).toEqual([
      ["chat", contractorChat.value],
      ["chat", "5500000000000@s.whatsapp.net"],
      ["chat", supplierChat.value],
      ["bank", "zeta inventada"],
      ["bank", "alfa inventada"],
      ["bank", "beta inventada"],
      ["documents", "zeta inventada"],
      ["documents", "00000000000272"],
      ["documents", "alfa inventada"],
    ]);
  });

  /** The kept, the read and the people of one generated world. */
  const world = fc.record({
    chats: fc.array(someChatReading, { maxLength: 4 }),
    reads: fc.array(someReading, { maxLength: 4 }),
    drafts: fc.array(fc.tuple(someDraft, fc.nat(3)), { maxLength: 6 }),
  });

  function worldOf({ chats, reads, drafts }: Generated<typeof world>) {
    const conversations = chats.reduce(
      (each, chat, index) => accepted(recordConversationImport(each, { ...chat, id: `chat-${index}` })),
      emptyConversations,
    );
    const bank = reads.reduce(
      (each, one, index) => accepted(recordImport(each, { ...one, id: `bank-${index}` })),
      emptyBank,
    );
    const readings = drafts.map(([draft, state], index): ReadingRecord => {
      const hash = hashOf(index + 1);
      return state === 0 ? failedFile(hash) : readFile(hash, accepted(checkedReading(printed(draft))));
    });
    return { conversations, bank, readings };
  }

  it("counts every kept message, movement and party read once, in an appearance or apart, after any imports and readings", () => {
    fc.assert(
      fc.property(world, (generated) => {
        const { conversations, bank, readings } = worldOf(generated);
        const { appearances, unidentified } = appearancesOf(conversations, bank, readings);
        const of = <In extends Appearance["in"]>(where: In) =>
          appearances.filter((each): each is Extract<Appearance, { readonly in: In }> => each.in === where);
        const total = (values: readonly number[]) => values.reduce((all, value) => all + value, 0);
        const messages = conversations.observations.filter((each) => !each.missingSince && !each.message.fromOwner);
        const movements = bank.observations.filter((each) => !each.missingSince).map((each) => each.movement);
        const named = movements.filter((each) => each.counterparty !== undefined);

        expect(total(of("chat").map((each) => each.messages)) + unidentified.messages).toBe(messages.length);
        expect(total(of("bank").map((each) => each.movements)) + unidentified.movements).toBe(movements.length);
        expect(total(of("bank").map((each) => each.cameIn))).toBe(
          total(named.filter((each) => each.direction === "in").map((each) => each.amount)),
        );
        expect(total(of("documents").map((each) => each.asReceiver + each.asPayer)) + unidentified.parties).toBe(
          2 * readings.filter((each) => each.state === "read").length,
        );
      }),
    );
  });

  it("keeps the order after any imports and readings: the chat, the bank, the documents, each the most frequent first, each way of appearing once", () => {
    const often = (each: Appearance) =>
      each.in === "chat" ? each.messages : each.in === "bank" ? each.movements : each.asReceiver + each.asPayer;
    const places: readonly Appearance["in"][] = ["chat", "bank", "documents"];
    fc.assert(
      fc.property(world, (generated) => {
        const { conversations, bank, readings } = worldOf(generated);
        const { appearances } = appearancesOf(conversations, bank, readings);
        const keys = appearances.map((each) => JSON.stringify([each.in, each.identifiers[0]]));

        expect(new Set(keys).size).toBe(keys.length);
        for (const [index, each] of appearances.entries()) {
          const next = appearances[index + 1];
          if (next !== undefined) {
            expect(places.indexOf(next.in)).toBeGreaterThanOrEqual(places.indexOf(each.in));
            expect(next.in !== each.in || often(next) <= often(each)).toBe(true);
          }
        }
      }),
    );
  });
});

describe("accept-appearance-known-as: an appearance belongs to the person who holds one of its identifiers", () => {
  const everyone = perTest(() => {
    const readings = [
      document(1, party("Depósito Exemplo Ltda", "00000000000000"), party("Cliente Inventado")),
      document(2, party("Depósito Exemplo")),
    ];
    return appearancesOf(friday(), week(), readings).appearances;
  });

  /** The appearance `in` a place under `identifier`. */
  const appearance = (where: Appearance["in"], identifier: Identifier) =>
    everyone().find(
      (each) => each.in === where && JSON.stringify(each.identifiers[0]) === JSON.stringify(identifier),
    ) as Appearance;

  const contractor = { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat, builderTax] };
  const client = { id: "client", name: "Cliente Inventado", identifiers: [clientName] };
  const depot = { id: "depot", name: "Depósito Exemplo", identifiers: [depotTax] };

  it("is the person who holds the identifier it appears under, in the chat, the bank and the documents", () => {
    const kept = people(contractor, client, depot);

    expect(knownAs(kept, appearance("chat", contractorChat))).toEqual({ as: "person", person: contractor });
    expect(knownAs(kept, appearance("bank", clientName))).toEqual({ as: "person", person: client });
    expect(knownAs(kept, appearance("documents", clientName))).toEqual({ as: "person", person: client });
    expect(knownAs(kept, appearance("documents", depotTax))).toEqual({ as: "person", person: depot });
  });

  it("is the person who holds another of its identifiers, such as the key of a name read with a tax number", () => {
    const byName = { ...depot, identifiers: [depotName] };

    expect(knownAs(people(byName), appearance("documents", depotTax))).toEqual({ as: "person", person: byName });
  });

  it("is the one person who holds several of its identifiers", () => {
    const both = { ...depot, identifiers: [depotName, depotTax] };

    expect(knownAs(people(contractor, both), appearance("documents", depotTax))).toEqual({
      as: "person",
      person: both,
    });
  });

  it("is nobody when no one holds any of its identifiers", () => {
    expect(knownAs([], appearance("chat", contractorChat))).toEqual({ as: "nobody" });
    expect(knownAs(people(contractor, depot), appearance("documents", depotName))).toEqual({ as: "nobody" });
  });

  it("is ambiguous, naming the people in the order they were recorded, when its identifiers are held by more than one", () => {
    const byName = { id: "other", name: "Outro Depósito", identifiers: [depotName] };

    expect(knownAs(people(byName, contractor, depot), appearance("documents", depotTax))).toEqual({
      as: "ambiguous",
      people: [byName, depot],
    });
  });
});

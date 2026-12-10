import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Appearance, appearancesOf } from "../../src/core/appearances.ts";
import { emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { emptyConversations } from "../../src/core/conversation.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import {
  appearancesIn,
  documentRoles,
  entryFilters,
  entryHolding,
  entryOf,
  identifiersIn,
  inListOrder,
  keyOf,
  lastDay,
  listedIn,
  moneyWith,
  nameOf,
  seenOf,
  touching,
} from "../../src/core/entries.ts";
import { everyone, type Someone } from "../../src/core/everyone.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { centavos } from "../../src/core/money.ts";
import { type Identifier, nameKey, type People, type Person } from "../../src/core/people.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import { questionOf, type Waiting } from "../../src/core/review.ts";
import { hashOf } from "./conversation-support.ts";
import {
  clientName,
  contractorChat,
  depotName,
  depotTax,
  helperChat,
  inBank,
  inChat,
  inDocuments,
  peopleHolding,
  peopleOf,
  someAppearances,
  someHolders,
  worksName,
} from "./everyone-support.ts";
import { readFile, receipt, unsupportedFile } from "./reading-support.ts";
import { accepted, reading } from "./support.ts";

// Invented people, the invented ways they appear in the chat, the bank and the documents, an invented week at the bank
// and invented proposals of who is who. Every id, name, tax number, amount and hash is invented.

type Unknown = Extract<Someone, { readonly as: "unknown" }>;

const contractor: Person = { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat] };
const client: Person = { id: "client", name: "Cliente Inventado", identifiers: [clientName] };

/** An entry of nobody's holding `appearances`, shown by `name`, with the identifiers of the first. */
const nobodys = (name: string | undefined, ...appearances: readonly [Appearance, ...Appearance[]]): Unknown => ({
  as: "unknown",
  name,
  identifiers: appearances[0].identifiers,
  appearances,
});

/** An appearance of the chat under `sender`, with `fields` instead. */
const chatWith = (sender: Identifier, fields: Partial<Extract<Appearance, { readonly in: "chat" }>>): Appearance => ({
  ...(inChat(sender) as Extract<Appearance, { readonly in: "chat" }>),
  ...fields,
});

/** An appearance of the bank under `key`, with `fields` instead. */
const bankWith = (key: Identifier, fields: Partial<Extract<Appearance, { readonly in: "bank" }>>): Appearance => ({
  ...(inBank(key, "Banco") as Extract<Appearance, { readonly in: "bank" }>),
  ...fields,
});

/** An appearance of the documents under `identifiers`, with the files `files`. */
const documentsWith = (identifiers: readonly [Identifier, ...Identifier[]], files: readonly string[]): Appearance => ({
  ...(inDocuments(identifiers, "Documento") as Extract<Appearance, { readonly in: "documents" }>),
  files,
});

describe("accept-person-page: each entry has a key that names it in an address, and the key finds it", () => {
  it("keys a person by their id, an entry of nobody's by its first identifier and an ambiguous appearance by the one it is listed under", () => {
    const ambiguous: Someone = {
      as: "ambiguous",
      people: [client, contractor],
      appearance: inDocuments([depotTax, depotName]),
    };

    expect(keyOf({ as: "person", person: client, appearances: [] })).toBe("p:client");
    expect(keyOf(nobodys("Ajudante", inChat(helperChat), inBank(depotName)))).toBe(
      'n:{"kind":"chat-sender","source":"wacli","value":"5500000000004@s.whatsapp.net"}',
    );
    expect(keyOf(ambiguous)).toBe('a:{"kind":"tax-number","value":"00000000000191"}');
  });

  it("writes the fields of the identifier in the order kind, source, value, whatever their order in the record", () => {
    const written: Identifier = { value: "5500000000009@s.whatsapp.net", source: "wacli", kind: "chat-sender" };
    const named: Identifier = { value: "obras inventadas", kind: "name" };

    expect(keyOf(nobodys(undefined, inChat(written)))).toBe(
      'n:{"kind":"chat-sender","source":"wacli","value":"5500000000009@s.whatsapp.net"}',
    );
    expect(keyOf({ as: "ambiguous", people: [], appearance: inDocuments([named]) })).toBe(
      'a:{"kind":"name","value":"obras inventadas"}',
    );
  });

  it("finds the entry of a key, the first that has it, and none for a key no entry has", () => {
    const entries = everyone([client], [inChat(helperChat, "Ajudante"), inBank(clientName), inBank(depotName)]);

    expect(entryOf(entries, "p:client")).toBe(entries[0]);
    expect(entryOf(entries, `n:${JSON.stringify(depotName)}`)).toBe(entries[2]);
    expect(entryOf(entries, "p:nobody")).toBeUndefined();
    expect(entryOf(entries, "client")).toBeUndefined();
  });

  it("gives every entry of any people and appearances a key of its own, which finds exactly that entry", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        const entries = everyone(peopleHolding(holders), listed);
        const keys = entries.map(keyOf);

        expect(new Set(keys).size).toBe(entries.length);
        for (const entry of entries) {
          expect(entryOf(entries, keyOf(entry))).toBe(entry);
        }
      }),
    );
  });
});

describe("accept-person-page: what an entry holds", () => {
  const chat = inChat(contractorChat, "Empreiteiro");
  const banked = inBank(clientName, "CLIENTE INVENTADO");
  const both = inDocuments([depotTax, depotName], "Depósito Exemplo Ltda", "Depósito");

  it("gives a person's appearances and identifiers, an ambiguous appearance alone with its own, and nobody's joined with theirs", () => {
    const person: Someone = { as: "person", person: contractor, appearances: [chat] };
    const ambiguous: Someone = { as: "ambiguous", people: [client, contractor], appearance: both };
    const unknown: Someone = {
      as: "unknown",
      name: undefined,
      identifiers: [clientName, worksName],
      appearances: [banked],
    };

    expect([person, ambiguous, unknown].map(appearancesIn)).toEqual([[chat], [both], [banked]]);
    expect([person, ambiguous, unknown].map(identifiersIn)).toEqual([
      [contractorChat],
      [depotTax, depotName],
      [clientName, worksName],
    ]);
  });

  it("shows a person by their name, an ambiguous appearance by its first name, and nobody's by the name everyone gives it, if any", () => {
    expect(nameOf({ as: "person", person: contractor, appearances: [chat] })).toBe("Empreiteiro Inventado");
    expect(nameOf({ as: "ambiguous", people: [], appearance: both })).toBe("Depósito Exemplo Ltda");
    expect(nameOf({ as: "ambiguous", people: [], appearance: inDocuments([depotTax]) })).toBeUndefined();
    expect(nameOf(nobodys("Ajudante", banked))).toBe("Ajudante");
    expect(nameOf(nobodys(undefined, banked))).toBeUndefined();
  });

  it("finds the entry that holds a chat sender's id, a person or nobody's, by its kind, value and source", () => {
    const helper = nobodys("Ajudante", inChat(helperChat));
    const entries: readonly Someone[] = [{ as: "person", person: contractor, appearances: [] }, helper];

    expect(entryHolding(entries, contractorChat)).toBe(entries[0]);
    expect(entryHolding(entries, helperChat)).toBe(helper);
    expect(entryHolding(entries, { kind: "name", value: contractorChat.value })).toBeUndefined();
    expect(entryHolding(entries, { kind: "chat-sender", source: "wacli", value: "5500000000999@s.whatsapp.net" })).toBe(
      undefined,
    );
  });
});

describe("accept-people-list: where and how often an entry appears", () => {
  const second: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000008@s.whatsapp.net" };
  const appearances: readonly Appearance[] = [
    chatWith(contractorChat, { messages: 3, first: "2026-01-07T10:00:00Z", last: "2026-01-09T15:05:10Z" }),
    chatWith(second, { messages: 4, first: "2026-01-05T10:00:00Z", last: "2026-01-08T10:00:00Z" }),
    bankWith(clientName, {
      movements: 2,
      cameIn: centavos(800_00),
      wentOut: centavos(0),
      last: "2026-01-09T17:40:01.051Z",
    }),
    bankWith(depotName, {
      movements: 1,
      cameIn: centavos(1_00),
      wentOut: centavos(480_00),
      last: "2026-01-06T10:00:00.000Z",
    }),
    documentsWith([depotTax], [hashOf(2), hashOf(1)]),
    documentsWith([worksName], [hashOf(1), hashOf(3)]),
  ];

  it("adds up the messages of the chat, with the first and the last instant, the movements of the bank and their money, and the files of the documents, each once", () => {
    expect(seenOf({ as: "person", person: contractor, appearances })).toEqual({
      chat: { messages: 7, first: "2026-01-05T10:00:00Z", last: "2026-01-09T15:05:10Z" },
      bank: { movements: 3, cameIn: 801_00, wentOut: 480_00, last: "2026-01-09T17:40:01.051Z" },
      files: [hashOf(2), hashOf(1), hashOf(3)],
    });
  });

  it("finds the first and the last instant in whatever order the appearances come", () => {
    const [early, late] = [appearances[1], appearances[0]] as [Appearance, Appearance];
    const later = bankWith(worksName, { last: "2026-01-10T10:00:00.000Z" });

    expect(seenOf({ as: "person", person: contractor, appearances: [late, early, later] }).chat).toEqual({
      messages: 7,
      first: "2026-01-05T10:00:00Z",
      last: "2026-01-09T15:05:10Z",
    });
    expect(seenOf({ as: "person", person: contractor, appearances: [later, ...appearances] }).bank?.last).toBe(
      "2026-01-10T10:00:00.000Z",
    );
  });

  it("leaves out a place the entry does not appear in", () => {
    expect(seenOf({ as: "person", person: contractor, appearances: [] })).toEqual({
      chat: undefined,
      bank: undefined,
      files: [],
    });
    expect(seenOf({ as: "ambiguous", people: [], appearance: documentsWith([depotTax], [hashOf(4)]) })).toEqual({
      chat: undefined,
      bank: undefined,
      files: [hashOf(4)],
    });
  });

  it("says the last day they appear in the chat or at the bank, in the zone, the later of the two", () => {
    const chatOn = (last: string) => chatWith(contractorChat, { last });
    const bankOn = (last: string) => bankWith(clientName, { last });
    const dayOf = (...shown: readonly Appearance[]) =>
      lastDay({ as: "person", person: contractor, appearances: shown }, jobTimeZone);

    expect(dayOf(chatOn("2026-01-10T02:59:59Z"))).toBe("2026-01-09");
    expect(dayOf(bankOn("2026-01-10T03:00:00.000Z"))).toBe("2026-01-10");
    expect(dayOf(chatOn("2026-01-09T15:00:00Z"), bankOn("2026-01-12T15:00:00.000Z"))).toBe("2026-01-12");
    expect(dayOf(chatOn("2026-01-13T15:00:00Z"), bankOn("2026-01-12T15:00:00.000Z"))).toBe("2026-01-13");
    expect(
      dayOf(chatOn("2026-01-11T15:00:00Z"), bankOn("2026-01-12T15:00:00.000Z"), chatOn("2026-01-10T00:00:00Z")),
    ).toBe("2026-01-12");
    expect(dayOf(documentsWith([depotTax], [hashOf(1)]))).toBeUndefined();
    expect(dayOf()).toBeUndefined();
  });
});

describe("accept-people-filters: an entry is listed under a filter by what it is and where it appears", () => {
  const person = (...shown: readonly Appearance[]): Someone => ({ as: "person", person: client, appearances: shown });
  const listedBy = (entry: Someone) => entryFilters.filter((filter) => listedIn(entry, filter));

  it("lists a person under Registradas, and an entry by each place it appears in, only the bank when it appears nowhere else", () => {
    expect(listedBy(person())).toEqual(["people"]);
    expect(listedBy(person(inBank(clientName)))).toEqual(["people", "bank"]);
    expect(listedBy(nobodys(undefined, inBank(clientName), inBank(depotName)))).toEqual(["bank"]);
    expect(listedBy(nobodys(undefined, inChat(helperChat), inBank(clientName)))).toEqual(["chat"]);
    expect(listedBy(nobodys(undefined, inBank(depotName), inDocuments([depotName])))).toEqual(["documents"]);
    expect(listedBy(person(inChat(contractorChat), inDocuments([clientName])))).toEqual([
      "people",
      "chat",
      "documents",
    ]);
    expect(listedBy({ as: "ambiguous", people: [], appearance: inDocuments([depotTax]) })).toEqual(["documents"]);
  });

  it("never lists an entry both in the chat and only at the bank, and lists every entry that appears somewhere under some place", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        for (const entry of everyone(peopleHolding(holders), listed)) {
          expect(listedIn(entry, "bank") && (listedIn(entry, "chat") || listedIn(entry, "documents"))).toBe(false);
          expect((["chat", "documents", "bank"] as const).some((place) => listedIn(entry, place))).toBe(
            appearancesIn(entry).length > 0,
          );
          expect(listedIn(entry, "people")).toBe(entry.as === "person");
        }
      }),
    );
  });
});

describe("accept-people-list: the order of the list", () => {
  const moving = (key: Identifier, amount: number, direction: "in" | "out" = "in") =>
    bankWith(key, {
      cameIn: centavos(direction === "in" ? amount : 0),
      wentOut: centavos(direction === "out" ? amount : 0),
    });

  it("puts the people first, in the order given, whatever the others moved", () => {
    const rich = nobodys("Rico", moving(depotName, 9_000_00));
    const first: Someone = { as: "person", person: contractor, appearances: [] };
    const second: Someone = { as: "person", person: client, appearances: [moving(clientName, 1_00)] };

    expect(inListOrder([rich, first, second])).toEqual([first, second, rich]);
  });

  it("puts those in the chat first, then those in the documents, then those only at the bank, whatever they moved", () => {
    const banked = nobodys("A", moving(depotName, 9_000_00));
    const documents = nobodys("B", inDocuments([depotTax]), moving(clientName, 5_000_00));
    const chat = nobodys("C", inChat(helperChat));
    const ambiguous: Someone = { as: "ambiguous", people: [], appearance: inDocuments([worksName], "D") };

    expect(inListOrder([banked, ambiguous, documents, chat])).toEqual([chat, documents, ambiguous, banked]);
    expect(inListOrder([chat, documents, banked])).toEqual([chat, documents, banked]);
  });

  it("orders each group by the money in and out added, largest first", () => {
    const most = nobodys("A", moving(depotName, 300_00, "out"));
    const middle = nobodys("B", moving(clientName, 200_00), moving(worksName, 50_00, "out"));
    const least = nobodys("C", moving(contractorChat, 100_00));

    expect(inListOrder([least, middle, most])).toEqual([most, middle, least]);
    expect(inListOrder([most, least, middle])).toEqual([most, middle, least]);
  });

  it("orders those that moved as much by name, as Portuguese orders it, those with no name last, then as given", () => {
    const angela = nobodys("Ângela", inBank(depotName));
    const bruno = nobodys("bruno", inBank(clientName));
    const carla = nobodys("Carla", inBank(worksName));
    const nameless = nobodys(undefined, inBank(contractorChat));
    const another = nobodys(undefined, inBank(helperChat));
    const twin = nobodys("Carla", inBank(depotTax));

    expect(inListOrder([nameless, carla, bruno, angela])).toEqual([angela, bruno, carla, nameless]);
    expect(inListOrder([angela, nameless, another, bruno])).toEqual([angela, bruno, nameless, another]);
    expect(inListOrder([another, carla, nameless, twin])).toEqual([carla, twin, another, nameless]);
    const zelia = nobodys("Zélia", inBank(worksName));
    expect(inListOrder([nameless, zelia])).toEqual([zelia, nameless]);
    expect(inListOrder([zelia, nameless])).toEqual([zelia, nameless]);
  });
});

/** A movement of the invented week with `counterparty`, `amount` and `fields`. */
const movement = (
  transaction: string,
  counterparty: string | undefined,
  amount: number,
  fields: Partial<Movement> = {},
) =>
  ({
    source: "saldo",
    transaction,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: "2026-01-09T17:40:01.051Z",
    amount: centavos(amount),
    direction: "in",
    description: `Movimento ${transaction}`,
    bankDescription: `MOVIMENTO ${transaction}`,
    counterparty,
    accountKind: "bank",
    rail: "PIX",
    classification: "income",
    ...fields,
  }) as const satisfies Movement;

describe("accept-person-money: the money that moved with an entry at the bank", () => {
  const week = () =>
    accepted(
      recordImport(
        emptyBank,
        reading("week", [
          movement("a", "Cliente Inventado", 800_00),
          movement("b", "CLIENTE INVENTADO LTDA", 5_000_00, { date: "2026-01-10T02:30:00.000Z" }),
          movement("c", "Cliente Inventado", 300_00, { direction: "out", classification: "internal_transfer" }),
          movement("d", "Depósito Exemplo", 480_00, { direction: "out" }),
          movement("e", undefined, 89_90, { direction: "out" }),
          movement("f", "Cliente Inventado", 100_00, { direction: "out", date: "2026-01-06T12:00:00.000Z" }),
        ]),
      ),
    );
  const entries = () => {
    const bank = week();
    return { bank, entries: everyone([client], appearancesOf(emptyConversations, bank, []).appearances) };
  };

  it("holds the movements whose counterparty's name has the key of the entry's appearance at the bank, newest first, counting only what counts", () => {
    const {
      bank,
      entries: [person],
    } = entries() as { bank: ReturnType<typeof week>; entries: [Someone] };
    const money = moneyWith(bank, person, undefined, jobTimeZone);

    expect(money.rows.map((row) => row.movement.transaction)).toEqual(["b", "a", "c", "f"]);
    expect(money.rows.map((row) => row.day)).toEqual(["2026-01-09", "2026-01-09", "2026-01-09", "2026-01-06"]);
    expect(money.counted).toEqual({ in: 5_800_00, out: 100_00, movements: 3 });
    expect(money.own).toEqual({ in: 0, out: 300_00, movements: 1 });
  });

  it("holds only those of the period, by their day in the zone", () => {
    const {
      bank,
      entries: [person],
    } = entries() as { bank: ReturnType<typeof week>; entries: [Someone] };
    const money = moneyWith(bank, person, { from: "2026-01-06", to: "2026-01-08" }, jobTimeZone);

    expect(money.rows.map((row) => row.movement.transaction)).toEqual(["f"]);
    expect(money.counted).toEqual({ in: 0, out: 100_00, movements: 1 });
  });

  it("holds none for an entry that does not appear at the bank, an ambiguous appearance of the documents among them, whatever names it carries", () => {
    const bank = week();
    const ambiguous: Someone = { as: "ambiguous", people: [], appearance: inDocuments([clientName, depotTax]) };

    expect(moneyWith(bank, ambiguous, undefined, jobTimeZone).rows).toEqual([]);
    expect(moneyWith(bank, { as: "person", person: client, appearances: [] }, undefined, jobTimeZone).rows).toEqual([]);
    expect(moneyWith(bank, nobodys(undefined, inChat(contractorChat)), undefined, jobTimeZone).rows).toEqual([]);
  });

  /** Movements of a few counterparties, none between the owner's own accounts, each once. */
  const someMovements = fc.array(
    fc.record({
      counterparty: fc.constantFrom("Cliente Inventado", "CLIENTE INVENTADO", "Depósito Exemplo", "Obras", undefined),
      amount: fc.integer({ min: 1, max: 1_000_00 }),
      direction: fc.constantFrom("in" as const, "out" as const),
      day: fc.integer({ min: 5, max: 11 }),
    }),
    { maxLength: 10 },
  );

  it("gives every entry exactly the movements whose counterparty's key is one of its identifiers, and over everything what its appearances at the bank add up to", () => {
    fc.assert(
      fc.property(someMovements, fc.subarray(["cliente inventado", "deposito exemplo", "obras"]), (made, held) => {
        const movements = made.map(({ counterparty, amount, direction, day }, index) =>
          movement(`t${index}`, counterparty, amount, {
            direction,
            classification: direction === "in" ? "income" : "expense",
            date: `2026-01-${String(day).padStart(2, "0")}T12:00:00.000Z`,
          }),
        );
        const bank = accepted(recordImport(emptyBank, reading("week", movements)));
        const people: People = peopleOf(
          ...held.map((key) => ({ id: key, name: key, identifiers: [{ kind: "name", value: key } as const] })),
        );
        for (const entry of everyone(people, appearancesOf(emptyConversations, bank, []).appearances)) {
          const money = moneyWith(bank, entry, undefined, jobTimeZone);
          const keys = identifiersIn(entry).map((identifier) => identifier.value);
          const { bank: atBank } = seenOf(entry);

          const byTransaction = (list: readonly Movement[]) =>
            list.toSorted((left, right) => left.transaction.localeCompare(right.transaction));

          expect(byTransaction(money.rows.map((row) => row.movement))).toEqual(
            byTransaction(
              movements.filter(
                ({ counterparty }) => counterparty !== undefined && keys.includes(String(nameKey(counterparty))),
              ),
            ),
          );
          expect(money.counted).toEqual({
            in: atBank?.cameIn ?? 0,
            out: atBank?.wentOut ?? 0,
            movements: atBank?.movements ?? 0,
          });
        }
      }),
    );
  });
});

describe("accept-person-documents-and-chat: the documents in which an entry is a party, and as which", () => {
  const party = (name: string | undefined, taxNumber: string | undefined) => ({
    name:
      name === undefined ? ({ state: "absent" } as const) : ({ state: "read", value: name, excerpt: name } as const),
    taxNumber:
      taxNumber === undefined
        ? ({ state: "absent" } as const)
        : ({ state: "read", value: taxNumber, excerpt: taxNumber } as const),
  });
  const read = (n: number, receiver: Draft["receiver"], payer: Draft["payer"]) =>
    readFile(hashOf(n), accepted(checkedReading({ ...receipt, receiver, payer })));
  const readings = (): readonly ReadingRecord[] => [
    read(1, party("Depósito Exemplo", "00000000000191"), party("Cliente Inventado", undefined)),
    read(2, party("Outro Depósito", undefined), party("Depósito Exemplo Ltda", "00000000000191")),
    read(3, party(undefined, "00000000000191"), party("Depósito", "00000000000191")),
    read(4, party("Cliente Inventado", undefined), party("Cliente Inventado", undefined)),
    read(5, party("Depósito Exemplo", undefined), party(undefined, undefined)),
  ];

  it("gives each file once, with whether the entry is its receiver, its payer or both, by the identifier each party is under", () => {
    const entries = everyone([], appearancesOf(emptyConversations, emptyBank, readings()).appearances);
    const depot = entryHolding(entries, depotTax) as Someone;
    const customer = entryHolding(entries, clientName) as Someone;

    expect(documentRoles(depot, readings())).toEqual([
      { file: hashOf(1), asReceiver: true, asPayer: false },
      { file: hashOf(2), asReceiver: false, asPayer: true },
      { file: hashOf(3), asReceiver: true, asPayer: true },
      { file: hashOf(5), asReceiver: true, asPayer: false },
    ]);
    expect(documentRoles(customer, readings())).toEqual([
      { file: hashOf(1), asReceiver: false, asPayer: true },
      { file: hashOf(4), asReceiver: true, asPayer: true },
    ]);
  });

  it("leaves out a file whose reading is not kept as read", () => {
    const entry = nobodys(undefined, documentsWith([depotTax], [hashOf(1), hashOf(6), hashOf(7)]));

    expect(documentRoles(entry, [...readings(), unsupportedFile(hashOf(6))])).toEqual([
      { file: hashOf(1), asReceiver: true, asPayer: false },
    ]);
  });
});

describe("accept-people-waiting: the questions of who is who that touch an entry", () => {
  const proposal = (id: string, changes: Proposal["changes"]): Proposal => ({
    id,
    state: "suggested",
    version: 1,
    changes,
    decisions: [],
  });
  const chat = inChat(contractorChat, "Empreiteiro");
  const banked = inBank(clientName, "Cliente Inventado");
  const documents = inDocuments([clientName], "Cliente Inventado");
  const helper = inChat(helperChat, "Ajudante");
  const listed = [chat, helper, banked, documents];
  const people = [contractor];
  const waitingOf = (...proposals: readonly Proposal[]): readonly Waiting[] =>
    proposals.map((each) => ({ proposal: each, question: questionOf(each, people, listed) }));
  const newPerson = (id: string, identifiers: readonly Identifier[]) =>
    proposal(id, [{ kind: "record-person", person: { id, name: "Nova", identifiers } }]);
  const given = (id: string, person: string, identifier: Identifier) =>
    proposal(id, [{ kind: "add-identifier", person, identifier }]);

  it("touches an entry with a question one of whose appearances is the entry's, and a person with a question whose person is them, new or given an identifier", () => {
    const waiting = waitingOf(
      newPerson("both", [helperChat, clientName]),
      given("to-contractor", "contractor", depotTax),
      newPerson("contractor", [depotTax]),
      given("helper-to-other", "other", helperChat),
      newPerson("documents-only", [depotTax]),
      proposal("item", [{ kind: "rename-person", person: "contractor", name: "Outro" }]),
    );
    const [person, helperEntry, clientEntry] = everyone(people, listed) as [Someone, Someone, Someone];

    expect(touching(waiting, person).map(({ proposal: { id } }) => id)).toEqual(["to-contractor", "contractor"]);
    expect(touching(waiting, helperEntry).map(({ proposal: { id } }) => id)).toEqual(["both", "helper-to-other"]);
    expect(touching(waiting, clientEntry).map(({ proposal: { id } }) => id)).toEqual(["both"]);
  });

  it("matches an appearance by its place and the identifier it is listed under, never another place under the same name", () => {
    const onlyBank = nobodys("Cliente Inventado", banked);
    const onlyDocuments = nobodys("Cliente Inventado", documents);
    const waiting: readonly Waiting[] = [
      {
        proposal: given("bank", "other", clientName),
        question: {
          kind: "people",
          as: "identifiers",
          person: "other",
          recorded: undefined,
          identifiers: [clientName],
          appearances: [inBank(clientName, "Outro nome")],
        },
      },
    ];

    expect(touching(waiting, onlyBank)).toEqual(waiting);
    expect(touching(waiting, onlyDocuments)).toEqual([]);
  });

  it("touches no entry with a question of another kind, nor a person with a question that gives an identifier to someone else", () => {
    const waiting = waitingOf(
      given("other", "client", depotTax),
      proposal("rename", [{ kind: "rename-person", person: "contractor", name: "X" }]),
    );

    expect(touching(waiting, { as: "person", person: contractor, appearances: [chat] })).toEqual([]);
    expect(touching(waiting, nobodys(undefined, inBank(depotName)))).toEqual([]);
  });
});

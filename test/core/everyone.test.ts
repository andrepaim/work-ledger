import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Appearance, appearancesOf, knownAs } from "../../src/core/appearances.ts";
import { emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { emptyConversations, recordConversationImport } from "../../src/core/conversation.ts";
import { everyone, type Someone } from "../../src/core/everyone.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { type Person, recordPerson } from "../../src/core/people.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import { fridayMessages } from "../connectors/wacli-support.ts";
import { chatReading, hashOf } from "./conversation-support.ts";
import {
  builderName,
  builderTax,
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
import { readFile, receipt } from "./reading-support.ts";
import { accepted, fridayMovements, reading } from "./support.ts";

// Invented people and the invented ways they appear in the chat, the bank and the documents. Every id, name, tax number
// and amount is invented.

const contractor: Person = { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat] };
const depot: Person = { id: "depot", name: "Depósito Exemplo", identifiers: [depotTax] };
const client: Person = { id: "client", name: "Cliente Inventado", identifiers: [clientName] };
const electrician: Person = { id: "electrician", name: "Eletricista Inventado", identifiers: [] };

/** The appearances an entry holds. */
const appearancesIn = (someone: Someone): readonly Appearance[] =>
  someone.as === "ambiguous" ? [someone.appearance] : someone.appearances;

describe("accept-everyone-once: everyone is listed, each appearance in exactly one entry, people first, then the ambiguous, then everyone else", () => {
  it("gives each person the appearances that are theirs, in the order of the list, and a person who appears nowhere none, in the order the people were recorded", () => {
    const chat = inChat(contractorChat, "Empreiteiro Inventado");
    const banked = inBank(clientName, "Cliente Inventado");
    const documents = inDocuments([depotTax, depotName], "Depósito Exemplo Ltda");
    const asPayer = inDocuments([clientName], "Cliente Inventado");

    expect(everyone(peopleOf(electrician, client, depot, contractor), [chat, banked, documents, asPayer])).toEqual([
      { as: "person", person: electrician, appearances: [] },
      { as: "person", person: client, appearances: [banked, asPayer] },
      { as: "person", person: depot, appearances: [documents] },
      { as: "person", person: contractor, appearances: [chat] },
    ]);
  });

  it("lists nothing when there is no one, and every person when nobody appears", () => {
    expect(everyone([], [])).toEqual([]);
    expect(everyone(peopleOf(contractor, electrician), [])).toEqual([
      { as: "person", person: contractor, appearances: [] },
      { as: "person", person: electrician, appearances: [] },
    ]);
  });

  it("lists an appearance whose identifiers more than one person holds alone, with those people, after the people and before everyone else", () => {
    const depotByName: Person = { id: "other", name: "Outro Depósito", identifiers: [depotName] };
    const unknown = inChat(helperChat, "Ajudante");
    const both = inDocuments([depotTax, depotName], "Depósito Exemplo Ltda");
    const banked = inBank(depotName, "DEPOSITO EXEMPLO");
    const people = peopleOf(depot, depotByName);

    expect(everyone(people, [unknown, banked, both])).toEqual([
      { as: "person", person: depot, appearances: [] },
      { as: "person", person: depotByName, appearances: [banked] },
      { as: "ambiguous", people: [depot, depotByName], appearance: both },
      { as: "unknown", name: "Ajudante", identifiers: [helperChat], appearances: [unknown] },
    ]);
  });

  it("keeps two ambiguous appearances apart even when they share an identifier, in the order of the list", () => {
    const builder: Person = { id: "builder", name: "Construtora Inventada", identifiers: [builderTax] };
    const works: Person = { id: "works", name: "Obras Inventadas", identifiers: [worksName] };
    const first = inDocuments([builderTax, worksName], "Obras Inventadas");
    const second = inDocuments([builderTax, worksName, builderName], "Obras Inventadas", "Construtora Inventada");
    const people = peopleOf(works, builder);

    expect(everyone(people, [first, second])).toEqual([
      { as: "person", person: works, appearances: [] },
      { as: "person", person: builder, appearances: [] },
      { as: "ambiguous", people: [works, builder], appearance: first },
      { as: "ambiguous", people: [works, builder], appearance: second },
    ]);
  });

  it("lists everyone the invented Friday, its week of the bank and two documents read show, a supplier of the bank and of the documents once", () => {
    const depotPaid: Movement = {
      ...fridayMovements()[2],
      transaction: "00000000-0000-4000-8000-000000000106",
      counterparty: "DEPOSITO EXEMPLO",
    };
    const conversations = accepted(
      recordConversationImport(emptyConversations, chatReading("saturday", fridayMessages)),
    );
    const bank = accepted(recordImport(emptyBank, reading("saturday", [...fridayMovements(), depotPaid])));
    const document = (n: number, receiver: Draft["receiver"], payer: Draft["payer"]): ReadingRecord =>
      readFile(hashOf(n), accepted(checkedReading({ ...receipt, receiver, payer })));
    const read = (value: string) => ({ state: "read", value, excerpt: value }) as const;
    const absent = { state: "absent" } as const;
    const readings = [
      document(
        1,
        { name: read("Depósito Exemplo Ltda"), taxNumber: read("00.000.000/0001-91") },
        { name: read("Cliente Inventado"), taxNumber: absent },
      ),
      document(2, { name: read("Depósito Exemplo"), taxNumber: absent }, { name: absent, taxNumber: absent }),
    ];
    const listed = appearancesOf(conversations, bank, readings).appearances;
    const entries = everyone(peopleOf(contractor), listed);

    expect(listed.map((each) => [each.in, each.identifiers])).toEqual([
      ["chat", [contractorChat]],
      ["bank", [clientName]],
      ["bank", [depotName]],
      ["documents", [depotTax, depotName]],
      ["documents", [clientName]],
      ["documents", [depotName]],
    ]);
    expect(entries).toEqual([
      { as: "person", person: contractor, appearances: [listed[0]] },
      { as: "unknown", name: "Cliente Inventado", identifiers: [clientName], appearances: [listed[1], listed[4]] },
      {
        as: "unknown",
        name: "DEPOSITO EXEMPLO",
        identifiers: [depotName, depotTax],
        appearances: [listed[2], listed[3], listed[5]],
      },
    ]);
  });
});

describe("accept-everyone-unknown-joined: appearances that are nobody's and share an identifier, directly or through others, are one entry", () => {
  it("joins a counterparty of the bank and a party of the documents under the same key, shown by the bank's name, with all their identifiers", () => {
    const banked = inBank(depotName, "DEPOSITO EXEMPLO");
    const documents = inDocuments([depotTax, depotName], "Depósito Exemplo Ltda");

    expect(everyone([], [banked, documents])).toEqual([
      { as: "unknown", name: "DEPOSITO EXEMPLO", identifiers: [depotName, depotTax], appearances: [banked, documents] },
    ]);
  });

  it("keeps apart appearances that share no identifier, each placed by its first appearance in the list", () => {
    const chat = inChat(helperChat, "Ajudante");
    const depotBanked = inBank(depotName, "Depósito Exemplo");
    const clientBanked = inBank(clientName, "Cliente Inventado");
    const depotRead = inDocuments([depotName], "Depósito Exemplo Ltda");

    expect(everyone([], [chat, depotBanked, clientBanked, depotRead])).toEqual([
      { as: "unknown", name: "Ajudante", identifiers: [helperChat], appearances: [chat] },
      {
        as: "unknown",
        name: "Depósito Exemplo",
        identifiers: [depotName],
        appearances: [depotBanked, depotRead],
      },
      { as: "unknown", name: "Cliente Inventado", identifiers: [clientName], appearances: [clientBanked] },
    ]);
  });

  /** The three links of a chain: `a` shares a name with `b`, `b` another name with `c`, and `a` none with `c`. */
  const chain = {
    a: () => inDocuments([worksName], "OBRAS INVENTADAS"),
    b: () => inDocuments([builderTax, worksName, builderName], "Obras Inventadas S/A", "Construtora Inventada"),
    c: () => inDocuments([builderName], "Construtora Inventada Ltda"),
    k: () => inBank(worksName, "Obras Inventadas"),
  } as const;
  const named = { works: worksName, tax: builderTax, builder: builderName } as const;

  it.each<[string, readonly (keyof typeof named)[], string]>([
    ["abc", ["works", "tax", "builder"], "OBRAS INVENTADAS"],
    ["acb", ["works", "builder", "tax"], "OBRAS INVENTADAS"],
    ["bac", ["tax", "works", "builder"], "Obras Inventadas S/A"],
    ["bca", ["tax", "works", "builder"], "Obras Inventadas S/A"],
    ["cab", ["builder", "works", "tax"], "Construtora Inventada Ltda"],
    ["cba", ["builder", "tax", "works"], "Construtora Inventada Ltda"],
    ["kbc", ["works", "tax", "builder"], "Obras Inventadas"],
    ["kcb", ["works", "builder", "tax"], "Obras Inventadas"],
  ])(
    "joins a chain of three listed as %s into one entry, its identifiers in the order first met: %j, shown as %j",
    (order, identifiers, name) => {
      const unrelated = inChat(helperChat);
      const listed = [unrelated, ...[...order].map((letter) => chain[letter as keyof typeof chain]())];

      expect(everyone([], listed)).toEqual([
        { as: "unknown", name: undefined, identifiers: [helperChat], appearances: [unrelated] },
        { as: "unknown", name, identifiers: identifiers.map((each) => named[each]), appearances: listed.slice(1) },
      ]);
    },
  );

  it("shows an entry with no name when none of its appearances has one, such as a sender the chat showed no name for", () => {
    const chat = inChat(helperChat);
    const taxOnly = inDocuments([builderTax]);

    expect(everyone([], [chat, taxOnly])).toEqual([
      { as: "unknown", name: undefined, identifiers: [helperChat], appearances: [chat] },
      { as: "unknown", name: undefined, identifiers: [builderTax], appearances: [taxOnly] },
    ]);
  });

  it("shows an entry by the first name of the first of its appearances that has one", () => {
    const taxOnly = inDocuments([builderTax]);
    const withName = inDocuments([builderTax, builderName], "Construtora Inventada", "CONSTRUTORA INVENTADA");

    expect(everyone([], [taxOnly, withName])).toEqual([
      {
        as: "unknown",
        name: "Construtora Inventada",
        identifiers: [builderTax, builderName],
        appearances: [taxOnly, withName],
      },
    ]);
  });

  it("never joins an appearance to a person through an identifier the person does not hold: a bank name read beside a person's tax number stays nobody's", () => {
    const banked = inBank(depotName, "DEPOSITO EXEMPLO");
    const documents = inDocuments([depotTax, depotName], "Depósito Exemplo Ltda");
    const byName = inDocuments([depotName], "Depósito Exemplo");

    expect(everyone(peopleOf(depot), [banked, documents, byName])).toEqual([
      { as: "person", person: depot, appearances: [documents] },
      { as: "unknown", name: "DEPOSITO EXEMPLO", identifiers: [depotName], appearances: [banked, byName] },
    ]);
  });

  it("keeps an ambiguous appearance apart from an appearance of nobody's that shares an identifier with it", () => {
    const builder: Person = { id: "builder", name: "Construtora Inventada", identifiers: [builderTax] };
    const works: Person = { id: "works", name: "Obras Inventadas", identifiers: [worksName] };
    const banked = inBank(builderName, "Construtora Inventada");
    const both = inDocuments([builderTax, worksName, builderName], "Obras Inventadas", "Construtora Inventada");

    expect(everyone(peopleOf(builder, works), [banked, both])).toEqual([
      { as: "person", person: builder, appearances: [] },
      { as: "person", person: works, appearances: [] },
      { as: "ambiguous", people: [builder, works], appearance: both },
      { as: "unknown", name: "Construtora Inventada", identifiers: [builderName], appearances: [banked] },
    ]);
  });

  it("gives each identifier of an entry once, even one its first appearance repeats", () => {
    const repeated = inDocuments([builderTax, builderName, builderName], "Construtora Inventada");

    expect(everyone([], [repeated])).toEqual([
      { as: "unknown", name: "Construtora Inventada", identifiers: [builderTax, builderName], appearances: [repeated] },
    ]);
  });
});

const kinds: readonly Someone["as"][] = ["person", "ambiguous", "unknown"];

/** Whether two appearances share an identifier, by kind, value and source. */
const share = (left: Appearance, right: Appearance) =>
  left.identifiers.some((one) => right.identifiers.some((other) => JSON.stringify(one) === JSON.stringify(other)));

/** Whether the appearances are joined, each to the first, through identifiers they share along the way. */
function connected(appearances: readonly Appearance[]): boolean {
  let reached = appearances.slice(0, 1);
  let more = reached;
  do {
    reached = more;
    more = appearances.filter((each) => reached.some((one) => share(one, each)));
  } while (more.length > reached.length);
  return reached.length === appearances.length;
}

const ascending = (values: readonly number[]) => values.every((value, at) => at === 0 || (values[at - 1] ?? 0) < value);

describe("accept-everyone-once: after any people and appearances", () => {
  it("puts every appearance of the list in exactly one entry and nothing else, the people in the order recorded, then the ambiguous, then everyone else, each placed by its first appearance", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        const people = peopleHolding(holders);
        const entries = everyone(people, listed);
        const at = (each: Appearance) => listed.indexOf(each);
        const firsts = (kind: Someone["as"]) =>
          entries.filter((each) => each.as === kind).map((each) => at(appearancesIn(each)[0] as Appearance));

        expect(
          entries
            .flatMap(appearancesIn)
            .map(at)
            .toSorted((left, right) => left - right),
        ).toEqual(listed.map((_, index) => index));
        const ranks = entries.map((each) => kinds.indexOf(each.as));
        expect(ranks).toEqual(ranks.toSorted((left, right) => left - right));
        expect(entries.flatMap((each) => (each.as === "person" ? [each.person] : []))).toEqual(people);
        expect(ascending(firsts("ambiguous"))).toBe(true);
        expect(ascending(firsts("unknown"))).toBe(true);
      }),
    );
  });

  it("gives each person exactly the appearances that are theirs, each ambiguous appearance the people that hold its identifiers, and the others to nobody", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        const people = peopleHolding(holders);
        for (const entry of everyone(people, listed)) {
          switch (entry.as) {
            case "person":
              expect(entry.appearances).toEqual(
                listed.filter((each) => {
                  const known = knownAs(people, each);
                  return known.as === "person" && known.person.id === entry.person.id;
                }),
              );
              break;
            case "ambiguous":
              expect(knownAs(people, entry.appearance)).toEqual({ as: "ambiguous", people: entry.people });
              break;
            case "unknown":
              for (const each of entry.appearances) {
                expect(knownAs(people, each)).toEqual({ as: "nobody" });
              }
          }
        }
      }),
    );
  });
});

describe("accept-everyone-unknown-joined: after any people and appearances", () => {
  /** The entries of nobody's appearances. */
  const unknownOf = (entries: readonly Someone[]) => entries.flatMap((each) => (each.as === "unknown" ? [each] : []));

  it("joins nobody's appearances that share an identifier, directly or through others, and only those: two entries share no identifier", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        const unknown = unknownOf(everyone(peopleHolding(holders), listed));
        const entryOf = (appearance: Appearance) => unknown.findIndex((each) => each.appearances.includes(appearance));
        const all = unknown.flatMap((each) => each.appearances);

        for (const one of all) {
          for (const other of all.filter((each) => share(one, each))) {
            expect(entryOf(other)).toBe(entryOf(one));
          }
        }
        for (const [index, entry] of unknown.entries()) {
          expect(connected(entry.appearances)).toBe(true);
          expect(ascending(entry.appearances.map((each) => listed.indexOf(each)))).toBe(true);
          for (const other of unknown.slice(index + 1)) {
            expect(
              entry.identifiers.filter((each) =>
                other.identifiers.some((held) => JSON.stringify(held) === JSON.stringify(each)),
              ),
            ).toEqual([]);
          }
        }
      }),
    );
  });

  it("gives an entry all the identifiers of its appearances, each once, in the order first met, and the first name its appearances give", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        for (const entry of unknownOf(everyone(peopleHolding(holders), listed))) {
          const met = entry.appearances.flatMap((each) => each.identifiers).map((each) => JSON.stringify(each));

          expect(entry.identifiers.map((each) => JSON.stringify(each))).toEqual([...new Set(met)]);
          expect(entry.name).toBe(entry.appearances.flatMap((each) => each.names)[0]);
        }
      }),
    );
  });

  it("turns exactly the entry whose identifiers a person is recorded with into that person's, leaving the other entries of nobody's as they were", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, fc.nat(), (holders, listed, pick) => {
        const people = peopleHolding(holders);
        const before = unknownOf(everyone(people, listed));
        fc.pre(before.length > 0);
        const chosen = before[pick % before.length] as Extract<Someone, { readonly as: "unknown" }>;
        const newcomer: Person = { id: "newcomer", name: "Recém-Chegado", identifiers: chosen.identifiers };
        const after = everyone(accepted(recordPerson(people, newcomer)), listed);

        expect(after.find((each) => each.as === "person" && each.person.id === "newcomer")).toEqual({
          as: "person",
          person: newcomer,
          appearances: chosen.appearances,
        });
        expect(unknownOf(after)).toEqual(before.filter((each) => each !== chosen));
      }),
    );
  });
});

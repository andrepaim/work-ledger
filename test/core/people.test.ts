import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Message } from "../../src/core/conversation.ts";
import { ownSide } from "../../src/core/ledger.ts";
import {
  addIdentifier,
  type Identifier,
  nameKey,
  type People,
  type PeopleRefusal,
  type Person,
  personOf,
  recordPerson,
  removeIdentifier,
  renameFrom,
  renamePerson,
} from "../../src/core/people.ts";
import { longestName } from "../../src/core/reading.ts";
import { accepted } from "./support.ts";

// Invented people and companies, and the ways they appear: chat senders as wacli writes them, the keys of invented names
// and invented tax numbers. Nothing here is real.

const contractorChat = { kind: "chat-sender", source: "wacli", value: "5500000000001@s.whatsapp.net" } as const;
const clientChat = { kind: "chat-sender", source: "wacli", value: "5500000000009@s.whatsapp.net" } as const;
const depotName = { kind: "name", value: "deposito exemplo" } as const;
const depotTax = { kind: "tax-number", value: "00000000000191" } as const;
const clientName = { kind: "name", value: "cliente inventado" } as const;
const clientTax = { kind: "tax-number", value: "00000000011" } as const;

const person = (id: string, name: string, ...identifiers: readonly Identifier[]): Person => ({ id, name, identifiers });

/** The people recorded in turn, each of which must be accepted. */
const peopleOf = (...persons: readonly Person[]): People =>
  persons.reduce<People>((people, each) => accepted(recordPerson(people, each)), []);

const contractor = () => person("contractor", "Empreiteiro Inventado", contractorChat);
const depot = () => person("depot", "Depósito Exemplo Ltda", depotName, depotTax);
const client = () => person("client", "Cliente Inventado", clientChat, clientName);

/** Something only another conversation source would carry. The connector knows one source, so it takes a cast. */
const elsewhere = "elsewhere" as string as Message["source"];

const refusal = (refused: PeopleRefusal) => ({ ok: false, refusal: refused });

describe("accept-name-key: names that differ only in how they are written have the same key", () => {
  it.each<[string, string]>([
    ["Depósito Exemplo Ltda", "deposito exemplo"],
    ["DEPOSITO EXEMPLO LTDA.", "deposito exemplo"],
    ["deposito-exemplo", "deposito exemplo"],
    ["  Depósito   Exemplo  ", "deposito exemplo"],
    ["João da Conceição", "joao da conceicao"],
    ["ÁGUA E CIMENTO", "agua e cimento"],
    ["João", "joao"],
    ["Loja 2 Irmãos", "loja 2 irmaos"],
    ["Loja2", "loja2"],
    ["Inventada ME", "inventada"],
    ["Inventada MEI", "inventada"],
    ["Inventada EPP", "inventada"],
    ["Inventada EIRELI", "inventada"],
    ["Inventada SA", "inventada"],
    ["Inventada S.A.", "inventada"],
    ["Inventada S/A", "inventada"],
    ["Inventada s a", "inventada"],
    ["Construtora Silva S A", "construtora silva"],
    ["Mercado Inventado Ltda - ME", "mercado inventado"],
    ["Inventada S.A. Ltda", "inventada"],
    ["Inventada Ltda S A", "inventada"],
    ["ACME LTDA", "acme"],
    ["ACME LTDA - ME", "acme"],
    ["ACME COMERCIO S/A", "acme comercio"],
    ["ACME S.A.", "acme"],
    ["Ana S Lima", "ana s lima"],
    ["Pão a Pão", "pao a pao"],
    ["Mel e Meia", "mel e meia"],
    ["Inventada S", "inventada s"],
    ["Inventada A", "inventada a"],
    ["Inventada S Ltda A", "inventada s ltda a"],
  ])("gives %j the key %j", (name, key) => {
    expect(nameKey(name)).toBe(key);
  });

  it.each<[string, string]>([
    ["João Sá Carvalho", "joao sa carvalho"],
    ["JOAO SA CARVALHO", "joao sa carvalho"],
    ["Sá Carvalho Ltda", "sa carvalho"],
    ["Me Leva Transportes ME", "me leva transportes"],
    ["S.A. Inventada", "s a inventada"],
    ["Inventada Ltda Comercio", "inventada ltda comercio"],
  ])("keeps the words that say what kind of company it is when they do not close the name: %j is %j", (name, key) => {
    expect(nameKey(name)).toBe(key);
  });

  it.each<[string, string]>([
    ["Maria Sá", "maria"],
    ["MARIA SA", "maria"],
  ])(
    "drops a surname that is written as one of those words when it closes the name, a known limit: %j is %j",
    (name, key) => {
      expect(nameKey(name)).toBe(key);
    },
  );

  it.each<[string, string]>([
    ["Ltda", "ltda"],
    ["ME", "me"],
    ["S.A.", "s a"],
    ["S/A EPP", "s a epp"],
    ["Me Ltda", "me ltda"],
    ["Ltda S A", "ltda s a"],
  ])("keeps the words that say what kind of company it is when they are the whole name: %j is %j", (name, key) => {
    expect(nameKey(name)).toBe(key);
  });

  it.each(["", " ", "***", "-.-/", "́", "  .  "])("gives no key to %j, which has no letter or digit", (name) => {
    expect(nameKey(name)).toBeUndefined();
  });

  it("gives every key back as its own key", () => {
    const pieces = fc.constantFrom("Ltda", "ME", "mei", "s", "a", "S.A.", "sa", "Depósito", "x", "2", "-", " ", "Ç");
    const names = fc.oneof(
      fc.string({ unit: "binary" }),
      fc.array(pieces).map((each) => each.join(" ")),
    );
    fc.assert(
      fc.property(names, (name) => {
        const key = nameKey(name);
        if (key !== undefined) {
          expect(nameKey(key)).toBe(key);
        }
      }),
    );
  });

  /** A name as words of letters and digits, some of which say what kind of company it is. */
  const words = fc.array(
    fc.oneof(
      fc.stringMatching(/^[a-z0-9]{1,8}$/),
      fc.constantFrom("ltda", "me", "mei", "epp", "eireli", "sa", "s", "a"),
    ),
    { minLength: 1, maxLength: 6 },
  );

  it("is unchanged by case, accents, punctuation and spacing", () => {
    const accents = ["́", "̃", "̧", "̀̂"];
    const between = fc.constantFrom(" ", "  ", ".", " - ", "/", ", ", "\t", " ");
    const written = fc.record({
      words,
      upper: fc.array(fc.boolean(), { minLength: 64, maxLength: 64 }),
      accent: fc.array(fc.nat(accents.length), { minLength: 64, maxLength: 64 }),
      between: fc.array(between, { minLength: 8, maxLength: 8 }),
      around: fc.tuple(between, between),
    });
    fc.assert(
      fc.property(written, ({ words: plain, upper, accent, between: gaps, around }) => {
        let index = 0;
        const varied = plain.map((word) =>
          [...word]
            .map((letter) => {
              index += 1;
              const cased = upper[index] ? letter.toUpperCase() : letter;
              return `${cased}${accents[accent[index] ?? 0] ?? ""}`;
            })
            .join(""),
        );
        const name = `${around[0]}${varied.reduce((all, word, at) => `${all}${gaps[at] ?? " "}${word}`)}${around[1]}`;

        expect(nameKey(name)).toBe(nameKey(plain.join(" ")));
      }),
    );
  });

  const kinds = fc.constantFrom("Ltda", "ME", "MEI", "EPP", "EIRELI", "SA", "S.A.", "S/A", "s a");

  it("drops the words that say what kind of company it is when they close a name with another word", () => {
    fc.assert(
      fc.property(words, fc.array(kinds, { minLength: 1, maxLength: 3 }), (plain, closing) => {
        const name = ["inventada", ...plain].join(" ");

        expect(nameKey(`${name} ${closing.join(" - ")}`)).toBe(nameKey(name));
      }),
    );
  });

  it("keeps a word that says what kind of company it is when it opens the name or stands in it", () => {
    fc.assert(
      fc.property(words, kinds, fc.boolean(), (plain, kind, opens) => {
        const name = ["inventada", ...plain].join(" ");
        const kept = `${nameKey(kind)} ${nameKey(name)}`;

        expect(nameKey(opens ? `${kind} ${name}` : `inventada ${kind} ${name}`)).toBe(
          opens ? kept : `inventada ${kept}`,
        );
      }),
    );
  });
});

describe("accept-person-identifiers: a person is known by the identifiers they appear under, each held by one person at most", () => {
  it("records a person with an identifier of each kind, and says who holds each", () => {
    const people = peopleOf(contractor(), depot(), client());

    expect(people).toEqual([contractor(), depot(), client()]);
    expect(personOf(people, contractorChat)).toEqual(contractor());
    expect(personOf(people, depotName)).toEqual(depot());
    expect(personOf(people, depotTax)).toEqual(depot());
    expect(personOf(people, { kind: "name", value: "cliente inventado" })).toEqual(client());
  });

  it("records a person with no identifier, whom no identifier names", () => {
    const people = peopleOf(person("electrician", "Eletricista Inventado"));

    expect(people).toEqual([person("electrician", "Eletricista Inventado")]);
    expect(personOf(people, contractorChat)).toBeUndefined();
  });

  it("says nobody holds an identifier no person has", () => {
    expect(personOf([], depotTax)).toBeUndefined();
    expect(personOf(peopleOf(contractor(), depot()), clientChat)).toBeUndefined();
  });

  it("tells identifiers apart by kind, value and source", () => {
    const asName = { kind: "name", value: depotTax.value } as const;
    const otherSource = { ...contractorChat, source: elsewhere };
    const people = peopleOf(depot(), person("digits", "Loja Inventada", asName), person("other", "Outro", otherSource));

    expect(personOf(people, asName)?.id).toBe("digits");
    expect(personOf(people, depotTax)?.id).toBe("depot");
    expect(personOf(people, otherSource)?.id).toBe("other");
    expect(personOf(people, contractorChat)).toBeUndefined();
    expect(accepted(addIdentifier(people, "depot", contractorChat))).toHaveLength(3);
  });

  it("adds an identifier to a person, after the ones they had, and leaves the others as they were", () => {
    const people = accepted(
      addIdentifier(peopleOf(contractor(), depot()), "depot", { kind: "name", value: "inventado" }),
    );

    expect(people).toEqual([
      contractor(),
      person("depot", "Depósito Exemplo Ltda", depotName, depotTax, { kind: "name", value: "inventado" }),
    ]);
    expect(personOf(people, { kind: "name", value: "inventado" })?.id).toBe("depot");
  });

  it.each<[string, () => People, () => ReturnType<typeof recordPerson>, PeopleRefusal]>([
    [
      "recording a second person with it",
      () => peopleOf(depot()),
      () => recordPerson(peopleOf(depot()), person("client", "Cliente", clientChat, depotTax)),
      { reason: "identifier-taken", identifier: depotTax, person: "depot" },
    ],
    [
      "adding it to a second person",
      () => peopleOf(depot(), client()),
      () => addIdentifier(peopleOf(depot(), client()), "client", depotName),
      { reason: "identifier-taken", identifier: depotName, person: "depot" },
    ],
    [
      "adding it again to the person who has it",
      () => peopleOf(depot()),
      () => addIdentifier(peopleOf(depot()), "depot", depotName),
      { reason: "identifier-taken", identifier: depotName, person: "depot" },
    ],
    [
      "recording a person with it twice",
      () => [],
      () => recordPerson([], person("depot", "Depósito", depotTax, depotTax)),
      { reason: "identifier-taken", identifier: depotTax, person: "depot" },
    ],
  ])("refuses an identifier already held, %s, saying who has it", (_what, _before, change, refused) => {
    expect(change()).toEqual(refusal(refused));
  });

  it("refuses a person whose id is a person's already, whatever else they hold", () => {
    expect(recordPerson(peopleOf(depot()), person("depot", "", depotTax))).toEqual(
      refusal({ reason: "repeated-person", person: "depot" }),
    );
    expect(recordPerson(peopleOf(depot()), person("depot", "Outro Depósito"))).toEqual(
      refusal({ reason: "repeated-person", person: "depot" }),
    );
  });

  it.each<[string, string]>([
    ["an empty name", ""],
    ["a blank name", "   "],
    ["a name of a tab", "\t"],
    ["a name longer than the longest", "n".repeat(longestName + 1)],
  ])("refuses a person with %s, before looking at their identifiers", (_what, name) => {
    expect(recordPerson(peopleOf(depot()), person("client", name, depotTax))).toEqual(
      refusal({ reason: "malformed-name", person: "client" }),
    );
  });

  it.each<[string, string]>([
    ["a name of one letter", "x"],
    ["a name as long as the longest", "n".repeat(longestName)],
    ["a name with spaces around it", " Cliente Inventado "],
  ])("records a person with %s", (_what, name) => {
    expect(accepted(recordPerson([], person("client", name)))).toEqual([person("client", name)]);
  });

  it.each<[string, Identifier]>([
    ["a name that is not its own key", { kind: "name", value: "Depósito Exemplo" }],
    ["a name with what kind of company it is", { kind: "name", value: "deposito exemplo ltda" }],
    ["a name in capitals", { kind: "name", value: "DEPOSITO" }],
    ["a name with a space before it", { kind: "name", value: " deposito" }],
    ["a name with two spaces in it", { kind: "name", value: "deposito  exemplo" }],
    ["an empty name", { kind: "name", value: "" }],
    ["a name with no letter or digit", { kind: "name", value: "***" }],
    ["a tax number of 10 digits", { kind: "tax-number", value: "0".repeat(10) }],
    ["a tax number of 12 digits", { kind: "tax-number", value: "0".repeat(12) }],
    ["a tax number of 13 digits", { kind: "tax-number", value: "0".repeat(13) }],
    ["a tax number of 15 digits", { kind: "tax-number", value: "0".repeat(15) }],
    ["a tax number as it is printed", { kind: "tax-number", value: "00.000.000/0001-91" }],
    ["a tax number with a letter", { kind: "tax-number", value: "0000000001x" }],
    ["a tax number with something before it", { kind: "tax-number", value: " 00000000011" }],
    ["a tax number with something after it", { kind: "tax-number", value: "00000000000191\n" }],
    ["an empty tax number", { kind: "tax-number", value: "" }],
    ["an empty chat sender", { kind: "chat-sender", source: "wacli", value: "" }],
    ["a blank chat sender", { kind: "chat-sender", source: "wacli", value: " \t" }],
  ])("refuses %s, naming it", (_what, identifier) => {
    const refused = refusal({ reason: "malformed-identifier", identifier });

    expect(recordPerson(peopleOf(depot()), person("client", "Cliente", clientChat, identifier))).toEqual(refused);
    expect(addIdentifier(peopleOf(depot()), "depot", identifier)).toEqual(refused);
  });

  it.each<[string, Identifier]>([
    ["a tax number of 11 digits", { kind: "tax-number", value: "00000000011" }],
    ["a tax number of 14 digits", { kind: "tax-number", value: "00000000000272" }],
    ["a name that is its own key", { kind: "name", value: "loja 2 irmaos" }],
    ["a name made only of what kind of company it is", { kind: "name", value: "s a" }],
    ["a name of digits only", { kind: "name", value: "00000000000272" }],
    ["a chat sender of any text", { kind: "chat-sender", source: "wacli", value: " x " }],
  ])("accepts %s", (_what, identifier) => {
    expect(accepted(addIdentifier(peopleOf(depot()), "depot", identifier))).toEqual([
      person("depot", "Depósito Exemplo Ltda", depotName, depotTax, identifier),
    ]);
  });

  it("names an unknown person before a malformed identifier", () => {
    expect(addIdentifier(peopleOf(depot()), "client", { kind: "name", value: "" })).toEqual(
      refusal({ reason: "unknown-person", person: "client" }),
    );
  });

  it("removes an identifier given by mistake, which can then be given to another person", () => {
    const removed = accepted(removeIdentifier(peopleOf(contractor(), depot()), "depot", depotName));

    expect(removed).toEqual([contractor(), person("depot", "Depósito Exemplo Ltda", depotTax)]);
    expect(personOf(removed, depotName)).toBeUndefined();
    expect(accepted(addIdentifier(removed, "contractor", depotName))).toEqual([
      person("contractor", "Empreiteiro Inventado", contractorChat, depotName),
      person("depot", "Depósito Exemplo Ltda", depotTax),
    ]);
  });

  it("removes only the identifier named, of that kind and source", () => {
    const asName = { kind: "name", value: depotTax.value } as const;
    const people = peopleOf(person("depot", "Depósito", depotTax, asName, contractorChat));

    expect(accepted(removeIdentifier(people, "depot", asName))).toEqual([
      person("depot", "Depósito", depotTax, contractorChat),
    ]);
    expect(removeIdentifier(people, "depot", { ...contractorChat, source: elsewhere })).toEqual(
      refusal({ reason: "identifier-not-held", identifier: { ...contractorChat, source: elsewhere }, person: "depot" }),
    );
  });

  it("refuses to remove an identifier the person does not hold, also one another person holds", () => {
    const people = peopleOf(contractor(), depot());

    expect(removeIdentifier(people, "depot", clientChat)).toEqual(
      refusal({ reason: "identifier-not-held", identifier: clientChat, person: "depot" }),
    );
    expect(removeIdentifier(people, "depot", contractorChat)).toEqual(
      refusal({ reason: "identifier-not-held", identifier: contractorChat, person: "depot" }),
    );
  });

  it("renames a person, who keeps their identifiers", () => {
    const people = accepted(renamePerson(peopleOf(contractor(), depot()), "depot", "Depósito Inventado"));

    expect(people).toEqual([contractor(), person("depot", "Depósito Inventado", depotName, depotTax)]);
  });

  it("renames a person from the name they have, and refuses, before the new name, one who no longer has it", () => {
    const people = peopleOf(contractor(), depot());

    expect(renameFrom(people, "depot", "Depósito Exemplo Ltda", "Depósito Inventado")).toEqual(
      renamePerson(people, "depot", "Depósito Inventado"),
    );
    for (const [replaces, name] of [
      ["Depósito Exemplo", "Depósito Inventado"],
      ["depósito exemplo ltda", ""],
    ]) {
      expect(renameFrom(people, "depot", String(replaces), String(name))).toEqual(
        refusal({ reason: "name-changed", person: "depot" }),
      );
    }
    expect(renameFrom(people, "depot", "Depósito Exemplo Ltda", " ")).toEqual(
      refusal({ reason: "malformed-name", person: "depot" }),
    );
    expect(renameFrom(people, "client", "Cliente", "Outro")).toEqual(
      refusal({ reason: "unknown-person", person: "client" }),
    );
  });

  it.each(["", "  ", "n".repeat(longestName + 1)])("refuses to rename a person to %j", (name) => {
    expect(renamePerson(peopleOf(depot()), "depot", name)).toEqual(
      refusal({ reason: "malformed-name", person: "depot" }),
    );
  });

  it("refuses to change a person it does not know", () => {
    const people = peopleOf(depot());
    const unknown = refusal({ reason: "unknown-person", person: "client" });

    expect(addIdentifier(people, "client", clientChat)).toEqual(unknown);
    expect(removeIdentifier(people, "client", depotTax)).toEqual(unknown);
    expect(renamePerson(people, "client", "Cliente")).toEqual(unknown);
  });

  type Change =
    | {
        readonly change: "record";
        readonly person: number;
        readonly name: string;
        readonly identifiers: readonly number[];
      }
    | { readonly change: "add" | "remove"; readonly person: number; readonly identifier: number }
    | { readonly change: "rename"; readonly person: number; readonly name: string };

  const pool: readonly Identifier[] = [
    contractorChat,
    clientChat,
    depotName,
    depotTax,
    clientName,
    clientTax,
    { kind: "name", value: "Not A Key" },
  ];

  const someChange: fc.Arbitrary<Change> = fc.oneof(
    fc.record({
      change: fc.constant("record" as const),
      person: fc.nat(3),
      name: fc.constantFrom("Pessoa Inventada", " "),
      identifiers: fc.array(fc.nat(pool.length - 1), { maxLength: 3 }),
    }),
    fc.record({ change: fc.constantFrom("add" as const, "remove" as const), person: fc.nat(3), identifier: fc.nat(6) }),
    fc.record({ change: fc.constant("rename" as const), person: fc.nat(3), name: fc.constantFrom("Outro Nome", "") }),
  );

  /** The change made through the real functions. */
  function made(people: People, change: Change) {
    const id = `p${change.person}`;
    switch (change.change) {
      case "record":
        return recordPerson(
          people,
          person(id, change.name, ...change.identifiers.map((each) => pool[each] as Identifier)),
        );
      case "add":
        return addIdentifier(people, id, pool[change.identifier] as Identifier);
      case "remove":
        return removeIdentifier(people, id, pool[change.identifier] as Identifier);
      case "rename":
        return renamePerson(people, id, change.name);
    }
  }

  /** Who holds each identifier of the pool, by the plain rule: an identifier is given only when no one holds it. */
  type Model = { readonly people: ReadonlyMap<string, string>; readonly holders: ReadonlyMap<number, string> };

  /** The model with the identifiers of the pool at `indexes` given to `id`, when each is well formed, free and given once. */
  function given(model: Model, id: string, indexes: readonly number[]): Model | undefined {
    const free = indexes.every(
      (each, at) => !model.holders.has(each) && each !== pool.length - 1 && indexes.indexOf(each) === at,
    );
    return free
      ? { ...model, holders: new Map([...model.holders, ...indexes.map((each) => [each, id] as const)]) }
      : undefined;
  }

  /** The model with the person `id` shown as `name`, when the name is not blank. */
  const named = (model: Model, id: string, name: string): Model | undefined =>
    name.trim() === "" ? undefined : { ...model, people: new Map(model.people).set(id, name) };

  /** The model after `change`, or nothing when the plain rule refuses it. */
  function expected(model: Model, change: Change): Model | undefined {
    const id = `p${change.person}`;
    const known = model.people.has(id);
    switch (change.change) {
      case "record": {
        const recorded = known ? undefined : named(model, id, change.name);
        return recorded && given(recorded, id, change.identifiers);
      }
      case "add":
        return known ? given(model, id, [change.identifier]) : undefined;
      case "remove":
        return model.holders.get(change.identifier) === id
          ? { ...model, holders: new Map([...model.holders].filter(([each]) => each !== change.identifier)) }
          : undefined;
      case "rename":
        return known ? named(model, id, change.name) : undefined;
    }
  }

  it("accepts a change exactly when the plain rule allows it, after any sequence of changes, never changing what it was given", () => {
    fc.assert(
      fc.property(fc.array(someChange, { maxLength: 16 }), (changes) => {
        let people: People = [];
        let model: Model = { people: new Map(), holders: new Map() };
        for (const change of changes) {
          const before = structuredClone(people);
          const outcome = made(people, change);
          const next = expected(model, change);

          expect(people).toEqual(before);
          expect(outcome.ok).toBe(next !== undefined);
          people = outcome.ok ? outcome.value : people;
          model = next ?? model;
          expect(people.map(({ id, name }) => [id, name])).toEqual([...model.people]);
          for (const [index, identifier] of pool.entries()) {
            expect(personOf(people, identifier)?.id).toBe(model.holders.get(index));
          }
        }
      }),
    );
  });
});

describe("accept-own-side: the record under the business's own side is kept as any person's", () => {
  it("records a person whose id is the business's own side by the rules of every person, whatever their name", () => {
    expect(accepted(recordPerson(peopleOf(depot()), person(ownSide, "Empreiteiro Inventado")))).toEqual([
      depot(),
      person(ownSide, "Empreiteiro Inventado"),
    ]);
    expect(recordPerson([], person(ownSide, ""))).toEqual(refusal({ reason: "malformed-name", person: ownSide }));
    expect(recordPerson(peopleOf(depot()), person(ownSide, "Dona", depotTax))).toEqual(
      refusal({ reason: "identifier-taken", identifier: depotTax, person: "depot" }),
    );
  });
});

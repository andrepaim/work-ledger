import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Appearance, appearancesOf } from "../../src/core/appearances.ts";
import { emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { emptyConversations } from "../../src/core/conversation.ts";
import { everyone, type Someone } from "../../src/core/everyone.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { emptyLedger } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { type Identifier, type People, type Person, personOf, recordPerson } from "../../src/core/people.ts";
import {
  type Action,
  type Books,
  type Change,
  type Command,
  decide,
  type Proposal,
  type ProposalState,
} from "../../src/core/proposals.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import {
  nameInsideId,
  proposedPersonId,
  proposeWhoIsWho,
  shownTogetherId,
  type WhoIsWhoReport,
  type WhoIsWhoRule,
} from "../../src/core/who-is-who.ts";
import { kitchen } from "../connectors/wacli-support.ts";
import { hashOf } from "./conversation-support.ts";
import { type Generated, readFile, receipt } from "./reading-support.ts";
import { accepted, fridayMovements, reading } from "./support.ts";

// Invented people and the invented ways they appear: a supplier's short name on a bank transfer, its longer name with a
// tax number on receipts, and others. Every id, name, tax number and amount is invented.

const name = (value: string): Identifier => ({ kind: "name", value });
const tax = (value: string): Identifier => ({ kind: "tax-number", value });
const chat = (value: string): Identifier => ({ kind: "chat-sender", source: "wacli", value });

const central = name("deposito central");
const centralSul = name("deposito central materiais sul");
const depotTax = tax("00000000000191");
const worksTax = tax("00000000000272");
const clientTax = tax("00000000011");
const worksName = name("obras inventadas");
const clientName = name("cliente inventado");

/** Someone in the chat under `sender`, shown with `names`. */
const inChat = (sender: Identifier, ...names: readonly string[]): Appearance => ({
  in: "chat",
  identifiers: [sender],
  names,
  messages: 1,
  first: "2026-01-09T15:05:10Z",
  last: "2026-01-09T15:05:10Z",
  conversations: [kitchen],
});

/** A counterparty of the bank under the key `key`, written as `names`. */
const inBank = (key: Identifier, ...names: readonly string[]): Appearance => ({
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
const inDocuments = (identifiers: readonly [Identifier, ...Identifier[]], ...names: readonly string[]): Appearance => ({
  in: "documents",
  identifiers,
  names,
  taxNumber: identifiers[0].kind === "tax-number" ? identifiers[0].value : undefined,
  asReceiver: 1,
  asPayer: 0,
  files: [hashOf(1)],
});

const depot: Person = { id: "depot", name: "Depósito Central", identifiers: [depotTax] };
const works: Person = { id: "works", name: "Obras Inventadas", identifiers: [worksName] };
const client: Person = { id: "client", name: "Cliente Inventado", identifiers: [clientName] };

/** The people recorded in turn, each of which must be accepted. */
const peopleOf = (...persons: readonly Person[]): People =>
  persons.reduce<People>((people, person) => accepted(recordPerson(people, person)), []);

const books = (people: People = [], proposals: readonly Proposal[] = []): Books => ({
  ledger: emptyLedger,
  bank: emptyBank,
  people,
  proposals,
});

/** The identifier a proposal of who is who gets: `who-is-who:` and its parts in JSON. */
const idOf = (...parts: readonly unknown[]) => `who-is-who:${JSON.stringify(parts)}`;

const suggested = (id: string, changes: readonly Change[]): Proposal => ({
  id,
  state: "suggested",
  version: 1,
  changes,
  decisions: [],
});

/** The proposal to give `person` the identifier an appearance of theirs carries. */
const giving = (person: string, identifier: Identifier) =>
  suggested(idOf("shown-together", person, identifier), [{ kind: "add-identifier", person, identifier }]);

/** The proposal, found by the keys `keys` in the order of their code units, to give `person` the `identifiers`. */
const joining = (keys: readonly [string, string], person: string, ...identifiers: readonly Identifier[]) =>
  suggested(
    idOf("name-inside", ...keys),
    identifiers.map((identifier) => ({ kind: "add-identifier", person, identifier })),
  );

/** The proposal, found by the keys `keys` in the order of their code units, to record `person`. */
const recording = (keys: readonly [string, string], person: Person) =>
  suggested(idOf("name-inside", ...keys), [{ kind: "record-person", person }]);

type Counts = Readonly<Partial<Record<WhoIsWhoRule, number>>>;

/** What proposing reports, with nothing done unless `fields` says otherwise. */
const report = (
  fields: { readonly entries?: number; readonly proposed?: Counts; readonly alreadyProposed?: Counts } & {
    readonly fitsMoreThanOne?: number;
  },
): WhoIsWhoReport => ({
  entries: fields.entries ?? 0,
  proposed: { "shown-together": 0, "name-inside": 0, ...fields.proposed },
  alreadyProposed: { "shown-together": 0, "name-inside": 0, ...fields.alreadyProposed },
  fitsMoreThanOne: fields.fitsMoreThanOne ?? 0,
});

/** A decision that takes no changes of its own. */
type Verdict = Exclude<Action, "correct">;

/** The operator's decision to `action` the proposal, at the version it has. */
const decision = (proposal: Proposal, action: Verdict): Command => ({
  id: `${action}-${proposal.id}`,
  proposal: proposal.id,
  expectedVersion: proposal.version,
  author: "operator",
  at: "2026-01-12T18:00:00-03:00",
  action,
});

describe("accept-who-shown-together: an identifier a person's appearance carries and nobody holds is proposed for that person", () => {
  it("proposes giving a person the name read beside their tax number, and the tax number read beside their name, one proposal each holding that single change", () => {
    const depotRead = inDocuments([depotTax, central], "Depósito Central Ltda");
    const clientRead = inDocuments([clientTax, clientName], "Cliente Inventado");
    const start = books(peopleOf(depot, client));

    expect(proposeWhoIsWho(start, [depotRead, clientRead])).toEqual({
      books: { ...start, proposals: [giving("depot", central), giving("client", clientTax)] },
      report: report({ entries: 2, proposed: { "shown-together": 2 } }),
    });
  });

  it("names the proposal after the person's id and the identifier", () => {
    const [proposal] = proposeWhoIsWho(books(peopleOf(depot)), [inDocuments([depotTax, central])]).books.proposals;

    expect(proposal?.id).toBe('who-is-who:["shown-together","depot",{"kind":"name","value":"deposito central"}]');
    expect(shownTogetherId("depot", central)).toBe(proposal?.id);
  });

  it("proposes in the order of the people, of their appearances and of the identifiers each carries", () => {
    const other = name("deposito central sul");
    const first = inDocuments([depotTax, central, other], "Depósito Central", "Depósito Central Sul");
    const second = inDocuments([tax("00000000000353"), centralSul], "Depósito Central Materiais Sul");
    const depotBoth: Person = { ...depot, identifiers: [depotTax, tax("00000000000353")] };
    const clientRead = inDocuments([clientTax, clientName], "Cliente Inventado");

    expect(
      proposeWhoIsWho(books(peopleOf(client, depotBoth)), [first, second, clientRead]).books.proposals.map(
        (each) => each.id,
      ),
    ).toEqual(
      [giving("client", clientTax), giving("depot", central), giving("depot", other), giving("depot", centralSul)].map(
        (each) => each.id,
      ),
    );
  });

  it("proposes an identifier once for a person, though several of their appearances carry it, and counts it once", () => {
    const twoTaxes: Person = { ...depot, identifiers: [depotTax, tax("00000000000353")] };
    const listed = [inDocuments([depotTax, central]), inDocuments([tax("00000000000353"), central])];

    expect(proposeWhoIsWho(books(peopleOf(twoTaxes)), listed)).toEqual({
      books: books(peopleOf(twoTaxes), [giving("depot", central)]),
      report: report({ entries: 1, proposed: { "shown-together": 1 } }),
    });
  });

  it("proposes the same identifier for each person whose appearance carries it, for a person to choose", () => {
    const listed = [inDocuments([depotTax, clientName]), inDocuments([worksTax, worksName, clientName])];
    const worksByTax: Person = { ...works, identifiers: [worksTax] };

    expect(proposeWhoIsWho(books(peopleOf(depot, worksByTax)), listed).books.proposals).toEqual([
      giving("depot", clientName),
      giving("works", worksName),
      giving("works", clientName),
    ]);
  });

  it("proposes nothing a person holds already, and nothing from an appearance of nobody's or one more than one person's", () => {
    const held = inDocuments([depotTax], "Depósito Central");
    const nobodys = inDocuments([clientTax, clientName], "Cliente Inventado");
    const ambiguous = inDocuments([depotTax, worksName, centralSul], "Obras Inventadas");
    const start = books(peopleOf(depot, works));

    expect(proposeWhoIsWho(start, [held, nobodys, ambiguous])).toEqual({
      books: start,
      report: report({ entries: 4 }),
    });
    expect(proposeWhoIsWho(start, [held, nobodys, ambiguous]).books).toBe(start);
  });
});

describe("accept-who-name-inside: two entries, at least one nobody's, are proposed as the same when a name key of one has every word of the other's, in order", () => {
  it("proposes giving a person every identifier, in order, of an entry of nobody's whose name has every word of a name the person holds", () => {
    const read = inDocuments([depotTax, centralSul], "Depósito Central Materiais Sul Ltda");
    const centralDepot: Person = { id: "central", name: "Depósito Central", identifiers: [central] };
    const start = books(peopleOf(centralDepot));

    expect(proposeWhoIsWho(start, [read])).toEqual({
      books: { ...start, proposals: [joining([central.value, centralSul.value], "central", depotTax, centralSul)] },
      report: report({ entries: 2, proposed: { "name-inside": 1 } }),
    });
  });

  it("names the proposal after the two keys that matched, in the order of their code units", () => {
    const centralDepot: Person = { id: "central", name: "Depósito Central", identifiers: [central] };
    const [proposal] = proposeWhoIsWho(books(peopleOf(centralDepot)), [inBank(centralSul)]).books.proposals;

    expect(proposal?.id).toBe('who-is-who:["name-inside","deposito central","deposito central materiais sul"]');
    expect(nameInsideId("deposito central", "deposito central materiais sul")).toBe(proposal?.id);
    expect(nameInsideId("deposito central materiais sul", "deposito central")).toBe(proposal?.id);
  });

  it("proposes it when the person's name is the longer, and finds the person's names in their appearances too", () => {
    const longer: Person = { id: "longer", name: "Depósito Central Materiais Sul", identifiers: [centralSul] };
    const byAppearance = inDocuments([depotTax, centralSul], "Depósito Central Materiais Sul");

    expect(proposeWhoIsWho(books(peopleOf(longer)), [inBank(central, "DEPOSITO CENTRAL")]).books.proposals).toEqual([
      joining([central.value, centralSul.value], "longer", central),
    ]);
    expect(
      proposeWhoIsWho(books(peopleOf(depot)), [byAppearance, inBank(central, "DEPOSITO CENTRAL")]).books.proposals,
    ).toEqual([giving("depot", centralSul), joining([central.value, centralSul.value], "depot", central)]);
  });

  it("proposes recording one person with every identifier of two entries of nobody's, in the order of the list, named and identified by the earlier", () => {
    const banked = inBank(central, "DEPOSITO CENTRAL");
    const read = inDocuments([depotTax, centralSul], "Depósito Central Materiais Sul Ltda");
    const person: Person = {
      id: 'person:{"kind":"name","value":"deposito central"}',
      name: "DEPOSITO CENTRAL",
      identifiers: [central, depotTax, centralSul],
    };

    expect(proposeWhoIsWho(books(), [banked, read])).toEqual({
      books: books([], [recording([central.value, centralSul.value], person)]),
      report: report({ entries: 2, proposed: { "name-inside": 1 } }),
    });
  });

  it("names the person by the later entry when the earlier has no name, and by the earlier's key when neither has", () => {
    const unnamed = inDocuments([depotTax, central]);
    const banked = inBank(centralSul, "DEPOSITO CENTRAL MATERIAIS SUL");
    const alsoUnnamed = inDocuments([worksTax, centralSul]);
    const personOfTax = 'person:{"kind":"tax-number","value":"00000000000191"}';
    const keys = [central.value, centralSul.value] as const;

    expect(proposeWhoIsWho(books(), [unnamed, banked]).books.proposals).toEqual([
      recording(keys, {
        id: personOfTax,
        name: "DEPOSITO CENTRAL MATERIAIS SUL",
        identifiers: [depotTax, central, centralSul],
      }),
    ]);
    expect(proposeWhoIsWho(books(), [unnamed, alsoUnnamed]).books.proposals).toEqual([
      recording(keys, {
        id: personOfTax,
        name: "deposito central",
        identifiers: [depotTax, central, worksTax, centralSul],
      }),
    ]);
  });

  it("finds the words of the shorter in the longer in the same order, not necessarily side by side, and a repeated word only as often as it comes", () => {
    const apart = name("deposito sul");
    const twice = name("central central");

    expect(
      proposeWhoIsWho(books(), [inBank(apart), inBank(centralSul)]).books.proposals.map((each) => each.id),
    ).toEqual([idOf("name-inside", centralSul.value, apart.value)]);
    expect(proposeWhoIsWho(books(), [inBank(twice), inBank(centralSul)]).books.proposals).toEqual([]);
    expect(
      proposeWhoIsWho(books(), [inBank(twice), inBank(name("central deposito central"))]).books.proposals,
    ).toHaveLength(1);
  });

  it.each<[string, readonly (readonly string[])[], readonly string[]]>([
    ["a key of one word, though the other starts with it", [], ["deposito", "deposito central"]],
    ["a key of one word, held by a person", [["deposito"]], ["deposito central"]],
    ["the words out of order", [], ["central deposito", "deposito central materiais"]],
    ["a word of the shorter missing from the longer", [], ["deposito central", "deposito materiais sul"]],
    ["two people, the name of one inside the other's", [["deposito central"], ["deposito central materiais"]], []],
    ["an entry alone, whose key is inside only itself", [], ["deposito central"]],
    ["a person alone, whose keys are inside each other", [["deposito central", "deposito central sul"]], []],
  ])("proposes nothing for %s", (_what, held, banked) => {
    const people = peopleOf(
      ...held.map((keys, index) => ({ id: `p${index}`, name: `Pessoa ${index}`, identifiers: keys.map(name) })),
    );
    const start = books(people);
    const listed = banked.map((key) => inBank(name(key), key));

    expect(proposeWhoIsWho(start, listed)).toEqual({
      books: start,
      report: report({ entries: held.length + banked.length }),
    });
  });

  it("proposes by both rules a name a person's appearance carries that an entry of nobody's bears, and refuses the second confirmed", () => {
    const read = inDocuments([depotTax, central], "Depósito Central");
    const banked = inBank(central, "DEPOSITO CENTRAL");
    const proposed = proposeWhoIsWho(books(peopleOf(depot)), [banked, read]).books;
    const [shown, inside] = proposed.proposals as [Proposal, Proposal];
    const first = accepted(decide(proposed, decision(shown, "confirm")));

    expect(proposed.proposals).toEqual([
      giving("depot", central),
      joining([central.value, central.value], "depot", central),
    ]);
    expect(decide(first, decision(inside, "confirm"))).toEqual({
      ok: false,
      refusal: {
        reason: "change-refused",
        index: 0,
        refusal: { reason: "identifier-taken", identifier: central, person: "depot" },
      },
    });
  });

  it("never proposes an appearance more than one person's, whatever its names", () => {
    const ambiguous = inDocuments([depotTax, worksName, centralSul], "Depósito Central Materiais Sul");
    const start = books(peopleOf(depot, works));

    expect(proposeWhoIsWho(start, [ambiguous, inBank(central, "DEPOSITO CENTRAL")])).toEqual({
      books: start,
      report: report({ entries: 4 }),
    });
  });

  it("takes as a name only an identifier of a name, though another reads like one", () => {
    const sender = inChat(chat("deposito central"), "Depósito Central");

    expect(proposeWhoIsWho(books(), [sender, inBank(centralSul)])).toEqual({
      books: books(),
      report: report({ entries: 2 }),
    });
  });

  it("proposes none of the matches of an entry whose name fits more than one, and counts that entry apart", () => {
    const banked = inBank(central, "DEPOSITO CENTRAL");
    const sul = inDocuments([depotTax, centralSul], "Depósito Central Materiais Sul");
    const norte = inDocuments([worksTax, name("deposito central norte")], "Depósito Central Norte");

    expect(proposeWhoIsWho(books(), [banked, sul, norte])).toEqual({
      books: books(),
      report: report({ entries: 3, fitsMoreThanOne: 1 }),
    });
  });

  it("counts a person whose name fits more than one entry apart, and still proposes a pair elsewhere", () => {
    const centralDepot: Person = { id: "central", name: "Depósito Central", identifiers: [central] };
    const sul = inBank(centralSul, "DEPOSITO CENTRAL MATERIAIS SUL");
    const norte = inBank(name("deposito central norte"), "DEPOSITO CENTRAL NORTE");
    const works1 = inBank(worksName, "OBRAS INVENTADAS");
    const works2 = inDocuments([worksTax, name("obras inventadas reunidas")], "Obras Inventadas Reunidas");
    const start = books(peopleOf(centralDepot));

    expect(proposeWhoIsWho(start, [sul, norte, works1, works2])).toEqual({
      books: {
        ...start,
        proposals: [
          recording([worksName.value, "obras inventadas reunidas"], {
            id: 'person:{"kind":"name","value":"obras inventadas"}',
            name: "OBRAS INVENTADAS",
            identifiers: [worksName, worksTax, name("obras inventadas reunidas")],
          }),
        ],
      },
      report: report({ entries: 5, proposed: { "name-inside": 1 }, fitsMoreThanOne: 1 }),
    });
  });

  it("proposes by the rule of what is shown together first, then by names, each in the order of the list", () => {
    const worksPerson: Person = { ...works, identifiers: [worksTax] };
    const worksRead = inDocuments([worksTax, worksName], "Obras Inventadas");
    const worksBanked = inBank(name("obras inventadas reunidas"), "OBRAS INVENTADAS REUNIDAS");
    const centralBanked = inBank(central, "DEPOSITO CENTRAL");
    const centralRead = inDocuments([depotTax, centralSul], "Depósito Central Materiais Sul");
    const clientBanked = inBank(clientName, "CLIENTE INVENTADO");
    const clientRead = inDocuments([clientTax, name("cliente inventado silva")], "Cliente Inventado Silva");
    const listed = [centralBanked, clientBanked, worksBanked, centralRead, worksRead, clientRead];

    expect(proposeWhoIsWho(books(peopleOf(worksPerson)), listed).books.proposals.map((each) => each.id)).toEqual([
      idOf("shown-together", "works", worksName),
      idOf("name-inside", worksName.value, "obras inventadas reunidas"),
      idOf("name-inside", central.value, centralSul.value),
      idOf("name-inside", clientName.value, "cliente inventado silva"),
    ]);
  });
});

describe("accept-who-proposed-once: a finding is proposed under an identifier derived from it, once, whatever the state of its proposal", () => {
  const banked = () => inBank(central, "DEPOSITO CENTRAL");
  const read = () => inDocuments([depotTax, centralSul], "Depósito Central Materiais Sul Ltda");
  const listed = () => [banked(), read(), inDocuments([clientTax, clientName], "Cliente Inventado")];
  const start = () => books(peopleOf(client));

  it("gives a pair the same identifier whichever of its entries is listed first", () => {
    const one = proposeWhoIsWho(books(), [banked(), read()]).books.proposals;
    const other = proposeWhoIsWho(books(), [read(), banked()]).books.proposals;

    expect(one.map((each) => each.id)).toEqual(other.map((each) => each.id));
    expect(one.map((each) => each.id)).toEqual([idOf("name-inside", central.value, centralSul.value)]);
  });

  it("derives the person's id from the identifier alone, in a fixed form whatever the order of its fields", () => {
    const sender = chat("5500000000001@s.whatsapp.net");

    expect(proposedPersonId(central)).toBe('person:{"kind":"name","value":"deposito central"}');
    expect(proposedPersonId({ value: "00000000000191", kind: "tax-number" })).toBe(
      'person:{"kind":"tax-number","value":"00000000000191"}',
    );
    expect(proposedPersonId({ value: sender.value, kind: "chat-sender", source: "wacli" })).toBe(
      'person:{"kind":"chat-sender","source":"wacli","value":"5500000000001@s.whatsapp.net"}',
    );
    expect(shownTogetherId("depot", { value: "00000000000191", kind: "tax-number" })).toBe(
      'who-is-who:["shown-together","depot",{"kind":"tax-number","value":"00000000000191"}]',
    );
  });

  it("changes neither the ledger, the bank nor the people, and keeps the proposals already there before the new ones", () => {
    const earlier = suggested("earlier", [
      { kind: "rename-person", person: "client", replaces: "Cliente Antigo", name: "Cliente" },
    ]);
    const before = books(peopleOf(client), [earlier]);
    const after = proposeWhoIsWho(before, listed()).books;

    expect(after.ledger).toBe(before.ledger);
    expect(after.bank).toBe(before.bank);
    expect(after.people).toBe(before.people);
    expect(after.proposals.map((each) => each.id)).toEqual([
      "earlier",
      idOf("shown-together", "client", clientTax),
      idOf("name-inside", central.value, centralSul.value),
    ]);
  });

  it("proposes nothing when proposing again, gives back the same books, and counts what was proposed already by rule", () => {
    const once = proposeWhoIsWho(start(), listed());
    const again = proposeWhoIsWho(once.books, listed());

    expect(once.report).toEqual(report({ entries: 3, proposed: { "shown-together": 1, "name-inside": 1 } }));
    expect(again.books).toBe(once.books);
    expect(again.report).toEqual(report({ entries: 3, alreadyProposed: { "shown-together": 1, "name-inside": 1 } }));
  });

  it.each<ProposalState>(["suggested", "pending", "confirmed", "corrected", "rejected"])(
    "leaves a proposal of the same finding exactly as it is when it is %s, and adds none",
    (state) => {
      const once = proposeWhoIsWho(start(), listed()).books;
      const decided = { ...once, proposals: once.proposals.map((each) => ({ ...each, state, version: 2 })) };

      expect(proposeWhoIsWho(decided, listed()).books).toBe(decided);
    },
  );

  it("does not make again a proposal the operator rejected, from either side, and still proposes a finding made since", () => {
    const once = proposeWhoIsWho(start(), listed()).books;
    const rejected = once.proposals.reduce(
      (current, each) => accepted(decide(current, decision(each, "reject"))),
      once,
    );
    const worksRead = inDocuments([worksTax, worksName], "Obras Inventadas");
    const worksBanked = inBank(name("obras inventadas reunidas"), "OBRAS INVENTADAS REUNIDAS");
    const again = proposeWhoIsWho(rejected, [read(), worksBanked, banked(), listed()[2] as Appearance, worksRead]);

    expect(again.books.proposals.slice(0, 2)).toEqual(rejected.proposals);
    expect(again.books.proposals.map((each) => each.state)).toEqual(["rejected", "rejected", "suggested"]);
    expect(again.books.proposals[2]?.id).toBe(idOf("name-inside", worksName.value, "obras inventadas reunidas"));
    expect(again.report).toEqual(
      report({
        entries: 5,
        proposed: { "name-inside": 1 },
        alreadyProposed: { "shown-together": 1, "name-inside": 1 },
      }),
    );
  });

  it("accept-undo-is-a-decision: does not make again a proposal whose rejection was undone, which waits as it is", () => {
    const once = proposeWhoIsWho(start(), listed()).books;
    const undone = once.proposals.reduce((current, each) => {
      const rejected = accepted(decide(current, decision(each, "reject")));
      const proposal = rejected.proposals.find(({ id }) => id === each.id) as Proposal;
      return accepted(decide(rejected, decision(proposal, "undo")));
    }, once);
    const again = proposeWhoIsWho(undone, listed());

    expect(undone.proposals.map((each) => [each.state, each.version])).toEqual(
      once.proposals.map(() => ["suggested", 3]),
    );
    expect(again.books).toBe(undone);
  });

  it("counts every entry it looked at: the people, the ambiguous and everyone else", () => {
    const ambiguous = inDocuments([depotTax, worksName], "Obras Inventadas");

    expect(proposeWhoIsWho(books(peopleOf(depot, works)), [ambiguous, inBank(clientName)]).report).toEqual(
      report({ entries: 4 }),
    );
  });
});

/** The books after confirming `proposal` on `start`, which must be accepted. */
const confirmed = (start: Books, proposal: Proposal) => accepted(decide(start, decision(proposal, "confirm")));

describe("accept-who-confirmed: confirming a proposal of who is who makes the entries one person's", () => {
  it("runs from a bank counterparty's short name and the same supplier's longer name and tax number on two receipts, to one person", () => {
    const paidDepot: Movement = {
      ...fridayMovements()[2],
      transaction: "00000000-0000-4000-8000-000000000106",
      counterparty: "DEPOSITO CENTRAL",
    };
    const bank = accepted(recordImport(emptyBank, reading("saturday", [paidDepot])));
    const receiver: Draft["receiver"] = {
      name: { state: "read", value: "Depósito Central Materiais Ltda", excerpt: "Depósito Central Materiais Ltda" },
      taxNumber: { state: "read", value: "00.000.000/0001-91", excerpt: "CNPJ 00.000.000/0001-91" },
    };
    const readings: readonly ReadingRecord[] = [1, 2].map((n) =>
      readFile(hashOf(n), accepted(checkedReading({ ...receipt, receiver }))),
    );
    const listed = appearancesOf(emptyConversations, bank, readings).appearances;
    const materiais = name("deposito central materiais");
    const person: Person = {
      id: 'person:{"kind":"name","value":"deposito central"}',
      name: "DEPOSITO CENTRAL",
      identifiers: [central, depotTax, materiais],
    };

    const proposed = proposeWhoIsWho(books(), listed);
    expect(listed.map((each) => each.identifiers)).toEqual([[central], [depotTax, materiais]]);
    expect(proposed.books.proposals).toEqual([recording([central.value, materiais.value], person)]);
    expect(proposed.report).toEqual(report({ entries: 2, proposed: { "name-inside": 1 } }));

    const decided = confirmed(proposed.books, recording([central.value, materiais.value], person));
    expect(decided.people).toEqual([person]);
    expect(everyone(decided.people, listed)).toEqual([{ as: "person", person, appearances: listed }]);
    expect(proposeWhoIsWho(decided, listed)).toEqual({ books: decided, report: report({ entries: 1 }) });
  });

  it("gives a person the identifiers of the entry of nobody's, so that its appearances are theirs and nothing more is proposed", () => {
    const centralDepot: Person = { id: "central", name: "Depósito Central", identifiers: [central] };
    const read = inDocuments([depotTax, centralSul], "Depósito Central Materiais Sul Ltda");
    const proposed = proposeWhoIsWho(books(peopleOf(centralDepot)), [read]).books;
    const decided = confirmed(proposed, proposed.proposals[0] as Proposal);
    const after = { ...centralDepot, identifiers: [central, depotTax, centralSul] };

    expect(decided.people).toEqual([after]);
    expect(everyone(decided.people, [read])).toEqual([{ as: "person", person: after, appearances: [read] }]);
    expect(proposeWhoIsWho(decided, [read])).toEqual({ books: decided, report: report({ entries: 1 }) });
  });
});

// A small pool of identifiers and of words, so that appearances share identifiers, people hold some of them, and the
// name keys are often inside each other.

const chats: readonly Identifier[] = [chat("5500000000001@s.whatsapp.net")];
const keys: readonly Identifier[] = [
  "deposito",
  "deposito central",
  "central deposito",
  "deposito central sul",
  "deposito materiais",
  "central materiais sul",
  "obras inventadas",
].map(name);
const taxes: readonly Identifier[] = [depotTax, worksTax, clientTax];
const pool: readonly Identifier[] = [...chats, ...keys, ...taxes];

const someNames = (fewest: number) =>
  fc.array(fc.constantFrom("Depósito Central", "DEPOSITO", "Obras Inventadas"), { minLength: fewest, maxLength: 2 });

/** The appearances of a world in the fixed order of the list, each way of appearing once in its place. */
const someAppearances = fc
  .record({
    chat: fc.uniqueArray(fc.record({ under: fc.constantFrom(...chats), names: someNames(0) }), {
      selector: (each) => each.under.value,
      maxLength: 1,
    }),
    bank: fc.uniqueArray(fc.record({ under: fc.constantFrom(...keys), names: someNames(1) }), {
      selector: (each) => each.under.value,
      maxLength: 4,
    }),
    documents: fc.uniqueArray(
      fc.oneof(
        fc.record({ under: fc.constantFrom(...taxes), keys: fc.subarray([...keys]), names: someNames(0) }),
        fc.record({ under: fc.constantFrom(...keys), keys: fc.constant([]), names: someNames(1) }),
      ),
      { selector: (each) => each.under.value, maxLength: 5 },
    ),
  })
  .map(({ chat: chatted, bank, documents }) => [
    ...chatted.map(({ under, names: shown }) => inChat(under, ...shown)),
    ...bank.map(({ under, names: shown }) => inBank(under, ...shown)),
    ...documents.map(({ under, keys: more, names: shown }) => inDocuments([under, ...more], ...shown)),
  ]);

/** Which of four people holds each identifier of the pool, if any: two in three are nobody's. */
const someHolders = fc.array(
  fc.oneof({ arbitrary: fc.constant(undefined), weight: 2 }, { arbitrary: fc.nat(3), weight: 1 }),
  { minLength: pool.length, maxLength: pool.length },
);

/** Four people recorded in turn, each holding the identifiers of the pool `holders` gives them, maybe none. */
const peopleHolding = (holders: Generated<typeof someHolders>): People =>
  peopleOf(
    ...[3, 1, 0, 2].map((n) => ({
      id: `p${n}`,
      name: `Pessoa ${n}`,
      identifiers: pool.filter((_, at) => holders[at] === n),
    })),
  );

/** The identifiers a change gives someone. */
const identifiersGiven = (change: Change): readonly Identifier[] => {
  switch (change.kind) {
    case "add-identifier":
      return [change.identifier];
    case "record-person":
      return change.person.identifiers;
    default:
      return [];
  }
};

/** The person a proposal makes or gives to. */
const personNamed = (proposal: Proposal): string | undefined => {
  const [change] = proposal.changes;
  switch (change?.kind) {
    case "add-identifier":
      return change.person;
    case "record-person":
      return change.person.id;
    default:
      return undefined;
  }
};

const appearancesIn = (someone: Someone): readonly Appearance[] =>
  someone.as === "ambiguous" ? [someone.appearance] : someone.appearances;

describe("accept-who-proposed-once: after any people and appearances", () => {
  it("proposes nothing the second time when proposing twice in a row, and counts as proposed already what the first proposed", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        const once = proposeWhoIsWho(books(peopleHolding(holders)), listed);
        const again = proposeWhoIsWho(once.books, listed);

        expect(again.books).toBe(once.books);
        expect(again.report).toEqual({
          ...once.report,
          proposed: report({}).proposed,
          alreadyProposed: once.report.proposed,
        });
      }),
    );
  });

  it("makes only proposals of changes to the people, each giving identifiers that nobody holds, each once, and counts each", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, (holders, listed) => {
        const start = books(peopleHolding(holders));
        const { books: after, report: counts } = proposeWhoIsWho(start, listed);
        const made = after.proposals;

        expect(after.ledger).toBe(start.ledger);
        expect(after.bank).toBe(start.bank);
        expect(after.people).toBe(start.people);
        expect(made).toHaveLength(counts.proposed["shown-together"] + counts.proposed["name-inside"]);
        expect(counts.entries).toBe(everyone(start.people, listed).length);
        for (const proposal of made) {
          const given = proposal.changes.flatMap(identifiersGiven);

          expect(proposal.changes.every((change) => ["add-identifier", "record-person"].includes(change.kind))).toBe(
            true,
          );
          expect(given.length).toBeGreaterThan(0);
          expect(given.filter((each) => personOf(start.people, each) !== undefined)).toEqual([]);
          expect(new Set(given.map((each) => JSON.stringify(each))).size).toBe(given.length);
        }
      }),
    );
  });
});

describe("accept-who-confirmed: after any people and appearances", () => {
  it("accepts confirming any one proposal made, on the books it was made from", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, fc.nat(), (holders, listed, pick) => {
        const made = proposeWhoIsWho(books(peopleHolding(holders)), listed).books;
        fc.pre(made.proposals.length > 0);

        expect(decide(made, decision(made.proposals[pick % made.proposals.length] as Proposal, "confirm")).ok).toBe(
          true,
        );
      }),
    );
  });

  it("lists, once a proposal of two entries is confirmed, the appearances of both under that person, and proposes nothing more for them", () => {
    fc.assert(
      fc.property(someHolders, someAppearances, fc.nat(), (holders, listed, pick) => {
        const start = books(peopleHolding(holders));
        const made = proposeWhoIsWho(start, listed).books;
        const byName = made.proposals.filter((each) => each.id.startsWith('who-is-who:["name-inside"'));
        fc.pre(byName.length > 0);
        const chosen = byName[pick % byName.length] as Proposal;
        const id = personNamed(chosen);
        const given = chosen.changes.flatMap(identifiersGiven).map((each) => JSON.stringify(each));
        const before = everyone(start.people, listed).filter(
          (each) =>
            (each.as === "person" && each.person.id === id) ||
            (each.as === "unknown" && each.identifiers.some((held) => given.includes(JSON.stringify(held)))),
        );
        const decided = confirmed(made, chosen);
        const after = everyone(decided.people, listed).find((each) => each.as === "person" && each.person.id === id);
        const again = proposeWhoIsWho(decided, listed).books.proposals.slice(made.proposals.length);

        expect(before).toHaveLength(2);
        expect(after === undefined ? [] : appearancesIn(after)).toEqual(
          listed.filter((each) => before.some((entry) => appearancesIn(entry).includes(each))),
        );
        expect(again.filter((each) => personNamed(each) === id)).toEqual([]);
      }),
    );
  });
});

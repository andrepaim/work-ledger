import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Appearance, appearancesOf } from "../../src/core/appearances.ts";
import { emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { emptyConversations } from "../../src/core/conversation.ts";
import { isOwnEntry, keyOf, touching } from "../../src/core/entries.ts";
import { everyone, type Someone } from "../../src/core/everyone.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { emptyLedger, ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { payees } from "../../src/core/pay.ts";
import { type Identifier, ownRecord, type Person, recordPerson } from "../../src/core/people.ts";
import {
  type Books,
  type Change,
  correctionRefusal,
  decide,
  type Proposal,
  undoRefusal,
} from "../../src/core/proposals.ts";
import { checkedReading } from "../../src/core/reading.ts";
import { type Claiming, mineOf, registerAsOwn, registerPerson } from "../../src/core/register.ts";
import { questionOf, waitingQuestions } from "../../src/core/review.ts";
import {
  givesOwn,
  isMine,
  mineId,
  ownChanges,
  proposedPersonId,
  proposeWhoIsWho,
  thisIsMe,
} from "../../src/core/who-is-who.ts";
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
  peopleOf,
  pool,
} from "./everyone-support.ts";
import { absent, receipt } from "./reading-support.ts";
import { accepted, owed, paid, reading } from "./support.ts";

// The business's own record among the people: an invented owner, Dona Inventada, who appears under her own name at the
// bank and as the payer of receipts, and invented people she deals with. Every id, name, tax number, amount and request
// here is invented.

const at = "2026-12-11T10:00:00.000Z";

const ownerName: Identifier = { kind: "name", value: "dona inventada" };
const ownerLong: Identifier = { kind: "name", value: "dona maria inventada" };
const ownerTax: Identifier = { kind: "tax-number", value: "00000000191" };

/** The business's own record, named and holding `identifiers`. */
const own = (...identifiers: readonly Identifier[]): Person => ({ id: ownSide, name: "Dona Inventada", identifiers });

const contractor: Person = { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat] };

/** A proposal under `id` that waits, holding `changes`, unless `fields` say. */
const proposal = (id: string, changes: readonly Change[], fields: Partial<Proposal> = {}): Proposal => ({
  id,
  state: "suggested",
  version: 1,
  changes,
  decisions: [],
  ...fields,
});

/** The question of who is who asking whether the owner's bank name and her longer name on receipts are one person. */
const sameQuestion = () =>
  proposal("who-is-who:owner", [
    {
      kind: "record-person",
      person: { id: proposedPersonId(ownerName), name: "DONA INVENTADA", identifiers: [ownerName, ownerLong] },
    },
  ]);

/** Books holding `people` and `proposals`, with a payment from the business and an agreement with it. */
const booksOf = (people: readonly Person[], ...proposals: readonly Proposal[]): Books => ({
  ledger: {
    ...emptyLedger,
    payments: [paid("p", 100, { payer: ownSide, receiver: "contractor" })],
    obligations: [owed("o", 100, { debtor: "contractor", creditor: ownSide })],
  },
  bank: emptyBank,
  people,
  proposals,
});

/** A decision by the owner on `proposal` at its version `version`, under `id`. */
const command = (id: string, on: string, version: number) => ({
  id,
  proposal: on,
  expectedVersion: version,
  author: "owner",
  at,
});

describe("accept-own-record: the business's own record is kept among the people, under the reserved id", () => {
  it("records, gives identifiers to and finds the record under the business's own side as any person", () => {
    const people = accepted(recordPerson(peopleOf(contractor), own(ownerName)));

    expect(people).toEqual([contractor, own(ownerName)]);
    expect(ownRecord(people)).toEqual(own(ownerName));
    expect(ownRecord(peopleOf(contractor))).toBeUndefined();
    expect(recordPerson(people, own())).toEqual({
      ok: false,
      refusal: { reason: "repeated-person", person: ownSide },
    });
  });

  it("is the entry of its own record, its key the person's, never another person's or an entry of nobody's", () => {
    const owner = inBank(ownerName, "DONA INVENTADA");
    const entries = everyone(peopleOf(contractor, own(ownerName)), [inChat(contractorChat), owner, inBank(depotName)]);

    expect(entries.map(isOwnEntry)).toEqual([false, true, false]);
    expect(entries[1]).toEqual({ as: "person", person: own(ownerName), appearances: [owner] });
    expect(entries.map(keyOf)[1]).toBe("p:own-side");
  });

  it("is touched by the questions that say something is the business's own, and others only by what they share", () => {
    const mine = proposal(mineId("pedido-1"), [{ kind: "add-identifier", person: ownSide, identifier: ownerLong }]);
    const appearances = [inBank(ownerName, "DONA INVENTADA"), inDocuments([ownerLong], "Dona Maria Inventada")];
    const people = peopleOf(contractor, own(ownerName));
    const [, owner, nobodys] = everyone(people, appearances) as readonly [Someone, Someone, Someone];
    const waiting = waitingQuestions([mine], people, appearances);

    expect(touching(waiting, { as: "person", person: own(ownerName), appearances: [] })).toEqual(waiting);
    expect(touching(waiting, owner)).toEqual(waiting);
    expect(touching(waiting, nobodys)).toEqual(waiting);
    expect(touching(waiting, { as: "person", person: contractor, appearances: [] })).toEqual([]);
  });

  it("is never recorded as a person, nor given to another, by who is who; it is given what goes with it", () => {
    const appearances = [
      inBank(ownerName, "DONA INVENTADA"),
      inDocuments([ownerTax, ownerName], "Dona Inventada"),
      inDocuments([ownerLong], "Dona Maria Inventada"),
      inBank(clientName, "CLIENTE INVENTADO"),
    ];
    const books = { ...booksOf(peopleOf(contractor, own(ownerName))), ledger: emptyLedger };
    const { books: proposed } = proposeWhoIsWho(books, appearances);

    expect(proposed.proposals.map(({ changes }) => changes)).toEqual([
      [{ kind: "add-identifier", person: ownSide, identifier: ownerTax }],
      [{ kind: "add-identifier", person: ownSide, identifier: ownerLong }],
    ]);
    expect(proposeWhoIsWho({ ...books, people: peopleOf(contractor) }, appearances).books.proposals).toHaveLength(1);
  });

  it("is no other side of a movement: a payment to or from it is refused as one between the owner's accounts", () => {
    const record: ReadingRecord = {
      hash: hashOf(1),
      state: "read",
      reading: accepted(
        checkedReading({
          ...receipt,
          receiver: { name: { state: "read", value: "Dona Inventada", excerpt: "Dona Inventada" }, taxNumber: absent },
        }),
      ),
      model: "m",
      at,
    };
    const movement: Movement = {
      source: "saldo",
      transaction: "t-1",
      account: "00000000-0000-4000-8000-0000000000a1",
      date: "2026-01-09T15:00:00.000Z",
      amount: centavos(480_00),
      direction: "out",
      description: "Pix enviado",
      bankDescription: "PIX ENVIADO",
      counterparty: "DONA INVENTADA",
      accountKind: "bank",
      rail: "PIX",
      classification: "expense",
    };
    const bank = accepted(recordImport(emptyBank, reading("i", [movement], { from: "2026-01-09", to: "2026-01-09" })));
    const { appearances } = appearancesOf(emptyConversations, bank, [record]);
    const reader = record.state === "read" ? record.reading : undefined;
    const sideOf = (people: readonly Person[]) =>
      reader === undefined
        ? undefined
        : payees({ ledger: emptyLedger, bank, people, proposals: [] }, appearances)(reader, movement);

    expect(sideOf([own(ownerName)])).toEqual({ ok: false, refusal: { reason: "own-accounts" } });
    expect(sideOf([{ ...own(ownerName), id: "dona" }])).toEqual({
      ok: true,
      value: { person: { ...own(ownerName), id: "dona" }, registers: false },
    });
  });

  it("is taken out by undoing what recorded it whatever payments and agreements name the business's side", () => {
    const recorded = proposal("who-is-who:own", [{ kind: "record-person", person: own(ownerName) }]);
    const confirmed = accepted(
      decide(booksOf([contractor], recorded), { ...command("d-1", recorded.id, 1), action: "confirm" }),
    );
    const undone = accepted(decide(confirmed, { ...command("d-2", recorded.id, 2), action: "undo" }));

    expect(confirmed.people).toEqual([contractor, own(ownerName)]);
    expect(undone.people).toEqual([contractor]);
    expect(undone.ledger).toEqual(booksOf([]).ledger);
  });

  it("is refused to undo only by what the people refuse, like a person changed since", () => {
    const recorded = proposal("who-is-who:own", [{ kind: "record-person", person: own(ownerName) }]);
    const confirmed = accepted(decide(booksOf([], recorded), { ...command("d-1", recorded.id, 1), action: "confirm" }));
    const changed = { ...confirmed, people: [own(ownerName, ownerLong)] };

    expect(undoRefusal(changed, recorded.id)).toEqual({
      reason: "reverse-refused",
      index: 0,
      refusal: { reason: "person-changed", person: ownSide },
    });
  });

  it("is never the id ordinary registering records a person under: those ids are derived, as before", () => {
    fc.assert(
      fc.property(fc.constantFrom(...pool), (identifier) => {
        expect(proposedPersonId(identifier)).not.toBe(ownSide);
        expect(proposedPersonId(identifier).startsWith("person:")).toBe(true);
      }),
    );
    const entry = everyone([], [inBank(ownerName, "DONA INVENTADA")])[0] as Someone;
    const books = booksOf([]);
    const registered = accepted(
      registerPerson(books, [inBank(ownerName)], { entry, name: "Dona", request: "r", author: "owner", at }),
    );

    expect(ownRecord(registered.people)).toBeUndefined();
  });
});

describe("accept-this-is-me-question: a question that would record a person is answered, in its place, with the business", () => {
  it("records the business's own record with the question's name and identifiers when there is none", () => {
    expect(thisIsMe(sameQuestion(), [contractor])).toEqual({
      action: "correct",
      changes: [
        { kind: "record-person", person: { id: ownSide, name: "DONA INVENTADA", identifiers: [ownerName, ownerLong] } },
      ],
    });
  });

  it("gives the record there is each identifier it does not hold yet, in order, its name staying", () => {
    expect(thisIsMe(sameQuestion(), [contractor, own(ownerLong, ownerTax)])).toEqual({
      action: "correct",
      changes: [{ kind: "add-identifier", person: ownSide, identifier: ownerName }],
    });
    expect(ownChanges([own()], "Outro Nome", [ownerName, ownerLong])).toEqual([
      { kind: "add-identifier", person: ownSide, identifier: ownerName },
      { kind: "add-identifier", person: ownSide, identifier: ownerLong },
    ]);
  });

  it("changes nothing when the record holds them all, which the engine refuses as a correction with no change", () => {
    const books = booksOf([own(ownerName, ownerLong)], sameQuestion());
    const asking = thisIsMe(sameQuestion(), books.people);

    expect(asking).toEqual({ action: "correct", changes: [] });
    expect(correctionRefusal(books, sameQuestion().id, asking?.changes ?? [])).toEqual({ reason: "no-changes" });
  });

  it("is nothing for a question that does not record one new person, or that records the business itself", () => {
    const person = sameQuestion().changes[0] as Change;

    expect(thisIsMe(proposal("x", [person, person]), [])).toBeUndefined();
    expect(thisIsMe(proposal("x", []), [])).toBeUndefined();
    expect(thisIsMe(proposal("x", [{ kind: "add-identifier", person: "contractor", identifier: ownerName }]), [])).toBe(
      undefined,
    );
    expect(thisIsMe(proposal("x", [{ kind: "record-person", person: own(ownerName) }]), [])).toBeUndefined();
  });

  it("tells changes that give the business's record a name and identifiers, and nothing else, from all others", () => {
    const give = (person: string): Change => ({ kind: "add-identifier", person, identifier: ownerName });
    const record = (id: string): Change => ({ kind: "record-person", person: { ...own(), id } });

    expect(givesOwn([])).toBe(false);
    expect(givesOwn([record(ownSide)])).toBe(true);
    expect(givesOwn([give(ownSide), give(ownSide)])).toBe(true);
    expect(givesOwn([record("dona")])).toBe(false);
    expect(givesOwn([give("dona")])).toBe(false);
    expect(givesOwn([give(ownSide), give("dona")])).toBe(false);
    expect(givesOwn([{ kind: "rename-person", person: ownSide, replaces: "A", name: "B" }])).toBe(false);
  });

  it("is a correction the engine takes and undoes, the question waiting again as it was and saying so", () => {
    const books = booksOf([contractor], sameQuestion());
    const changes = thisIsMe(sameQuestion(), books.people)?.changes ?? [];
    const corrected = accepted(decide(books, { ...command("d-1", "who-is-who:owner", 1), action: "correct", changes }));
    const undone = accepted(decide(corrected, { ...command("d-2", "who-is-who:owner", 2), action: "undo" }));
    const asked = (on: Books) => questionOf(on.proposals[0] as Proposal, on.people, []);

    expect(correctionRefusal(books, "who-is-who:owner", changes)).toBeUndefined();
    expect(ownRecord(corrected.people)).toEqual({
      id: ownSide,
      name: "DONA INVENTADA",
      identifiers: [ownerName, ownerLong],
    });
    expect(asked(corrected)).toMatchObject({ as: "new-person", mine: true });
    expect(undone.people).toEqual([contractor]);
    expect(asked(undone)).toMatchObject({ as: "new-person", mine: false });
    expect(asked(books)).toEqual(asked(undone));
  });

  it("says a confirmation, or a correction that gives anything else, is not the business's own", () => {
    const books = booksOf([], sameQuestion());
    const confirmed = accepted(decide(books, { ...command("d-1", "who-is-who:owner", 1), action: "confirm" }));
    const other: Change = { kind: "record-person", person: { ...own(ownerName), id: "dona" } };
    const corrected = accepted(
      decide(books, { ...command("d-1", "who-is-who:owner", 1), action: "correct", changes: [other] }),
    );

    expect(questionOf(confirmed.proposals[0] as Proposal, confirmed.people, [])).toMatchObject({ mine: false });
    expect(questionOf(corrected.proposals[0] as Proposal, corrected.people, [])).toMatchObject({ mine: false });
  });

  it("is refused, as a correction would be, for a proposal unknown or decided, or changes the people refuse", () => {
    const books = booksOf([contractor], sameQuestion());
    const decided = { ...books, proposals: [{ ...sameQuestion(), state: "confirmed" as const }] };
    const taken: Change = { kind: "record-person", person: { ...own(contractorChat), name: "Dona Inventada" } };

    expect(correctionRefusal(books, "nobody", [taken])).toEqual({ reason: "unknown-proposal", id: "nobody" });
    expect(correctionRefusal(decided, "who-is-who:owner", [taken])).toEqual({
      reason: "not-allowed",
      state: "confirmed",
      action: "correct",
    });
    expect(correctionRefusal(books, "who-is-who:owner", [taken])).toEqual({
      reason: "change-refused",
      index: 0,
      refusal: { reason: "identifier-taken", identifier: contractorChat, person: "contractor" },
    });
    expect(correctionRefusal(books, "who-is-who:owner", [taken])).toEqual(
      correctionRefusal({ ...books, proposals: [{ ...sameQuestion(), state: "pending" }] }, "who-is-who:owner", [
        taken,
      ]),
    );
  });
});

describe("accept-this-is-me-entry: an entry of nobody's is said to be the business's own, proposed and confirmed at once", () => {
  const banked = inBank(ownerName, "  DONA   INVENTADA ");
  const documented = inDocuments([ownerTax, ownerName], "Dona Inventada");
  const listed: readonly Appearance[] = [inChat(helperChat, "Ajudante"), banked, documented];
  const entryOf = (people: readonly Person[]) =>
    everyone(people, listed).find((each) => each.as === "unknown" && each.appearances.includes(banked)) as Someone;
  const claiming = (entry: Someone, request = "pedido-1"): Claiming => ({ entry, request, author: "owner", at });

  it("records the business's own record under the entry's name, read as a typed name is, and its identifiers", () => {
    const books = booksOf([contractor]);
    const done = accepted(registerAsOwn(books, listed, claiming(entryOf(books.people))));
    const person = { id: ownSide, name: "DONA INVENTADA", identifiers: [ownerName, ownerTax] };

    expect(done).toEqual({
      ...books,
      people: [contractor, person],
      proposals: [
        {
          id: "mine:pedido-1",
          state: "confirmed",
          version: 2,
          changes: [{ kind: "record-person", person }],
          decisions: [{ ...command("pedido-1", "mine:pedido-1", 1), action: "confirm" }],
        },
      ],
    });
    expect(mineOf(done.proposals)?.id).toBe("mine:pedido-1");
  });

  it("gives the record there is the entry's identifiers, its name staying, and asks it again once undone", () => {
    const books = booksOf([own(depotTax)]);
    const done = accepted(registerAsOwn(books, listed, claiming(entryOf(books.people))));
    const undone = accepted(decide(done, { ...command("d-2", "mine:pedido-1", 2), action: "undo" }));

    expect(done.people).toEqual([own(depotTax, ownerName, ownerTax)]);
    expect(undone.people).toEqual(books.people);
    expect(mineOf(undone.proposals)).toBeUndefined();
    expect(waitingQuestions(undone.proposals, undone.people, listed)).toEqual([
      {
        proposal: undone.proposals[0],
        question: {
          kind: "people",
          as: "mine",
          name: "  DONA   INVENTADA ",
          identifiers: [ownerName, ownerTax],
          appearances: [banked, documented],
        },
      },
    ]);
  });

  it("asks, once undone, under the name it records, or no name when nothing carries its identifiers", () => {
    const recorded = proposal(mineId("r"), [{ kind: "record-person", person: own(ownerName) }]);
    const given = proposal(mineId("r"), [{ kind: "add-identifier", person: ownSide, identifier: ownerLong }]);

    expect(questionOf(recorded, [], listed)).toEqual({
      kind: "people",
      as: "mine",
      name: "Dona Inventada",
      identifiers: [ownerName],
      appearances: [banked, documented],
    });
    expect(questionOf(given, [], listed)).toMatchObject({ as: "mine", name: undefined, identifiers: [ownerLong] });
    expect(questionOf({ ...given, id: "who-is-who:x" }, [], listed)).toMatchObject({ as: "identifiers" });
    expect(questionOf({ ...given, changes: [] }, [], listed)).toMatchObject({ as: "changes" });
  });

  it("is refused, changing nothing, for an entry that is not nobody's, asked about, nameless with no record, or taken", () => {
    const books = booksOf([contractor]);
    const entry = entryOf(books.people);
    const asked = {
      ...books,
      proposals: [proposal("q", [{ kind: "add-identifier", person: "x", identifier: ownerTax }])],
    };
    const done = accepted(registerAsOwn(books, listed, claiming(entry)));
    const nameless: Someone = { as: "unknown", name: undefined, identifiers: [ownerName], appearances: [banked] };

    expect(registerAsOwn(books, listed, claiming(everyone(books.people, listed)[0] as Someone))).toEqual({
      ok: false,
      refusal: { reason: "not-nobodys" },
    });
    expect(registerAsOwn(asked, listed, claiming(entry))).toEqual({
      ok: false,
      refusal: { reason: "asked-in-review", proposal: "q" },
    });
    expect(registerAsOwn(done, listed, claiming(entry))).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "mine:pedido-1" },
    });
    expect(registerAsOwn(books, listed, claiming(nameless))).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "malformed-name", person: ownSide } },
    });
  });

  it("names its proposal by the request, and tells such a proposal by the beginning of its id only", () => {
    expect(mineId("pedido-9")).toBe("mine:pedido-9");
    expect(isMine("mine:pedido-9")).toBe(true);
    expect(isMine("registered:mine:pedido-9")).toBe(false);
  });

  it("finds the last such proposal confirmed, never one that waits, was refused, or of another kind", () => {
    const of = (id: string, state: Proposal["state"]) => proposal(id, [], { state });

    expect(
      mineOf([
        of("mine:a", "confirmed"),
        of("mine:b", "confirmed"),
        of("mine:c", "suggested"),
        of("registered:d", "confirmed"),
      ])?.id,
    ).toBe("mine:b");
    expect(mineOf([of("mine:a", "rejected")])).toBeUndefined();
  });
});

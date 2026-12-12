import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Ask } from "../../src/core/asks.ts";
import { ownSide, recordObligation, reimbursement } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Person } from "../../src/core/people.ts";
import { type Books, decide, type Proposal } from "../../src/core/proposals.ts";
import {
  type AskedBooks,
  declineReimbursement,
  type ReimbursementAsk,
  reimburse,
  reimbursementAsksAbout,
  reimbursementAsksIn,
  reimbursementChanges,
  reimbursementsAsked,
} from "../../src/core/reimbursement-asks.ts";
import { questionOf } from "../../src/core/review.ts";
import { waitingByKind, waitingKindOf } from "../../src/core/waiting.ts";
import { fetchedFile } from "./conversation-support.ts";
import { failedFile, unsupportedFile } from "./reading-support.ts";
import {
  appearancesIn,
  booksOf,
  cementItem,
  contractor,
  contractorChat,
  contractorId,
  conversation,
  dayIn,
  files,
  gravelAsk,
  gravelItem,
  helperId,
  messages,
  ownerId,
  photo,
  readOn,
  receiptOf,
  said,
  sandAsk,
  sandItem,
  told,
} from "./reimbursement-support.ts";
import { accepted, owed } from "./support.ts";

// A contractor asking in the chat to be paid back for the receipts they send, as the days read say it, and the owner's
// answer. Every name, number, id, text, amount and hash here is invented.

/** The reimbursements asked of `books`, ready to be answered. */
const asked = (books: AskedBooks) => reimbursementsAsked(books, appearancesIn(books), told);

/** The one reimbursement asked of `books` about the item `item`, checked to be there. */
const askedOf = (books: AskedBooks, item: string): ReimbursementAsk => {
  const found = asked(books).find((each) => each.item.id === item);
  if (found === undefined) {
    throw new Error(`no reimbursement asked of ${item}`);
  }
  return found;
};

/** `books` with `changed` books in their place. */
const withBooks = (books: AskedBooks, changed: Books): AskedBooks => ({ ...books, ...changed });

/** The contractor, unregistered: an entry of nobody's under their id in the chat, shown by the name the chat gave. */
const unregistered = { id: `person:${JSON.stringify(contractorChat, ["kind", "source", "value"])}`, name: "Joana" };

const answering = { request: "pedido-1", author: "owner", at: "2026-12-11T13:00:00.000Z" } as const;

describe("accept-reimbursement-asked: a receipt sent in the chat and asked to be paid back is a reimbursement asked", () => {
  it("tells the item, the document, the day, the ask with its messages, who paid up front and the amounts", () => {
    const books = booksOf();
    const all = messages();
    const [sand, gravel] = asked(books);

    expect(gravel).toEqual({
      of: { source: "wacli", conversation },
      day: "2026-10-19",
      ask: gravelAsk(),
      messages: [
        {
          said: dayIn(books, "2026-10-19").messages[0],
          message: all.gravel,
          document: receiptOf(files.gravel, 176_79),
        },
        { said: dayIn(books, "2026-10-19").messages[1], message: all.ask, document: undefined },
      ],
      document: receiptOf(files.gravel, 176_79),
      brought: all.gravel,
      asker: { side: "other", message: all.gravel },
      item: gravelItem(),
      side: { person: contractor, registers: false },
      paidUpFrontBy: contractor.id,
      repaidBy: ownSide,
      amount: centavos(176_79),
      said: centavos(180_00),
    });
    expect(sand?.item).toEqual(sandItem());
    expect(sand?.said).toBeUndefined();
  });

  it("tells no other amount when the ask states the item's", () => {
    const books = booksOf({ items: [gravelItem({ amount: centavos(180_00) })] });

    expect(asked(books).map(({ amount, said }) => [amount, said])).toEqual([[180_00, undefined]]);
  });

  it("lists the newest day first, then the asks of a day in their order, and each item once, the first", () => {
    const cement = photo("m-6", "2026-10-20T15:00:00Z", "Nota do cimento");
    const once = gravelAsk({ saidIn: [1], amount: { state: "absent" }, what: { state: "absent" } });
    const books = booksOf({
      kept: [...Object.values(messages()), cement],
      items: [gravelItem(), sandItem(), cementItem()],
      asks: { "2026-10-19": [gravelAsk(), once], "2026-10-20": [sandAsk({ saidIn: [3], about: [3] }), sandAsk()] },
    });

    expect(reimbursementAsksIn(books, told).map(({ day, document }) => [day, document.hash])).toEqual([
      ["2026-10-20", files.cement],
      ["2026-10-20", files.sand],
      ["2026-10-19", files.gravel],
      ["2026-10-19", files.gravel],
    ]);
    expect(asked(books).map(({ day, item, ask }) => [day, item.id, ask.saidIn])).toEqual([
      ["2026-10-20", cementItem().id, [3]],
      ["2026-10-20", sandItem().id, [1, 2]],
      ["2026-10-19", gravelItem().id, [1, 2]],
    ]);
  });
});

describe("accept-reimbursement-asked: who asked tells who paid up front and who repays, or leaves the ask out", () => {
  it("takes the owner asking as the business having paid up front, the one other sender of the day repaying", () => {
    const all = messages();
    const owner = { fromOwner: true, sender: ownerId, senderName: undefined };
    const books = booksOf({
      kept: [{ ...all.gravel, ...owner }, { ...all.ask, ...owner }, all.answer, all.sand, all.sandAsk],
      asks: { "2026-10-19": [gravelAsk({ saidIn: [1, 2] })] },
    });
    const kept = [
      { ...all.gravel, ...owner },
      { ...all.ask, ...owner },
      { ...all.answer, fromOwner: false, sender: contractorId },
    ];
    const withContractor = booksOf({ kept, asks: { "2026-10-19": [gravelAsk()] } });

    expect(asked(books)).toEqual([]);
    expect(
      asked(withContractor).map(({ asker, paidUpFrontBy, repaidBy, side }) => [asker, paidUpFrontBy, repaidBy, side]),
    ).toEqual([[{ side: "owner" }, ownSide, contractor.id, { person: contractor, registers: false }]]);
  });

  it("leaves out an ask of the owner when the day has two senders of the other side, or one with no id", () => {
    const all = messages();
    const owner = { fromOwner: true, sender: ownerId, senderName: undefined };
    const asks = { "2026-10-19": [gravelAsk()] };
    const two = [
      { ...all.gravel, ...owner },
      { ...all.ask, ...owner },
      { ...all.answer, fromOwner: false, sender: contractorId },
      said("m-7", "2026-10-19T20:00:00Z", "Oi", { sender: helperId }),
    ];
    const unnamed = [
      { ...all.gravel, ...owner },
      { ...all.ask, ...owner },
      { ...all.answer, fromOwner: false, sender: undefined },
    ];
    const yesterday = [said("m-0", "2026-10-18T20:00:00Z", "Oi", { sender: helperId }), ...two.slice(0, 3)];

    expect(asked(booksOf({ kept: two, asks }))).toEqual([]);
    expect(asked(booksOf({ kept: unnamed, asks }))).toEqual([]);
    expect(asked(booksOf({ kept: yesterday, asks })).map(({ repaidBy }) => repaidBy)).toEqual([contractor.id]);
  });

  it("leaves out an ask said by both sides, or by two senders of the other side, and one of a sender with no id", () => {
    const all = messages();
    const asks = { "2026-10-19": [gravelAsk()] };
    const mixed = [all.gravel, { ...all.ask, fromOwner: true, sender: ownerId }, all.answer];
    const helper = [all.gravel, { ...all.ask, sender: helperId }, all.answer];
    const nameless = [{ ...all.gravel, sender: undefined }, { ...all.ask, sender: undefined }, all.answer];

    expect(reimbursementAsksIn(booksOf({ kept: mixed, asks }), told).map(({ asker }) => asker)).toEqual([undefined]);
    expect(asked(booksOf({ kept: mixed, asks }))).toEqual([]);
    expect(asked(booksOf({ kept: helper, asks }))).toEqual([]);
    expect(asked(booksOf({ kept: nameless, asks, people: [] }))).toEqual([]);
  });

  it("registers the other side in the same answer when they are an entry of nobody's with a name", () => {
    const [sand, gravel] = asked(booksOf({ people: [] }));
    const person: Person = { ...unregistered, identifiers: [contractorChat] };

    expect([sand?.side, gravel?.side]).toEqual([
      { person, registers: true },
      { person, registers: true },
    ]);
    expect(gravel?.paidUpFrontBy).toBe(person.id);
  });

  it("leaves out an other side that a question of who is who touches, that has no name, or that is the business's own", () => {
    const touching: Proposal = {
      id: "who-is-who:contractor",
      state: "suggested",
      version: 1,
      changes: [
        { kind: "record-person", person: { id: "person:other", name: "Outra", identifiers: [contractorChat] } },
      ],
      decisions: [],
    };
    const all = messages();
    const nameless = Object.values(all).map((message) => ({ ...message, senderName: undefined }));
    const own: Person = { id: ownSide, name: "Minha empresa", identifiers: [contractorChat] };

    expect(asked(booksOf({ people: [], fields: { proposals: [touching] } }))).toEqual([]);
    expect(asked(booksOf({ people: [], kept: nameless }))).toEqual([]);
    expect(asked(booksOf({ people: [own] }))).toEqual([]);
  });
});

describe("accept-reimbursement-asked: an ask is about a registered receipt not yet reimbursed nor answered", () => {
  it("leaves out an ask about a document whose item is not registered, which is still an ask about the document", () => {
    const books = booksOf({ items: [sandItem()] });

    expect(asked(books).map(({ item }) => item.id)).toEqual([sandItem().id]);
    expect(reimbursementAsksAbout(books, told, files.gravel).map(({ day, item, asker }) => [day, item, asker])).toEqual(
      [["2026-10-19", undefined, { side: "other", message: messages().gravel }]],
    );
    expect(reimbursementAsksAbout(books, told, files.cement)).toEqual([]);
  });

  it("reads the messages of the day's own conversation only, another holding messages of the same ids", () => {
    const books = booksOf();
    const elsewhere = Object.values(messages()).map((message) => ({
      message: { ...message, conversation: "5500000000099-1700000000@g.us", fromOwner: true, sender: ownerId },
      firstImport: "import-2",
      missingSince: undefined,
      previous: [],
    }));
    const both = {
      ...books,
      conversations: { ...books.conversations, observations: [...books.conversations.observations, ...elsewhere] },
    };

    expect(asked(both).map(sayings)).toEqual(asked(books).map(sayings));
    expect(asked(both).map(({ messages: cited }) => cited.length)).toEqual([2, 2]);
  });

  it("takes the first item of the ledger whose evidence holds the document", () => {
    const both = gravelItem({ id: "item:both", evidence: [files.sand, files.gravel] });
    const books = booksOf({ items: [both, gravelItem(), sandItem()] });

    expect(asked(books).map(({ item }) => item.id)).toEqual(["item:both"]);
  });

  it("leaves out an item a reimbursement points at already, and one a proposal of a reimbursement asked asks about", () => {
    const pointed = owed("reimbursement:earlier", 176.79, {
      debtor: ownSide,
      creditor: contractor.id,
      job: "cozinha",
      purpose: { kind: "reimbursement", item: gravelItem().id },
    });
    const other = owed("contract:1", 100, { debtor: contractor.id, creditor: ownSide, job: "cozinha" });
    const books = booksOf();
    const proposal = (state: Proposal["state"]): Proposal => ({
      id: "reimbursed:earlier",
      state,
      version: 2,
      changes: reimbursementChanges(askedOf(books, gravelItem().id), "earlier"),
      decisions: [],
    });

    expect(
      asked({ ...books, ledger: accepted(recordObligation(books.ledger, pointed)) }).map(({ item }) => item.id),
    ).toEqual([sandItem().id]);
    expect(asked({ ...books, ledger: accepted(recordObligation(books.ledger, other)) })).toHaveLength(2);
    for (const state of ["suggested", "confirmed", "rejected"] as const) {
      expect(asked({ ...books, proposals: [proposal(state)] }).map(({ item }) => item.id)).toEqual([sandItem().id]);
    }
  });

  it("reads asks only of the kind reimbursement, and about a message whose file was fetched and read as a document", () => {
    const notice: Ask = { ...gravelAsk(), kind: "payment-request" };
    const books = booksOf({ asks: { "2026-10-19": [notice], "2026-10-20": [sandAsk()] } });
    const unread = booksOf({ fields: { readings: [failedFile(files.gravel), unsupportedFile(files.sand)] } });
    const unfetched = booksOf({ fields: { conversations: { ...booksOf().conversations, attachments: [] } } });
    const text = booksOf({ asks: { "2026-10-19": [gravelAsk({ about: [] })], "2026-10-20": [] } });

    expect(reimbursementAsksIn(books, told).map(({ day }) => day)).toEqual(["2026-10-20"]);
    expect(reimbursementAsksIn(unread, told)).toEqual([]);
    expect(reimbursementAsksIn(unfetched, told)).toEqual([]);
    expect(reimbursementAsksIn(text, told)).toEqual([]);
  });

  it("reads only a day read and current: not one whose text changed, one that failed, or one with no message left", () => {
    const books = booksOf();
    const [gravelDay, sandDay] = books.days as [never, never];
    const stale = { ...books, days: [{ ...(gravelDay as object), hash: "0".repeat(64) } as never, sandDay] };
    const failed = {
      ...books,
      days: [
        {
          source: "wacli",
          conversation,
          day: "2026-10-19",
          hash: "0".repeat(64),
          model: "m",
          at: "2026-12-11T13:00:00.000Z",
          state: "failed",
          problem: "answer-empty",
          check: undefined,
          field: undefined,
        } as const,
        sandDay,
      ],
    };
    const gone = {
      ...books,
      conversations: { ...books.conversations, observations: books.conversations.observations.slice(0, 3) },
    };

    expect(reimbursementAsksIn(stale, told).map(({ day }) => day)).toEqual(["2026-10-20"]);
    expect(reimbursementAsksIn(failed, told).map(({ day }) => day)).toEqual(["2026-10-20"]);
    expect(reimbursementAsksIn(gone, told).map(({ day }) => day)).toEqual(["2026-10-19"]);
  });

  it("reads no ask of a day whose kept asks no longer pass the checks against it", () => {
    const books = booksOf();
    const broken = readOn(books, "2026-10-19", [gravelAsk({ about: [2] })]);

    expect(reimbursementAsksIn({ ...books, days: [broken] }, told)).toEqual([]);
  });
});

describe("accept-reimbursement-asked: nothing is recorded until the owner answers, yes or no", () => {
  it("records, on yes, the reimbursement owed, as reimbursement makes it, under a proposal confirmed at once", () => {
    const books = booksOf();
    const gravel = askedOf(books, gravelItem().id);
    const after = accepted(reimburse(books, gravel, answering));
    const obligation = accepted(
      reimbursement({
        id: "reimbursement:pedido-1",
        amount: centavos(176_79),
        paidUpFrontBy: contractor.id,
        repaidBy: ownSide,
        item: gravelItem().id,
        job: "cozinha",
      }),
    );

    expect(after.proposals).toEqual([
      {
        id: "reimbursed:pedido-1",
        state: "confirmed",
        version: 2,
        changes: [{ kind: "record-obligation", obligation }],
        decisions: [
          {
            id: "pedido-1",
            proposal: "reimbursed:pedido-1",
            expectedVersion: 1,
            author: "owner",
            at: answering.at,
            action: "confirm",
          },
        ],
      },
    ]);
    expect(after.ledger.obligations).toEqual([obligation]);
    expect(after.people).toEqual(books.people);
    expect(waitingKindOf(after.proposals[0] as Proposal)).toBe("asks");
  });

  it("registers the other side first when yes registers them, and records nothing but the proposal on no", () => {
    const books = booksOf({ people: [] });
    const gravel = askedOf(books, gravelItem().id);
    const yes = accepted(reimburse(books, gravel, answering));
    const no = accepted(declineReimbursement(books, gravel, answering));
    const person: Person = { ...unregistered, identifiers: [contractorChat] };

    expect(yes.proposals[0]?.changes.map(({ kind }) => kind)).toEqual(["record-person", "record-obligation"]);
    expect(yes.people).toEqual([person]);
    expect(yes.ledger.obligations.map(({ creditor, debtor }) => [creditor, debtor])).toEqual([[person.id, ownSide]]);
    expect(no.proposals.map(({ id, state, changes }) => [id, state, changes])).toEqual([
      ["reimbursed:pedido-1", "rejected", reimbursementChanges(gravel, "pedido-1")],
    ]);
    expect([no.ledger, no.people]).toEqual([books.ledger, books.people]);
  });

  it("is refused, changing nothing, for a request whose id is taken", () => {
    const books = booksOf();
    const [sand, gravel] = asked(books) as [ReimbursementAsk, ReimbursementAsk];
    const once = withBooks(books, accepted(reimburse(books, sand, answering)));

    expect(reimburse(once, gravel, answering)).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "reimbursed:pedido-1" },
    });
    expect(declineReimbursement(once, gravel, answering).ok).toBe(false);
  });

  it("asks again, once undone, as a stored question of what is asked in the chat", () => {
    const books = booksOf({ people: [] });
    const gravel = askedOf(books, gravelItem().id);
    const yes = accepted(reimburse(books, gravel, answering));
    const undone = accepted(
      decide(yes, {
        id: "desfazer-1",
        proposal: "reimbursed:pedido-1",
        expectedVersion: 2,
        author: "owner",
        at: answering.at,
        action: "undo",
      }),
    );
    const proposal = undone.proposals[0] as Proposal;
    const [first, obligation] = reimbursementChanges(gravel, "pedido-1");

    expect([undone.ledger.obligations, undone.people]).toEqual([[], []]);
    expect(waitingByKind(undone.proposals)).toEqual({
      total: 1,
      items: 0,
      payments: 0,
      asks: 1,
      people: 0,
      relinks: 0,
      others: 0,
    });
    expect(questionOf(proposal, undone.people, appearancesIn(books))).toEqual({
      kind: "asks",
      as: "reimbursement",
      registers: first?.kind === "record-person" ? first.person : undefined,
      obligation: obligation?.kind === "record-obligation" ? obligation.obligation : undefined,
      item: gravelItem().id,
      other: first?.kind === "record-person" ? first.person : undefined,
      declined: false,
    });
    expect(asked(withBooks(books, undone)).map(({ item }) => item.id)).toEqual([sandItem().id]);
  });
});

describe("accept-reimbursement-answered: a stored reimbursement asked names its own other side", () => {
  it("names, once undone, the person its obligation is with, not the first of the people", () => {
    const first: Person = { id: "person:first", name: "Primeira Pessoa", identifiers: [] };
    const books = booksOf({ people: [first, contractor] });
    const gravel = askedOf(books, gravelItem().id);
    const undone = accepted(
      decide(accepted(reimburse(books, gravel, answering)), {
        id: "desfazer-1",
        proposal: "reimbursed:pedido-1",
        expectedVersion: 2,
        author: "owner",
        at: answering.at,
        action: "undo",
      }),
    );

    expect(questionOf(undone.proposals[0] as Proposal, undone.people, appearancesIn(books))).toMatchObject({
      as: "reimbursement",
      other: contractor,
    });
  });
});

/** A sender of a generated day: the contractor, recorded or not; a helper, never recorded; or the owner. */
const senders = {
  contractor: { fromOwner: false, sender: contractorId, senderName: "Joana" },
  helper: { fromOwner: false, sender: helperId, senderName: "Ajudante" },
  owner: { fromOwner: true, sender: ownerId, senderName: undefined },
} as const;

/** Receipts sent one after the other on the 19th, each by one sender and of one of the three files. */
const someSending = fc.record({
  sent: fc.array(
    fc.record({
      file: fc.constantFrom("gravel", "sand", "cement"),
      by: fc.constantFrom("contractor", "helper", "owner"),
    }),
    { minLength: 1, maxLength: 5 },
  ),
  registered: fc.subarray(["gravel", "sand", "cement"] as const),
  recorded: fc.boolean(),
});

type Sending = typeof someSending extends fc.Arbitrary<infer Value> ? Value : never;

/** The books of a generated day: each receipt a photo and a line asking for it, by the same sender, and an ask of each. */
function generatedBooks({ sent, registered, recorded }: Sending): AskedBooks {
  const items = { gravel: gravelItem(), sand: sandItem(), cement: cementItem() };
  const kept = sent.flatMap(({ by }, index) => [
    photo(`p-${index}`, `2026-10-19T1${index}:00:00Z`, `Nota ${index}`, senders[by]),
    said(`t-${index}`, `2026-10-19T1${index}:01:00Z`, `Me devolve ${index}`, senders[by]),
  ]);
  const base = booksOf({
    kept,
    items: registered.map((file) => items[file]),
    people: recorded ? [contractor] : [],
    asks: {},
  });
  const withFiles = {
    ...base,
    readings: [receiptOf(files.gravel, 176_79), receiptOf(files.sand, 95_00), receiptOf(files.cement, 64_50)],
    conversations: {
      ...base.conversations,
      attachments: sent.flatMap(({ file }, index) =>
        kept.slice(index * 2, index * 2 + 1).map((each) => fetchedFile(each, files[file])),
      ),
    },
  };
  const asks = sent.map((_, index) => sandAsk({ saidIn: [index * 2 + 1, index * 2 + 2], about: [index * 2 + 1] }));
  return { ...withFiles, days: [readOn(withFiles, "2026-10-19", asks)] };
}

/** What a reimbursement asked says, but whether yes records the other side, which another answer may change. */
const sayings = ({ item, document, day, ask, side, paidUpFrontBy, repaidBy, amount }: ReimbursementAsk) => [
  item.id,
  document,
  day,
  ask,
  side.person.id,
  paidUpFrontBy,
  repaidBy,
  amount,
];

describe("accept-reimbursement-asked: on any day, an item is asked once, and answering one leaves the others as they were", () => {
  it("asks of no item twice, and builds an obligation the ledger takes for each", () => {
    fc.assert(
      fc.property(someSending, (generated) => {
        const books = generatedBooks(generated);
        const ready = asked(books);

        expect(new Set(ready.map(({ item }) => item.id)).size).toBe(ready.length);
        for (const each of ready) {
          const recording = reimbursementChanges(each, "pedido-9").at(-1);
          expect(
            recording?.kind === "record-obligation" && recordObligation(books.ledger, recording.obligation).ok,
          ).toBe(true);
          expect(reimburse(books, each, answering).ok).toBe(true);
        }
      }),
    );
  });

  it("takes out the one answered, yes or no, and changes no other", () => {
    fc.assert(
      fc.property(someSending, fc.nat(), fc.boolean(), (generated, pick, yes) => {
        const books = generatedBooks(generated);
        const ready = asked(books);
        const answered = ready[pick % Math.max(ready.length, 1)];
        fc.pre(answered !== undefined);
        const answer = yes ? reimburse : declineReimbursement;
        const after = withBooks(books, accepted(answer(books, answered as ReimbursementAsk, answering)));

        expect(asked(after).map(sayings)).toEqual(ready.filter((each) => each !== answered).map(sayings));
      }),
    );
  });
});

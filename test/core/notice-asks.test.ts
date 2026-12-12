import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { openBalance, ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { declineTold, type PaymentTold, paymentsTold, tellPayment, toldChanges } from "../../src/core/notice-asks.ts";
import { type ToldAsked, tellAgainRefusal, toldAllocationId, toldAsked } from "../../src/core/notices.ts";
import type { Person } from "../../src/core/people.ts";
import { type Books, decide, type Proposal } from "../../src/core/proposals.ts";
import type { AskedBooks } from "../../src/core/reimbursement-asks.ts";
import { questionOf } from "../../src/core/review.ts";
import { waitingByKind, waitingKindOf } from "../../src/core/waiting.ts";
import {
  linkOf,
  notice,
  noticeBooks,
  noticeMessages,
  owner,
  part,
  parts,
  payment,
  proofFile,
  reimbursements,
  transfer,
} from "./notice-support.ts";
import {
  appearancesIn,
  cementItem,
  contractor,
  contractorChat,
  contractorId,
  conversation,
  dayIn,
  files,
  helperId,
  messages,
  readOn,
  said,
  told,
} from "./reimbursement-support.ts";
import { accepted, allocation, owed } from "./support.ts";

// The owner saying in the chat what one payment to the contractor covered, as the days read say it, and the owner's
// answer. Every name, number, id, text, amount and hash here is invented.

/** The payments told of `books`, ready to be answered. */
const toldOf = (books: AskedBooks) => paymentsTold(books, appearancesIn(books), told);

/** The one payment told of `books`, checked to be there. */
const onlyOf = (books: AskedBooks): PaymentTold => {
  const [only, ...more] = toldOf(books);
  if (only === undefined || more.length > 0) {
    throw new Error(`${more.length + (only === undefined ? 0 : 1)} payments told`);
  }
  return only;
};

/** The ids of the obligations the parts of each payment told of `books` are matched to, `-` for none. */
const matchedOf = (books: AskedBooks) =>
  toldOf(books).map(({ parts: told }) => told.map(({ obligation }) => obligation?.id ?? "-"));

/** `books` with `changed` books in their place. */
const withBooks = (books: AskedBooks, changed: Books): AskedBooks => ({ ...books, ...changed });

const answering = { request: "pedido-1", author: "owner", at: "2026-12-11T13:00:00.000Z" } as const;

/** The messages kept by default, with the notice said by the contractor instead of the owner. */
const theirs = () => {
  const extra = noticeMessages();
  return [
    ...Object.values(messages()),
    extra.cement,
    { ...extra.proof, fromOwner: false, sender: contractorId, senderName: "Joana" },
    said("m-8", extra.notice.at, extra.notice.text),
    { ...extra.thanks, ...owner },
  ];
};

/** What the contractor owes the business for each of three things of the kitchen, recorded as contracts. */
const contracts = () => [
  owed("contract:gravel", 176.79, { debtor: contractor.id, creditor: ownSide, job: "cozinha" }),
  owed("contract:sand", 95, { debtor: contractor.id, creditor: ownSide, job: "cozinha" }),
  owed("contract:cement", 64.5, { debtor: contractor.id, creditor: ownSide, job: "cozinha" }),
];

describe("accept-payment-told: a payment the chat says covered several things is a payment told", () => {
  it("tells the payment, the notice, each part with the obligation it is matched to, the total and what is left", () => {
    const books = noticeBooks();
    const day = dayIn(books, "2026-10-25");
    const extra = noticeMessages();
    const [gravel, sand, cement] = reimbursements();

    expect(onlyOf(books)).toEqual({
      of: { source: "wacli", conversation },
      day: "2026-10-25",
      ask: notice(),
      notice: { day: "2026-10-25", message: "m-8" },
      messages: [
        { said: day.messages[0], message: extra.proof, document: books.readings.at(-1) },
        { said: day.messages[1], message: extra.notice, document: undefined },
      ],
      sayer: "owner",
      person: contractor,
      payment: payment(),
      paidOn: "2026-10-25",
      evidence: linkOf("bank-payment:told", "pix-told"),
      parts: [
        { part: parts()[0], obligation: gravel },
        { part: parts()[1], obligation: sand },
        { part: parts()[2], obligation: cement },
        { part: parts()[3], obligation: undefined },
      ],
      job: "cozinha",
      matched: centavos(336_29),
      left: centavos(63_71),
    });
  });

  it("finds by its amount and its day the one payment between the two sides when it is about no paid document", () => {
    const unproved = payment({ documents: [] });
    const books = (day: string, more: readonly ReturnType<typeof payment>[] = []) =>
      noticeBooks({
        payments: [unproved, ...more],
        links: [linkOf(unproved.id, "pix-told"), ...more.map(({ id }) => linkOf(id, `${id}-pix`))],
        movements: [
          transfer({ date: `${day}T15:00:00.000Z` }),
          ...more.map(({ id }) => transfer({ transaction: `${id}-pix` })),
        ],
      });
    const other = payment({ id: "bank-payment:other", documents: [] });
    const elsewhere = payment({ id: "bank-payment:elsewhere", receiver: "person:someone-else", documents: [] });
    const less = payment({ id: "bank-payment:less", amount: centavos(399_99), documents: [] });

    expect(onlyOf(books("2026-10-25")).payment).toEqual(unproved);
    expect(toldOf(books("2026-10-24")).map(({ paidOn }) => paidOn)).toEqual(["2026-10-24"]);
    expect(toldOf(books("2026-10-26")).map(({ paidOn }) => paidOn)).toEqual(["2026-10-26"]);
    expect(toldOf(books("2026-10-23"))).toEqual([]);
    expect(toldOf(books("2026-10-27"))).toEqual([]);
    expect(toldOf(books("2026-10-25", [other]))).toEqual([]);
    expect(toldOf(books("2026-10-25", [elsewhere, less])).map(({ payment: found }) => found.id)).toEqual([unproved.id]);
  });

  it("finds no payment by its amount for a notice of no amount, nor for a payment the bank does not date", () => {
    const unproved = payment({ documents: [] });
    const absent = noticeBooks({ payments: [unproved], asks: [notice({ amount: { state: "absent" } })] });
    const undated = noticeBooks({ payments: [unproved], links: [] });
    const unkept = noticeBooks({ payments: [unproved], movements: [] });

    expect(toldOf(absent)).toEqual([]);
    expect(toldOf(undated)).toEqual([]);
    expect(toldOf(unkept)).toEqual([]);
    expect(onlyOf(noticeBooks({ links: [] })).paidOn).toBeUndefined();
    expect(onlyOf(noticeBooks({ links: [] })).evidence).toBeUndefined();
  });

  it("takes the payment of the documents it is about, the one there is, and leaves it out when they are of two", () => {
    const extra = noticeMessages();
    const second = { ...extra.proof, message: "m-7b", at: "2026-10-25T14:00:30Z" };
    const kept = [...Object.values(messages()), extra.cement, extra.proof, second, extra.notice, extra.thanks];
    const third = (fields: Parameters<typeof part>[0]) => ({
      ...notice(),
      saidIn: [3],
      about: [1, 2],
      amount: { state: "read", value: centavos(fields), message: 3, excerpt: "400,00" } as const,
      parts: parts().map((each) => ({ ...each, message: 3 })),
    });
    const twoProofs = (documents: readonly string[]) =>
      noticeBooks({
        kept,
        payments: [payment(), payment({ id: "bank-payment:second", documents, amount: centavos(1_00) })],
        proofs: { "m-7": proofFile, "m-7b": files.sand },
        asks: [third(400_00)],
      });
    const sameTwice = noticeBooks({ kept, proofs: { "m-7": proofFile, "m-7b": proofFile }, asks: [third(400_00)] });

    expect(toldOf(twoProofs([files.sand]))).toEqual([]);
    expect(toldOf(twoProofs([])).map(({ payment: found }) => found.id)).toEqual(["bank-payment:told"]);
    expect(toldOf(sameTwice).map(({ payment: found }) => found.id)).toEqual(["bank-payment:told"]);
  });

  it("does not take the payment of a document of a message that only says the notice", () => {
    const books = noticeBooks({ asks: [notice({ saidIn: [1, 2], about: [] })] });
    const unproved = payment({ id: "bank-payment:unproved", documents: [] });
    const both = noticeBooks({
      payments: [payment({ amount: centavos(500_00) }), unproved],
      links: [linkOf(unproved.id, "pix-told")],
      asks: [notice({ saidIn: [1, 2], about: [] })],
    });

    expect(toldOf(books).map(({ payment: found }) => found.id)).toEqual(["bank-payment:told"]);
    expect(toldOf(both).map(({ payment: found }) => found.id)).toEqual([unproved.id]);
  });

  it("leaves out a payment of a document made to someone who is not the other side", () => {
    const third = "person:third";
    const books = noticeBooks({
      payments: [payment({ receiver: third })],
      obligations: [owed("third:gravel", 176.79, { debtor: ownSide, creditor: third, job: "cozinha" })],
    });

    expect(toldOf(books)).toEqual([]);
  });
});

describe("accept-payment-told: who said it is who paid, the other side a person recorded", () => {
  it("takes a notice of the other side as a payment of theirs to the business", () => {
    const books = noticeBooks({
      kept: theirs(),
      payments: [payment({ payer: contractor.id, receiver: ownSide })],
      obligations: contracts(),
    });

    expect(onlyOf(books).sayer).toBe("other");
    expect(matchedOf(books)).toEqual([["contract:gravel", "contract:sand", "contract:cement", "-"]]);
  });

  it("leaves out a notice that disagrees with the payment's direction, or whose sayers are mixed", () => {
    const extra = noticeMessages();
    const mixed = [
      ...Object.values(messages()),
      extra.cement,
      extra.proof,
      said("m-8", extra.notice.at, extra.notice.text),
      { ...said("m-8b", "2026-10-25T14:02:00Z", "Isso"), ...owner },
      extra.thanks,
    ];

    expect(toldOf(noticeBooks({ kept: theirs() }))).toEqual([]);
    expect(
      toldOf(
        noticeBooks({ payments: [payment({ payer: contractor.id, receiver: ownSide })], obligations: contracts() }),
      ),
    ).toEqual([]);
    expect(toldOf(noticeBooks({ kept: mixed, asks: [notice({ saidIn: [2, 3] })] }))).toEqual([]);
  });

  it("leaves out a notice whose other side is no person recorded, or is not told", () => {
    const extra = noticeMessages();
    const two = [
      ...Object.values(messages()),
      extra.cement,
      extra.proof,
      extra.notice,
      extra.thanks,
      said("m-10", "2026-10-25T16:00:00Z", "Oi", { sender: helperId }),
    ];
    const unregistered: Person = {
      id: `person:${JSON.stringify(contractorChat, ["kind", "source", "value"])}`,
      name: "Joana",
      identifiers: [contractorChat],
    };

    expect(toldOf(noticeBooks({ people: [] }))).toEqual([]);
    expect(toldOf(noticeBooks({ kept: two }))).toEqual([]);
    expect(
      toldOf(
        noticeBooks({
          people: [],
          payments: [payment({ receiver: unregistered.id })],
          obligations: reimbursements().map((each) => ({ ...each, creditor: unregistered.id })),
        }),
      ),
    ).toEqual([]);
  });
});

describe("accept-payment-told: a part is matched to the one open obligation of its amount", () => {
  it("matches only an obligation the payment may be of, whose open balance is the part's amount", () => {
    const [gravel, sand, cement] = reimbursements();
    const bigger = { ...gravel, amount: centavos(276_79) };
    const earlier = payment({ id: "bank-payment:earlier", amount: centavos(100_00), documents: [], job: "cozinha" });
    const books = (allocations: NonNullable<Parameters<typeof noticeBooks>[0]>["allocations"]) =>
      noticeBooks({
        payments: [payment({ job: "cozinha" }), earlier],
        obligations: [bigger, sand, { ...cement, job: "sala", purpose: { kind: "contract" } }],
        allocations,
      });

    expect(matchedOf(books([]))).toEqual([["-", "reimbursement:sand", "-", "-"]]);
    expect(matchedOf(books([allocation(earlier, bigger, 100)]))).toEqual([
      ["reimbursement:gravel", "reimbursement:sand", "-", "-"],
    ]);
  });

  it("matches none of several told apart, and the first not taken of several told apart by nothing", () => {
    const [gravel, sand] = reimbursements();
    const twin = {
      ...sand,
      id: "reimbursement:sand-2",
      purpose: { kind: "reimbursement" as const, item: cementItem().id },
    };
    const contract = owed("contract:sand", 95, { debtor: ownSide, creditor: contractor.id, job: "cozinha" });
    const twoSand = [part(95_00, "areia 95,00"), part(95_00, "areia 95,00")];
    const asks = [notice({ parts: [parts()[0], ...twoSand] })];

    expect(matchedOf(noticeBooks({ obligations: [gravel, sand, twin], asks }))).toEqual([
      ["reimbursement:gravel", "reimbursement:sand", "reimbursement:sand-2"],
    ]);
    expect(matchedOf(noticeBooks({ obligations: [gravel, sand, contract], asks }))).toEqual([
      ["reimbursement:gravel", "-", "-"],
    ]);
    expect(matchedOf(noticeBooks({ obligations: [gravel, sand, twin, contract], asks }))).toEqual([
      ["reimbursement:gravel", "-", "-"],
    ]);
    expect(matchedOf(noticeBooks({ obligations: [gravel, sand], asks }))).toEqual([
      ["reimbursement:gravel", "reimbursement:sand", "-"],
    ]);
  });

  it("tells apart several of one open balance by their job and by their amount", () => {
    const [gravel, sand] = reimbursements();
    const otherJob = owed("contract:sala", 95, { debtor: ownSide, creditor: contractor.id, job: "sala" });
    const kitchen = owed("contract:cozinha", 95, { debtor: ownSide, creditor: contractor.id, job: "cozinha" });
    const bigger = owed("contract:big", 195, { debtor: ownSide, creditor: contractor.id, job: "cozinha" });
    const earlier = payment({ id: "bank-payment:earlier", amount: centavos(100_00), documents: [], job: "cozinha" });
    const asks = [notice({ parts: [parts()[0], part(95_00, "areia 95,00")] })];

    expect(matchedOf(noticeBooks({ obligations: [gravel, kitchen, otherJob], asks }))).toEqual([
      ["reimbursement:gravel", "-"],
    ]);
    expect(
      matchedOf(
        noticeBooks({
          payments: [payment(), earlier],
          obligations: [gravel, kitchen, bigger],
          allocations: [allocation(earlier, bigger, 100)],
          asks,
        }),
      ),
    ).toEqual([["reimbursement:gravel", "-"]]);
    expect(matchedOf(noticeBooks({ obligations: [gravel, sand, kitchen], asks }))).toEqual([
      ["reimbursement:gravel", "-"],
    ]);
  });
});

describe("accept-payment-told: what leaves a notice out", () => {
  it("leaves out a notice of no part matched, or of no part", () => {
    expect(toldOf(noticeBooks({ obligations: [] }))).toEqual([]);
    expect(toldOf(noticeBooks({ asks: [notice({ parts: [] })] }))).toEqual([]);
  });

  it("leaves out matched obligations of two jobs, for a payment of none", () => {
    const [gravel, sand, cement] = reimbursements();
    const sala = { ...cement, job: "sala", purpose: { kind: "contract" } } as const;
    const books = noticeBooks({ obligations: [gravel, sand, sala] });
    const ofKitchen = noticeBooks({ payments: [payment({ job: "cozinha" })], obligations: [gravel, sand, sala] });

    expect(toldOf(books)).toEqual([]);
    expect(matchedOf(ofKitchen)).toEqual([["reimbursement:gravel", "reimbursement:sand", "-", "-"]]);
    expect(onlyOf(ofKitchen).job).toBe("cozinha");
  });

  it("leaves out parts matched for more than the payment has available, and takes them when it has just that", () => {
    const tight = noticeBooks({
      payments: [payment({ amount: centavos(336_29) })],
      asks: [notice({ amount: { state: "absent" } })],
    });
    const short = noticeBooks({
      payments: [payment({ amount: centavos(336_28) })],
      asks: [notice({ amount: { state: "absent" } })],
    });

    expect(onlyOf(tight).left).toBe(0);
    expect(toldOf(short)).toEqual([]);
  });

  it("leaves out a payment and notice a proposal asks about, in whatever state, and not one of another notice or payment", () => {
    const books = noticeBooks();
    const proposal = (state: Proposal["state"], request = "earlier", told = onlyOf(books)): Proposal => ({
      id: `told:${request}`,
      state,
      version: 2,
      changes: toldChanges(told, request),
      decisions: [],
    });
    const otherNotice = { ...onlyOf(books), notice: { day: "2026-10-25", message: "m-7" } };
    const otherPayment = { ...onlyOf(books), payment: payment({ id: "bank-payment:other" }) };

    for (const state of ["suggested", "confirmed", "rejected", "pending"] as const) {
      expect(toldOf({ ...books, proposals: [proposal(state)] })).toEqual([]);
    }
    expect(toldOf({ ...books, proposals: [proposal("rejected", "x", otherNotice)] })).toHaveLength(1);
    expect(toldOf({ ...books, proposals: [proposal("rejected", "x", otherPayment)] })).toHaveLength(1);
  });

  it("reads only notices of a day read and current, and asks of no other kind", () => {
    const books = noticeBooks();
    const stale = { ...books, days: books.days.map((each) => ({ ...each, hash: "0".repeat(64) })) };
    const request = noticeBooks({ asks: [{ ...notice(), kind: "payment-request", parts: [] }] });

    expect(toldOf(stale)).toEqual([]);
    expect(toldOf(request)).toEqual([]);
  });
});

describe("accept-payment-told: the newest day first, each payment and each obligation in one", () => {
  it("lists the newest day first, and keeps the first of two of one payment or one obligation", () => {
    const extra = noticeMessages();
    const later = [
      ...Object.values(messages()),
      ...Object.values(extra),
      { ...said("n-1", "2026-10-26T14:00:00Z", "Mais 95,00 da areia, e 12,34 do extra, dos 400,00"), ...owner },
      said("n-2", "2026-10-26T15:00:00Z", "Ok"),
    ];
    const [gravel, sand, cement] = reimbursements();
    const extraOwed = owed("contract:extra", 12.34, { debtor: ownSide, creditor: contractor.id, job: "cozinha" });
    const second = (amount: number) => payment({ id: "bank-payment:second", amount: centavos(amount), documents: [] });
    const secondNotice = (amount: number, said: string) =>
      notice({
        saidIn: [1],
        about: [],
        amount: {
          state: "read",
          value: centavos(amount),
          message: 1,
          excerpt: (amount / 100).toFixed(2).replace(".", ","),
        },
        parts: [{ ...part(Number(said.replace(",", "")), said), message: 1 }],
      });
    const both = (amount: number, said: string) => {
      const base = noticeBooks({
        kept: later,
        payments: [payment(), second(amount)],
        links: [linkOf("bank-payment:told", "pix-told"), linkOf("bank-payment:second", "pix-second")],
        movements: [
          transfer(),
          transfer({ transaction: "pix-second", amount: centavos(amount), date: "2026-10-26T15:00:00.000Z" }),
        ],
        obligations: [gravel, sand, cement, extraOwed],
      });
      return { ...base, days: [...base.days, readOn(base, "2026-10-26", [secondNotice(amount, said)])] };
    };
    const byAmount = (() => {
      const base = noticeBooks({ kept: later, obligations: [gravel, sand, cement, extraOwed] });
      return { ...base, days: [...base.days, readOn(base, "2026-10-26", [secondNotice(400_00, "12,34")])] };
    })();

    expect(toldOf(both(12_34, "12,34")).map(({ day, payment: found }) => [day, found.id])).toEqual([
      ["2026-10-26", "bank-payment:second"],
      ["2026-10-25", "bank-payment:told"],
    ]);
    expect(toldOf(both(95_00, "95,00")).map(({ day, payment: found }) => [day, found.id])).toEqual([
      ["2026-10-26", "bank-payment:second"],
    ]);
    expect(toldOf(byAmount).map(({ day, payment: found }) => [day, found.id])).toEqual([
      ["2026-10-26", "bank-payment:told"],
    ]);
  });
});

describe("accept-payment-told: two notices of two payments and two obligations are both asked", () => {
  it("keeps two notices that each leave a part matched to nothing", () => {
    const later = [
      ...Object.values(messages()),
      ...Object.values(noticeMessages()),
      { ...said("n-1", "2026-10-26T14:00:00Z", "Mais 13,45: 12,34 do extra e 1,11 de troco"), ...owner },
      said("n-2", "2026-10-26T15:00:00Z", "Ok"),
    ];
    const second = payment({ id: "bank-payment:second", amount: centavos(13_45), documents: [] });
    const base = noticeBooks({
      kept: later,
      payments: [payment(), second],
      links: [linkOf("bank-payment:told", "pix-told"), linkOf(second.id, "pix-second")],
      movements: [
        transfer(),
        transfer({ transaction: "pix-second", amount: centavos(13_45), date: "2026-10-26T15:00:00.000Z" }),
      ],
      obligations: [
        ...reimbursements(),
        owed("contract:extra", 12.34, { debtor: ownSide, creditor: contractor.id, job: "cozinha" }),
      ],
    });
    const secondNotice = notice({
      saidIn: [1],
      about: [],
      amount: { state: "read", value: centavos(13_45), message: 1, excerpt: "13,45" },
      parts: [
        { ...part(12_34, "12,34 do extra"), message: 1 },
        { ...part(1_11, "1,11 de troco"), message: 1 },
      ],
    });
    const both = { ...base, days: [...base.days, readOn(base, "2026-10-26", [secondNotice])] };

    expect(matchedOf(both)).toEqual([
      ["contract:extra", "-"],
      ["reimbursement:gravel", "reimbursement:sand", "reimbursement:cement", "-"],
    ]);
  });
});

describe("accept-payment-told: nothing is recorded until the owner answers, yes or no", () => {
  it("records, on yes, the payment's job and each matched part put towards its obligation, under one proposal confirmed", () => {
    const books = noticeBooks();
    const told = onlyOf(books);
    const after = accepted(tellPayment(books, told, answering));
    const notice = told.notice;
    const ids = [0, 1, 2].map((position) => toldAllocationId("pedido-1", notice, position));

    expect(after.proposals).toEqual([
      {
        id: "told:pedido-1",
        state: "confirmed",
        version: 2,
        changes: [
          { kind: "assign-job", payment: "bank-payment:told", job: "cozinha" },
          ...reimbursements().map((obligation, index) => ({
            kind: "allocate",
            allocation: {
              id: ids[index],
              payment: "bank-payment:told",
              obligation: obligation.id,
              amount: obligation.amount,
            },
          })),
        ],
        decisions: [
          {
            id: "pedido-1",
            proposal: "told:pedido-1",
            expectedVersion: 1,
            author: "owner",
            at: answering.at,
            action: "confirm",
          },
        ],
      },
    ]);
    expect(ids[0]).toBe('told:["pedido-1","2026-10-25","m-8",0]');
    expect(after.ledger.obligations.map((each) => openBalance(after.ledger, each))).toEqual([0, 0, 0]);
    expect(after.ledger.payments[0]?.job).toBe("cozinha");
    expect(waitingKindOf(after.proposals[0] as Proposal)).toBe("asks");
    expect(toldOf(withBooks(books, after))).toEqual([]);
  });

  it("confirms no job for a payment that has one, and records nothing but the proposal on no", () => {
    const books = noticeBooks({ payments: [payment({ job: "cozinha" })] });
    const told = onlyOf(books);
    const yes = accepted(tellPayment(books, told, answering));
    const no = accepted(declineTold(books, told, answering));

    expect(yes.proposals[0]?.changes.map(({ kind }) => kind)).toEqual(["allocate", "allocate", "allocate"]);
    expect(no.proposals.map(({ id, state, changes }) => [id, state, changes])).toEqual([
      ["told:pedido-1", "rejected", toldChanges(told, "pedido-1")],
    ]);
    expect([no.ledger, no.people]).toEqual([books.ledger, books.people]);
    expect(toldOf(withBooks(books, no))).toEqual([]);
  });

  it("is refused, changing nothing, for a request whose id is taken", () => {
    const books = noticeBooks();
    const told = onlyOf(books);
    const taken = {
      ...books,
      proposals: [{ id: "told:pedido-1", state: "rejected", version: 2, changes: [], decisions: [] } as const],
    };

    expect(tellPayment(taken, told, answering)).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "told:pedido-1" },
    });
    expect(declineTold(taken, told, answering).ok).toBe(false);
  });

  it("asks again, once undone, as a stored question of what is asked in the chat, confirmed again while it can be", () => {
    const books = noticeBooks();
    const told = onlyOf(books);
    const undo = (after: Books) =>
      accepted(
        decide(after, {
          id: "desfazer-1",
          proposal: "told:pedido-1",
          expectedVersion: 2,
          author: "owner",
          at: answering.at,
          action: "undo",
        }),
      );
    const undone = withBooks(books, undo(accepted(tellPayment(books, told, answering))));
    const declined = withBooks(books, undo(accepted(declineTold(books, told, answering))));
    const proposal = undone.proposals[0] as Proposal;
    const [assigning, ...allocating] = toldChanges(told, "pedido-1");
    const paidOtherwise = {
      ...undone,
      ledger: {
        ...undone.ledger,
        obligations: undone.ledger.obligations.map((each) =>
          each.id === "reimbursement:sand" ? { ...each, amount: centavos(1) } : each,
        ),
      },
    };

    expect(undone.ledger).toEqual(books.ledger);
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
      as: "told",
      payment: "bank-payment:told",
      job: assigning?.kind === "assign-job" ? assigning.job : undefined,
      allocations: allocating.map((change) => (change.kind === "allocate" ? change.allocation : undefined)),
      declined: false,
    });
    expect(questionOf(declined.proposals[0] as Proposal, declined.people, appearancesIn(books))).toMatchObject({
      declined: true,
    });
    expect(toldOf(undone)).toEqual([]);
    const asked = toldAsked(proposal) as ToldAsked;
    expect(tellAgainRefusal(undone.ledger, asked)).toBeUndefined();
    expect(tellAgainRefusal(paidOtherwise.ledger, asked)).toMatchObject({ reason: "exceeds-open-balance" });
  });
});

/** The items' amounts a generated day may owe, in centavos: two of them alike, so that parts are told apart by nothing. */
const amounts = [176_79, 95_00, 95_00, 64_50, 30_00] as const;

/** A generated notice: which obligations are recorded and of which job, the parts listed, and the payment's amount. */
const someNotice = fc.record({
  owed: fc.array(fc.record({ amount: fc.constantFrom(...amounts), job: fc.constantFrom("cozinha", "sala") }), {
    maxLength: 5,
  }),
  listed: fc.array(fc.constantFrom(...amounts), { minLength: 1, maxLength: 5 }),
  paying: fc.integer({ min: 1_00, max: 700_00 }),
  job: fc.constantFrom(undefined, "cozinha", "sala"),
});

type Generated = typeof someNotice extends fc.Arbitrary<infer Value> ? Value : never;

/** The books of a generated notice of the 25th, about the proof of the payment generated. */
function generatedBooks({ owed: recorded, listed, paying, job }: Generated): AskedBooks {
  const written = (amount: number) => (amount / 100).toFixed(2).replace(".", ",");
  const extra = noticeMessages();
  const text = listed.map(written).join(" e ");
  const kept = [...Object.values(messages()), extra.cement, extra.proof, { ...extra.notice, text }, extra.thanks];
  return noticeBooks({
    kept,
    payments: [payment({ amount: centavos(paying), job })],
    obligations: recorded.map(({ amount, job: of }, index) =>
      owed(`owed:${index}`, amount / 100, {
        debtor: ownSide,
        creditor: contractor.id,
        job: of,
        purpose: { kind: index % 2 === 0 ? "contract" : "service" },
      }),
    ),
    asks: [notice({ amount: { state: "absent" }, parts: listed.map((each) => part(each, written(each))) })],
  });
}

describe("accept-payment-told: answering one always succeeds, and settles what it matched", () => {
  it("puts no payment in two, matches each obligation once, and yes is always taken, closing each matched obligation", () => {
    fc.assert(
      fc.property(someNotice, (generated) => {
        const books = generatedBooks(generated);
        const ready = toldOf(books);
        const matched = ready.flatMap(({ parts: told }) =>
          told.flatMap(({ obligation }) => (obligation === undefined ? [] : [obligation.id])),
        );

        expect(new Set(ready.map(({ payment: found }) => found.id)).size).toBe(ready.length);
        expect(new Set(matched).size).toBe(matched.length);
        for (const each of ready) {
          const after = withBooks(books, accepted(tellPayment(books, each, answering)));
          expect(toldOf(after)).toEqual([]);
          for (const { obligation } of each.parts) {
            const kept = after.ledger.obligations.find(({ id }) => id === obligation?.id);
            expect(kept === undefined || openBalance(after.ledger, kept) === 0).toBe(true);
          }
          const no = accepted(declineTold(books, each, answering));
          expect(no.ledger).toEqual(books.ledger);
        }
      }),
    );
  });
});

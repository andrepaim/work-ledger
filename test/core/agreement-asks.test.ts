import { describe, expect, it } from "vitest";
import {
  type AgreementTold,
  agreementsTold,
  agreeTold,
  declineAgreementTold,
  toldObligation,
} from "../../src/core/agreement-asks.ts";
import { agreedObligation } from "../../src/core/agreements.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { type Books, decide, type Proposal } from "../../src/core/proposals.ts";
import type { AskedBooks } from "../../src/core/reimbursement-asks.ts";
import { questionOf } from "../../src/core/review.ts";
import {
  isSettledAmount,
  settleAmountAgainRefusal,
  settledAmountAsked,
  settledAmountId,
  settledAmountProposalOf,
  settledAmountRequest,
} from "../../src/core/settled-amounts.ts";
import { waitingByKind, waitingKindOf } from "../../src/core/waiting.ts";
import { stageAsk, stageBooks, stageMessages } from "./agreement-support.ts";
import {
  appearancesIn,
  contractor,
  dayIn,
  gravelAsk,
  helperId,
  messages,
  ownerId,
  said,
  told,
} from "./reimbursement-support.ts";
import { accepted, owed } from "./support.ts";

// The contractor and the owner settling in the chat an amount for a stage of the work, as the days read say it, and the
// owner's answer, who pays whom and for which job. Every name, number, id, text and amount here is invented.

/** The agreements told of `books`, ready to be answered. */
const toldOf = (books: AskedBooks) => agreementsTold(books, appearancesIn(books), told);

/** The one agreement told of `books`, checked to be there. */
const onlyOf = (books: AskedBooks): AgreementTold => {
  const [only, ...more] = toldOf(books);
  if (only === undefined || more.length > 0) {
    throw new Error(`${more.length + (only === undefined ? 0 : 1)} agreements told`);
  }
  return only;
};

/** `books` with `changed` books in their place. */
const withBooks = (books: AskedBooks, changed: Books): AskedBooks => ({ ...books, ...changed });

const answering = { request: "pedido-1", author: "owner", at: "2026-12-11T13:00:00.000Z" } as const;

/** What the owner says of the stage: the contractor is paid R$ 6.000,00 for the kitchen. */
const servicing = { ...answering, payer: "own-side", amount: centavos(6_000_00), job: "cozinha" } as const;

/** The owner, as the sender of a message. */
const owner = { fromOwner: true, sender: ownerId, senderName: undefined } as const;

/** The stage's notice: the 22nd, and its first message. */
const stageNotice = { day: "2026-10-22", message: "m-20" } as const;

/** A proposal of an amount agreed in the chat, under `request`, recording `obligation`, in `state`. */
const proposalOf = (request: string, obligation = agreedOf(request), state: Proposal["state"] = "confirmed") => ({
  id: settledAmountId(request),
  state,
  version: 2,
  changes: [{ kind: "record-obligation", obligation } as const],
  decisions: [],
});

/** The obligation an agreement of the stage under `request` records, as the owner says it by default. */
const agreedOf = (request: string, notice: { readonly day: string; readonly message: string } = stageNotice) =>
  agreedObligation({
    person: contractor,
    payer: "own-side",
    amount: centavos(6_000_00),
    job: "cozinha",
    request: settledAmountRequest(request, notice),
  });

describe("accept-agreement-told: an amount the two sides settle in the chat is an agreement told", () => {
  it("tells the day, the ask, which ask it is, its messages, the person and the amount", () => {
    const books = stageBooks();
    const { stage, closed } = stageMessages();
    const found = onlyOf(books);

    expect(found).toEqual({
      of: { source: "wacli", conversation: stage.conversation },
      day: "2026-10-22",
      ask: stageAsk(),
      notice: stageNotice,
      messages: [
        { said: dayIn(books, "2026-10-22").messages[0], message: stage, document: undefined },
        { said: dayIn(books, "2026-10-22").messages[1], message: closed, document: undefined },
      ],
      person: contractor,
      amount: centavos(6_000_00),
    });
  });

  it("tells the other side by its one sender among the ask's messages, said by them alone or with the owner", () => {
    const { stage, closed } = stageMessages();
    const theirs = stageBooks({ asks: [stageAsk({ saidIn: [1] })] });
    const both = stageBooks({ kept: [...Object.values(messages()), stage, said("m-21", closed.at, "Fechado")] });

    expect(onlyOf(theirs).person).toEqual(contractor);
    expect(onlyOf(both).person).toEqual(contractor);
  });

  it("tells it, said by the owner alone, by the one sender of the other side among the day's messages", () => {
    const { stage, closed } = stageMessages();
    const owners = [{ ...stage, ...owner }, closed];
    const alone = stageBooks({ kept: [...Object.values(messages()), ...owners] });
    const helped = stageBooks({
      kept: [...Object.values(messages()), ...owners, said("m-22", "2026-10-22T13:00:00Z", "Ok", { sender: helperId })],
    });

    expect(toldOf(alone)).toEqual([]);
    expect(
      toldOf(stageBooks({ kept: [...Object.values(messages()), ...owners, said("m-22", closed.at, "Ok")] })).map(
        ({ person }) => person,
      ),
    ).toEqual([contractor]);
    expect(toldOf(helped)).toEqual([]);
  });

  it("tells it by who said it of the other side, not by another sender of the day nor the sender of what it is about", () => {
    const { stage, closed } = stageMessages();
    const helper = said("m-22", "2026-10-22T13:00:00Z", "Ok", { sender: helperId });
    const photoOfHelper = said("m-22", "2026-10-22T13:00:00Z", "Foto da parede", {
      sender: helperId,
      attachment: { kind: "image", mimeType: "image/jpeg", fileName: undefined, caption: "Foto", onMachine: true },
    });
    const withHelper = stageBooks({ kept: [...Object.values(messages()), stage, closed, helper] });
    const aboutHelper = stageBooks({
      kept: [...Object.values(messages()), stage, closed, photoOfHelper],
      asks: [stageAsk({ about: [3] })],
    });

    expect(onlyOf(withHelper).person).toEqual(contractor);
    expect(onlyOf(aboutHelper).person).toEqual(contractor);
    expect(onlyOf(aboutHelper).notice).toEqual(stageNotice);
  });

  it("leaves out an ask said by two senders of the other side, or by one with no id", () => {
    const { stage, closed } = stageMessages();
    const two = stageBooks({
      kept: [...Object.values(messages()), stage, said("m-21", closed.at, "Fechado", { sender: helperId })],
    });
    const noId = stageBooks({
      kept: [...Object.values(messages()), { ...stage, sender: undefined }, closed],
    });

    expect(toldOf(two)).toEqual([]);
    expect(toldOf(noId)).toEqual([]);
  });

  it("leaves out an ask that states no amount, and asks of any other kind", () => {
    expect(toldOf(stageBooks({ asks: [stageAsk({ amount: { state: "absent" } })] }))).toEqual([]);
    expect(toldOf(stageBooks({ asks: [{ ...stageAsk(), kind: "payment-request" }] }))).toEqual([]);
  });

  it("leaves out an ask whose other side is no person recorded, which answering it would have to register", () => {
    expect(toldOf(stageBooks({ people: [] }))).toEqual([]);
    expect(onlyOf(stageBooks({ people: [{ ...contractor, name: "Joana E." }] })).person.name).toBe("Joana E.");
  });

  it("reads only asks of a day read and current", () => {
    const books = stageBooks();
    const { stage, closed } = stageMessages();
    const edited = {
      ...books,
      conversations: stageBooks({ kept: [...Object.values(messages()), stage, { ...closed, text: "Fechado!" }] })
        .conversations,
    };

    expect(toldOf(edited)).toEqual([]);
    expect(toldOf({ ...books, days: [] })).toEqual([]);
  });

  it("leaves out an ask a proposal answers, in whatever state, and not for a proposal of another ask", () => {
    const books = stageBooks();
    const answered = (proposal: Proposal) => toldOf({ ...books, proposals: [proposal] });

    for (const state of ["suggested", "pending", "confirmed", "rejected"] as const) {
      expect(answered(proposalOf("pedido-9", agreedOf("pedido-9"), state))).toEqual([]);
    }
    expect(answered(proposalOf("pedido-9", agreedOf("pedido-9", { day: "2026-10-22", message: "m-21" })))).toHaveLength(
      1,
    );
    expect(answered(proposalOf("pedido-9", agreedOf("pedido-8")))).toHaveLength(1);
    expect(answered({ ...proposalOf("pedido-9"), id: "agreed:pedido-9" })).toHaveLength(1);
  });

  it("lists the newest day first, the asks of a day in its order, an ask once by its day and its first message", () => {
    const { stage, closed } = stageMessages();
    const material = said("m-22", "2026-10-22T12:10:00Z", "O material da etapa fica 800,00");
    const later = said("m-23", "2026-10-23T12:00:00Z", "E a pintura sai por 2.500,00");
    const amountOf = (value: number, message: number, excerpt: string) =>
      ({ state: "read", value: centavos(value), message, excerpt }) as const;
    const books = stageBooks({
      kept: [...Object.values(messages()), stage, closed, material, later],
      asks: [
        stageAsk({ saidIn: [1] }),
        stageAsk(),
        stageAsk({ saidIn: [3], amount: amountOf(800_00, 3, "800,00"), what: { state: "absent" } }),
      ],
      more: {
        "2026-10-19": [
          gravelAsk(),
          stageAsk({ saidIn: [2], amount: amountOf(180_00, 2, "180,00"), what: { state: "absent" } }),
        ],
        "2026-10-23": [
          stageAsk({
            saidIn: [1],
            amount: amountOf(2_500_00, 1, "2.500,00"),
            what: { state: "read", message: 1, excerpt: "pintura" },
          }),
        ],
      },
    });

    expect(toldOf(books).map(({ notice, amount, ask }) => [notice.day, notice.message, amount, ask.saidIn])).toEqual([
      ["2026-10-23", "m-23", 2_500_00, [1]],
      ["2026-10-22", "m-20", 6_000_00, [1]],
      ["2026-10-22", "m-22", 800_00, [3]],
      ["2026-10-19", "m-2", 180_00, [2]],
    ]);
  });
});

describe("accept-agreement-told-answered: nothing is recorded until the owner answers, yes or no", () => {
  it("records, on yes, the agreement as an agreement by hand records one, under a proposal that answers the ask", () => {
    const books = stageBooks();
    const found = onlyOf(books);
    const after = accepted(agreeTold(books, found, servicing));
    const obligation = agreedOf("pedido-1");

    expect(toldObligation(found, servicing)).toEqual(obligation);
    expect(obligation).toEqual({
      id: 'agreement:["pedido-1","2026-10-22","m-20"]',
      debtor: ownSide,
      creditor: contractor.id,
      amount: 6_000_00,
      job: "cozinha",
      purpose: { kind: "service" },
    });
    expect(after.ledger.obligations).toEqual([obligation]);
    expect(after.proposals).toEqual([
      {
        id: "settled-amount:pedido-1",
        state: "confirmed",
        version: 2,
        changes: [{ kind: "record-obligation", obligation }],
        decisions: [
          {
            id: "pedido-1",
            proposal: "settled-amount:pedido-1",
            expectedVersion: 1,
            author: "owner",
            at: answering.at,
            action: "confirm",
          },
        ],
      },
    ]);
    expect(toldOf(withBooks(books, after))).toEqual([]);
  });

  it("records the person as the one who pays when the owner says so, a contract, for the amount and job said", () => {
    const books = stageBooks();
    const after = accepted(
      agreeTold(books, onlyOf(books), { ...answering, payer: "person", amount: centavos(5_500_00), job: "banheiro" }),
    );

    expect(after.ledger.obligations).toEqual([
      owed('agreement:["pedido-1","2026-10-22","m-20"]', 5_500, {
        debtor: contractor.id,
        creditor: ownSide,
        job: "banheiro",
        purpose: { kind: "contract" },
      }),
    ]);
  });

  it("records nothing but the proposal on no, holding the amount told with the business paying and no job", () => {
    const books = stageBooks();
    const after = accepted(declineAgreementTold(books, onlyOf(books), answering));

    expect(after.ledger).toEqual(books.ledger);
    expect(after.people).toEqual(books.people);
    expect(after.proposals.map(({ id, state, changes }) => [id, state, changes])).toEqual([
      [
        "settled-amount:pedido-1",
        "rejected",
        [{ kind: "record-obligation", obligation: { ...agreedOf("pedido-1"), job: "" } }],
      ],
    ]);
    expect(toldOf(withBooks(books, after))).toEqual([]);
  });

  it("is refused, changing nothing, for a request whose id is taken", () => {
    const books = stageBooks();
    const found = onlyOf(books);
    const again = { ...books, proposals: [proposalOf("pedido-1", agreedOf("pedido-1", { ...stageNotice, day: "x" }))] };

    expect(agreeTold(again, found, servicing)).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "settled-amount:pedido-1" },
    });
    expect(declineAgreementTold(again, found, answering)).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "settled-amount:pedido-1" },
    });
  });

  it("asks again, once undone, as a stored question of what is asked in the chat, the ask still answered by it", () => {
    const books = stageBooks();
    const yes = accepted(agreeTold(books, onlyOf(books), servicing));
    const undo = { id: "desfazer-1", proposal: "settled-amount:pedido-1", author: "owner", at: answering.at } as const;
    const undone = withBooks(books, accepted(decide(yes, { ...undo, expectedVersion: 2, action: "undo" })));
    const [proposal] = undone.proposals as [Proposal];

    expect(undone.ledger.obligations).toEqual([]);
    expect(toldOf(undone)).toEqual([]);
    expect(waitingKindOf(proposal)).toBe("asks");
    expect(waitingByKind(undone.proposals)).toMatchObject({ total: 1, asks: 1 });
    expect(questionOf(proposal, [{ ...contractor, id: "person:other" }, ...undone.people], [])).toEqual({
      kind: "asks",
      as: "settled-amount",
      obligation: agreedOf("pedido-1"),
      person: contractor,
      declined: false,
    });
    expect(settleAmountAgainRefusal(undone.people, proposal)).toBeUndefined();
    expect(
      accepted(decide(undone, { ...undo, id: "confirmar-1", expectedVersion: 3, action: "confirm" })).ledger
        .obligations,
    ).toEqual([agreedOf("pedido-1")]);

    const no = accepted(declineAgreementTold(books, onlyOf(books), answering));
    const unsaid = withBooks(books, accepted(decide(no, { ...undo, expectedVersion: 2, action: "undo" })));
    const [declined] = unsaid.proposals as [Proposal];

    expect(questionOf(declined, unsaid.people, [])).toMatchObject({ as: "settled-amount", declined: true });
    expect(toldOf(unsaid)).toEqual([]);
    expect(settleAmountAgainRefusal(unsaid.people, declined)).toEqual({ reason: "no-choice" });
  });
});

describe("accept-agreement-told: a proposal is told to be of an amount agreed in the chat, and which ask it answers", () => {
  it("is one by its id's start and its one change, which records an obligation", () => {
    const obligation = agreedOf("pedido-1");
    const proposal = proposalOf("pedido-1");

    expect(isSettledAmount("settled-amount:x")).toBe(true);
    expect(isSettledAmount("x:settled-amount:")).toBe(false);
    expect(settledAmountAsked(proposal)).toEqual(obligation);
    expect(settledAmountAsked({ ...proposal, id: "agreed:pedido-1" })).toBeUndefined();
    expect(settledAmountAsked({ ...proposal, changes: [...proposal.changes, ...proposal.changes] })).toBeUndefined();
    expect(settledAmountAsked({ ...proposal, changes: [] })).toBeUndefined();
    expect(
      settledAmountAsked({ ...proposal, changes: [{ kind: "record-person", person: contractor }] }),
    ).toBeUndefined();
    expect(waitingKindOf({ ...proposal, changes: [] })).toBe("others");
  });

  it("answers the ask its obligation's id names with its own request, the last such in the order kept", () => {
    const first = proposalOf("pedido-1");
    const second = proposalOf("pedido-2", agreedOf("pedido-2"), "rejected");
    const foreign = proposalOf("pedido-3", agreedOf("pedido-4"));

    expect(settledAmountProposalOf([first, second, foreign], stageNotice)).toEqual(second);
    expect(settledAmountProposalOf([first, foreign], stageNotice)).toEqual(first);
    expect(settledAmountProposalOf([foreign], stageNotice)).toBeUndefined();
    expect(settledAmountProposalOf([first], { ...stageNotice, day: "2026-10-23" })).toBeUndefined();
  });

  it("would not be confirmed again with no job chosen, or once its person is no longer recorded", () => {
    const proposal = proposalOf("pedido-1");

    expect(settleAmountAgainRefusal([contractor], proposal)).toBeUndefined();
    expect(settleAmountAgainRefusal([], proposal)).toEqual({ reason: "party-not-recorded", person: contractor.id });
    expect(settleAmountAgainRefusal([{ ...contractor, id: "person:other" }], proposal)).toEqual({
      reason: "party-not-recorded",
      person: contractor.id,
    });
    expect(
      settleAmountAgainRefusal([contractor], proposalOf("pedido-1", { ...agreedOf("pedido-1"), job: "" })),
    ).toEqual({ reason: "no-choice" });
    expect(settleAmountAgainRefusal([], { ...proposal, id: "agreed:pedido-1" })).toBeUndefined();
  });
});

import { agreedObligation, type Payer } from "./agreements.ts";
import type { Appearance } from "./appearances.ts";
import type { Ask } from "./asks.ts";
import { everyone } from "./everyone.ts";
import type { Obligation } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import type { Notice } from "./notices.ts";
import type { Outcome } from "./outcome.ts";
import type { Person } from "./people.ts";
import { type Books, decide, type ProposalRefusal, suggest } from "./proposals.ts";
import {
  type AskedBooks,
  type AskMessage,
  askerOf,
  askMessages,
  currentAsks,
  type DayAsk,
  type DaysTold,
  type Sides,
  sideTold,
} from "./reimbursement-asks.ts";
import { waitingQuestions } from "./review.ts";
import { settledAmountId, settledAmountProposalOf, settledAmountRequest } from "./settled-amounts.ts";

// An amount the two sides of a conversation settled, for work, a stage of it or a price, as the days read say it:
// worked out from the records whenever it is asked, never kept. The ask says neither who pays whom nor for which job:
// the owner says both when answering, and the answer is then a proposal of its own (`settled-amounts.ts`), which asks
// from then on.

/**
 * An agreement told in the chat that is ready to be answered: the conversation, the day, the ask, an agreed amount that
 * states its amount, and which ask it is, by the day and the id of the first message that says it; its messages, those
 * of `saidIn` and of `about`, in the order of their numbers; the other side, a person recorded; and the amount it states.
 */
export type AgreementTold = {
  readonly of: DayAsk["of"];
  readonly day: string;
  readonly ask: Ask;
  readonly notice: Notice;
  readonly messages: readonly AskMessage[];
  readonly person: Person;
  readonly amount: Centavos;
};

/**
 * The agreements told in the days of `books` that are ready to be answered, given `appearances`, the list
 * `appearancesOf` gives, the days told as `told` says (`currentAsks`): for each ask of the kind `agreed-amount` of a day
 * read and current, the newest day first, in the day's order, one when:
 *
 * - it states an amount;
 * - its other side is told as the reimbursements asked tell it (`sideTold`), by who said it of the other side: the one
 *   sender of the other side among its messages, whether or not the owner said it too, since both sides settle an
 *   amount; or, when only the owner said it, the one sender of the other side among the day's messages; and that other
 *   side is a person recorded, since answering it records nobody;
 * - no proposal of an amount agreed in the chat, in whatever state, answers that ask (`settledAmountProposalOf`).
 *
 * An ask is in one at most, by its first message, which is of one day: the first.
 */
export function agreementsTold(
  books: AskedBooks,
  appearances: readonly Appearance[],
  told: DaysTold,
): readonly AgreementTold[] {
  const sides = {
    entries: everyone(books.people, appearances),
    waiting: waitingQuestions(books.proposals, books.people, appearances),
  };
  const ready = currentAsks(books, told, "agreed-amount").flatMap((found) => readyOf(books, sides, found));
  return ready.filter(
    (each, index) => ready.findIndex(({ notice }) => notice.message === each.notice.message) === index,
  );
}

/**
 * What the owner says of an agreement told: who pays, the amount and the job as they are to be recorded, and who
 * answers, when, under the id of their request, which names the proposal and its decision.
 */
export type AgreeingTold = {
  readonly payer: Payer;
  readonly amount: Centavos;
  readonly job: string;
  readonly request: string;
  readonly author: string;
  readonly at: string;
};

/** Who answers, when, under the id of their request. */
export type AnsweringTold = Pick<AgreeingTold, "request" | "author" | "at">;

/**
 * Records the agreement `told`, ready on `books` (`agreementsTold`), as `agreeing` says it: it suggests a proposal under
 * `settledAmountId` of the request whose one change records the obligation `agreedObligation` gives, with the person
 * told, who pays, the amount and the job said, under the request `settledAmountRequest` makes of the request and the ask;
 * then confirms it, against its first version, under the request's id; all, or none. Refused, changing nothing, when
 * `suggest` or `decide` refuses, such as for a request whose id is taken.
 */
export function agreeTold(books: Books, told: AgreementTold, agreeing: AgreeingTold): Outcome<Books, ProposalRefusal> {
  return answered(books, told, agreeing, "confirm");
}

/**
 * Records that the owner said `told` is no agreement: a proposal of the same form, holding the obligation the amount
 * told would give with the business paying the person and no job, since the owner chose neither, suggested and rejected
 * at once, so that it records nothing but itself, and is undone, and then asked, like any other.
 */
export function declineAgreementTold(
  books: Books,
  told: AgreementTold,
  answering: AnsweringTold,
): Outcome<Books, ProposalRefusal> {
  return answered(books, told, { ...answering, payer: "own-side", amount: told.amount, job: "" }, "reject");
}

/** The obligation `agreeing` records of `told`, as `agreeTold` makes it. */
export function toldObligation(told: AgreementTold, agreeing: AgreeingTold): Obligation {
  const { payer, amount, job } = agreeing;
  const request = settledAmountRequest(agreeing.request, told.notice);
  return agreedObligation({ person: told.person, payer, amount, job, request });
}

/** The proposal of `told`, as `agreeing` says it, suggested and decided at once by `action`. */
function answered(
  books: Books,
  told: AgreementTold,
  agreeing: AgreeingTold,
  action: "confirm" | "reject",
): Outcome<Books, ProposalRefusal> {
  const { request, author, at } = agreeing;
  const id = settledAmountId(request);
  const suggested = suggest(books, {
    id,
    changes: [{ kind: "record-obligation", obligation: toldObligation(told, agreeing) }],
  });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action })
    : suggested;
}

/** What the ask `found` is as an agreement told ready to be answered (`agreementsTold`): one, or none when it is not. */
function readyOf(books: AskedBooks, sides: Sides, found: DayAsk): readonly AgreementTold[] {
  const { of, day, ask } = found;
  const { amount } = ask;
  const messages = askMessages(books, of, day, [...ask.saidIn, ...ask.about]);
  const saying = messages.filter(({ said }) => ask.saidIn.includes(said.number));
  const asker = askerOf(saying.filter(({ message }) => !message.fromOwner));
  const [first] = saying;
  if (amount.state !== "read" || asker === undefined || first === undefined) {
    return [];
  }
  const side = sideTold(books, sides, { of, day, asker });
  const notice = { day: day.day, message: first.message.message };
  if (!side.ok || side.value.registers || settledAmountProposalOf(books.proposals, notice) !== undefined) {
    return [];
  }
  return [{ of, day: day.day, ask, notice, messages, person: side.value.person, amount: amount.value }];
}

import { maySettle } from "./agreements.ts";
import type { Appearance } from "./appearances.ts";
import type { Ask, Part } from "./asks.ts";
import { daysBetween } from "./days.ts";
import { documentPayment, paymentDay } from "./document-payments.ts";
import { everyone } from "./everyone.ts";
import { bankEvidenceOf } from "./evidence.ts";
import {
  type Allocation,
  available,
  type BankEvidence,
  type Ledger,
  type Obligation,
  openBalance,
  ownSide,
  type Payment,
} from "./ledger.ts";
import { type Centavos, centavos, sum } from "./money.ts";
import { type Notice, toldAllocationId, toldId, toldProposalOf } from "./notices.ts";
import type { Outcome } from "./outcome.ts";
import type { Person } from "./people.ts";
import { type Books, type Change, decide, type ProposalRefusal, suggest } from "./proposals.ts";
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

// A payment the chat says covered several things, each with its amount, as the days read say it: worked out from the
// records whenever it is asked, never kept. Nothing is recorded until the owner answers; the answer is then a proposal of
// its own (`notices.ts`), which asks from then on.

/** A part of a notice, as said, and the obligation it is matched to, or none when no obligation is told for it. */
export type ToldPart = { readonly part: Part; readonly obligation: Obligation | undefined };

/**
 * A payment told in the chat that is ready to be answered: the conversation, the day, the ask, a payment notice, and
 * which notice it is; its messages, those of `saidIn` and of `about`, in the order of their numbers; who said it, the
 * owner or the other side; the other side, a person recorded; the payment, with its day and its current bank evidence,
 * when it has them; each part, in the notice's order, with the obligation it is matched to, if any; the one job of
 * those obligations; what the matched parts add up to; and what of the payment would be left for nothing once they are
 * put towards their obligations.
 */
export type PaymentTold = {
  readonly of: DayAsk["of"];
  readonly day: string;
  readonly ask: Ask;
  readonly notice: Notice;
  readonly messages: readonly AskMessage[];
  readonly sayer: "owner" | "other";
  readonly person: Person;
  readonly payment: Payment;
  readonly paidOn: string | undefined;
  readonly evidence: BankEvidence | undefined;
  readonly parts: readonly ToldPart[];
  readonly job: string;
  readonly matched: Centavos;
  readonly left: Centavos;
};

/**
 * The payments told in the days of `books` that are ready to be answered, given `appearances`, the list
 * `appearancesOf` gives, the days told as `told` says (`currentAsks`): for each ask of the kind `payment-notice` of a
 * day read and current, the newest day first, that lists a part or more, one when:
 *
 * - it is said by one side only (`askerOf`), the other side of the conversation told as the reimbursements asked tell it
 *   (`sideTold`), and that other side is a person recorded, since answering it records nobody;
 * - the payment is known: the one the ledger holds of the documents of the messages it is about (`documentPayment`),
 *   left out when they are of more than one; or, when they are of none, the one payment between the two sides of the
 *   notice's amount whose day (`paymentDay`) is the notice's day, the day before or the day after, left out when there
 *   is none or more than one; a payment between the business and the other side, made by the one who said it;
 * - at least one part is matched (`matchedParts`), all the matched obligations are of one job, and the matched parts add
 *   up to no more than what the payment has available (`available`);
 * - no proposal of a payment told, in whatever state, asks about that payment as that notice says it (`toldProposalOf`).
 *
 * A payment is in one at most, and an obligation matched in one is matched in no other: the first.
 */
export function paymentsTold(
  books: AskedBooks,
  appearances: readonly Appearance[],
  told: DaysTold,
): readonly PaymentTold[] {
  const sides = {
    entries: everyone(books.people, appearances),
    waiting: waitingQuestions(books.proposals, books.people, appearances),
  };
  const ready = currentAsks(books, told, "payment-notice").flatMap((found) => readyOf(books, sides, told, found));
  const kept: PaymentTold[] = [];
  for (const each of ready) {
    if (!kept.some((earlier) => clashes(earlier, each))) {
      kept.push(each);
    }
  }
  return kept;
}

/** Who answers, when, under the id of their request, which names the proposal, its decision and its allocations. */
export type Telling = { readonly request: string; readonly author: string; readonly at: string };

/**
 * Records that the payment `told`, ready on `books` (`paymentsTold`), covered what it is matched to: it suggests a
 * proposal under `toldId` of the request, with the changes `toldChanges` gives, then confirms it, against its first
 * version, under the request's id; all, or none. Refused, changing nothing, when `suggest` or `decide` refuses, such as
 * for a request whose id is taken.
 */
export function tellPayment(books: Books, told: PaymentTold, telling: Telling): Outcome<Books, ProposalRefusal> {
  return answered(books, told, telling, "confirm");
}

/**
 * Records that the owner said `told` is not what the payment covered: the proposal `tellPayment` would make, under the
 * same id, refused as it refuses, rejected instead of confirmed, so that it records nothing but itself and is undone,
 * and then asked, like any other.
 */
export function declineTold(books: Books, told: PaymentTold, telling: Telling): Outcome<Books, ProposalRefusal> {
  return answered(books, told, telling, "reject");
}

/**
 * The changes of `told` under the request `request`, in order: the change that confirms the payment to the job of what
 * it covers, only when it is confirmed to none; then, for each matched part, in the notice's order, the change that
 * puts the part's amount of the payment towards its obligation, under `toldAllocationId` of the request, the notice
 * and the part's position.
 */
export function toldChanges(told: PaymentTold, request: string): readonly Change[] {
  const { payment, job, notice } = told;
  const assigning: readonly Change[] =
    payment.job === undefined ? [{ kind: "assign-job", payment: payment.id, job }] : [];
  const allocating = told.parts.flatMap(({ part, obligation }, position): readonly Change[] => {
    if (obligation === undefined) {
      return [];
    }
    const allocation: Allocation = {
      id: toldAllocationId(request, notice, position),
      payment: payment.id,
      obligation: obligation.id,
      amount: part.amount,
    };
    return [{ kind: "allocate", allocation }];
  });
  return [...assigning, ...allocating];
}

/** The proposal of `told`, as `tellPayment` makes it, suggested and decided at once by `action`. */
function answered(
  books: Books,
  told: PaymentTold,
  { request, author, at }: Telling,
  action: "confirm" | "reject",
): Outcome<Books, ProposalRefusal> {
  const id = toldId(request);
  const suggested = suggest(books, { id, changes: toldChanges(told, request) });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action })
    : suggested;
}

/** Whether `later` is of the payment of `earlier`, or matches an obligation `earlier` matches. */
function clashes(earlier: PaymentTold, later: PaymentTold): boolean {
  const matched = (told: PaymentTold) =>
    told.parts.flatMap(({ obligation }) => (obligation === undefined ? [] : [obligation]));
  return earlier.payment.id === later.payment.id || matched(later).some((each) => matched(earlier).includes(each));
}

/** What the ask `found` is as a payment told ready to be answered (`paymentsTold`): one, or none when it is not ready. */
function readyOf(books: AskedBooks, sides: Sides, told: DaysTold, found: DayAsk): readonly PaymentTold[] {
  const { of, day, ask } = found;
  const messages = askMessages(books, of, day, [...ask.saidIn, ...ask.about]);
  const saying = messages.filter(({ said }) => ask.saidIn.includes(said.number));
  const asker = askerOf(saying);
  const [first] = saying;
  if (asker === undefined || first === undefined) {
    return [];
  }
  const side = sideTold(books, sides, { of, day, asker });
  if (!side.ok || side.value.registers) {
    return [];
  }
  const { person } = side.value;
  const between = (payment: Payment) =>
    [payment.payer, payment.receiver].every((party) => party === ownSide || party === person.id);
  const payment = paymentOf(books, told, { day: day.day, ask, messages }, between);
  if (payment === undefined || !between(payment) || payment.payer !== (asker.side === "owner" ? ownSide : person.id)) {
    return [];
  }
  const notice = { day: day.day, message: first.message.message };
  const { ledger } = books;
  const matched = matchedParts(ledger, payment, ask.parts);
  const obligations = matched.flatMap((each) => (each === undefined ? [] : [each]));
  const [one] = obligations;
  const total = sum(ask.parts.filter((_, index) => matched[index] !== undefined).map(({ amount }) => amount));
  const free = available(ledger, payment);
  if (
    one === undefined ||
    obligations.some(({ job }) => job !== one.job) ||
    total > free ||
    toldProposalOf(books.proposals, payment.id, notice, ask.parts.length) !== undefined
  ) {
    return [];
  }
  return [
    {
      of,
      day: day.day,
      ask,
      notice,
      messages,
      sayer: asker.side,
      person,
      payment,
      paidOn: paymentDay(ledger, books.bank, payment.id, told.zone),
      evidence: bankEvidenceOf(ledger, payment.id).at(-1),
      parts: ask.parts.map((part, index) => ({ part, obligation: matched[index] })),
      job: one.job,
      matched: total,
      left: centavos(free - total),
    },
  ];
}

/**
 * The payment a notice, said on `day` as `ask` in `messages`, is of: when the messages it is about bring documents the
 * ledger holds a payment of (`documentPayment`), that payment when they are all of the one, else none; when they bring
 * none, the one payment of the ledger `between` the two sides whose amount is the notice's and whose day, in the zone
 * `told` names, is `day`, the day before or the day after; none when the notice has no amount or there is no such
 * payment or more than one.
 */
function paymentOf(
  books: AskedBooks,
  told: DaysTold,
  { day, ask, messages }: { readonly day: string; readonly ask: Ask; readonly messages: readonly AskMessage[] },
  between: (payment: Payment) => boolean,
): Payment | undefined {
  const named = messages.flatMap(({ said, document }) => {
    const paid =
      ask.about.includes(said.number) && document !== undefined
        ? documentPayment(books.ledger, document.hash)
        : undefined;
    return paid === undefined ? [] : [paid.payment];
  });
  const [payment, ...others] = named.filter((each, index) => named.indexOf(each) === index);
  if (payment !== undefined) {
    return others.length === 0 ? payment : undefined;
  }
  const { amount } = ask;
  const near = books.ledger.payments.filter((each) => {
    const paidOn = paymentDay(books.ledger, books.bank, each.id, told.zone);
    return (
      amount.state === "read" &&
      each.amount === amount.value &&
      between(each) &&
      paidOn !== undefined &&
      Math.abs(daysBetween(day, paidOn)) <= 1
    );
  });
  const [only, ...more] = near;
  return more.length === 0 ? only : undefined;
}

/**
 * The obligation each of `parts` is matched to, in their order, on `ledger`, for `payment`: a part is matched to an
 * obligation the payment may be of (`maySettle`: its payer the debtor, its receiver the creditor, its job the
 * payment's or the payment of none) whose open balance (`openBalance`) is the part's amount and that no part before it
 * was matched to: to the one there is; when there are several, to the first in the ledger's order, but only when nothing
 * tells them apart, all of one job, one amount and one kind of purpose; else to none.
 */
function matchedParts(ledger: Ledger, payment: Payment, parts: readonly Part[]): readonly (Obligation | undefined)[] {
  const matched: (Obligation | undefined)[] = [];
  for (const part of parts) {
    const [first, ...others] = ledger.obligations.filter(
      (each) =>
        maySettle(ledger, payment, each) && openBalance(ledger, each) === part.amount && !matched.includes(each),
    );
    const alike = others.every(
      (each) => each.job === first?.job && each.amount === first.amount && each.purpose.kind === first.purpose.kind,
    );
    matched.push(alike ? first : undefined);
  }
  return matched;
}

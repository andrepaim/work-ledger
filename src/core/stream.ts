import { type AgreementTold, agreementsTold } from "./agreement-asks.ts";
import { appearancesOf } from "./appearances.ts";
import type { AskKind } from "./asks.ts";
import type { Message } from "./conversation.ts";
import { dayIn, isDay, type Period } from "./days.ts";
import { appearancesIn, moneyWith, ownerSaid } from "./entries.ts";
import type { Someone } from "./everyone.ts";
import type { MoneyRow } from "./money-moved.ts";
import { type PaymentTold, paymentsTold } from "./notice-asks.ts";
import { toldAsked, toldProposalOf } from "./notices.ts";
import type { Proposal } from "./proposals.ts";
import {
  type AskedBooks,
  askMessages,
  currentAsks,
  type DayAsk,
  type DaysTold,
  documentOf,
  type ReadDocument,
  type ReimbursementAsk,
  reimbursementAsksIn,
  reimbursementsAsked,
} from "./reimbursement-asks.ts";
import { reimbursementProposalOf } from "./reimbursements.ts";
import { settledAmountProposalOf } from "./settled-amounts.ts";

/** The question waiting about an ask, or the stored proposal that answers it, even when waiting again after undo. */
export type StreamLink =
  | { readonly kind: "reimbursement"; readonly asked: ReimbursementAsk }
  | { readonly kind: "payment-notice"; readonly told: PaymentTold }
  | { readonly kind: "agreed-amount"; readonly told: AgreementTold }
  | { readonly kind: "proposal"; readonly proposal: Proposal };

/** What a current day says the message asked. Some asks have no question to answer yet. */
export type Annotation = { readonly kind: AskKind; readonly link: StreamLink | undefined };

export type StreamMessage = {
  readonly kind: "message";
  readonly message: Message;
  readonly sender: "owner" | "entry" | "other";
  readonly document: ReadDocument | undefined;
  readonly annotations: readonly Annotation[];
};

export type StreamEvent = StreamMessage | { readonly kind: "movement"; readonly row: MoneyRow };
export type StreamDay = { readonly day: string; readonly events: readonly StreamEvent[] };
export type Stream = { readonly messages: number; readonly movements: number; readonly days: readonly StreamDay[] };

/**
 * Every conversation in which the entry has spoken, including what others said in it, and the money that moved with
 * the entry. Only messages and movements still present, in the period in the given zone, or ever for no period. The
 * entry's participation may be outside the period. An entry with no chat has no stream, even if it has money.
 */
export function streamWith(
  books: AskedBooks,
  entry: Someone,
  period: Period | undefined,
  told: DaysTold,
): Stream | undefined {
  const chats = appearancesIn(entry).filter((each) => each.in === "chat");
  if (chats.length === 0) {
    return undefined;
  }
  const conversations = new Set(chats.flatMap((chat) => chat.conversations));
  const senders = chats.map((chat) => chat.identifiers[0].value);
  const annotations = annotationsOf(books, told);
  const messages = books.conversations.observations
    .filter(
      ({ message, missingSince }) =>
        missingSince === undefined &&
        conversations.has(message.conversation) &&
        within(period, dayIn(message.at, told.zone)),
    )
    .map(
      ({ message }): StreamMessage => ({
        kind: "message",
        message,
        sender: message.fromOwner ? "owner" : senders.some((sender) => sender === message.sender) ? "entry" : "other",
        document: documentOf(books, message),
        annotations: annotations.get(message) ?? [],
      }),
    );
  const { rows } = moneyWith(books.bank, entry, period, told.zone, ownerSaid(books.people, books.bank));
  const movements = rows.map((row): StreamEvent => ({ kind: "movement", row }));
  return {
    messages: messages.length,
    movements: movements.length,
    days: byDay([...messages, ...movements], told.zone),
  };
}

function within(period: Period | undefined, day: string): boolean {
  return period === undefined || (isDay(period.from) && isDay(period.to) && period.from <= day && day <= period.to);
}

/**
 * Both sources use UTC. Compare the chat's whole seconds without their Z to the bank's timestamps with milliseconds:
 * the shorter prefix comes first, even before a movement at exactly that second. Equal keys keep their source order.
 */
function instant(event: StreamEvent): string {
  return event.kind === "message" ? event.message.at.slice(0, -1) : event.row.movement.date;
}

function byDay(events: readonly StreamEvent[], zone: string): readonly StreamDay[] {
  const days = new Map<string, StreamEvent[]>();
  for (const event of events.toSorted((left, right) => instant(left).localeCompare(instant(right)))) {
    const day = event.kind === "message" ? dayIn(event.message.at, zone) : event.row.day;
    const group = days.get(day) ?? [];
    group.push(event);
    days.set(day, group);
  }
  return [...days].map(([day, group]) => ({ day, events: group }));
}

/** Use the kept message itself as the key: a message id is unique only inside its own conversation. */
function annotationsOf(books: AskedBooks, told: DaysTold): ReadonlyMap<Message, readonly Annotation[]> {
  const annotations = new Map<Message, Annotation[]>();
  const link = linksIn(books, told);
  for (const found of currentAsks(books, told)) {
    const { of, day, ask } = found;
    const said = askMessages(books, of, day, ask.saidIn);
    // A current ask cites at least one message, checked against the very day that provided these ids.
    const first = said[0] as (typeof said)[number];
    const annotation = { kind: ask.kind, link: link(found, first.message) };
    for (const { message } of said) {
      annotations.set(message, [...(annotations.get(message) ?? []), annotation]);
    }
  }
  return annotations;
}

/**
 * Use the same questions and the same proposal keys as review. An ask may cite several receipts: show the first
 * waiting question, or the first answered item. A payment request on its own asks no question of the owner yet.
 */
function linksIn(books: AskedBooks, told: DaysTold) {
  const { appearances } = appearancesOf(books.conversations, books.bank, books.readings);
  const reimbursements = reimbursementsAsked(books, appearances, told);
  const about = reimbursementAsksIn(books, told);
  const payments = paymentsTold(books, appearances, told);
  const agreements = agreementsTold(books, appearances, told);
  const { proposals } = books;
  return ({ ask, day, of }: DayAsk, first: Message): StreamLink | undefined => {
    const matches = (each: Pick<ReimbursementAsk, "ask" | "of" | "day">) =>
      each.ask === ask && each.of.conversation === of.conversation && each.day === day.day;
    const notice = { day: day.day, message: first.message };
    switch (ask.kind) {
      case "reimbursement": {
        const asked = reimbursements.find(matches);
        if (asked !== undefined) {
          return { kind: "reimbursement", asked };
        }
        const items = about.filter(matches).flatMap((each) => each.item ?? []);
        return answered(
          items.map((item) => reimbursementProposalOf(proposals, item.id)).find((each) => each !== undefined),
        );
      }
      case "agreed-amount": {
        const ready = agreements.find(matches);
        return ready === undefined
          ? answered(settledAmountProposalOf(proposals, notice))
          : { kind: "agreed-amount", told: ready };
      }
      case "payment-notice": {
        const ready = payments.find(matches);
        if (ready !== undefined) {
          return { kind: "payment-notice", told: ready };
        }
        return answered(
          proposals.findLast((proposal) => {
            const recorded = toldAsked(proposal);
            return (
              recorded !== undefined &&
              toldProposalOf([proposal], recorded.payment, notice, ask.parts.length) !== undefined
            );
          }),
        );
      }
    }
    return undefined;
  };
}

function answered(proposal: Proposal | undefined): StreamLink | undefined {
  return proposal === undefined ? undefined : { kind: "proposal", proposal };
}

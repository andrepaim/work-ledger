import type { Appearance } from "./appearances.ts";
import type { Ask, AskKind } from "./asks.ts";
import { attachmentRecordOf, type Conversations, type Message } from "./conversation.ts";
import { type Day, type DayMessage, dayOf } from "./conversation-day.ts";
import { entryHolding } from "./entries.ts";
import { everyone, type Someone } from "./everyone.ts";
import { type DayOf, type DayRecord, dayStatusOf } from "./kept-days.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import { type Item, type Obligation, ownSide } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import type { Outcome } from "./outcome.ts";
import { type OtherSide, sideHeldBy } from "./pay.ts";
import { type Books, type Change, decide, type ProposalRefusal, suggest } from "./proposals.ts";
import { reimbursedId, reimbursementObligationId, reimbursementProposalOf } from "./reimbursements.ts";
import { type Waiting, waitingQuestions } from "./review.ts";

// Someone sending a receipt in the chat and asking to be paid back for it, as the days read say it: worked out from the
// records whenever it is asked, never kept. Nothing is recorded until the owner answers; the answer is then a proposal
// of its own (`reimbursements.ts`), which asks from then on.

/** What the asks of the days are told from: the books, the conversations kept, the documents read and the days read. */
export type AskedBooks = Books & {
  readonly conversations: Conversations;
  readonly readings: readonly ReadingRecord[];
  readonly days: readonly DayRecord[];
};

/**
 * How the days are told: in the time zone `zone`, as `Intl` names it, and by `hashOf`, the hash of the text a day sends
 * (`daySent`), which a reading of a day is kept under and which is made outside the core, since the core takes no hash.
 */
export type DaysTold = { readonly zone: string; readonly hashOf: (day: Day) => string };

/** A document read: the record of a file whose reading is kept. */
export type ReadDocument = Extract<ReadingRecord, { readonly state: "read" }>;

/**
 * A message an ask cites, as the day numbered it, with the message as kept, and the record of the document its
 * attachment's file was read as, when it was fetched and read.
 */
export type AskMessage = {
  readonly said: DayMessage;
  readonly message: Message;
  readonly document: ReadDocument | undefined;
};

/**
 * Who asked, by the messages that say the ask: the owner, when the owner sent them all; the other side, when one sender
 * of the other side, the same id or the same lack of one, sent them all, with the first of those messages; none for a
 * mix, or for more than one sender of the other side.
 */
export type Asker = { readonly side: "owner" } | { readonly side: "other"; readonly message: Message } | undefined;

/**
 * A reimbursement asked about a document, as a day read and current says it: the conversation, the day, the ask; its
 * messages, those of `saidIn` and of `about`, in the order of their numbers; the record of the document of one of the
 * messages of `about`, and that message, which brought it; who asked; and the item of the ledger whose evidence holds the document, the first in the
 * ledger's order, when there is one.
 */
export type AskAbout = {
  readonly of: DayOf;
  readonly day: string;
  readonly ask: Ask;
  readonly messages: readonly AskMessage[];
  readonly document: ReadDocument;
  readonly brought: Message;
  readonly asker: Asker;
  readonly item: Item | undefined;
};

/**
 * A reimbursement asked that is ready to be answered: the ask about a document whose item is registered; the other side
 * of the conversation, as the owner may say it without asking (`sideHeldBy`), with whether answering yes records them as
 * a person; who paid up front and who repays, the other side and the business's own side, either way; the amount, the
 * item's as registered; and the amount the ask states when it states one that is not the item's.
 */
export type ReimbursementAsk = AskAbout & {
  readonly item: Item;
  readonly side: OtherSide;
  readonly paidUpFrontBy: string;
  readonly repaidBy: string;
  readonly amount: Centavos;
  readonly said: Centavos | undefined;
};

/**
 * Every reimbursement asked about a document in the days of `books`, ready to be answered or not: for each day record
 * read whose day, as `dayOf` makes it from the conversations kept with what was read of their files in the zone `told`
 * names, is current (`dayStatusOf`, under the hash `told` gives), each ask of the kind `reimbursement` and each message
 * of its `about` whose attachment's file was fetched and read as a document (`AskAbout`). The newest day first, the days
 * of a day in the order the records are kept, then the asks in the day's order, then the messages in their order.
 */
export function reimbursementAsksIn(books: AskedBooks, told: DaysTold): readonly AskAbout[] {
  return foundIn(books, told).map(({ about }) => about);
}

/** The reimbursement asks about the document whose content is `hash`, ready or not (`reimbursementAsksIn`), in order. */
export function reimbursementAsksAbout(books: AskedBooks, told: DaysTold, hash: string): readonly AskAbout[] {
  return reimbursementAsksIn(books, told).filter(({ document }) => document.hash === hash);
}

/**
 * The reimbursements asked of `books` that are ready to be answered, given `appearances`, the list `appearancesOf`
 * gives, in the order of `reimbursementAsksIn`: each about a document whose item the ledger holds, which no obligation
 * of the purpose `reimbursement` points at yet and which no proposal of a reimbursement asked (`reimbursementProposalOf`),
 * in whatever state, asks about; asked by one side only (`Asker`): by the other side, who then paid up front and is
 * repaid by the business, or by the owner, when the day's messages have one sender of the other side, who then repays
 * the business; that other side being a person recorded, not the business's own record, or an entry of nobody's that no
 * question of who is who that waits touches, with a name, which answering yes records (`sideHeldBy`), by the id the chat
 * gives its sender. An item is in one at most, the first.
 */
export function reimbursementsAsked(
  books: AskedBooks,
  appearances: readonly Appearance[],
  told: DaysTold,
): readonly ReimbursementAsk[] {
  const entries = everyone(books.people, appearances);
  const waiting = waitingQuestions(books.proposals, books.people, appearances);
  const ready = foundIn(books, told).flatMap((found) => readyOf(books, entries, waiting, found));
  return ready.filter((each, index) => ready.findIndex(({ item }) => item.id === each.item.id) === index);
}

/** Who asks, when, under the id of their request, which names the proposal, its decision and its obligation. */
export type Reimbursing = { readonly request: string; readonly author: string; readonly at: string };

/**
 * Records the reimbursement `asked`, ready on `books` (`reimbursementsAsked`): it suggests a proposal under
 * `reimbursedId` of the request, with the changes `reimbursementChanges` gives, then confirms it, against its first
 * version, under the request's id; all, or none. Refused, changing nothing, when `suggest` or `decide` refuses, such as
 * for a request whose id is taken.
 */
export function reimburse(
  books: Books,
  asked: ReimbursementAsk,
  reimbursing: Reimbursing,
): Outcome<Books, ProposalRefusal> {
  return answered(books, asked, reimbursing, "confirm");
}

/**
 * Records that the owner said `asked` is no reimbursement: the proposal `reimburse` would make, under the same id,
 * refused as it refuses, rejected instead of confirmed, so that it records nothing but itself and is undone, and then
 * asked, like any other.
 */
export function declineReimbursement(
  books: Books,
  asked: ReimbursementAsk,
  reimbursing: Reimbursing,
): Outcome<Books, ProposalRefusal> {
  return answered(books, asked, reimbursing, "reject");
}

/**
 * The changes of the reimbursement `asked` under the request `request`, in order: the change that records the other side
 * as a person, only when answering yes registers them; and the change that records the obligation, under
 * `reimbursementObligationId` of the request, that the one who repays owes the one who paid up front the item's amount,
 * in the item's job, for the item: what `reimbursement` makes of such a request.
 */
export function reimbursementChanges(asked: ReimbursementAsk, request: string): readonly Change[] {
  const { side, item } = asked;
  const obligation: Obligation = {
    id: reimbursementObligationId(request),
    debtor: asked.repaidBy,
    creditor: asked.paidUpFrontBy,
    amount: item.amount,
    job: item.job,
    purpose: { kind: "reimbursement", item: item.id },
  };
  return [
    ...(side.registers ? [{ kind: "record-person", person: side.person } as const] : []),
    { kind: "record-obligation", obligation },
  ];
}

/** The proposal of `asked`, as `reimburse` makes it, suggested and decided at once by `action`. */
function answered(
  books: Books,
  asked: ReimbursementAsk,
  { request, author, at }: Reimbursing,
  action: "confirm" | "reject",
): Outcome<Books, ProposalRefusal> {
  const id = reimbursedId(request);
  const suggested = suggest(books, { id, changes: reimbursementChanges(asked, request) });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action })
    : suggested;
}

/** A reimbursement asked about a document, with the day that says it, as it was made. */
type Found = { readonly about: AskAbout; readonly day: Day };

/** The reimbursement asks about documents of the days of `books` (`reimbursementAsksIn`), each with its day. */
function foundIn(books: AskedBooks, told: DaysTold): readonly Found[] {
  return currentAsks(books, told, "reimbursement").flatMap(({ of, day, ask }) =>
    asksOfDay(books, of, day, ask).map((about) => ({ about, day })),
  );
}

/** An ask of a day read and current: the conversation, the day as `dayOf` made it, and the ask. */
export type DayAsk = { readonly of: DayOf; readonly day: Day; readonly ask: Ask };

/**
 * The asks of the days of `books`, optionally restricted to `kind`: for each day record read whose day, as `dayOf` makes it from the
 * conversations kept with what was read of their files in the zone `told` names, is current (`dayStatusOf`, under the
 * hash `told` gives), each of its matching asks. The newest day first, the days of a day in the order the records
 * are kept, then the asks in the day's order.
 */
export function currentAsks(books: AskedBooks, told: DaysTold, kind?: AskKind): readonly DayAsk[] {
  return books.days
    .toSorted((left, right) => right.day.localeCompare(left.day))
    .flatMap((record) => (record.state === "read" ? currentDayAsks(books, told, record, kind) : []));
}

/** The asks of the kind `kind` of the day `record` read, in the day's order, when that day is current. */
function currentDayAsks(
  books: AskedBooks,
  told: DaysTold,
  record: Extract<DayRecord, { readonly state: "read" }>,
  kind: AskKind | undefined,
): readonly DayAsk[] {
  const day = dayOf(books.conversations, books.readings, { ...record, zone: told.zone });
  if (day === undefined) {
    return [];
  }
  const status = dayStatusOf(books.days, record, day, told.hashOf(day));
  if (!status.ok || status.value.status !== "current") {
    return [];
  }
  const of = { source: record.source, conversation: record.conversation };
  return record.reading.asks.filter((ask) => kind === undefined || ask.kind === kind).map((ask) => ({ of, day, ask }));
}

/**
 * The asks about documents that `ask`, a reimbursement of the day `day` of the conversation `of`, makes: one for each
 * message of its `about` whose attachment was read as a document, in their order, each with the messages of the ask,
 * who asked, and the item of the document.
 */
function asksOfDay(books: AskedBooks, of: DayOf, day: Day, ask: Ask): readonly AskAbout[] {
  const cited = askMessages(books, of, day, [...ask.saidIn, ...ask.about]);
  const asker = askerOf(cited.filter(({ said }) => ask.saidIn.includes(said.number)));
  return cited.flatMap(({ said, message, document }) =>
    document === undefined || !ask.about.includes(said.number)
      ? []
      : [
          {
            of,
            day: day.day,
            ask,
            messages: cited,
            document,
            brought: message,
            asker,
            item: books.ledger.items.find(({ evidence }) => evidence.includes(document.hash)),
          },
        ],
  );
}

/**
 * The messages of `day` of the conversation `of` whose numbers are among `numbers`, in the day's order, each with the
 * message kept under its id and the document its attachment's file was read as, if any.
 */
export function askMessages(books: AskedBooks, of: DayOf, day: Day, numbers: readonly number[]): readonly AskMessage[] {
  return day.messages
    .filter(({ number }) => numbers.includes(number))
    .flatMap((said) =>
      keptMessages(books.conversations, of, said.id).map((message) => ({
        said,
        message,
        document: documentOf(books, message),
      })),
    );
}

/**
 * The messages kept of the conversation `of` under the id `id`: one, as the day was made of them. A message's id is its
 * source's within its conversation, and the source is the one there is.
 */
function keptMessages(conversations: Conversations, of: DayOf, id: string): readonly Message[] {
  return conversations.observations
    .map(({ message }) => message)
    .filter((message) => message.conversation === of.conversation && message.message === id);
}

/** The record of the document the attachment of `message` was read as, when its file was fetched and read. */
export function documentOf(books: AskedBooks, message: Message): ReadDocument | undefined {
  const file = attachmentRecordOf(books.conversations, message);
  const hash = file?.state === "fetched" ? file.hash : undefined;
  return books.readings.find((record): record is ReadDocument => record.hash === hash && record.state === "read");
}

/** Who asked, by `said`, the messages that say the ask (`Asker`). */
export function askerOf(said: readonly AskMessage[]): Asker {
  const other = said.find(({ message }) => !message.fromOwner);
  if (other === undefined) {
    return { side: "owner" };
  }
  return said.every(({ message }) => !message.fromOwner && message.sender === other.message.sender)
    ? { side: "other", message: other.message }
    : undefined;
}

/**
 * What `found` is as a reimbursement ready to be answered (`reimbursementsAsked`) on `books`, with `entries`, everyone,
 * and `waiting`, the questions that wait: one, or none when it is not ready.
 */
function readyOf(
  books: AskedBooks,
  entries: readonly Someone[],
  waiting: readonly Waiting[],
  { about, day }: Found,
): readonly ReimbursementAsk[] {
  const { item, asker, ask, of } = about;
  if (
    item === undefined ||
    asker === undefined ||
    books.ledger.obligations.some(({ purpose }) => purpose.kind === "reimbursement" && purpose.item === item.id) ||
    reimbursementProposalOf(books.proposals, item.id) !== undefined
  ) {
    return [];
  }
  const side = sideTold(books, { entries, waiting }, { of, day, asker });
  if (!side.ok) {
    return [];
  }
  const owner = asker.side === "owner";
  const { id } = side.value.person;
  const stated = ask.amount.state === "read" ? ask.amount.value : item.amount;
  return [
    {
      ...about,
      item,
      side: side.value,
      paidUpFrontBy: owner ? ownSide : id,
      repaidBy: owner ? id : ownSide,
      amount: item.amount,
      said: stated === item.amount ? undefined : stated,
    },
  ];
}

/** Everyone (`everyone`) and the questions that wait (`waitingQuestions`), as the other side of a chat is told from. */
export type Sides = { readonly entries: readonly Someone[]; readonly waiting: readonly Waiting[] };

/**
 * The other side of the conversation `of` on `day`, for what `asker` said, as the owner may say it without asking
 * (`sideHeldBy`), among `sides`: when the other side said it, its sender; when the owner did, the one sender of the
 * other side among the day's messages; by the id the chat gives them. Refused as no other side when the day has more
 * than one such sender, or one with no id.
 */
export function sideTold(
  books: AskedBooks,
  { entries, waiting }: Sides,
  { of, day, asker }: { readonly of: DayOf; readonly day: Day; readonly asker: Exclude<Asker, undefined> },
): ReturnType<typeof sideHeldBy> {
  const [only, ...more] = asker.side === "other" ? [asker.message.sender] : otherSenders(books, of, day);
  const entry =
    only === undefined || more.length > 0
      ? undefined
      : entryHolding(entries, { kind: "chat-sender", source: of.source, value: only });
  return sideHeldBy(entry, waiting);
}

/**
 * The senders of the other side among the messages of `day` of the conversation `of`, each once, by the id the chat
 * gives them, a message with none among them as none.
 */
function otherSenders(books: AskedBooks, of: DayOf, day: Day): readonly (string | undefined)[] {
  const senders = day.messages
    .filter(({ sender }) => sender.side === "other")
    .flatMap(({ id }) => keptMessages(books.conversations, of, id).map(({ sender }) => sender));
  return [...new Set(senders)];
}

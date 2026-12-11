import type { Attachment, Conversations, Message } from "./conversation.ts";
import { attachmentRecordOf } from "./conversation.ts";
import { dayIn, timeIn } from "./days.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import type { Centavos } from "./money.ts";
import type { DocumentKind, Field } from "./reading.ts";

// One day of one conversation, as it is sent to the model to read what it asks: the messages of the day, numbered from
// 1, and the last ones before it as context, numbered below zero so that none of them can be cited as one of the day.
// Nothing that names a person or a file beyond what the messages say is sent: no id, no phone number, no file name and no
// hash.

/** Who sent a message: the owner of the source, or the other side, by the name the source showed for them, if any. */
export type Sender = { readonly side: "owner" } | { readonly side: "other"; readonly name: string | undefined };

/** What reading a message's file as a document gave: its kind and its total, each when it was read. */
export type DocumentRead = { readonly kind: DocumentKind | undefined; readonly total: Centavos | undefined };

/** A message's attachment as it is sent: its kind, its caption unless it is the message's text, and its document read. */
export type DayAttachment = {
  readonly kind: Attachment["kind"];
  readonly caption: string | undefined;
  readonly document: DocumentRead | undefined;
};

/** One message as it is sent, with its id, which is never sent, for what the reading is later kept and shown with. */
export type DayMessage = {
  /** From 1 for the messages of the day, below zero for those of the context, the last of them -1. */
  readonly number: number;
  readonly id: string;
  readonly sender: Sender;
  /** The day and the time of day, `HH:MM`, of the message in the time zone of the day. */
  readonly day: string;
  readonly time: string;
  readonly text: string | undefined;
  /** The number of the message it quotes when that one is sent, `unsent` when it quotes another, nothing for none. */
  readonly quotes: number | "unsent" | undefined;
  readonly forwarded: boolean;
  readonly attachment: DayAttachment | undefined;
};

/** One day of a conversation to read: its messages, oldest first, and before them the context, also oldest first. */
export type Day = {
  readonly day: string;
  readonly context: readonly DayMessage[];
  readonly messages: readonly DayMessage[];
};

/** Which day to read: of the conversation `conversation`, the day `day` of the time zone `zone`, as `Intl` names it. */
export type DayRequest = { readonly conversation: string; readonly day: string; readonly zone: string };

/** What a day is made of for one message: the message as kept, with its attachment's document read, if any. */
export type SaidMessage = Pick<
  Message,
  "message" | "at" | "fromOwner" | "senderName" | "text" | "quotes" | "forwarded"
> & {
  readonly attachment:
    | (Pick<Attachment, "kind" | "caption"> & { readonly document: DocumentRead | undefined })
    | undefined;
};

/** The most messages of context sent before the day. */
export const mostContext = 5;

/**
 * The day `request` names of the conversations kept, with what `readings` read of their files, as `dayFrom` makes it
 * from the messages of that conversation not marked missing from their source, in the order they were kept. Nothing
 * when the day has no message.
 */
export function dayOf(
  conversations: Conversations,
  readings: readonly ReadingRecord[],
  request: DayRequest,
): Day | undefined {
  const messages = conversations.observations
    .filter(({ message, missingSince }) => message.conversation === request.conversation && missingSince === undefined)
    .map(({ message }) => ({
      ...message,
      attachment: message.attachment && {
        ...message.attachment,
        document: documentOf(conversations, readings, message),
      },
    }));
  return dayFrom(messages, request);
}

/**
 * The day `day` of the zone `zone` made of `messages`: those whose instant, in whole UTC seconds, falls on that day in
 * the zone, oldest first, those of the same instant in their order, numbered from 1; and before them the last messages
 * before the day, at most `mostContext`, numbered up to -1. Nothing when the day has no message.
 */
export function dayFrom(
  messages: readonly SaidMessage[],
  { day, zone }: Pick<DayRequest, "day" | "zone">,
): Day | undefined {
  const kept = messages.toSorted((left, right) => left.at.localeCompare(right.at));
  const ofDay = kept.filter((message) => dayIn(message.at, zone) === day);
  if (ofDay.length === 0) {
    return undefined;
  }
  const context = kept.filter((message) => dayIn(message.at, zone) < day).slice(-mostContext);
  const numbered = [
    ...context.map((message, index) => ({ message, number: index - context.length })),
    ...ofDay.map((message, index) => ({ message, number: index + 1 })),
  ];
  const sent = ({ message, number }: { readonly message: SaidMessage; readonly number: number }): DayMessage => ({
    number,
    id: message.message,
    sender: message.fromOwner ? { side: "owner" } : { side: "other", name: message.senderName },
    day: dayIn(message.at, zone),
    time: timeIn(message.at, zone),
    text: message.text,
    quotes:
      message.quotes === undefined
        ? undefined
        : (numbered.find((each) => each.message.message === message.quotes)?.number ?? "unsent"),
    forwarded: message.forwarded,
    attachment: message.attachment && {
      kind: message.attachment.kind,
      caption: message.attachment.caption === message.text ? undefined : message.attachment.caption,
      document: message.attachment.document,
    },
  });
  return {
    day,
    context: numbered.slice(0, context.length).map(sent),
    messages: numbered.slice(context.length).map(sent),
  };
}

/**
 * The text sent to the model for `day`, the same for the same day: the context, when there is any, then the messages of
 * the day, each a line with its number, its time, its day too for the context, who sent it, whether it was forwarded
 * and what it quotes, then its text, its attachment, its caption and its document read. A text or a caption is given
 * on lines of its own, each indented, so that nothing a message says can pass for a line of another.
 */
export function daySent(day: Day): string {
  const context =
    day.context.length === 0
      ? []
      : [
          "Messages before the day, as context only: read no ask from them.",
          ...day.context.map((message) => messageSent(message, `${message.day} ${message.time}`)),
        ];
  return [
    ...context,
    `Messages of the day ${day.day}, to read.`,
    ...day.messages.map((message) => messageSent(message, message.time)),
  ].join("\n\n");
}

/** One message as it is sent, with when it was written as `when`. */
function messageSent(message: DayMessage, when: string): string {
  const header = [
    `[${message.number}] ${when}`,
    message.sender.side === "owner" ? "from the owner" : senderSent(message.sender.name),
    ...(message.forwarded ? ["forwarded"] : []),
    ...(message.quotes === undefined ? [] : [quotesSent(message.quotes)]),
  ].join(", ");
  const { attachment } = message;
  return [
    header,
    ...wordsSent("text", message.text),
    ...(attachment === undefined
      ? []
      : [
          `  attachment: ${attachment.kind}`,
          ...wordsSent("caption", attachment.caption),
          ...(attachment.document === undefined ? [] : [documentSent(attachment.document)]),
        ]),
  ].join("\n");
}

function senderSent(name: string | undefined): string {
  return name === undefined ? "from the other side" : `from the other side, ${JSON.stringify(name)}`;
}

function quotesSent(quotes: number | "unsent"): string {
  return quotes === "unsent" ? "quoting a message not shown" : `quoting [${quotes}]`;
}

/** A text or a caption under its label, each of its lines indented, or nothing when there is none. */
function wordsSent(label: string, words: string | undefined): readonly string[] {
  return words === undefined ? [] : [`  ${label}:`, ...words.split("\n").map((line) => `    ${line}`)];
}

function documentSent(document: DocumentRead): string {
  const kind = document.kind ?? "kind not read";
  const total = document.total === undefined ? "total not read" : `total ${document.total} centavos`;
  return `  document read: ${kind}; ${total}`;
}

/** What reading the file of `message`'s attachment as a document gave, when it was fetched and read. */
function documentOf(
  conversations: Conversations,
  readings: readonly ReadingRecord[],
  message: Message,
): DocumentRead | undefined {
  const file = attachmentRecordOf(conversations, message);
  // A content has one record at most.
  const record = file?.state === "fetched" ? readings.find((each) => each.hash === file.hash) : undefined;
  return record?.state === "read"
    ? { kind: readValue(record.reading.kind), total: readValue(record.reading.total) }
    : undefined;
}

function readValue<Value>(field: Field<Value>): Value | undefined {
  return field.state === "read" ? field.value : undefined;
}

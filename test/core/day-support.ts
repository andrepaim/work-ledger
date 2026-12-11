import type { DayReading } from "../../src/core/asks.ts";
import type { Conversations, Message } from "../../src/core/conversation.ts";
import type { Day, DayMessage } from "../../src/core/conversation-day.ts";
import type { DayFailedProblem, DayRecord } from "../../src/core/kept-days.ts";
import { hashOf } from "./conversation-support.ts";
import { model } from "./reading-support.ts";

// Builders of conversations kept and of days of them, for reading what a day asks. Every conversation, id, name, text,
// amount and hash is invented.

/** An invented conversation between a business and a client. */
export const chat = "5500000000009@s.whatsapp.net";

/** A message of the invented conversation, sent by the client at `at` with `text`, unless `fields` says otherwise. */
export function chatMessage(id: string, at: string, fields: Partial<Message> = {}): Message {
  return {
    source: "wacli",
    conversation: chat,
    message: id,
    at,
    fromOwner: false,
    sender: "5500000000009@s.whatsapp.net",
    senderName: "Cliente Inventada",
    text: `Mensagem ${id}`,
    quotes: undefined,
    forwarded: false,
    edited: false,
    attachment: undefined,
    ...fields,
  };
}

/** The conversations that keep `messages`, those in `missing` marked missing, and the files of `fetched` by message. */
export function keeping(
  messages: readonly Message[],
  { missing = [], fetched = [] }: { readonly missing?: readonly string[]; readonly fetched?: readonly string[] } = {},
): Conversations {
  return {
    imports: [],
    observations: messages.map((message) => ({
      message,
      firstImport: "import-1",
      missingSince: missing.includes(message.message) ? "import-2" : undefined,
      previous: [],
    })),
    attachments: messages
      .filter(({ message }) => fetched.includes(message))
      .map(({ source, conversation, message }, index) => ({
        source,
        conversation,
        message,
        state: "fetched",
        hash: hashOf(index + 1),
        bytes: 27,
        mimeType: "image/jpeg",
        at: "2026-01-15T12:30:00.000Z",
      })),
  };
}

/** A message of a day as it is sent, number `number`, from the client with `text`, unless `fields` says otherwise. */
export function dayMessage(number: number, text: string | undefined, fields: Partial<DayMessage> = {}): DayMessage {
  return {
    number,
    id: `id-${number}`,
    sender: { side: "other", name: "Cliente Inventada" },
    day: number < 0 ? "2026-01-13" : "2026-01-14",
    time: "10:00",
    text,
    quotes: undefined,
    forwarded: false,
    attachment: undefined,
    ...fields,
  };
}

/** A day of the invented conversation with `messages` and the `context` before them. */
export function dayWith(messages: readonly DayMessage[], context: readonly DayMessage[] = []): Day {
  return { day: "2026-01-14", context, messages };
}

/** When the days of these tests are read: the evening of the invented day. */
export const dayReadAt = "2026-01-14T22:00:00.000Z";

/** The record of the invented conversation's `day` read under `hash` into `reading`, unless `fields` says otherwise. */
export function readDay(day: string, hash: string, reading: DayReading, fields: Partial<DayRecord> = {}): DayRecord {
  return {
    source: "wacli",
    conversation: chat,
    day,
    hash,
    model,
    at: dayReadAt,
    state: "read",
    reading,
    ...fields,
  } as DayRecord;
}

/**
 * The record of the invented conversation's `day` that failed under `hash` with `problem`, naming the check and the
 * field a problem of its kind names, unless `fields` says otherwise.
 */
export function failedDay(
  day: string,
  hash: string,
  problem: DayFailedProblem = "answer-empty",
  fields: Partial<DayRecord> = {},
): DayRecord {
  return {
    source: "wacli",
    conversation: chat,
    day,
    hash,
    model,
    at: dayReadAt,
    state: "failed",
    problem,
    check: problem === "ask-refused" ? "same-ask" : undefined,
    field: problem === "ask-refused" || problem === "answer-of-another-shape" ? "asks[1]" : undefined,
    ...fields,
  } as DayRecord;
}

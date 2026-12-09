import fc from "fast-check";
import type { AttachmentRecord, ConversationImportRequest, Message } from "../../src/core/conversation.ts";
import { fridayRange, kitchen } from "../connectors/wacli-support.ts";

// Builders for conversation imports and the records of attachments. Every conversation, message id, name, text and
// hash they produce is invented.

/** A direct conversation with an invented supplier, beside the kitchen group. */
export const supplier = "5500000000002@s.whatsapp.net";

export const nothingLeftOut = { reaction: 0, revoked: 0, deletedForMe: 0, sticker: 0, empty: 0 } as const;

/** When the invented attachments are fetched or tried: the Saturday after the Friday, half an hour after its import. */
export const fetchedAt = "2026-01-10T12:30:00.000Z";

/** An invented SHA-256 in hex, different for each `n`. */
export function hashOf(n: number): string {
  return n.toString(16).padStart(64, "0");
}

type Fetched = Extract<AttachmentRecord, { readonly state: "fetched" }>;
type Unavailable = Extract<AttachmentRecord, { readonly state: "unavailable" }>;

/** The record of `message`'s attachment fetched with the content `hash`, at `fetchedAt`, unless `fields` says otherwise. */
export function fetchedFile(message: Message, hash: string, fields: Partial<Omit<Fetched, "state">> = {}): Fetched {
  const { source, conversation, message: id } = message;
  return {
    source,
    conversation,
    message: id,
    state: "fetched",
    hash,
    bytes: 27,
    mimeType: "image/jpeg",
    at: fetchedAt,
    ...fields,
  };
}

/** The record of `message`'s attachment the source no longer serves, with `status`, at `fetchedAt` unless `at` is given. */
export function unavailableFile(message: Message, status = 403, at = fetchedAt): Unavailable {
  const { source, conversation, message: id } = message;
  return { source, conversation, message: id, state: "unavailable", status, at };
}

/**
 * A request to import `messages` as read from wacli for the kitchen group over the invented Friday, asked on the
 * Saturday after a synchronisation, unless `fields` says otherwise.
 */
export function chatReading(
  id: string,
  messages: readonly Message[],
  fields: Partial<ConversationImportRequest> = {},
): ConversationImportRequest {
  return {
    id,
    source: "wacli",
    ...fridayRange,
    at: "2026-01-10T12:00:00.000Z",
    syncedAt: "2026-01-10T11:58:41Z",
    rows: messages.length,
    leftOut: nothingLeftOut,
    messages,
    ...fields,
  };
}

/** Whether a message is of the conversation a request reads, and within its range. */
export function asksFor(request: Pick<ConversationImportRequest, "conversation" | "from" | "to">, message: Message) {
  return message.conversation === request.conversation && request.from <= message.at && message.at < request.to;
}

/** The instant `hour` hours after ten in the morning, UTC, of the invented Friday, for the first eleven. */
const hourOf = (hour: number) => `2026-01-09T${String(10 + hour).padStart(2, "0")}:00:00Z`;

/** Records built as the connector builds them, as objects with the usual prototype, so they compare strictly. */
const ordinary = { noNullPrototype: true } as const;

/** The key of a message in a request: its conversation and id. */
const keyOf = (message: Message) => `${message.conversation} ${message.message}`;

/**
 * A message among six ids in two conversations over ten hours, each with few possible contents, and with a sender's
 * display name and an attachment's presence on the machine that change often.
 */
const someMessage: fc.Arbitrary<Message> = fc.record(
  {
    source: fc.constant("wacli" as const),
    conversation: fc.constantFrom(kitchen, supplier),
    message: fc.nat(5).map((n) => `3EB0000000000000010${n}`),
    at: fc.nat(10).map(hourOf),
    fromOwner: fc.boolean(),
    sender: fc.option(fc.constant("5500000000001@s.whatsapp.net"), { nil: undefined }),
    senderName: fc.option(fc.constantFrom("Empreiteiro Inventado", "Empreiteiro"), { nil: undefined }),
    text: fc.option(fc.constantFrom("Nota da brita", "Nota da areia"), { nil: undefined }),
    quotes: fc.option(fc.constant("3EB00000000000000100"), { nil: undefined }),
    forwarded: fc.boolean(),
    edited: fc.boolean(),
    attachment: fc.option(
      fc.record(
        {
          kind: fc.constantFrom(
            "image" as const,
            "document" as const,
            "audio" as const,
            "video" as const,
            "other" as const,
          ),
          mimeType: fc.constantFrom("image/jpeg", undefined),
          fileName: fc.constantFrom("nota.pdf", undefined),
          caption: fc.constantFrom("Nota da brita", undefined),
          onMachine: fc.boolean(),
        },
        ordinary,
      ),
      { nil: undefined },
    ),
  },
  ordinary,
);

/**
 * A request to import a consistent reading: one of the two conversations, a range of whole hours within the ten, and
 * messages of that conversation in that range with each id once. Ranges of different readings overlap often.
 */
export const someChatReading: fc.Arbitrary<ConversationImportRequest> = fc
  .record({
    conversation: fc.constantFrom(kitchen, supplier),
    first: fc.nat(9),
    last: fc.nat(9),
    messages: fc.array(someMessage, { maxLength: 8 }),
    syncedAt: fc.option(fc.constant("2026-01-15T09:00:00Z"), { nil: undefined }),
  })
  .map(({ conversation, first, last, messages, syncedAt }) => {
    const range = { conversation, from: hourOf(Math.min(first, last)), to: hourOf(Math.max(first, last) + 1) };
    const read = messages
      .filter((message) => asksFor(range, message))
      .filter((message, index, all) => all.findIndex((other) => keyOf(other) === keyOf(message)) === index);
    return chatReading("pending", read, { ...range, syncedAt, at: "2026-01-15T12:00:00.000Z" });
  });

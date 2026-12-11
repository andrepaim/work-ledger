import type { Conversations, Message } from "../../src/core/conversation.ts";
import type { Day, DayMessage } from "../../src/core/conversation-day.ts";
import { hashOf } from "./conversation-support.ts";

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

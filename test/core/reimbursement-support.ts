import { appearancesOf } from "../../src/core/appearances.ts";
import type { Ask } from "../../src/core/asks.ts";
import { emptyConversations, type Message, recordConversationImport } from "../../src/core/conversation.ts";
import { type Day, dayOf } from "../../src/core/conversation-day.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import type { DayRecord } from "../../src/core/kept-days.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import type { Item } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Identifier, Person } from "../../src/core/people.ts";
import { checkedReading } from "../../src/core/reading.ts";
import type { AskedBooks, DaysTold } from "../../src/core/reimbursement-asks.ts";
import { dayHash } from "../../src/store/day-hash.ts";
import { emptyRecords } from "../../src/store/rows.ts";
import { chatReading, fetchedFile, hashOf } from "./conversation-support.ts";
import { readDay } from "./day-support.ts";
import { readFile, receipt } from "./reading-support.ts";
import { accepted, bought, ledgerOf } from "./support.ts";

// A contractor who sends receipts in a direct conversation with the business and asks to be paid back for them, on
// invented days of October 2026. Every name, number, id, text, amount and hash here is invented.

/** The conversation, the contractor's id in it, a helper who writes in it too, and the owner's own id. */
export const conversation = "5500000000071@s.whatsapp.net";
export const contractorId = "5500000000071@s.whatsapp.net";
export const helperId = "5500000000072@s.whatsapp.net";
export const ownerId = "5500000000070@s.whatsapp.net";

/** The contractor's identifier as a chat sender. */
export const contractorChat: Identifier = { kind: "chat-sender", source: "wacli", value: contractorId };

/** The contractor, recorded as a person under their id in the chat. */
export const contractor: Person = { id: "person:contractor", name: "Joana Empreiteira", identifiers: [contractorChat] };

/** How the days are told in these tests: in São Paulo, by the hash a run of reading keeps them under. */
export const told: DaysTold = { zone: jobTimeZone, hashOf: dayHash };

/** The contents of the receipts: the gravel's, the sand's and the cement's. */
export const files = { gravel: hashOf(0xc1), sand: hashOf(0xc2), cement: hashOf(0xc3) } as const;

/**
 * A message of the conversation, `id`, at `at`, from the contractor, with `text`, unless `fields` says otherwise; with
 * a photo of a receipt when `caption` is given.
 */
export function said(id: string, at: string, text: string | undefined, fields: Partial<Message> = {}): Message {
  return {
    source: "wacli",
    conversation,
    message: id,
    at,
    fromOwner: false,
    sender: contractorId,
    senderName: "Joana",
    text,
    quotes: undefined,
    forwarded: false,
    edited: false,
    attachment: undefined,
    ...fields,
  };
}

/** A photo of a receipt from the contractor, `id`, at `at`, with `caption`, unless `fields` says otherwise. */
export function photo(id: string, at: string, caption: string, fields: Partial<Message> = {}): Message {
  return said(id, at, caption, {
    attachment: { kind: "image", mimeType: "image/jpeg", fileName: undefined, caption, onMachine: true },
    ...fields,
  });
}

/**
 * The messages of the 19th of October, in São Paulo: the contractor's photo of the gravel's receipt, the words that
 * ask for it to be paid back, the owner's answer, and on the 20th the sand's receipt and its ask.
 */
export const messages = () => ({
  gravel: photo("m-1", "2026-10-19T13:00:00Z", "Nota da brita"),
  ask: said("m-2", "2026-10-19T13:01:00Z", "Me reembolsa os 180,00 da brita por favor"),
  answer: said("m-3", "2026-10-19T13:30:00Z", "Ok", { fromOwner: true, sender: ownerId, senderName: undefined }),
  sand: photo("m-4", "2026-10-20T12:00:00Z", "Nota da areia"),
  sandAsk: said("m-5", "2026-10-20T12:01:00Z", "Paguei a areia, me devolve"),
});

/** The reimbursement asked about the gravel's receipt on the 19th: said in its first two messages, about the first. */
export function gravelAsk(fields: Partial<Ask> = {}): Ask {
  return {
    kind: "reimbursement",
    saidIn: [1, 2],
    about: [1],
    amount: { state: "read", value: centavos(180_00), message: 2, excerpt: "180,00" },
    what: { state: "read", message: 2, excerpt: "da brita" },
    parts: [],
    ...fields,
  };
}

/** The reimbursement asked about the sand's receipt on the 20th, with no amount said. */
export function sandAsk(fields: Partial<Ask> = {}): Ask {
  return {
    kind: "reimbursement",
    saidIn: [1, 2],
    about: [1],
    amount: { state: "absent" },
    what: { state: "absent" },
    parts: [],
    ...fields,
  };
}

/** A receipt read, of `total` centavos. */
export function receiptOf(hash: string, total: number): ReadingRecord {
  return readFile(
    hash,
    accepted(checkedReading({ ...receipt, total: { state: "read", value: total, excerpt: "TOTAL" } })),
  );
}

/** The gravel's item, registered from its receipt for the kitchen, unless `fields` says otherwise. */
export function gravelItem(fields: Partial<Item> = {}): Item {
  return bought(`item:${files.gravel}`, 176.79, {
    job: "cozinha",
    description: "Brita 2 m³",
    day: "2026-10-18",
    evidence: [files.gravel],
    ...fields,
  });
}

/** The sand's item, registered from its receipt for the kitchen. */
export function sandItem(fields: Partial<Item> = {}): Item {
  return bought(`item:${files.sand}`, 95, {
    job: "cozinha",
    description: "Areia média",
    day: "2026-10-19",
    evidence: [files.sand],
    ...fields,
  });
}

/** The cement's item, registered from its receipt for the kitchen. */
export function cementItem(fields: Partial<Item> = {}): Item {
  return bought(`item:${files.cement}`, 64.5, {
    job: "cozinha",
    description: "Cimento CP II",
    day: "2026-10-20",
    evidence: [files.cement],
    ...fields,
  });
}

/** The day `day` of the conversation as `books` keep it, in São Paulo. */
export function dayIn(books: AskedBooks, day: string): Day {
  const made = dayOf(books.conversations, books.readings, { conversation, day, zone: jobTimeZone });
  if (made === undefined) {
    throw new Error(`no message on ${day}`);
  }
  return made;
}

/** The record of `day` of `books` read, current, into `asks`. */
export function readOn(books: AskedBooks, day: string, asks: readonly Ask[]): DayRecord {
  return readDay(day, dayHash(dayIn(books, day)), { asks }, { conversation });
}

/** The file each photo of `messages` brings, by the message's id. */
const filesOf: Readonly<Record<string, string>> = { "m-1": files.gravel, "m-4": files.sand, "m-6": files.cement };

/**
 * The books of the conversation: `kept` messages, by default those of `messages`, the photos' files fetched and read as
 * receipts, the gravel's of R$ 176,79 and the sand's of R$ 95,00; the items `items`, by default the gravel's and the
 * sand's; the contractor recorded, unless `people` says otherwise; then `fields`; and each day read into its asks, the
 * 19th into the gravel's and the 20th into the sand's, current, unless `asks` says what each day asks.
 */
export function booksOf(
  options: {
    readonly kept?: readonly Message[];
    readonly items?: readonly Item[];
    readonly people?: readonly Person[];
    readonly asks?: Readonly<Record<string, readonly Ask[]>>;
    readonly fields?: Partial<AskedBooks>;
  } = {},
): AskedBooks {
  const { kept = Object.values(messages()), items = [gravelItem(), sandItem()], people = [contractor] } = options;
  const { asks = { "2026-10-19": [gravelAsk()], "2026-10-20": [sandAsk()] }, fields = {} } = options;
  const attachments = kept.flatMap((message) => {
    const file = filesOf[message.message];
    return file === undefined ? [] : [fetchedFile(message, file)];
  });
  const imported = accepted(
    recordConversationImport(
      emptyConversations,
      chatReading("import-1", kept, { conversation, from: "2026-10-01T03:00:00Z", to: "2026-11-01T03:00:00Z" }),
    ),
  );
  const receipts = [receiptOf(files.gravel, 176_79), receiptOf(files.sand, 95_00), receiptOf(files.cement, 64_50)];
  const base: AskedBooks = {
    ...emptyRecords,
    conversations: { ...imported, attachments },
    readings: receipts.filter(({ hash }) => attachments.some((file) => file.hash === hash)),
    ledger: ledgerOf([], [], [], items),
    people,
    ...fields,
  };
  return { ...base, days: Object.entries(asks).map(([day, each]) => readOn(base, day, each)) };
}

/** The appearances of `books`, as the pages work them out. */
export function appearancesIn(books: AskedBooks) {
  return appearancesOf(books.conversations, books.bank, books.readings).appearances;
}

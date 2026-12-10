import { createHash } from "node:crypto";
import type { AttachmentRecord, Message, MessageObservation } from "../../src/core/conversation.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import type { Item } from "../../src/core/ledger.ts";
import type { Proposal, ProposalState } from "../../src/core/proposals.ts";
import { checkedReading, type Draft, type Reading } from "../../src/core/reading.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import type { FileReader } from "../../src/web/respond.ts";
import { fridayMessages } from "../connectors/wacli-support.ts";
import { fetchedFile, hashOf } from "../core/conversation-support.ts";
import { receipt } from "../core/reading-support.ts";
import { accepted, bought } from "../core/support.ts";

// What the pages of the documents read are built from: the invented Friday's messages, the files they brought, what
// reading them gave and the items proposed from them. Every name, text, amount, hash and byte here is invented.

/** The Friday's messages that carry a file: the gravel's photo, the sand's, the voice message, the quote and the proof. */
export const [gravel, sand, , , voice, quote, proof] = fridayMessages as readonly [
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  ...Message[],
];

/** The gravel's photo forwarded to the group again, that evening. */
export const forwarded: Message = { ...gravel, message: "3EB0000000000000000C", at: "2026-01-09T21:10:00Z" };

/** A photo posted late on the Friday in São Paulo, already the Saturday in UTC. */
export const late: Message = {
  ...proof,
  message: "3EB0000000000000000D",
  at: "2026-01-10T02:59:59Z",
  text: undefined,
  attachment: { kind: "image", mimeType: "image/jpeg", fileName: undefined, caption: undefined, onMachine: true },
};

/** The content of each of those files. */
export const contents = {
  gravel: hashOf(0xa1),
  sand: hashOf(0xa2),
  quote: hashOf(0xa3),
  voice: hashOf(0xa4),
  proof: hashOf(0xa5),
  late: hashOf(0xa6),
} as const;

/** A message as the records keep it, marked missing since `missingSince` when it is given. */
export function kept(message: Message, missingSince?: string): MessageObservation {
  return { message, firstImport: "invented-import", missingSince, previous: [] };
}

/** The reading of the invented receipt, with `changes`, checked as the core checks a draft. */
export function readingOf(changes: Partial<Draft> = {}): Reading {
  return accepted(checkedReading({ ...receipt, ...changes }));
}

/** The item proposed from the invented receipt, the content `hash`, for the kitchen. */
export function proposedItem(hash: string, fields: Partial<Item> = {}): Item {
  return bought(`item:${hash}`, 480, {
    job: "cozinha",
    description: "Brita 2 m³",
    day: "2026-01-14",
    supplierName: "Depósito Exemplo Ltda",
    supplierTaxNumber: "00000000000000",
    evidence: [hash],
    ...fields,
  });
}

/** The proposal of `item`, in `state`, under the identifier the proposals of items take. */
export function itemProposal(item: Item, state: ProposalState = "suggested"): Proposal {
  return {
    id: `item-proposal:${item.evidence[0]}`,
    state,
    version: 1,
    changes: [{ kind: "record-item", item }],
    decisions: [],
  };
}

/** Records holding only `parts`: what the conversations brought, what reading their files gave, and the proposals. */
export function recordsOf(parts: {
  readonly observations?: readonly MessageObservation[];
  readonly attachments?: readonly AttachmentRecord[];
  readonly readings?: readonly ReadingRecord[];
  readonly proposals?: readonly Proposal[];
}): Records {
  const { observations = [], attachments = [], readings = [], proposals = [] } = parts;
  return { ...emptyRecords, conversations: { imports: [], observations, attachments }, readings, proposals };
}

/**
 * The invented Friday's files: kept in an order other than their messages', the gravel's photo sent twice, a voice
 * message never read, and one photo of each other outcome. The gravel's receipt is read and proposed, the sand's
 * failed, the quote is read as one, the proof can never be sent, and the late photo is read as a proof of payment.
 */
export function friday(): Records {
  return recordsOf({
    observations: [late, proof, forwarded, quote, gravel, sand, voice].map((message) => kept(message)),
    attachments: [
      fetchedFile(gravel, contents.gravel),
      fetchedFile(forwarded, contents.gravel),
      fetchedFile(sand, contents.sand),
      fetchedFile(voice, contents.voice, { mimeType: "audio/ogg; codecs=opus" }),
      fetchedFile(quote, contents.quote, { mimeType: "application/pdf" }),
      fetchedFile(proof, contents.proof),
      fetchedFile(late, contents.late),
    ],
    readings: [
      { hash: contents.late, state: "read", reading: readingOf({ kind: readKind("payment-proof") }), model, at },
      { hash: contents.proof, state: "unsupported", problem: "unsupported-document", at },
      { hash: contents.quote, state: "read", reading: readingOf({ kind: readKind("quote") }), model, at },
      { hash: contents.sand, state: "failed", problem: "answer-not-json", field: undefined, model, at },
      { hash: contents.gravel, state: "read", reading: readingOf(), model, at },
    ],
    proposals: [itemProposal(proposedItem(contents.gravel))],
  });
}

/** The model that read the invented files, and when: the Saturday, at 10:30 in São Paulo. */
export const model = "invented-model-a";
export const at = "2026-01-10T13:30:00.000Z";

/** A kind read, with the words that say it. */
export function readKind(value: "receipt" | "quote" | "payment-proof" | "other") {
  return { state: "read", value, excerpt: `INVENTADO ${value}` } as const;
}

/** Bytes that start as a PNG, a JPEG, a PDF and a GIF do, and a few invented ones after. */
export const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
export const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
export const pdf = new TextEncoder().encode("%PDF-1.7\n%invented\n");
export const gif = new TextEncoder().encode("GIF89a invented");

/**
 * A way to read kept files that holds `files` by their hash, as the program's does: their bytes, or a refusal for any
 * hash it does not hold. `asked` lists every hash it was asked for.
 */
export function holding(files: Readonly<Record<string, Uint8Array>>): FileReader & { readonly asked: string[] } {
  const asked: string[] = [];
  const read = async (hash: string) => {
    asked.push(hash);
    const bytes = files[hash];
    return bytes === undefined
      ? ({ ok: false, refusal: { problem: "file-missing" } } as const)
      : ({ ok: true, value: bytes } as const);
  };
  return Object.assign(read, { asked });
}

/** An amount as the pages write it, `written` being its number as `formatReais` writes it, `-` included. */
export function amountOf(written: string): string {
  const [sign, number] = written.split("R$ ");
  return `<span class="amt">${sign}<span class="cur">R$ </span>${number}</span>`;
}

/** The badge of what is suggested and waits for a decision, as the pages draw it. */
export const suggested =
  '<span class="badge ask"><svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><circle cx="6" cy="6" ' +
  'r="4.2"/></svg>Sugerido</span>';

/** `page` without the icons drawn beside words, which the tests of the shell look at on their own. */
export function withoutIcons(page: string): string {
  return page.replace(/<svg class="ic"[\s\S]*?<\/svg>/g, "");
}

/** What `page` holds inside its `main` element, without icons. */
export function mainOf(page: string): string {
  return withoutIcons(page.slice(page.indexOf('<main id="conteudo">'), page.indexOf("</main>") + "</main>".length));
}

/**
 * The time a test that walks many pages may take: well over what it needs alone, since under the whole suite on a
 * loaded machine such a walk has come near the default 5 seconds.
 */
export const walkTimeout = 30_000;

/** What the forms of the pages carry in these tests: an invented secret of the run, and an invented id of the decision. */
export const keys = { secret: "invented-secret-of-this-run", decisionId: "invented-decision-1" } as const;

/**
 * The code that stands for `text` in an address, worked out here as the application must work it out: the first 32
 * hexadecimal characters of the SHA-256 of its UTF-8 bytes.
 */
export function codeOf(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 32);
}

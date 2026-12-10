import type { Conversations, Scope } from "./conversation.ts";
import { fetchedFiles, type ReadingRecord } from "./kept-readings.ts";
import type { Item } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import { type Books, suggest } from "./proposals.ts";
import { type DocumentKind, type Field, longestDescription, type Reading } from "./reading.ts";

/**
 * Why a reading is not proposed as an item: a quote, which must never count as spending; a proof of payment, which is
 * evidence of a payment and not of a purchase; another document; a document whose kind was absent or unreadable; or a
 * receipt whose total was not read. Each is left for a person to look at.
 */
export type NotProposed = Exclude<DocumentKind, "receipt"> | "kind-not-read" | "no-total";

/**
 * What proposing items for a range came to, in counts only: how many readings the range holds; how many were proposed
 * now; how many had been proposed already, in whatever state their proposal is; and how many were not proposed, by why.
 */
export type ItemProposalReport = {
  readonly readings: number;
  readonly proposed: number;
  readonly alreadyProposed: number;
  readonly notProposed: Readonly<Partial<Record<NotProposed, number>>>;
};

/** The conversation's range whose readings to propose as items, and the job the items are for. */
export type ItemProposalScope = Scope & { readonly job: string };

/** What a receipt read with its total gives an item: the total, and the words that say what the document is. */
type Receipt = { readonly total: Centavos; readonly says: string };

/**
 * Suggests an item of the job asked for from each receipt read with its total among the fetched files of the range,
 * oldest first: one proposal for each, holding that single change, under an identifier derived from the content read,
 * so a content already proposed, in whatever state its proposal is and for whichever job, is not proposed again and its
 * proposal is left as it is. The item is the reading's alone: its total, its date when read, the receiver's name and
 * tax number when read, the descriptions of its lines or, with no line, the words that say what the document is, and the
 * content read as its evidence. The ledger, the bank and the people stay as they are.
 */
export function proposeItems(
  books: Books,
  conversations: Conversations,
  readings: readonly ReadingRecord[],
  request: ItemProposalScope,
): { readonly books: Books; readonly report: ItemProposalReport } {
  const { job, ...scope } = request;
  const read = fetchedFiles(conversations, scope).flatMap(({ hash }) => {
    const record = readings.find((each) => each.hash === hash);
    return record?.state === "read" ? [{ hash, reading: record.reading }] : [];
  });
  const start = { books, report: { readings: read.length, proposed: 0, alreadyProposed: 0, notProposed: {} } };
  return read.reduce(({ books: current, report }, { hash, reading }) => {
    const receipt = receiptOf(reading);
    if (!receipt.ok) {
      return { books: current, report: { ...report, notProposed: plusOne(report.notProposed, receipt.refusal) } };
    }
    const item = itemOf(hash, reading, receipt.value, job);
    const outcome = suggest(current, { id: itemProposalId(hash), changes: [{ kind: "record-item", item }] });
    return outcome.ok
      ? { books: outcome.value, report: { ...report, proposed: report.proposed + 1 } }
      : { books: current, report: { ...report, alreadyProposed: report.alreadyProposed + 1 } };
  }, start);
}

/**
 * The identifier of the proposal of an item from the content whose SHA-256 is `hash`: `item-proposal:` and the hash, so
 * a content has one such proposal whatever the run, the conversation or the job.
 */
export function itemProposalId(hash: string): string {
  return `item-proposal:${hash}`;
}

/** The total and what the document says it is, when the reading is of a receipt with its total read, or why not. */
function receiptOf({ kind, total }: Reading): Outcome<Receipt, NotProposed> {
  if (kind.state !== "read") {
    return refused("kind-not-read");
  }
  if (kind.value !== "receipt") {
    return refused(kind.value);
  }
  return total.state === "read" ? accepted({ total: total.value, says: kind.excerpt }) : refused("no-total");
}

/** The item the receipt read from the content `hash` gives, for `job`, under an identifier derived from the content. */
function itemOf(hash: string, reading: Reading, { total, says }: Receipt, job: string): Item {
  const lines = reading.items.map((line) => line.description);
  return {
    id: `item:${hash}`,
    job,
    amount: total,
    description: bounded(lines.length === 0 ? says : lines.join(", ")),
    day: readValue(reading.date),
    supplierName: readValue(reading.receiver.name),
    supplierTaxNumber: readValue(reading.receiver.taxNumber),
    evidence: [hash],
  };
}

/**
 * The text whole when it fits an item's description, or else its first 199 UTF-16 code units and an ellipsis, one unit
 * fewer when the cut would split a surrogate pair. The ellipsis says it was cut, and keeps it from being blank.
 */
function bounded(text: string): string {
  if (text.length <= longestDescription) {
    return text;
  }
  return `${text.slice(0, longestDescription - 1).replace(/[\uD800-\uDBFF]$/, "")}…`;
}

function readValue<Value>(field: Field<Value>): Value | undefined {
  return field.state === "read" ? field.value : undefined;
}

function plusOne<Key extends PropertyKey>(
  counts: Readonly<Partial<Record<Key, number>>>,
  key: Key,
): Readonly<Partial<Record<Key, number>>> {
  return { ...counts, [key]: (counts[key] ?? 0) + 1 };
}

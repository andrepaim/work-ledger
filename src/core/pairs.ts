import type { Appearance } from "./appearances.ts";
import { paymentProposalOf } from "./document-payments.ts";
import { ownerSaid } from "./entries.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import { type Candidate, type NearMovements, nearDocuments, nearMovements } from "./near-movements.ts";
import { type OtherSide, payees } from "./pay.ts";
import type { Books } from "./proposals.ts";

// The payments that can be told at a glance: a document read with one movement of the bank that may be its payment, a
// movement that may be no other document's, worked out from the books whenever it is asked, never kept. Nothing is
// proposed until the owner answers; the answer is then a proposal of its own (`pay.ts`), which asks from then on.

/** A document read: the record of a file whose reading is kept. */
export type ReadRecord = Extract<ReadingRecord, { readonly state: "read" }>;

/**
 * A pair: the record of the document; the movements near it (`nearMovements`), what it was looked for by included; its
 * one candidate, the row, the days between and whether the name is the same; and the other side of its payment as
 * `payees` tells it, with whether answering yes registers them as a person.
 */
export type Pair = {
  readonly record: ReadRecord;
  readonly near: NearMovements;
  readonly candidate: Candidate;
  readonly side: OtherSide;
};

/**
 * The pairs of `books`, among the documents `readings`, in the order the pages list them, given `appearances`, the list
 * `appearancesOf` gives, the days told in `zone` and the movements near a document with what the owner said of the
 * books' bank (`ownerSaid`). A document and a movement are a pair when the movement is the
 * document's only candidate (`nearMovements`) and the document the only one the movement is near (`nearDocuments`),
 * so that a document a payment names is in none, nor is a movement that is a payment's current evidence; when `payees`
 * accepts the movement for the document, so that one between the owner's own accounts is in none, nor one whose other
 * side cannot be told without asking; and when no proposal kept, in whatever state, is of a payment of that document
 * by that movement (`paymentProposalOf`): once answered, it is that proposal's to ask.
 *
 * Those whose name is the same come first, then the latest day the document is looked for by, then as `readings` are.
 */
export function pairs(
  books: Books,
  appearances: readonly Appearance[],
  readings: readonly ReadingRecord[],
  zone: string,
): readonly Pair[] {
  const said = ownerSaid(books.people, books.bank);
  const documentsNear = nearDocuments(books.bank, books.ledger, readings, zone, said);
  const sideOf = payees(books, appearances);
  const found = readings.flatMap((record) => {
    const near = nearMovements(books.bank, books.ledger, record, zone, said);
    if (near === undefined || record.state !== "read") {
      return [];
    }
    const [candidate, ...others] = near.candidates;
    if (candidate === undefined || others.length > 0) {
      return [];
    }
    const { movement } = candidate.row;
    const [only, ...more] = documentsNear(movement);
    if (
      only?.record.hash !== record.hash ||
      more.length > 0 ||
      paymentProposalOf(books.proposals, record.hash, movement) !== undefined
    ) {
      return [];
    }
    const side = sideOf(record.reading, movement);
    return side.ok ? [{ record, near, candidate, side: side.value }] : [];
  });
  return found.toSorted(
    (left, right) =>
      Number(right.candidate.sameName) - Number(left.candidate.sameName) ||
      right.near.date.localeCompare(left.near.date),
  );
}

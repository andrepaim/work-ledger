import { type Appearance, partyIdentifier, underName } from "./appearances.ts";
import type { Movement } from "./bank.ts";
import {
  bankEvidenceId,
  bankPaymentId,
  documentPayment,
  otherSideOf,
  paymentAsked,
  paymentProposalId,
} from "./document-payments.ts";
import { appearancesIn, isOwnEntry, ownerSaid, touching } from "./entries.ts";
import { everyone, type Someone } from "./everyone.ts";
import { currentLinkTo, type Key } from "./evidence.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import { ownSide, type Payment } from "./ledger.ts";
import { ownOf } from "./money-moved.ts";
import { nearMovements } from "./near-movements.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import { type Person, sameIdentifier } from "./people.ts";
import { type Books, type Change, decide, type Proposal, type ProposalRefusal, suggest } from "./proposals.ts";
import type { Reading } from "./reading.ts";
import { personFor } from "./register.ts";
import { type Waiting, waitingQuestions } from "./review.ts";

// The owner saying, from a document's page, which of the bank's movements near it paid it: a proposal the owner makes
// and confirms at once, which records the payment, proved by the document and confirmed by that movement, and, when the
// other side is nobody's yet, records them as a person first; kept with its decision like any other, and undone the
// same way.

/** The other side of a payment, as the owner may say it: a person recorded, or one to record in the same proposal. */
export type OtherSide = { readonly person: Person; readonly registers: boolean };

/**
 * Why the other side of a payment cannot be told: neither the document nor the bank names it in a way that has an
 * identifier, or no entry of everyone holds it; its appearance is of more than one person; a question of who is who that
 * waits touches it, to be answered in A conferir first, naming the first; or it is nobody's and has no name to record.
 */
export type SideRefusal =
  | { readonly reason: "no-other-side" }
  | { readonly reason: "ambiguous"; readonly entry: Someone }
  | { readonly reason: "asked-in-review"; readonly entry: Someone; readonly proposal: string }
  | { readonly reason: "nameless"; readonly entry: Someone };

/**
 * Why a movement cannot pay a document: it moved between the owner's own accounts (`ownOf`, with what the owner said,
 * `ownerSaid`), or the other side the document names is the business's own record (`isOwnEntry`), so it pays nobody
 * else; it is the current evidence of a payment already; or the other side is not told.
 */
export type MovementRefusal =
  | { readonly reason: "own-accounts" }
  | { readonly reason: "movement-paid"; readonly payment: string }
  | SideRefusal;

/**
 * Why a payment of a document was refused: the movement is not among the document's candidates (`nearMovements`),
 * looked for by what was registered from it when the ledger holds an item of it (`lookedFor`); a payment the ledger
 * holds names the document already; the movement cannot pay it (`MovementRefusal`); or the proposal could not be made
 * or confirmed, as `suggest` and `decide` say.
 */
export type PayRefusal =
  | { readonly reason: "not-a-candidate" }
  | { readonly reason: "document-paid"; readonly payment: string }
  | MovementRefusal
  | ProposalRefusal;

/**
 * A payment of a document: the record of its reading, the movement the owner says paid it, by its source and
 * transaction, and who says it, when, under the id of their request, which names the proposal and its decision; the
 * movement's day is told in `zone`.
 */
export type Paying = {
  readonly record: ReadingRecord;
  readonly movement: Key;
  readonly request: string;
  readonly author: string;
  readonly at: string;
  readonly zone: string;
};

/**
 * The other side of a payment of a document by a movement, on `books` and `appearances`, the list `appearancesOf` gives:
 * for the document read as `reading` and `movement`, the receiver when the movement went out, the payer when it came in.
 * It is found by the document's party on that side, by the identifier it appears under in the documents
 * (`partyIdentifier`), or, when the document names none there, by the movement's counterparty, under the key of its name
 * at the bank; the entry of everyone holding the appearance so listed decides: a person recorded is that person, but
 * the business's own record, refused as a movement between the owner's own accounts is, since the business does not pay
 * itself; an entry of nobody's that no question of who is who that waits touches is recorded as `registerPerson` would
 * record it, under its name (`sideHeldBy`). Refused, before any of this, when the movement moved between the owner's own accounts
 * (`ownOf`, with what the owner said of the books' bank, `ownerSaid`), its counterparty the business's own record among
 * them, then when it is the current evidence of a payment (`currentLinkTo`); and when the other side cannot be told.
 * So only a document that names the business as the other side reaches its own record there. Everyone, what the owner
 * said and the questions that wait are worked out once, for every movement a page asks about.
 */
export function payees(
  books: Books,
  appearances: readonly Appearance[],
): (reading: Reading, movement: Movement) => Outcome<OtherSide, MovementRefusal> {
  const entries = everyone(books.people, appearances);
  const said = ownerSaid(books.people, books.bank);
  const waiting = waitingQuestions(books.proposals, books.people, appearances);
  return (reading, movement) => {
    if (ownOf(movement, said) !== undefined) {
      return refused({ reason: "own-accounts" });
    }
    const linked = currentLinkTo(books.ledger, movement);
    if (linked !== undefined) {
      return refused({ reason: "movement-paid", payment: linked.payment });
    }
    return sideHeldBy(holderOf(entries, reading, movement), waiting);
  };
}

/**
 * The other side `entry`, an entry of everyone or none, is, as the owner may say it without asking, `waiting` being the
 * questions that wait (`waitingQuestions`): a person recorded is that person, but the business's own record is refused
 * as `own-accounts`, since the business does not pay itself; an entry of nobody's that no question of who is who that
 * waits touches (`touching`) is recorded as `registerPerson` would record it, under its name; refused when there is no
 * entry, when it is ambiguous, when a question that waits touches it, naming the first, and when it has no name.
 */
export function sideHeldBy(
  entry: Someone | undefined,
  waiting: readonly Waiting[],
): Outcome<OtherSide, Exclude<MovementRefusal, { readonly reason: "movement-paid" }>> {
  switch (entry?.as) {
    case undefined:
      return refused({ reason: "no-other-side" });
    case "person":
      return isOwnEntry(entry)
        ? refused({ reason: "own-accounts" })
        : accepted({ person: entry.person, registers: false });
    case "ambiguous":
      return refused({ reason: "ambiguous", entry });
    case "unknown": {
      const [asked] = touching(waiting, entry);
      if (asked !== undefined) {
        return refused({ reason: "asked-in-review", entry, proposal: asked.proposal.id });
      }
      return entry.name === undefined
        ? refused({ reason: "nameless", entry })
        : accepted({ person: personFor(entry, entry.name), registers: true });
    }
  }
}

/**
 * The entry among `entries` that holds the other side of a payment of the document read as `reading` by `movement`, as
 * `payees` finds it: the one with an appearance listed under that identifier, wherever it is, since the documents and
 * the bank list an identifier they share in the same entry; none when no identifier tells it or no entry holds it.
 */
function holderOf(entries: readonly Someone[], reading: Reading, movement: Movement): Someone | undefined {
  const under =
    partyIdentifier(movement.direction === "out" ? reading.receiver : reading.payer) ??
    underName(movement.counterparty);
  return under === undefined
    ? undefined
    : entries.find((each) => appearancesIn(each).some(({ identifiers }) => sameIdentifier(identifiers[0], under)));
}

/**
 * Records that the movement `paying.movement` paid the document `paying.record`, on `books` and `appearances`, the list
 * `appearancesOf` gives: it suggests a proposal under `paymentProposalId` of the request, with, in order, the change that
 * records the other side as a person, only when `payees` says to; the change that records the payment, under
 * `bankPaymentId` of the movement, from the business's own side to the other side when the movement went out and the
 * other way when it came in, of the movement's amount, with no job, the job it counts for being told by the items as
 * they are whenever it is asked (`paymentJob`), confirmed by the bank and shown by that one document; and the change
 * that links the movement as its bank evidence, under `bankEvidenceId` of the movement; then confirms it, against its
 * first version, under the request's id; all, or none. Refused, changing nothing, when the movement is not among the
 * document's candidates (`nearMovements`, on the books' ledger, in `paying.zone`, with what the owner said of the books'
 * bank, `ownerSaid`); when a payment the ledger holds
 * names the document already (`documentPayment`); when `payees` refuses; and when `suggest` or `decide` refuses.
 */
export function payDocument(
  books: Books,
  appearances: readonly Appearance[],
  paying: Paying,
): Outcome<Books, PayRefusal> {
  return answered(books, appearances, paying, "confirm");
}

/**
 * Records that the owner said the movement `paying.movement` did not pay the document `paying.record`: the proposal
 * `payDocument` would make, with the same changes, under the same id, refused as it refuses, rejected instead of
 * confirmed, so that it records nothing but itself and is undone, and then asked, like any other.
 */
export function declinePayment(
  books: Books,
  appearances: readonly Appearance[],
  paying: Paying,
): Outcome<Books, PayRefusal> {
  return answered(books, appearances, paying, "reject");
}

/** The proposal of a payment of a document, as `payDocument` makes it, suggested and decided at once by `action`. */
function answered(
  books: Books,
  appearances: readonly Appearance[],
  paying: Paying,
  action: "confirm" | "reject",
): Outcome<Books, PayRefusal> {
  const { record, movement: key, request, author, at, zone } = paying;
  const said = ownerSaid(books.people, books.bank);
  const candidate = nearMovements(books.bank, books.ledger, record, zone, said)?.candidates.find(
    ({ row: { movement } }) => movement.source === key.source && movement.transaction === key.transaction,
  );
  if (candidate === undefined || record.state !== "read") {
    return refused({ reason: "not-a-candidate" });
  }
  const paid = documentPayment(books.ledger, record.hash);
  if (paid !== undefined) {
    return refused({ reason: "document-paid", payment: paid.payment.id });
  }
  const { movement } = candidate.row;
  const side = payees(books, appearances)(record.reading, movement);
  if (!side.ok) {
    return side;
  }
  const id = paymentProposalId(request);
  const suggested = suggest(books, { id, changes: changesOf(record.hash, movement, side.value) });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action })
    : suggested;
}

/** The changes of a payment of the document `hash` by `movement` to or from `side`, as `payDocument` makes them. */
function changesOf(hash: string, movement: Movement, side: OtherSide): readonly Change[] {
  const out = movement.direction === "out";
  const payment: Payment = {
    id: bankPaymentId(movement),
    payer: out ? ownSide : side.person.id,
    receiver: out ? side.person.id : ownSide,
    amount: movement.amount,
    job: undefined,
    origin: "bank",
    documents: [hash],
  };
  const { source, transaction } = movement;
  return [
    ...(side.registers ? [{ kind: "record-person", person: side.person } as const] : []),
    { kind: "record-payment", payment },
    {
      kind: "link-bank-evidence",
      evidence: { id: bankEvidenceId(movement), payment: payment.id, source, transaction },
    },
  ];
}

/**
 * Why confirming again a proposal of a payment of a document would break what paying a document holds: a payment of the
 * ledger other than its own names its document; or its other side, which it does not record, is no person recorded.
 */
export type PayAgainRefusal =
  | { readonly reason: "document-paid"; readonly payment: string }
  | { readonly reason: "party-not-recorded"; readonly person: string };

/**
 * Why confirming `proposal`, a proposal of a payment of a document (`paymentAsked`), waiting again after its decision was
 * undone, would break on `books` as they are what paying a document holds (`PayAgainRefusal`); nothing for any other
 * proposal, or when it would not. The rest, the movement and the person to record, `decide` checks as it applies them.
 */
export function payAgainRefusal(books: Books, proposal: Proposal): PayAgainRefusal | undefined {
  const asked = paymentAsked(proposal);
  if (asked === undefined) {
    return undefined;
  }
  const { registers, payment, document } = asked;
  const other = books.ledger.payments.find(({ id, documents }) => id !== payment.id && documents.includes(document));
  if (other !== undefined) {
    return { reason: "document-paid", payment: other.id };
  }
  const party = otherSideOf(payment);
  return registers === undefined && !books.people.some(({ id }) => id === party)
    ? { reason: "party-not-recorded", person: party }
    : undefined;
}

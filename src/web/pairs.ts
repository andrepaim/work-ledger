import { appearancesOf } from "../core/appearances.ts";
import { jobTimeZone } from "../core/days.ts";
import { exactMatches } from "../core/exact.ts";
import { type Pair, pairs } from "../core/pairs.ts";
import { type Waiting, waitingByKind } from "../core/waiting.ts";
import type { Records } from "../store/rows.ts";
import { addressCode, coded } from "./address-code.ts";
import { agreementsToldOf } from "./agreements-told.ts";
import { documentsOf } from "./documents.ts";
import { toldOf } from "./notices.ts";
import { reimbursementsOf } from "./reimbursements.ts";

// The payments that can be told at a glance, as the pages ask them: worked out from the records each time a page is
// drawn or an answer taken, never kept, and named in an address by a code that holds neither the document's hash nor
// the movement's bank id.

/** The pairs of `records` (`pairs`), among the documents in the order the pages list them, the days told in São Paulo. */
export function pairsOf(records: Records): readonly Pair[] {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const readings = documentsOf(records).map(({ record }) => record);
  return pairs(records, appearances, readings, jobTimeZone);
}

/**
 * The code that names `pair` in an address: the code (`addressCode`) of its text, the JSON of the document's hash, then
 * the movement's source and transaction.
 */
export function pairCode(pair: Pair): string {
  return addressCode(textOf(pair));
}

/** The first of `found`, in their order, whose code is `code`, if any. */
export function pairCoded(found: readonly Pair[], code: string): Pair | undefined {
  return coded(found, code, textOf);
}

/** The text a pair's code is worked out from. */
function textOf({ record, candidate }: Pair): string {
  const { source, transaction } = candidate.row.movement;
  return JSON.stringify([record.hash, source, transaction]);
}

/**
 * How many decisions wait for the owner, in all and of each kind: the proposals that wait (`waitingByKind`), among the
 * payments the pairs of `records`, and among what the chat asks the reimbursements asked (`reimbursementsOf`), the
 * payments told (`toldOf`) and the agreements told (`agreementsToldOf`).
 */
export function waitingOf(records: Records): Waiting {
  const waiting = waitingByKind(records.proposals);
  const paired = pairsOf(records).length + exactMatches(records).length;
  const asked = reimbursementsOf(records).length + toldOf(records).length + agreementsToldOf(records).length;
  return {
    ...waiting,
    total: waiting.total + paired + asked,
    payments: waiting.payments + paired,
    asks: waiting.asks + asked,
  };
}

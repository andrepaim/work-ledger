import { appearancesOf } from "../core/appearances.ts";
import { jobTimeZone } from "../core/days.ts";
import {
  type AskAbout,
  type DaysTold,
  type ReimbursementAsk,
  reimbursementAsksAbout,
  reimbursementsAsked,
} from "../core/reimbursement-asks.ts";
import { dayHash } from "../store/day-hash.ts";
import type { Records } from "../store/rows.ts";
import { addressCode, coded } from "./address-code.ts";

// The reimbursements asked in the chat, as the pages ask them: worked out from the records each time a page is drawn or
// an answer taken, never kept, and named in an address by the code of their item's id, which holds no name.

/**
 * How the pages tell the days of a conversation: in São Paulo, and by the key a run of reading keeps a day under
 * (`dayHash`), made by the same function.
 */
export const daysTold: DaysTold = { zone: jobTimeZone, hashOf: dayHash };

/** The reimbursements asked of `records` ready to be answered (`reimbursementsAsked`), in their order. */
export function reimbursementsOf(records: Records): readonly ReimbursementAsk[] {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  return reimbursementsAsked(records, appearances, daysTold);
}

/** The reimbursement asks of `records` about the document whose content is `hash`, ready or not, in their order. */
export function asksAboutDocument(records: Records, hash: string): readonly AskAbout[] {
  return reimbursementAsksAbout(records, daysTold, hash);
}

/** The code that names `asked` in an address: the code (`addressCode`) of its item's id. */
export function reimbursementCode(asked: ReimbursementAsk): string {
  return addressCode(asked.item.id);
}

/** The first of `found`, in their order, whose code is `code`, if any. */
export function reimbursementCoded(found: readonly ReimbursementAsk[], code: string): ReimbursementAsk | undefined {
  return coded(found, code, ({ item }) => item.id);
}

import { type AgreementTold, agreementsTold } from "../core/agreement-asks.ts";
import { appearancesOf } from "../core/appearances.ts";
import type { Records } from "../store/rows.ts";
import { addressCode, coded } from "./address-code.ts";
import { daysTold } from "./reimbursements.ts";

// The agreements told in the chat, as the pages ask them: worked out from the records each time a page is drawn or an
// answer taken, never kept, and named in an address by a code that holds no message's id.

/** The agreements told of `records` ready to be answered (`agreementsTold`), in their order, the days told as the pages do. */
export function agreementsToldOf(records: Records): readonly AgreementTold[] {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  return agreementsTold(records, appearances, daysTold);
}

/**
 * The code that names `told` in an address: the code (`addressCode`) of its text, the JSON of the notice's day and the
 * id of its first message.
 */
export function agreementToldCode(told: AgreementTold): string {
  return addressCode(textOf(told));
}

/** The first of `found`, in their order, whose code is `code`, if any. */
export function agreementToldCoded(found: readonly AgreementTold[], code: string): AgreementTold | undefined {
  return coded(found, code, textOf);
}

/** The text an agreement told's code is worked out from. */
function textOf({ notice }: AgreementTold): string {
  return JSON.stringify([notice.day, notice.message]);
}

import { appearancesOf } from "../core/appearances.ts";
import { type PaymentTold, paymentsTold } from "../core/notice-asks.ts";
import type { Records } from "../store/rows.ts";
import { addressCode, coded } from "./address-code.ts";
import { daysTold } from "./reimbursements.ts";

// The payments told in the chat, as the pages ask them: worked out from the records each time a page is drawn or an
// answer taken, never kept, and named in an address by a code that holds neither the payment's id nor the message's.

/** The payments told of `records` ready to be answered (`paymentsTold`), in their order, the days told as the pages do. */
export function toldOf(records: Records): readonly PaymentTold[] {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  return paymentsTold(records, appearances, daysTold);
}

/**
 * The code that names `told` in an address: the code (`addressCode`) of its text, the JSON of the payment's id, then the
 * notice's day and the id of its first message.
 */
export function toldCode(told: PaymentTold): string {
  return addressCode(textOf(told));
}

/** The first of `found`, in their order, whose code is `code`, if any. */
export function toldCoded(found: readonly PaymentTold[], code: string): PaymentTold | undefined {
  return coded(found, code, textOf);
}

/** The text a payment told's code is worked out from. */
function textOf({ payment, notice }: PaymentTold): string {
  return JSON.stringify([payment.id, notice.day, notice.message]);
}

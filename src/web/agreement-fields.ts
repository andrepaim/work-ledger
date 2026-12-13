import type { Payer } from "../core/agreements.ts";
import type { Centavos } from "../core/money.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { amountOf, fieldNames, jobOf } from "./correction-fields.ts";

// The fields of the form that says what was agreed with a person, on their page of Pessoas, as the owner chose and typed
// them, and read into who pays, the amount and the job, the amount and the job as the correction of an item reads them.

/** What the button of the form of an agreement sends in `acao`. */
export const agreeAction = "combinar";

/** What the button that says a payment is of an agreement sends in `acao`. */
export const settleAction = "quitar";

/**
 * The fields of the form that says a payment is of an agreement: the code of the agreement's obligation and the code of
 * the payment, each the code of its id (`addressCode`), never the id.
 */
export const settleFields = { agreement: "combinado", payment: "pagamento" } as const;

/** The field of the form of an agreement that says who pays. */
export const payerField = "quem";

/** What each choice of who pays sends in `quem`, as the form names it: this person, or you. */
export const payerValues: Readonly<Record<Payer, string>> = { person: "pessoa", "own-side": "voce" };

/** A field of the form of an agreement: who pays, the amount and the job, in the order the form draws them. */
export type AgreementField = "payer" | "amount" | "job";

/** What the owner chose and typed in the form of an agreement: who pays, if chosen, and the amount and the job as typed. */
export type AgreementTyped = { readonly payer: Payer | undefined; readonly amount: string; readonly job: string };

/** What the owner chose and typed, with the fields that cannot be taken, in the order the form draws them. */
export type Agreeing = {
  readonly typed: AgreementTyped;
  readonly faults: readonly AgreementField[];
  readonly cash?: { readonly day: string; readonly agreement: string; readonly badDay: boolean };
};

/** What was read from the form of an agreement, ready to be recorded. */
export type AgreementValues = { readonly payer: Payer; readonly amount: Centavos; readonly job: string };

/**
 * What the form of an agreement sends, each field by its first value: who pays, by its `quem`, none when nothing was
 * chosen, which sends no `quem`; and its `valor` and its `obra` as typed. Nothing when `valor` or `obra` is missing,
 * or `quem` is none of the two choices.
 */
export function agreementTypedOf(form: URLSearchParams): AgreementTyped | undefined {
  const chosen = form.get(payerField);
  const payer = (Object.keys(payerValues) as readonly Payer[]).find((each) => payerValues[each] === chosen);
  const amount = form.get(fieldNames.amount);
  const job = form.get(fieldNames.job);
  return amount === null || job === null || (chosen !== null && payer === undefined)
    ? undefined
    : { payer, amount, job };
}

/**
 * The values `typed` gives an agreement: who pays, refused when nothing was chosen; the amount as `amountOf` reads it,
 * and the job as `jobOf` reads it, as the correction of an item reads them. Refused, naming every field that cannot be
 * taken, in the order the form draws them.
 */
export function readAgreement(typed: AgreementTyped): Outcome<AgreementValues, readonly AgreementField[]> {
  const { payer } = typed;
  const amount = amountOf(typed.amount);
  const job = jobOf(typed.job);
  if (payer !== undefined && amount.ok && job.ok) {
    return accepted({ payer, amount: amount.value, job: job.value });
  }
  const faults: readonly (readonly [AgreementField, boolean])[] = [
    ["payer", payer === undefined],
    ["amount", !amount.ok],
    ["job", !job.ok],
  ];
  return refused(faults.filter(([, faulty]) => faulty).map(([field]) => field));
}

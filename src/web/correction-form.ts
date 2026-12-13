import type { ItemChange } from "../core/item-corrections.ts";
import type { Item } from "../core/ledger.ts";
import { capitalised, type WorkWord, workSaid } from "../core/profile.ts";
import { longestDescription } from "../core/reading.ts";
import { type Correcting, type CorrectionField, fieldNames, typedFrom } from "./correction-fields.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml } from "./markup.ts";

// What A conferir draws to correct a receipt's item before confirming it, in Portuguese: the fields of the form, each
// under its label, with the line that says why what was typed in it cannot be taken; and, once corrected, what the
// correction changed. The job is named by what the business calls a piece of work, a word of letters, spaces and
// hyphens only. Every text from the records or typed goes through `escapeHtml`.

/** Each field's label, the job's being what the business calls a piece of work, `work`: `Obra`, `Serviço`. */
const labelsOf = (work: WorkWord): Readonly<Record<CorrectionField, string>> => ({
  job: capitalised(work.singular),
  amount: "Valor (R$)",
  day: "Data",
  description: "Descrição",
});

/** What each field's line says when what was typed in it cannot be taken: `Diga a obra.`, `Diga o serviço.` */
const faultWordsOf = (work: WorkWord): Readonly<Record<CorrectionField, string>> => ({
  job: `Diga ${workSaid(work, "the")}.`,
  amount: "Escreva o valor como 1.234,56.",
  day: "Escreva a data como dd/mm/aaaa.",
  description: "Diga o que é.",
});

/** The attributes of each field besides its name, its id and its value. */
const kinds: Readonly<Record<CorrectionField, string>> = {
  job: 'class="input text" type="text" list="obras" required',
  amount: 'class="input" type="text" inputmode="decimal" required',
  day: 'class="input" type="date"',
  description: `class="input text" type="text" maxlength="${longestDescription}" required`,
};

/**
 * The inside of the form that corrects `item` before confirming it: the job, with the list of the jobs `known`, each
 * once as given; the amount and the day side by side where there is room; the description; and the primary button. Each
 * field under its label, holding what was typed when `correcting` says so, else what `item` says; a field that cannot
 * be taken marked as such, with the line that says why under it; the job named by `work`.
 */
export function correctionInside(
  item: Item,
  correcting: Correcting | undefined,
  known: readonly string[],
  work: WorkWord,
): string {
  const typed = correcting?.typed ?? typedFrom(item);
  const field = (which: CorrectionField, more = "") =>
    correctionField(which, { value: typed[which], faulty: correcting?.faults.includes(which) ?? false, work }, more);
  return (
    `${field("job", jobList(known))}<div class="pair">${field("amount")}` +
    `${field("day")}</div>${field("description")}` +
    '<button class="btn primary" name="acao" value="corrigir">Confirmar com as correções</button>'
  );
}

/** A field as drawn: what was typed in it, whether it cannot be taken, and what the business calls a piece of work. */
export type FieldShown = { readonly value: string; readonly faulty: boolean; readonly work: WorkWord };

/**
 * One field of the correction's form, `which`, under its label, holding `value` as typed, and `more` after it; when
 * `faulty`, marked as one that cannot be taken, with the line that says why under it; the job named by `work`.
 */
export function correctionField(
  which: CorrectionField,
  { value, faulty, work }: FieldShown,
  more: string,
  prefix = "",
): string {
  const name = prefix + fieldNames[which];
  const fault = faulty ? ` aria-invalid="true" aria-describedby="${name}-erro"` : "";
  const line = faulty ? `<p class="field-error" id="${name}-erro">${faultWordsOf(work)[which]}</p>` : "";
  return (
    `<div class="field"><label for="${name}">${labelsOf(work)[which]}</label><input ${kinds[which]} id="${name}" ` +
    `name="${fieldNames[which]}" value="${escapeHtml(value)}"${fault}>${more}${line}</div>`
  );
}

/** The list the field of the job offers, `obras`: each of the jobs `known` once, as given. */
export function jobList(known: readonly string[]): string {
  return `<datalist id="obras">${known.map((job) => `<option value="${escapeHtml(job)}">`).join("")}</datalist>`;
}

/**
 * What a correction changed, one line per field, in the secondary text, the job named by `work`; nothing when it
 * changed nothing.
 */
export function correctionLines(changes: readonly ItemChange[], work: WorkWord): string {
  return changes.length === 0
    ? ""
    : `<ul class="corrections">${changes.map((change) => `<li>${changeWords(change, work)}</li>`).join("")}</ul>`;
}

/**
 * One field a correction changed, in words: the field, the job's named by `work`, what the proposal said, an arrow,
 * what was recorded.
 */
function changeWords(change: ItemChange, work: WorkWord): string {
  switch (change.field) {
    case "job":
      return `${capitalised(work.singular)}: ${escapeHtml(change.was)} → ${escapeHtml(change.now)}`;
    case "amount":
      return `Valor: ${amount(change.was)} → ${amount(change.now)}`;
    case "day":
      return `Data: ${dayWords(change.was)} → ${dayWords(change.now)}`;
    case "description":
      return `Descrição: ${escapeHtml(change.was)} → ${escapeHtml(change.now)}`;
  }
}

/** A day as the pages write it, or that there is none. */
function dayWords(day: string | undefined): string {
  return day === undefined ? "sem data" : formatDay(day);
}

import type { Item, Ledger } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import { folded } from "./people.ts";
import type { Asking, Change, Proposal } from "./proposals.ts";
import { jobs } from "./totals.ts";
import { waits } from "./waiting.ts";

// Correcting what a receipt's question says before confirming it: the job, the amount, the day and the description of
// the one item a proposal asks to record, decided as one decision; and what such a correction changed.

/** The fields of an item a person may correct before confirming it. */
export type ItemValues = Pick<Item, "job" | "amount" | "day" | "description">;

/** One field a correction changed, with what the proposal said and what the correction recorded in its place. */
export type ItemChange =
  | { readonly field: "job" | "description"; readonly was: string; readonly now: string }
  | { readonly field: "amount"; readonly was: Centavos; readonly now: Centavos }
  | { readonly field: "day"; readonly was: string | undefined; readonly now: string | undefined };

/** `text` without the whitespace at its ends, and each run of whitespace inside it one space. */
export function collapsed(text: string): string {
  return text.trim().replace(/\s+/gu, " ");
}

/**
 * The item of a proposal of one item, whose changes are one change that records it; nothing for any other proposal,
 * one of no change, of another change or of more than one.
 */
function onlyItem(changes: readonly Change[]): Item | undefined {
  const [first, ...rest] = changes;
  return first?.kind === "record-item" && rest.length === 0 ? first.item : undefined;
}

/**
 * The item a proposal of one item asks to record, which a correction starts from; nothing for any other proposal,
 * which cannot be corrected.
 */
export function correctableItem(proposal: Proposal): Item | undefined {
  return onlyItem(proposal.changes);
}

/**
 * What deciding with the fields `values` a proposal whose item is `item` (`correctableItem`) asks the engine: a
 * confirmation when nothing differs from the item, a field being the same when it equals the item's own value, a job
 * or a description once `collapsed`; else a correction with one change, which records the item, of the same id,
 * evidence and supplier, with the values given in place of its own, a job or a description that did not differ keeping
 * its own spelling.
 */
export function itemCorrection(item: Item, values: ItemValues): Asking {
  const corrected: Item = {
    ...item,
    ...values,
    job: collapsed(item.job) === values.job ? item.job : values.job,
    description: collapsed(item.description) === values.description ? item.description : values.description,
  };
  return changesBetween(item, corrected).length === 0
    ? { action: "confirm" }
    : { action: "correct", changes: [{ kind: "record-item", item: corrected }] };
}

/**
 * What the last decision on a proposal of one item changed of it, when that decision is a correction that records one
 * item: each field whose value differs, in the order job, amount, day, description, with the proposal's value and the
 * correction's. None while the proposal waits, once it was undone, and for any other proposal or decision.
 */
export function itemChanges(proposal: Proposal): readonly ItemChange[] {
  const was = onlyItem(proposal.changes);
  const now = correctedItem(proposal);
  return was === undefined || now === undefined ? [] : changesBetween(was, now);
}

/**
 * The item the last decision on a proposal recorded in place of the proposal's, when that decision is a correction of
 * one change that records an item; nothing otherwise.
 */
export function correctedItem(proposal: Proposal): Item | undefined {
  const last = proposal.decisions.at(-1);
  return last?.action === "correct" ? onlyItem(last.changes) : undefined;
}

/** Each of the fields a person may correct that differs between `was` and `now`, in the order of `ItemChange`. */
function changesBetween(was: Item, now: Item): readonly ItemChange[] {
  const every: readonly ItemChange[] = [
    { field: "job", was: was.job, now: now.job },
    { field: "amount", was: was.amount, now: now.amount },
    { field: "day", was: was.day, now: now.day },
    { field: "description", was: was.description, now: now.description },
  ];
  return every.filter((change) => change.was !== change.now);
}

/**
 * The jobs known to `ledger` and `proposals`: those of the ledger (`jobs`) and those the proposals that wait record an
 * item of, each once, in the order `localeCompare` gives for `pt-BR`.
 */
export function knownJobs(ledger: Ledger, proposals: readonly Proposal[]): readonly string[] {
  const waiting = proposals
    .filter(waits)
    .flatMap(({ changes }) => changes.flatMap((change) => (change.kind === "record-item" ? [change.item.job] : [])));
  return [...new Set([...jobs(ledger), ...waiting])].toSorted((left, right) => left.localeCompare(right, "pt-BR"));
}

/**
 * `job` as the jobs `known` spell it: itself when it is one of them; else the first of them that is the same once both
 * are `collapsed` and `folded`, so that a job typed but for its case, its accents or its spaces is the job known; else
 * itself.
 */
export function spelledAsKnown(job: string, known: readonly string[]): string {
  const key = (text: string) => folded(collapsed(text));
  return known.includes(job) ? job : (known.find((each) => key(each) === key(job)) ?? job);
}

import type { Period, Problem } from "../connectors/saldo.ts";
import type { MovementKinds } from "../core/bank.ts";
import type { Outcome } from "../core/outcome.ts";
import type { Proposal } from "../core/proposals.ts";
import type { IntakeRefusal } from "./bank.ts";
import type { BankRunRefusal, BankRunReport } from "./bank-run.ts";
import { whoIsWhoLines } from "./run-report.ts";

// What `npm run import:bank` and `npm run check:saldo` print about Saldo and the bank's import, in words a person can
// read. An import is told in counts and dates only: what it records, and never a description, counterparty, amount,
// account or transaction, which it does not hold either, nor the rail or the classification of a movement kept. Saldo's
// own message is left out of a problem: it can name a path, a day or an account.

/** The line said before the import of `period`: its days, and how many accounts are asked for, never which. */
export function bankStartLine({ from, to, accounts }: Period): string {
  const asked = accounts.length === 0 ? "every account" : `the ${accounts.length} accounts asked for`;
  return `Importing the bank's movements from ${from} to ${to}, on ${asked}, from Saldo...`;
}

/**
 * What the end of a run of the bank's import says: what the import came to and what proposing who is who after it came
 * to, in the words of a conversation's run, or why no import was made, then how many proposals to re-link a payment
 * wait for a decision in the database, suggested or left pending.
 */
export function bankRunLines(
  answer: Outcome<BankRunReport, BankRunRefusal>,
  proposals: readonly Proposal[],
): readonly string[] {
  const waiting = proposals.filter(
    (each) =>
      (each.state === "suggested" || each.state === "pending") &&
      each.changes.some((change) => change.kind === "relink-bank-evidence"),
  ).length;
  return [
    ...(answer.ok
      ? [...reportLines(answer.value), ...whoIsWhoLines(answer.value.whoIsWho, proposals)]
      : [`${refusalLine(answer.refusal)} Nothing was imported.`]),
    `${waiting} proposals to re-link a payment wait for a decision in the database.`,
  ];
}

/**
 * What an import recorded: the rows read and the movements among them, which of those the database did not keep before
 * and which it did, those kept before that this read no longer brought, the rows left out by why, and up to when the
 * bank's data is available. Each row read is a movement or left out for one reason, so the movements read are the rows
 * less those left out, and those kept already are the movements read less the new. Then what the movements now kept in
 * the period are, in counts.
 */
function reportLines({ imported, recordedBefore, kept, pendingCards }: BankRunReport): readonly string[] {
  const { rows, leftOut, result, availableUpTo, at } = imported;
  const read = rows - leftOut.pending - leftOut.otherCurrency - leftOut.forecast;
  return [
    ...(recordedBefore
      ? [
          `This import was recorded already, at ${at}: Saldo was asked nothing again, and what follows is what it found then.`,
        ]
      : []),
    `Imported ${rows} rows of the period from Saldo, whose ${availableUpTo === undefined ? "latest synchronisation with the bank did not complete: up to when the bank's data is available is not known" : `bank data is available up to ${availableUpTo}`}.`,
    `  Movements: ${read} read: ${result.added} new, ${read - result.added} kept already (${result.changed} changed, ${result.returned} back again).`,
    `  Kept before and missing since this read: ${result.missing}.`,
    `  Outside posted BRL movements: pending ${leftOut.pending}, in another currency ${leftOut.otherCurrency}, forecasts ${leftOut.forecast}.`,
    `  Pending card purchases now kept separately in this period: ${pendingCards}.`,
    keptLine(kept),
  ];
}

/**
 * The movements now kept in the period: how many are on bank accounts and how many on cards, and, only when there are
 * any, how many on accounts of a kind not known yet, kept before the kind was read; then how many the source takes for
 * something other than income or expense. Never a rail, a classification, a name or an amount.
 */
function keptLine({ bank, card, kindNotKnown, notIncomeOrExpense }: MovementKinds): string {
  const kinds =
    kindNotKnown === 0
      ? `${bank} are on bank accounts and ${card} on cards`
      : `${bank} are on bank accounts, ${card} on cards and ${kindNotKnown} on accounts of a kind not known yet`;
  return `  Of the ${bank + card + kindNotKnown} movements now kept in the period, ${kinds}; ${notIncomeOrExpense} are not income or expense for the source.`;
}

function refusalLine(refusal: BankRunRefusal): string {
  return refusal.step === "preflight"
    ? `Saldo is not ready: ${saldoProblemWords(refusal.problem)}.`
    : `The import of the bank stopped: ${bankRefusalWords(refusal.refusal)}.`;
}

/** Why an import of the bank was not made, with what to do. The transaction a refusal names is left out. */
export function bankRefusalWords(refusal: IntakeRefusal): string {
  switch (refusal.step) {
    case "start":
      return "another import of the bank is running: wait for it to end, then try again";
    case "read":
      return `Saldo could not be read: ${saldoProblemWords(refusal.problem)}`;
    case "record":
      return `what Saldo gave does not hold together (${refusal.refusal.reason}), so nothing was kept: try again, and if it happens again, work-ledger must be updated to read this Saldo`;
  }
}

/** A problem of Saldo, with what to do, in words that carry nothing of the data: its own message is left out. */
export function saldoProblemWords(problem: Problem): string {
  switch (problem.problem) {
    case "not-installed":
      return "Saldo is not installed here: install it, so that saldo runs from this terminal";
    case "no-answer":
      return "Saldo did not answer in time: check that it runs, then try again";
    case "no-read-only-mode":
      return "this Saldo has no read-only mode: update it to its current line";
    case "database-needs-migrating":
      return "Saldo's database is behind this version of Saldo: run saldo migrate, then try again";
    case "refused":
      return `Saldo refused, with code ${problem.code}: check that Saldo works on its own, then try again`;
    case "not-json":
      return "Saldo answered with something that is not JSON: check that the saldo installed is Saldo's current line";
    case "unexpected-answer":
      return `Saldo gave an unexpected answer in the field ${problem.field}: work-ledger must be updated to read this Saldo`;
    case "incomplete":
      return `the read is incomplete (${problem.reason}): try again once Saldo is not synchronising`;
  }
}

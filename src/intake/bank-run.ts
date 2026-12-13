import type { Run } from "../connectors/run.ts";
import { type Problem, preflight } from "../connectors/saldo.ts";
import { type BankImport, keptIn, kindsOf, type MovementKinds } from "../core/bank.ts";
import { daysBetween, isDay, type Period, type PeriodRefusal } from "../core/days.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { WhoIsWhoReport } from "../core/who-is-who.ts";
import type { Store } from "../store/store.ts";
import { bankImporter, type IntakeRefusal, type IntakeRequest } from "./bank.ts";
import type { ProposeWhoIsWho } from "./who-is-who.ts";

/**
 * What a run of the bank's import came to: the import as recorded, whether it was recorded before this run, the
 * movements now kept in its period counted by kind, and what proposing who is who after it came to.
 */
export type BankRunReport = {
  readonly imported: BankImport;
  readonly recordedBefore: boolean;
  readonly kept: MovementKinds;
  readonly pendingCards: number;
  readonly whoIsWho: WhoIsWhoReport;
};

/** Why a run of the bank's import made none: Saldo is not ready, or the import itself was not made, by its step. */
export type BankRunRefusal =
  | { readonly step: "preflight"; readonly problem: Problem }
  | { readonly step: "import"; readonly refusal: IntakeRefusal };

/**
 * Why `period` is not one the bank can be asked for, by the core's rule of days: one of its days is not a real day, by
 * its name, or it ends before it starts. The bank's days are plain days, as Saldo counts them, with no time zone, so
 * every day of the calendar is one.
 */
export function bankPeriodRefusal(period: Period): PeriodRefusal | undefined {
  const field = (["from", "to"] as const).find((each) => !isDay(period[each]));
  if (field !== undefined) {
    return { reason: "not-a-day", field };
  }
  return daysBetween(period.from, period.to) < 0 ? { reason: "period-reversed" } : undefined;
}

/**
 * The run of `npm run import:bank` on `store`, asking Saldo through `run`: it checks Saldo first, then imports the
 * period through the bank's import, and says whether the import was recorded before. An import already recorded is
 * returned as it was, and Saldo is asked nothing at all, not even to be checked. Once the import is made or found, it
 * counts the movements now kept in its period, those the bank still brings on its days and accounts, and proposes who
 * is who from everything kept with `proposeWhoIsWho`, made on the same store, in a transaction of its own; with Saldo
 * not ready or the import not made, it counts and proposes nothing.
 */
export function bankRun(
  store: Store,
  run: Run,
  proposeWhoIsWho: ProposeWhoIsWho,
): (request: IntakeRequest) => Promise<Outcome<BankRunReport, BankRunRefusal>> {
  const importBank = bankImporter(store, run);
  return async (request) => {
    const recordedBefore = store.read().bank.imports.some((each) => each.id === request.id);
    if (!recordedBefore) {
      const checked = await preflight(run);
      if (!checked.ok) {
        return refused({ step: "preflight", problem: checked.refusal });
      }
    }
    const imported = await importBank(request);
    if (!imported.ok) {
      return refused({ step: "import", refusal: imported.refusal });
    }
    const bank = store.read().bank;
    const kept = kindsOf(keptIn(bank.observations, imported.value));
    const pendingCards = keptIn(bank.pendingCards, imported.value).length;
    return accepted({ imported: imported.value, recordedBefore, kept, pendingCards, whoIsWho: proposeWhoIsWho() });
  };
}

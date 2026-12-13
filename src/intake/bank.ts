import type { Run } from "../connectors/run.ts";
import { type Period, type Problem, readSettled } from "../connectors/saldo.ts";
import { type BankImport, type ImportRefusal, type ImportRequest, recordImport } from "../core/bank.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { proposeRelinks } from "../core/relink.ts";
import type { Records, Store } from "../store/store.ts";

/** An import of the bank to make: the period to read, the id to record it under, and when the bank is asked. */
export type IntakeRequest = Period & { readonly id: string; readonly at: string };

/**
 * Why an import was not made, by the step that stopped it: another import was still running, Saldo could not be read,
 * or what it read does not hold together.
 */
export type IntakeRefusal =
  | { readonly step: "start"; readonly reason: "another-import-running" }
  | { readonly step: "read"; readonly problem: Problem }
  | { readonly step: "record"; readonly refusal: ImportRefusal };

/** Makes an import of the bank and returns it as recorded, with its result. */
export type ImportBank = (request: IntakeRequest) => Promise<Outcome<BankImport, IntakeRefusal>>;

/**
 * The import of the bank into `store`, reading Saldo through `run`. An import already recorded is returned as it was,
 * without asking Saldo. Otherwise the period is read and the import is written in one transaction with every
 * observation it touches and the proposals to replace the missing evidence of payments by transactions now kept, or
 * nothing is written. While one import is running another is refused at once.
 */
export function bankImporter(store: Store, run: Run): ImportBank {
  let running = false;
  return async (request) => {
    if (running) {
      return refused({ step: "start", reason: "another-import-running" });
    }
    running = true;
    try {
      return await importOnce(store, run, request);
    } finally {
      running = false;
    }
  };
}

async function importOnce(store: Store, run: Run, request: IntakeRequest): Promise<Outcome<BankImport, IntakeRefusal>> {
  const earlier = recordedIn(store.read(), request.id);
  if (earlier !== undefined) {
    return accepted(earlier);
  }
  const reading = await readSettled(run, request);
  if (!reading.ok) {
    return refused({ step: "read", problem: reading.refusal });
  }
  const { movements, pendingCards, rows, leftOut, latestSync } = reading.value;
  const { id, from, to, accounts, at } = request;
  const availableUpTo = latestSync.status === "completed" ? latestSync.completedAt : undefined;
  const made: ImportRequest = {
    id,
    source: "saldo",
    from,
    to,
    accounts,
    at,
    availableUpTo,
    rows,
    leftOut,
    movements,
    pendingCards,
  };
  const changed = store.change((records) => {
    const bank = recordImport(records.bank, made);
    return bank.ok ? accepted({ ...records, ...proposeRelinks({ ...records, bank: bank.value }) }) : bank;
  });
  return changed.ok
    ? accepted(recordedIn(changed.value, id) as BankImport)
    : refused({ step: "record", refusal: changed.refusal });
}

function recordedIn(records: Records, id: string): BankImport | undefined {
  return records.bank.imports.find((each) => each.id === id);
}

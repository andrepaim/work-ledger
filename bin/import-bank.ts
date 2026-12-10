import { parseArgs } from "node:util";
import { type Run, runner } from "../src/connectors/run.ts";
import { bankRunLines, bankStartLine } from "../src/intake/bank-report.ts";
import { bankPeriodRefusal, bankRun } from "../src/intake/bank-run.ts";
import { keptStoreWords, periodWords } from "../src/intake/run-report.ts";
import { whoIsWhoProposer } from "../src/intake/who-is-who.ts";
import { openKeptStore } from "../src/store/kept-store.ts";
import { folderOrExit, print } from "./model-access.ts";

// Imports the bank's period from Saldo, in its read-only mode, into the database kept in the data folder: it checks
// Saldo first, then reads the period's movements and keeps them beside the conversations, and then proposes who is who
// from everything kept. It prints what the import and the proposing came to in counts and dates only, and how many
// proposals of who is who and to re-link a payment wait for a decision: never a description, counterparty, name,
// amount, account, transaction, rail or classification, only the path of the database. It never writes to Saldo and
// never asks it to synchronise. Not part of the checks: it needs the owner's Saldo.
// Usage: node bin/import-bank.ts --from <day> --to <day> [--account <id>]... [--dry-run]
//   --from, --to   the first and the last day of the period, both included, as YYYY-MM-DD, as Saldo counts days: by
//                  the UTC day of each movement
//   --account      an account to read, as Saldo names it; given more than once, each of them; by default every account
//   --dry-run      a scripted Saldo answers with invented movements, and the real one is not asked; the database is the
//                  one of the folder WORK_LEDGER_DATA names, never the real data folder.

const usage = "usage: node bin/import-bank.ts --from <day> --to <day> [--account <id>]... [--dry-run]";
let options: {
  readonly from: string;
  readonly to: string;
  readonly accounts: readonly string[];
  readonly dryRun: boolean;
};
try {
  const { values } = parseArgs({
    options: {
      from: { type: "string" },
      to: { type: "string" },
      account: { type: "string", multiple: true, default: [] },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const { from, to } = values;
  if (from === undefined || to === undefined) {
    throw new Error(usage);
  }
  options = { from, to, accounts: values.account, dryRun: values["dry-run"] };
} catch {
  console.error(usage);
  process.exit(2);
}

const refusal = bankPeriodRefusal(options);
if (refusal !== undefined) {
  console.error(`${periodWords(refusal)}.`);
  process.exit(2);
}

const folder = folderOrExit(options.dryRun);
const kept = openKeptStore(folder);
if (!kept.ok) {
  console.error(`${keptStoreWords(kept.refusal)}.`);
  process.exit(1);
}
const { store, database } = kept.value;
print(`Database: ${database}`);

let saldo: Run = runner("saldo");
if (options.dryRun) {
  saldo = (await import("../test/intake/dry-run.ts")).dryRunSaldo();
  print("Dry run: a scripted Saldo answers with invented movements. The real one is not asked.");
}

const { from, to, accounts } = options;
print(bankStartLine({ from, to, accounts }));
const at = new Date().toISOString();
const answer = await bankRun(
  store,
  saldo,
  whoIsWhoProposer(store),
)({ id: `bank:${from}:${to}:${at}`, from, to, accounts, at });
for (const line of bankRunLines(answer, store.read().proposals)) {
  print(line);
}
store.close();
process.exit(answer.ok ? 0 : 1);

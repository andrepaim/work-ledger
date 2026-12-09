import { saldoRunner } from "../src/connectors/run.ts";
import { type Period, type Problem, preflight, readSettled } from "../src/connectors/saldo.ts";

// Tries the bank connector on this machine's Saldo, in its read-only mode, and prints only counts and facts about the
// read: never a description, counterparty, amount, identifier or account. Not part of the checks: CI has no Saldo.
// Usage: node bin/check-saldo.ts [from to]   with dates as YYYY-MM-DD; by default the current month, in UTC days as
// Saldo counts them.

function currentMonth(): Period {
  const today = new Date();
  const day = (month: number, date: number) =>
    new Date(Date.UTC(today.getUTCFullYear(), month, date)).toISOString().slice(0, 10);
  return { from: day(today.getUTCMonth(), 1), to: day(today.getUTCMonth() + 1, 0), accounts: [] };
}

/** The problem in words that carry nothing from the data. Saldo's message is left out: it can name a path. */
function described(problem: Problem): string {
  switch (problem.problem) {
    case "refused":
      return `refused by Saldo with code ${problem.code}`;
    case "unexpected-answer":
      return `unexpected answer in the field ${problem.field}`;
    case "incomplete":
      return `incomplete read: ${problem.reason}`;
    default:
      return problem.problem;
  }
}

const [from, to, ...rest] = process.argv.slice(2);
if ((from === undefined) !== (to === undefined) || rest.length > 0) {
  console.error("usage: node bin/check-saldo.ts [from to]");
  process.exit(2);
}
const period = from === undefined || to === undefined ? currentMonth() : { from, to, accounts: [] };
const run = saldoRunner();

const checked = await preflight(run);
if (!checked.ok) {
  console.log(`preflight: ${described(checked.refusal)}`);
  process.exit(1);
}
const { latestSync } = checked.value;
console.log("preflight: ok, Saldo runs in its read-only mode");
console.log(
  latestSync.status === "completed"
    ? `latest sync: completed at ${latestSync.completedAt}`
    : `latest sync: ${latestSync.status}`,
);
console.log(`period: ${period.from} to ${period.to}, all accounts`);

const reading = await readSettled(run, period);
if (!reading.ok) {
  console.log(`read: ${described(reading.refusal)}`);
  process.exit(1);
}
const { pages, rows, movements, leftOut } = reading.value;
console.log(`pages read: ${pages}`);
console.log(`rows read: ${rows}`);
console.log(`movements kept: ${movements.length}`);
console.log(
  `left out: ${rows - movements.length} (pending ${leftOut.pending}, another currency ${leftOut.otherCurrency}, forecast ${leftOut.forecast})`,
);

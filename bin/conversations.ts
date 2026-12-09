import { parseArgs } from "node:util";
import { type Run, runner } from "../src/connectors/run.ts";
import { listConversations } from "../src/connectors/wacli.ts";
import { jobTimeZone } from "../src/core/days.ts";
import { conversationLines, problemWords } from "../src/intake/run-report.ts";

// Lists the direct and group conversations of this machine's wacli, in its read-only mode, most recent first, one per
// line: its position, kind, name, the day of its last message in the job's time zone and its id, so the operator can
// find the id of the job's group for `npm run import`. It prints the operator's own conversations to their own
// terminal and nowhere else, and keeps nothing. Not part of the checks: CI has no wacli.
// Usage: node bin/conversations.ts [--dry-run]
//   --dry-run   a scripted wacli answers with an invented archive, and the real one is not asked.

let dryRun: boolean;
try {
  const { values } = parseArgs({ options: { "dry-run": { type: "boolean", default: false } } });
  dryRun = values["dry-run"];
} catch {
  console.error("usage: node bin/conversations.ts [--dry-run]");
  process.exit(2);
}

let wacli: Run = runner("wacli");
if (dryRun) {
  wacli = (await import("../test/intake/dry-run.ts")).dryRunWacli();
  console.log("Dry run: a scripted wacli answers with an invented archive. The real one is not asked.");
}
const listing = await listConversations(wacli);
if (!listing.ok) {
  console.log(`The conversations could not be listed: ${problemWords(listing.refusal)}.`);
  process.exit(1);
}
for (const line of conversationLines(listing.value, jobTimeZone)) {
  console.log(line);
}

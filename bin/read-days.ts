import { parseArgs } from "node:util";
import { instantsOf, jobTimeZone } from "../src/core/days.ts";
import { openClient } from "../src/extraction/chatgpt/client.ts";
import { inFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { modelConversationReader } from "../src/extraction/conversation-reader.ts";
import { keptSignIn, modelToUse } from "../src/extraction/probe.ts";
import { dayReader } from "../src/intake/day-readings.ts";
import { keptStoreWords, periodWords, readDaysLines } from "../src/intake/run-report.ts";
import { openKeptStore } from "../src/store/kept-store.ts";
import { readingRoutes } from "../test/extraction/reading-stand-in.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";

// Reads what each day of a conversation's period asks, from the messages and the documents read that the database kept
// in the data folder already holds, with the model on the operator's own ChatGPT plan, on the sign-in `npm run sign-in`
// kept, and keeps what it read. It reaches neither wacli nor the files: a day is read as the last import left it. Run
// again, it reads only the days whose text changed since, or whose answer failed in a way that may not come again; with
// --again, also those whose answer a check refused, as the checks and the instructions change between versions. It
// prints counts only: never a name, amount, text, id or hash of anything it read, only the path of the database. It
// opens no browser and does not sign out. Not part of the checks: it needs the owner's sign-in.
// Usage: node bin/read-days.ts --conversation <id> --from <day> --to <day> [--model <slug>] [--again] [--dry-run]
//   --conversation   the id that `npm run conversations` gives at the end of a conversation's line
//   --from, --to     the first and the last day of the period, both included, as YYYY-MM-DD, in São Paulo
//   --model          the model to read with, by default the first the account lists
//   --again          read again, too, the days whose answer a check refused on the text they send now; a day read on
//                    that text is still left as it is
//   --dry-run        a scripted stand-in on 127.0.0.1 answers for OpenAI, the invented Friday with its two asks and
//                    any other day with none, so nothing leaves the machine; the database and the sign-in are those of
//                    the folder WORK_LEDGER_DATA names, never the real data folder.

const usage =
  "usage: node bin/read-days.ts --conversation <id> --from <day> --to <day> [--model <slug>] [--again] [--dry-run]";
let options: {
  readonly conversation: string;
  readonly from: string;
  readonly to: string;
  readonly model: string | undefined;
  readonly again: boolean;
  readonly dryRun: boolean;
};
try {
  const { values } = parseArgs({
    options: {
      conversation: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      model: { type: "string" },
      again: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const { conversation, from, to } = values;
  if (conversation === undefined || from === undefined || to === undefined) {
    throw new Error(usage);
  }
  options = { conversation, from, to, model: values.model, again: values.again, dryRun: values["dry-run"] };
} catch {
  console.error(usage);
  process.exit(2);
}

const range = instantsOf(options, jobTimeZone);
if (!range.ok) {
  console.error(`${periodWords(range.refusal)}.`);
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

const dryRun = options.dryRun ? await import("../test/intake/dry-run.ts") : undefined;
const reached = await reach(options.dryRun, dryRun === undefined ? {} : readingRoutes(dryRun.invented));
const session = sessionOn(inFile(folder), reached);
const client = openClient(session, reached.fetch);
const model = (await keptSignIn(session, print)) ? await modelToUse(client, options.model, print) : undefined;
if (model === undefined) {
  store.close();
  await reached.close();
  process.exit(1);
}

const interrupt = new AbortController();
process.once("SIGINT", () => {
  print("Interrupted: the reading stops before the next day it would read. Press Ctrl-C again to stop at once.");
  interrupt.abort();
});

print("Reading what each day of the period asks, with the model...");
const answer = await dayReader(
  store,
  modelConversationReader(client, model),
  model,
  jobTimeZone,
)({
  conversation: options.conversation,
  ...range.value,
  at: new Date().toISOString(),
  signal: interrupt.signal,
  again: options.again,
});
for (const line of readDaysLines(answer)) {
  print(line);
}
store.close();
await reached.close();
process.exit(interrupt.signal.aborted ? 130 : answer.ok && answer.value.stopped === undefined ? 0 : 1);

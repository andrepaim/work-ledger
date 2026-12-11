import { parseArgs } from "node:util";
import { keptFile } from "../src/connectors/kept-files.ts";
import { runner } from "../src/connectors/run.ts";
import { fetchTimeoutSeconds } from "../src/connectors/wacli.ts";
import { instantsOf, jobTimeZone } from "../src/core/days.ts";
import { openClient } from "../src/extraction/chatgpt/client.ts";
import { inFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { modelConversationReader } from "../src/extraction/conversation-reader.ts";
import { keptSignIn, modelToUse } from "../src/extraction/probe.ts";
import { modelReader } from "../src/extraction/reader.ts";
import { attachmentFetcher } from "../src/intake/attachments.ts";
import { conversationRun } from "../src/intake/conversation-run.ts";
import { conversationImporter } from "../src/intake/conversations.ts";
import { dayReader } from "../src/intake/day-readings.ts";
import { itemProposer } from "../src/intake/item-proposals.ts";
import { attachmentReader } from "../src/intake/readings.ts";
import { endLines, keptStoreWords, periodWords, reportingSteps, runEndedWell } from "../src/intake/run-report.ts";
import { whoIsWhoProposer } from "../src/intake/who-is-who.ts";
import { openKeptStore } from "../src/store/kept-store.ts";
import { readingRoutes } from "../test/extraction/reading-stand-in.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";

// Runs one conversation's period from wacli to its proposals, on the database kept in the data folder: it imports the
// conversation's messages of the period, fetches their attachments into the data folder, reads the fetched files with
// the model on the operator's own ChatGPT plan, on the sign-in `npm run sign-in` kept, proposes an item of the job
// from each receipt read, proposes who is who from everything kept, and reads what each day of the period asks with the
// same model, keeping what it read. Run again, it picks up where the last run left off. It prints counts only, step by step, and how many proposals wait for a decision: never a name, amount, text, id,
// hash or path of anything it imported or read, only the paths of the database and of the folder it keeps the files
// in. It opens no browser and does not sign out. Not part of the checks: it needs wacli and the owner's sign-in.
// Usage: node bin/import.ts --conversation <id> --from <day> --to <day> --job <name> [--model <slug>] [--dry-run]
//   --conversation   the id that `npm run conversations` gives at the end of a conversation's line
//   --from, --to     the first and the last day of the period, both included, as YYYY-MM-DD, in São Paulo
//   --job            the job the items are for
//   --model          the model to read with, by default the first the account lists
//   --dry-run        a scripted wacli answers with an invented archive, whose attachments are the invented documents
//                    of test/extraction/fixtures/, and a scripted stand-in on 127.0.0.1 answers for OpenAI, the
//                    documents as the invented answers say and the invented Friday with its two asks, so nothing
//                    leaves the machine; the database, the files and the sign-in are those of the folder
//                    WORK_LEDGER_DATA names, never the real data folder.

const usage =
  "usage: node bin/import.ts --conversation <id> --from <day> --to <day> --job <name> [--model <slug>] [--dry-run]";
let options: {
  readonly conversation: string;
  readonly from: string;
  readonly to: string;
  readonly job: string;
  readonly model: string | undefined;
  readonly dryRun: boolean;
};
try {
  const { values } = parseArgs({
    options: {
      conversation: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      job: { type: "string" },
      model: { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const { conversation, from, to, job } = values;
  if (conversation === undefined || from === undefined || to === undefined || job === undefined) {
    throw new Error(usage);
  }
  options = { conversation, from, to, job, model: values.model, dryRun: values["dry-run"] };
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
const { store, database, attachments } = kept.value;
print(`Database: ${database}`);
print(`Attachments: ${attachments}`);

const dryRun = options.dryRun ? await import("../test/intake/dry-run.ts") : undefined;
if (dryRun !== undefined) {
  print("Dry run: a scripted wacli answers with an invented archive. The real one is not asked.");
}
const wacli = dryRun?.dryRunWacli() ?? runner("wacli");
const fetching = dryRun === undefined ? runner("wacli", { timeoutMs: (fetchTimeoutSeconds + 60) * 1000 }) : wacli;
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
  print("Interrupted: the run stops before the next file or day it would read. Press Ctrl-C again to stop at once.");
  interrupt.abort();
});

const run = conversationRun(
  reportingSteps(
    {
      importConversation: conversationImporter(store, wacli),
      fetchAttachments: attachmentFetcher(store, fetching, attachments),
      readAttachments: attachmentReader(
        store,
        modelReader(client, model),
        (hash) => keptFile(attachments, hash),
        model,
      ),
      proposeItems: itemProposer(store),
      proposeWhoIsWho: whoIsWhoProposer(store),
      readDays: dayReader(store, modelConversationReader(client, model), model, jobTimeZone),
    },
    print,
    () => store.read().proposals,
  ),
);
const at = new Date().toISOString();
const answer = await run({
  id: `run:${options.conversation}:${range.value.from}:${range.value.to}:${at}`,
  conversation: options.conversation,
  ...range.value,
  job: options.job,
  at,
  signal: interrupt.signal,
});
for (const line of endLines(answer, store.read().proposals)) {
  print(line);
}
store.close();
await reached.close();
process.exit(interrupt.signal.aborted ? 130 : runEndedWell(answer) ? 0 : 1);

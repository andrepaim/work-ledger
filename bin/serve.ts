import { parseArgs } from "node:util";
import { readCalendar } from "../src/connectors/calendar.ts";
import { keptFile } from "../src/connectors/kept-files.ts";
import { openClient } from "../src/extraction/chatgpt/client.ts";
import { inFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { modelQuestionReader } from "../src/extraction/question-reader.ts";
import { keptStoreWords } from "../src/intake/run-report.ts";
import { openKeptStore } from "../src/store/kept-store.ts";
import { serve } from "../src/web/server.ts";
import { readFonts } from "./fonts.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";
import { sourceImport } from "./source-import.ts";

// Serves the database kept in the data folder, and the files kept beside it, on the loopback address only: the
// documents read, each beside what was read from it, and the jobs, each with what the business received and paid for
// it and the receipts recorded for it. It reads the fonts the pages use once, from their packages, and changes nothing
// but what the owner decides or says from its own pages; only an explicit import from Fontes starts an import command.
// Usage: node bin/serve.ts [--business <name>] [--port <n>] [--dry-run] [--question-model <slug>] [--agenda <file.ics>]
//   --business   the business whose view of a job's money its page shows, named in the rail; without it a job's page
//                shows the money as the business's own side, which the payments said from a document's page name
//   --question-model  allows explicit readings through the existing ChatGPT session, ignored in a dry run.
//   --agenda     an iCalendar export read only when opening Agenda, with that module enabled in Perfil.
//   --port       the port on 127.0.0.1, by default 4320; 0 takes any free one
//   --dry-run    serves the database of the folder WORK_LEDGER_DATA names, the one `npm run import -- --dry-run`
//                filled, never the real data folder.

const usage =
  "usage: node bin/serve.ts [--business <name>] [--port <n>] [--dry-run] [--question-model <slug>] [--agenda <file.ics>]";
let options: {
  readonly business: string | undefined;
  readonly port: number;
  readonly dryRun: boolean;
  readonly agenda: string | undefined;
  readonly model: string | undefined;
};
try {
  const { values } = parseArgs({
    options: {
      business: { type: "string" },
      agenda: { type: "string" },
      "question-model": { type: "string" },
      port: { type: "string", default: "4320" },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const port = Number(values.port);
  if (!/^\d{1,5}$/.test(values.port) || port > 65_535) {
    throw new Error(usage);
  }
  options = {
    business: values.business,
    port,
    dryRun: values["dry-run"],
    agenda: values.agenda,
    model: values["question-model"],
  };
} catch {
  console.error(usage);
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
if (options.dryRun) {
  print("Dry run: the database of the folder WORK_LEDGER_DATA names, never the real one.");
}

async function reader(model: string) {
  const reached = await reach(false);
  return modelQuestionReader(openClient(sessionOn(inFile(folder), reached), reached.fetch), model);
}

const calendar = options.agenda;
const running = await serve(store, {
  ...(calendar === undefined ? {} : { agenda: () => readCalendar(calendar) }),
  ...(!options.dryRun && options.model !== undefined ? { questionReader: await reader(options.model) } : {}),
  business: options.business,
  port: options.port,
  file: (hash) => keptFile(attachments, hash),
  fonts: readFonts(),
  importer: sourceImport(options.dryRun),
});
print(`work-ledger serves the kept database at ${running.url}`);
print("Press Ctrl+C to stop.");

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void running.close().then(() => {
      store.close();
      process.exit(0);
    });
  });
}

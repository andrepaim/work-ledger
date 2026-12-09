import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openClient } from "../src/extraction/chatgpt/client.ts";
import { inFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { modelReader } from "../src/extraction/reader.ts";
import { checkReadings } from "../src/extraction/reading-check.ts";
import { readingRoutes } from "../test/extraction/reading-stand-in.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";

// Reads the seven invented documents of test/extraction/fixtures/ with the model on the operator's own ChatGPT plan, on
// the sign-in `npm run sign-in` kept, and prints each reading and a verdict on its kind, total and day, and for some on
// the number of its items, their sum and its remarks. It opens no browser and does not sign out. Prints no token, code
// or account detail. Not part of the checks: it needs the owner's sign-in.
// Usage: node bin/check-reading.ts [--model <slug>] [--dry-run]
//   --dry-run   a scripted stand-in on 127.0.0.1 answers for OpenAI, and nothing leaves the machine; the sign-in is the
//               one kept in the folder WORK_LEDGER_DATA names, never the real data folder.

let options: { readonly model: string | undefined; readonly dryRun: boolean };
try {
  const { values } = parseArgs({
    options: { model: { type: "string" }, "dry-run": { type: "boolean", default: false } },
  });
  options = { model: values.model, dryRun: values["dry-run"] };
} catch {
  console.error("usage: node bin/check-reading.ts [--model <slug>] [--dry-run]");
  process.exit(2);
}

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../test/extraction/fixtures/${name}`, import.meta.url)));
const folder = folderOrExit(options.dryRun);
const reached = await reach(options.dryRun, options.dryRun ? readingRoutes(fixture) : {});
const session = sessionOn(inFile(folder), reached);
const client = openClient(session, reached.fetch);

const interrupt = new AbortController();
process.once("SIGINT", () => {
  print("Interrupted. Press Ctrl-C again to stop at once.");
  interrupt.abort();
});

const passed = await checkReadings({
  session,
  client,
  reader: (model) => modelReader(client, model),
  load: fixture,
  model: options.model,
  print,
  signal: interrupt.signal,
});
await reached.close();
process.exit(interrupt.signal.aborted ? 130 : passed ? 0 : 1);

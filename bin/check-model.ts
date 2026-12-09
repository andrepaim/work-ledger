import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { openClient } from "../src/extraction/chatgpt/client.ts";
import { inFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { inMemory } from "../src/extraction/chatgpt/session.ts";
import { probe } from "../src/extraction/probe.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";

// Tries the model on the operator's own ChatGPT plan: signs in through the browser, lists the models, and asks for the
// total of the invented receipt in test/extraction/fixtures/ as text, as an inline PNG and as an inline PDF, and with a
// schema, printing a verdict for each. The sign-in lives in memory only and is revoked at the end, also after a failure
// or Ctrl-C. With --kept it uses the sign-in `npm run sign-in` kept instead, opens no browser and does not sign out.
// Prints no token, code or account detail. Not part of the checks: it needs the owner's sign-in.
// Usage: node bin/check-model.ts [--model <slug>] [--kept] [--dry-run]
//   --dry-run   a scripted stand-in on 127.0.0.1 answers for OpenAI, and nothing leaves the machine; with --kept, the
//               sign-in is kept in the folder WORK_LEDGER_DATA names, never in the real data folder.

let options: { readonly model: string | undefined; readonly kept: boolean; readonly dryRun: boolean };
try {
  const { values } = parseArgs({
    options: {
      model: { type: "string" },
      kept: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
  });
  options = { model: values.model, kept: values.kept, dryRun: values["dry-run"] };
} catch {
  console.error("usage: node bin/check-model.ts [--model <slug>] [--kept] [--dry-run]");
  process.exit(2);
}

const fixture = (name: string) => readFileSync(new URL(`../test/extraction/fixtures/${name}`, import.meta.url));
const keeper = options.kept ? inFile(folderOrExit(options.dryRun)) : inMemory();
const reached = await reach(options.dryRun);
const session = sessionOn(keeper, reached);

const interrupt = new AbortController();
process.once("SIGINT", () => {
  print(
    options.kept
      ? "Interrupted. Press Ctrl-C again to stop at once."
      : "Interrupted: signing out. Press Ctrl-C again to stop at once.",
  );
  interrupt.abort();
});

const passed = await probe({
  session,
  client: openClient(session, reached.fetch),
  receipt: { png: fixture("receipt.png"), pdf: fixture("receipt.pdf") },
  model: options.model,
  print,
  signal: interrupt.signal,
  kept: options.kept,
});
await reached.close();
process.exit(interrupt.signal.aborted ? 130 : passed ? 0 : 1);

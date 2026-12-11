import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { checkAsks } from "../src/extraction/asks-live-check.ts";
import { openClient } from "../src/extraction/chatgpt/client.ts";
import { inFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { modelConversationReader } from "../src/extraction/conversation-reader.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";

// Reads what the three invented days of conversation of test/extraction/fixtures/days/ ask, with the model on the
// operator's own ChatGPT plan, on the sign-in `npm run sign-in` kept, and prints for each day the text sent and the
// asks read, or the problem by its name. It opens no browser and does not sign out. Prints no token, code or account
// detail. Not part of the checks: it needs the owner's sign-in.
// Usage: node bin/check-asks.ts [--model <slug>]

let model: string | undefined;
try {
  const { values } = parseArgs({ options: { model: { type: "string" } } });
  model = values.model;
} catch {
  console.error("usage: node bin/check-asks.ts [--model <slug>]");
  process.exit(2);
}

const folder = folderOrExit(false);
const reached = await reach(false);
const session = sessionOn(inFile(folder), reached);
const client = openClient(session, reached.fetch);

const interrupt = new AbortController();
process.once("SIGINT", () => {
  print("Interrupted. Press Ctrl-C again to stop at once.");
  interrupt.abort();
});

const read = await checkAsks({
  session,
  client,
  reader: (chosen) => modelConversationReader(client, chosen),
  load: (name) => readFileSync(new URL(`../test/extraction/fixtures/days/${name}`, import.meta.url), "utf8"),
  model,
  print,
  signal: interrupt.signal,
});
await reached.close();
process.exit(interrupt.signal.aborted ? 130 : read ? 0 : 1);

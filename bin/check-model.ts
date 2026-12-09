import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { openClient } from "../src/extraction/chatgpt/client.ts";
import { inMemory, openSession } from "../src/extraction/chatgpt/session.ts";
import { opener, probe } from "../src/extraction/probe.ts";
import { standIn } from "../test/extraction/stand-in.ts";

// Tries the model on the operator's own ChatGPT plan: signs in through the browser, lists the models, and asks for the
// total of the invented receipt in test/extraction/fixtures/ as text, as an inline PNG and as an inline PDF, and with a
// schema, printing a verdict for each. The sign-in lives in memory only and is revoked at the end, also after a failure
// or Ctrl-C. Prints no token, code or account detail. Not part of the checks: it needs the owner's sign-in.
// Usage: node bin/check-model.ts [--model <slug>] [--dry-run]
//   --dry-run   a scripted stand-in on 127.0.0.1 answers for OpenAI, and nothing leaves the machine.

/**
 * Opens `url` in the browser with the first of `commands` this machine has; the printed address is enough otherwise.
 * Under WSL the browser is Windows's, which `wslview` or `explorer.exe` opens and which reaches 127.0.0.1 here.
 */
function launch(url: string, commands: readonly string[] = ["wslview", "explorer.exe", "xdg-open"]): void {
  const [command, ...others] = commands;
  if (command === undefined) {
    console.log("No browser could be opened here: open the address above by hand.");
    return;
  }
  const child = spawn(command, [url], { stdio: "ignore", detached: true });
  child.on("error", () => launch(url, others));
  child.unref();
}

let options: { readonly model: string | undefined; readonly dryRun: boolean };
try {
  const { values } = parseArgs({
    options: { model: { type: "string" }, "dry-run": { type: "boolean", default: false } },
  });
  options = { model: values.model, dryRun: values["dry-run"] };
} catch {
  console.error("usage: node bin/check-model.ts [--model <slug>] [--dry-run]");
  process.exit(2);
}

const fixture = (name: string) => readFileSync(new URL(`../test/extraction/fixtures/${name}`, import.meta.url));
const print = (line: string) => console.log(line);
const stand = options.dryRun ? await standIn({ now: Date.now }) : undefined;
if (stand !== undefined) {
  print("Dry run: a scripted stand-in on 127.0.0.1 answers for OpenAI. Nothing leaves this machine.");
}
const session = openSession({
  fetch: stand?.fetch ?? fetch,
  now: Date.now,
  random: () => randomBytes(32).toString("base64url"),
  open: opener(print, stand?.browser() ?? ((url) => launch(url))),
  wait: (ms) => sleep(ms, undefined, { ref: false }),
  hostId: `urn:uuid:${randomUUID()}`,
  keeper: inMemory(),
});

const interrupt = new AbortController();
process.once("SIGINT", () => {
  print("Interrupted: signing out. Press Ctrl-C again to stop at once.");
  interrupt.abort();
});

const passed = await probe({
  session,
  client: openClient(session, stand?.fetch ?? fetch),
  receipt: { png: fixture("receipt.png"), pdf: fixture("receipt.pdf") },
  model: options.model,
  print,
  signal: interrupt.signal,
});
await stand?.close();
process.exit(interrupt.signal.aborted ? 130 : passed ? 0 : 1);

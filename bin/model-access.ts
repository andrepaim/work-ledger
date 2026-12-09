import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { Fetch } from "../src/extraction/chatgpt/http.ts";
import { type Keeper, openSession, type Session } from "../src/extraction/chatgpt/session.ts";
import { dataFolder, dryRunFolder } from "../src/extraction/data-folder.ts";
import { opener } from "../src/extraction/probe.ts";
import { type Route, standIn } from "../test/extraction/stand-in.ts";

// What the programs that reach the model share: the OpenAI they talk to, the browser, the data folder and the session.

/** The OpenAI a program talks to: the real one, or on a dry run the scripted stand-in on 127.0.0.1. */
export type Reach = {
  readonly fetch: Fetch;
  readonly browser: (url: string) => void;
  readonly close: () => Promise<void>;
};

export const print = (line: string) => console.log(line);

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

/** OpenAI, or on a dry run the stand-in, which says so first and answers as `routes` say where they say. */
export async function reach(dryRun: boolean, routes: Readonly<Record<string, Route>> = {}): Promise<Reach> {
  if (!dryRun) {
    return { fetch, browser: (url) => launch(url), close: async () => undefined };
  }
  const stand = await standIn({ now: Date.now, routes });
  print("Dry run: a scripted stand-in on 127.0.0.1 answers for OpenAI. Nothing leaves this machine.");
  return { fetch: stand.fetch, browser: stand.browser(), close: stand.close };
}

/**
 * The data folder the real environment names, or on a dry run the one `WORK_LEDGER_DATA` names and never the real one.
 * A program that cannot name it says why and stops.
 */
export function folderOrExit(dryRun: boolean): string {
  const folder = dryRun ? dryRunFolder(process.env) : dataFolder(process.env);
  if (folder.ok) {
    return folder.value;
  }
  console.error(
    folder.refusal.problem === "dry-run-needs-its-own-folder"
      ? "A dry run keeps its invented sign-in only in a folder of its own: set WORK_LEDGER_DATA to one, such as a new temporary folder, that is not the real data folder."
      : `${folder.refusal.variable} must be an absolute path to name the data folder.`,
  );
  process.exit(2);
}

/** A session on `keeper` that reaches OpenAI through `reached`, printing the sign-in address before opening it. */
export function sessionOn(keeper: Keeper, reached: Reach): Session {
  return openSession({
    fetch: reached.fetch,
    now: Date.now,
    random: () => randomBytes(32).toString("base64url"),
    open: opener(print, reached.browser),
    wait: (ms) => sleep(ms, undefined, { ref: false }),
    hostId: () => `urn:uuid:${randomUUID()}`,
    keeper,
  });
}

import { parseArgs } from "node:util";
import { inFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { signOut } from "../src/extraction/sign-in.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";

// Signs out: revokes the kept sign-in at OpenAI and removes it from the data folder's sign-in.json, keeping only this
// host's id and its registration for the next sign-in. Says whether OpenAI confirmed the revocation.
// Usage: node bin/sign-out.ts [--dry-run]
//   --dry-run   a scripted stand-in on 127.0.0.1 answers for OpenAI, on the sign-in kept in the folder WORK_LEDGER_DATA
//               names, never in the real data folder.

let dryRun: boolean;
try {
  const { values } = parseArgs({ options: { "dry-run": { type: "boolean", default: false } } });
  dryRun = values["dry-run"];
} catch {
  console.error("usage: node bin/sign-out.ts [--dry-run]");
  process.exit(2);
}

const keeper = inFile(folderOrExit(dryRun));
const reached = await reach(dryRun);
const signedOut = await signOut({ session: sessionOn(keeper, reached), print });
await reached.close();
process.exit(signedOut ? 0 : 1);

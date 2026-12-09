import { parseArgs } from "node:util";
import { inFile, signInFile } from "../src/extraction/chatgpt/file-keeper.ts";
import { signIn, signInStatus } from "../src/extraction/sign-in.ts";
import { folderOrExit, print, reach, sessionOn } from "./model-access.ts";

// Signs in with ChatGPT through the browser and keeps the sign-in in the data folder's sign-in.json, which only its
// owner can read, so that later programs use the plan without a browser. A kept sign-in that still works is left as it
// is unless --again is given; one about to be replaced is revoked first. Prints where the sign-in is kept, never a
// token. Not part of the checks: it needs the owner's sign-in.
// Usage: node bin/sign-in.ts [--again | --status] [--dry-run]
//   --status    says whether a sign-in is kept, whether its file may be used, and when its access token expires,
//               asking OpenAI nothing.
//   --dry-run   a scripted stand-in on 127.0.0.1 answers for OpenAI, and the invented sign-in is kept in the folder
//               WORK_LEDGER_DATA names, never in the real data folder.

const usage = "usage: node bin/sign-in.ts [--again | --status] [--dry-run]";
let options: { readonly again: boolean; readonly status: boolean; readonly dryRun: boolean };
try {
  const { values } = parseArgs({
    options: {
      again: { type: "boolean", default: false },
      status: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
    },
  });
  options = { again: values.again, status: values.status, dryRun: values["dry-run"] };
} catch {
  console.error(usage);
  process.exit(2);
}
if (options.again && options.status) {
  console.error(usage);
  process.exit(2);
}

const folder = folderOrExit(options.dryRun);
const keeper = inFile(folder);
if (options.status) {
  process.exit(signInStatus({ keeper, file: signInFile(folder), now: Date.now(), print }) ? 0 : 1);
}

const reached = await reach(options.dryRun);
const interrupt = new AbortController();
process.once("SIGINT", () => {
  print("Interrupted. Press Ctrl-C again to stop at once.");
  interrupt.abort();
});
const signedIn = await signIn({
  session: sessionOn(keeper, reached),
  file: signInFile(folder),
  again: options.again,
  print,
  signal: interrupt.signal,
});
await reached.close();
process.exit(interrupt.signal.aborted ? 130 : signedIn ? 0 : 1);

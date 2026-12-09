import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runner } from "../src/connectors/run.ts";
import {
  type FetchProblem,
  fetchAttachment,
  fetchTimeoutSeconds,
  listConversations,
  preflight,
  readConversation,
} from "../src/connectors/wacli.ts";
import type { Message } from "../src/core/conversation.ts";
import { type ConversationIntakeRefusal, conversationImporter } from "../src/intake/conversations.ts";
import { openStore } from "../src/store/store.ts";

// Tries the conversation connector on this machine's wacli, in its read-only mode: the preflight, the list of
// conversations, and the read of one of them over the 30 days up to its last message, which it then imports twice into
// a database in memory, and the fetch of the attachments of its first images, documents and audio messages into a new
// folder under the system's temporary directory, which it deletes with everything in it before it ends. Prints only
// counts and facts about the read, the imports and the fetches: never a text, a name, a phone number, an id, a time of
// a conversation, a file name, a path, a hash or a mime type. Not part of the checks: CI has no wacli.
// Usage: node bin/check-wacli.ts [position [fetches]]   the conversation's position in the list of direct and group
// conversations, most recent first, counted from 1, by default the first; and how many attachments to fetch at most,
// by default 5.

const days = 30;
const fetchedKinds: readonly string[] = ["image", "document", "audio"];

/** The problem in words that carry nothing from the data. wacli's message is left out: it can name a chat or a path. */
function described(problem: FetchProblem): string {
  switch (problem.problem) {
    case "refused":
      return "refused by wacli";
    case "unexpected-answer":
      return `unexpected answer in the field ${problem.field}`;
    case "invalid-range":
      return `the range's ${problem.field} is not a whole-second UTC instant after its start`;
    case "incomplete":
      return `incomplete: ${problem.reason}`;
    case "unavailable":
    case "download-failed":
      return `${problem.problem} with status ${problem.status}`;
    default:
      return problem.problem;
  }
}

/** Where an import stopped, in the same words. The message a refusal names is left out. */
function stopped(refusal: ConversationIntakeRefusal): string {
  switch (refusal.step) {
    case "start":
      return "another import is running";
    case "read":
      return described(refusal.problem);
    case "record":
      return `what was read does not hold together: ${refusal.refusal.reason}`;
  }
}

function instant(time: number): string {
  return new Date(Math.floor(time / 1000) * 1000).toISOString().replace(".000Z", "Z");
}

/** Counts by what they count, as `image 3, audio 1`, or with another separator. */
function tally(counts: ReadonlyMap<string, number>, separator = " "): string {
  return [...counts].map(([what, count]) => `${what}${separator}${count}`).join(", ") || "none";
}

function byKind(messages: readonly Message[]): string {
  const counts = new Map<string, number>();
  for (const { attachment } of messages) {
    if (attachment !== undefined) {
      counts.set(attachment.kind, (counts.get(attachment.kind) ?? 0) + 1);
    }
  }
  return tally(counts);
}

const [argument, fetchesArgument, ...rest] = process.argv.slice(2);
const position = argument === undefined ? 1 : Number(argument);
const fetches = fetchesArgument === undefined ? 5 : Number(fetchesArgument);
if (
  !Number.isSafeInteger(position) ||
  position < 1 ||
  !Number.isSafeInteger(fetches) ||
  fetches < 0 ||
  rest.length > 0
) {
  console.error(
    "usage: node bin/check-wacli.ts [position [fetches]]   with position counted from 1 and fetches 0 or more",
  );
  process.exit(2);
}
const run = runner("wacli");

const checked = await preflight(run);
if (!checked.ok) {
  console.log(`preflight: ${described(checked.refusal)}`);
  process.exit(1);
}
console.log("preflight: ok, wacli runs in its read-only mode and is signed in");
console.log(`archive last synchronised: ${checked.value.syncedAt ?? "never"}`);

const listing = await listConversations(run);
if (!listing.ok) {
  console.log(`list: ${described(listing.refusal)}`);
  process.exit(1);
}
const { conversations, leftOut } = listing.value;
const count = (kind: string) => conversations.filter((each) => each.kind === kind).length;
console.log(`conversations listed: ${conversations.length} (direct ${count("dm")}, group ${count("group")})`);
console.log(
  `conversations left out: newsletter ${leftOut.newsletter}, broadcast ${leftOut.broadcast}, unknown ${leftOut.unknown}`,
);

const chosen = conversations[position - 1];
if (chosen === undefined) {
  console.log(`no conversation at position ${position}`);
  process.exit(1);
}
const end = chosen.lastMessageAt === undefined ? Date.now() : Date.parse(chosen.lastMessageAt) + 1000;
console.log(
  `reading conversation ${position}, a ${chosen.kind === "dm" ? "direct one" : "group"}, over the ${days} days up to its last message`,
);

const range = { conversation: chosen.id, from: instant(end - days * 24 * 60 * 60 * 1000), to: instant(end) };
const reading = await readConversation(run, range);
if (!reading.ok) {
  console.log(`read: ${described(reading.refusal)}`);
  process.exit(1);
}
const { pages, rows, messages, leftOut: notKept } = reading.value;
const withAttachment = messages.filter((message) => message.attachment !== undefined);
console.log(`pages read: ${pages}`);
console.log(`rows read: ${rows}`);
console.log(
  `messages kept: ${messages.length}, of which with text ${messages.filter((each) => each.text !== undefined).length}`,
);
console.log(`with an attachment: ${withAttachment.length} (${byKind(messages)})`);
console.log(
  `attachments already on this machine: ${withAttachment.filter((each) => each.attachment?.onMachine).length}`,
);
console.log(
  `left out: ${rows - messages.length} (reaction ${notKept.reaction}, revoked ${notKept.revoked}, deleted for me ${notKept.deletedForMe}, sticker ${notKept.sticker}, empty ${notKept.empty})`,
);

const store = openStore(":memory:");
const importConversation = conversationImporter(store, run);
for (const id of ["first", "second"]) {
  const made = await importConversation({ id, ...range, at: new Date().toISOString() });
  if (!made.ok) {
    console.log(`import ${id}: ${stopped(made.refusal)}`);
    process.exit(1);
  }
  const { added, changed, missing, returned } = made.value.result;
  console.log(`import ${id}: added ${added}, changed ${changed}, missing ${missing}, returned ${returned}`);
}
console.log(`observations kept: ${store.read().conversations.observations.length}`);
store.close();

const toFetch = messages
  .filter(({ attachment }) => attachment !== undefined && fetchedKinds.includes(attachment.kind))
  .slice(0, fetches);
console.log(`fetching the attachments of ${toFetch.length} messages (image, document or audio), at most ${fetches}`);
const folder = mkdtempSync(join(tmpdir(), "work-ledger-attachments-"));
try {
  const fetchRun = runner("wacli", { timeoutMs: (fetchTimeoutSeconds + 60) * 1000 });
  const failures = new Map<string, number>();
  const hashes = new Set<string>();
  let fetched = 0;
  let bytes = 0;
  for (const message of toFetch) {
    const outcome = await fetchAttachment(fetchRun, message, folder);
    if (outcome.ok) {
      fetched += 1;
      bytes += outcome.value.bytes;
      hashes.add(outcome.value.hash);
    } else {
      const what = described(outcome.refusal);
      failures.set(what, (failures.get(what) ?? 0) + 1);
    }
  }
  console.log(`fetched: ${fetched}, ${bytes} bytes in all, ${hashes.size} distinct contents`);
  console.log(`not fetched: ${toFetch.length - fetched} (${tally(failures, ": ")})`);
  console.log(`files in the folder: ${readdirSync(folder).length}`);
} finally {
  rmSync(folder, { recursive: true, force: true });
  console.log(`attachments folder deleted: ${!existsSync(folder)}`);
}

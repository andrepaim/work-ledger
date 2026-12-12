import type { Listing, Problem } from "../connectors/wacli.ts";
import type { ConversationImport } from "../core/conversation.ts";
import { dayIn, type PeriodRefusal } from "../core/days.ts";
import type { ItemProposalReport } from "../core/item-proposals.ts";
import type { Outcome } from "../core/outcome.ts";
import type { Proposal } from "../core/proposals.ts";
import type { WhoIsWhoReport } from "../core/who-is-who.ts";
import type { KeptStoreProblem } from "../store/kept-store.ts";
import type { AttachmentFetchReport } from "./attachments.ts";
import type { ConversationRunRefusal, ConversationRunReports, ConversationRunSteps } from "./conversation-run.ts";
import type { ConversationIntakeRefusal } from "./conversations.ts";
import type { DayReadingRefusal, DayReadingReport } from "./day-readings.ts";
import type { AttachmentReadingReport } from "./readings.ts";

// What `npm run conversations` and `npm run import` print, in words a person can read, and what proposing who is who
// came to, which `npm run import:bank` prints too. A run is told in counts only: what each report holds, and never a
// name, text, amount, id, hash or path of anything imported or read, which the reports do not hold either. wacli's own
// message is left out of a problem: it can name a conversation or a path. The list of conversations is the operator's
// own, printed to their own terminal for them to choose one.

/** Counts by what they count, as `receipt 2, quote 1`, each named by `name`, or `none`. */
function tally(
  counts: Readonly<Partial<Record<string | number, number>>>,
  name: (what: string) => string = (what) => what,
): string {
  return (
    Object.entries(counts)
      .map(([what, count]) => `${name(what)} ${count}`)
      .join(", ") || "none"
  );
}

function importLines({ rows, syncedAt, result, leftOut }: ConversationImport): readonly string[] {
  return [
    `Imported ${rows} rows of the period from wacli, whose archive was ${syncedAt === undefined ? "never synchronised" : `last synchronised at ${syncedAt}`}.`,
    `  Messages: ${result.added} new, ${result.changed} changed, ${result.missing} no longer there, ${result.returned} back again.`,
    `  Left out, not being messages: reactions ${leftOut.reaction}, revoked ${leftOut.revoked}, deleted for you ${leftOut.deletedForMe}, stickers ${leftOut.sticker}, with neither text nor media ${leftOut.empty}.`,
  ];
}

function fetchLines(report: AttachmentFetchReport): readonly string[] {
  return [
    `Fetched ${report.fetched} of the ${report.toFetch} attachments to fetch.`,
    `  No longer served by WhatsApp, to try again later: ${tally(report.unavailable, (status) => `status ${status}`)}.`,
    `  Not fetched for now, to try again later: ${tally(report.notFetched)}. Not recorded: ${report.notRecorded}. Left for a later run: ${report.left}.`,
    ...(report.stopped === undefined
      ? []
      : [`  Stopped: wacli cannot be used as it is (${report.stopped}). What was fetched is read all the same.`]),
  ];
}

function readLines(report: AttachmentReadingReport): readonly string[] {
  return [
    `Of the ${report.toRead} files to read, read: ${tally(report.read)}.`,
    `  Can never be sent: ${tally(report.unsupported)}. Answers that were not readings, to try again later: ${tally(report.failed)}.`,
    `  Not read for now, to try again later: ${tally(report.notRead)}. Not recorded: ${report.notRecorded}. Left for a later run: ${report.left}.`,
    ...stoppedReading(report.stopped),
  ];
}

function stoppedReading(stopped: AttachmentReadingReport["stopped"]): readonly string[] {
  const rest = "What was read is proposed, and a later run reads the rest.";
  if (stopped === undefined) {
    return [];
  }
  return [
    stopped === "cancelled"
      ? `  Interrupted. ${rest}`
      : `  Stopped: the model cannot be used now (${stopped}). ${rest}`,
  ];
}

/**
 * What reading the days of a period came to, in counts only: the days with messages, those read now with their asks by
 * kind, those already read on what they say now, the answers that were not what a day asks, by problem, and of them
 * those a check refused, by check, the days not read for now, those not recorded, those left for a later run, when the
 * run was asked to read again the days a check refused how many it read again for that reason, and why the reading
 * stopped, when it did.
 */
export function dayLines(report: DayReadingReport): readonly string[] {
  return [
    `Of the ${report.days} days of the period with messages, read: ${report.read}, with asks: ${tally(report.asks)}. Already read on what they say now: ${report.current}.`,
    `  Answers that were not what a day asks: ${tally(report.failed)}; refused by a check, read again only once the day changes or when asked to: ${tally(report.refused)}.`,
    `  Not read for now, to try again later: ${tally(report.notRead)}. Not recorded: ${report.notRecorded}. Left for a later run: ${report.left}.`,
    ...(report.again === undefined
      ? []
      : [`  Read again as asked, a check having refused them on the same text: ${report.again}.`]),
    ...stoppedDays(report.stopped),
  ];
}

function stoppedDays(stopped: DayReadingReport["stopped"]): readonly string[] {
  const rest = "What was read is kept, and a later run reads the rest.";
  if (stopped === undefined) {
    return [];
  }
  return [
    stopped === "cancelled"
      ? `  Interrupted. ${rest}`
      : `  Stopped: the model cannot be used now (${stopped}). ${rest}`,
  ];
}

/** Why a reading of days read nothing, in words that carry nothing of the data but a day and the names of a check and a field. */
export function dayRefusalWords(refusal: DayReadingRefusal): string {
  return refusal.reason === "another-day-reading-running"
    ? "another reading of days is running"
    : `what is kept as the reading of the day ${refusal.day} no longer passes the check ${refusal.check}, at ${refusal.field}; no day was read`;
}

/**
 * What `npm run read:days` says of its reading of days: what the reading came to, as a run says it, or that nothing was
 * read, and why.
 */
export function readDaysLines(answer: Outcome<DayReadingReport, DayReadingRefusal>): readonly string[] {
  return answer.ok ? dayLines(answer.value) : [`Nothing was read: ${dayRefusalWords(answer.refusal)}.`];
}

function proposeLines(report: ItemProposalReport): readonly string[] {
  return [
    `Proposed ${report.proposed} items from the ${report.readings} documents read in the period, and ${report.alreadyProposed} were proposed already.`,
    `  Not proposed, for a person to look at: ${tally(report.notProposed)}.`,
  ];
}

/**
 * What proposing who is who came to, in counts only, after a conversation's run and after the bank's import alike: the
 * entries of everyone looked at; the suggestions made now, by rule; those proposed already; the entries left out
 * because their name fits more than one; and how many proposals of who is who among `proposals` wait for a decision,
 * suggested or left pending. A proposal of who is who is told by its id, which starts with `who-is-who:`, as the core
 * names every proposal of who is who and no other.
 */
export function whoIsWhoLines(report: WhoIsWhoReport, proposals: readonly Proposal[]): readonly string[] {
  const waiting = proposals.filter((each) => waits(each) && each.id.startsWith("who-is-who:")).length;
  return [
    `Looked for who is who among the ${report.entries} entries of everyone the business deals with: ${total(report.proposed)} suggestions made now (${tally(report.proposed)}), and ${total(report.alreadyProposed)} were proposed already.`,
    `  Left out, their name fitting more than one entry: ${report.fitsMoreThanOne}.`,
    `  ${waiting} proposals of who is who wait for a decision in the database.`,
  ];
}

function total(counts: Readonly<Record<string, number>>): number {
  return Object.values(counts).reduce((sum, count) => sum + count, 0);
}

/** Whether a proposal waits for a decision: suggested, or left pending. */
function waits(proposal: Proposal): boolean {
  return proposal.state === "suggested" || proposal.state === "pending";
}

/**
 * The steps of a run as `steps` makes them, each of which prints with `print` what it is about to do and, once it
 * ends, what its report holds, and for who is who also how many of the database's `proposals` wait; a step that
 * refuses prints no more, and the end of the run says why. Each gives what the step gave.
 */
export function reportingSteps(
  steps: ConversationRunSteps,
  print: (line: string) => void,
  proposals: () => readonly Proposal[],
): ConversationRunSteps {
  function told<Value, Refusal>(outcome: Outcome<Value, Refusal>, lines: (value: Value) => readonly string[]) {
    for (const line of outcome.ok ? lines(outcome.value) : []) {
      print(line);
    }
    return outcome;
  }
  return {
    importConversation: async (request) => {
      print("Importing the period's messages from wacli...");
      return told(await steps.importConversation(request), importLines);
    },
    fetchAttachments: async (request) => {
      print("Fetching their attachments...");
      return told(await steps.fetchAttachments(request), fetchLines);
    },
    readAttachments: async (request) => {
      print("Reading the fetched files with the model...");
      return told(await steps.readAttachments(request), readLines);
    },
    proposeItems: (request) => {
      print("Proposing an item from each receipt read...");
      return told(steps.proposeItems(request), proposeLines);
    },
    proposeWhoIsWho: () => {
      print("Proposing who is who from everything kept...");
      const report = steps.proposeWhoIsWho();
      for (const line of whoIsWhoLines(report, proposals())) {
        print(line);
      }
      return report;
    },
    readDays: async (request) => {
      print("Reading what each day of the period asks, with the model...");
      return told(await steps.readDays(request), dayLines);
    },
  };
}

/**
 * What the end of a run says: the step that stopped it and why, when one did, and how many of the database's proposals
 * wait for a decision, suggested or left pending.
 */
export function endLines(
  answer: Outcome<ConversationRunReports, ConversationRunRefusal>,
  proposals: readonly Proposal[],
): readonly string[] {
  const waiting = proposals.filter(waits).length;
  return [
    ...(answer.ok ? [] : [stoppedAt(answer.refusal)]),
    `${waiting} proposals wait for a decision in the database.`,
  ];
}

function stoppedAt(refusal: ConversationRunRefusal): string {
  switch (refusal.step) {
    case "start":
      return "The job is blank: name the job the items are for. Nothing ran.";
    case "import":
      return `The run stopped at the import: ${importRefusalWords(refusal.refusal)}. Nothing was fetched, read or proposed.`;
    case "fetch":
      return "The run stopped at the fetch: another fetch of attachments is running. Nothing was read or proposed.";
    case "read":
      return "The run stopped at the reading: another reading of files is running. Nothing was proposed.";
    case "propose":
      return "The run stopped at the proposing: the job is blank.";
    case "days":
      return `The run stopped at the reading of the days: ${dayRefusalWords(refusal.refusal)}.`;
  }
}

function importRefusalWords(refusal: ConversationIntakeRefusal): string {
  switch (refusal.step) {
    case "start":
      return "another import of a conversation is running";
    case "read":
      return `wacli could not be read: ${problemWords(refusal.problem)}`;
    case "record": {
      const { reason } = refusal.refusal;
      return `what wacli gave does not hold together: ${reason}${reason === "malformed-instant" ? ` (${refusal.refusal.field})` : ""}`;
    }
  }
}

/** Whether every step of a run ran, and neither the fetch nor a reading, of files or of days, stopped part-way. */
export function runEndedWell(answer: Outcome<ConversationRunReports, ConversationRunRefusal>): boolean {
  return (
    answer.ok &&
    answer.value.fetched.stopped === undefined &&
    answer.value.read.stopped === undefined &&
    answer.value.days.stopped === undefined
  );
}

/** A problem of wacli, in words that carry nothing of the data: its own message is left out. */
export function problemWords(problem: Problem): string {
  switch (problem.problem) {
    case "not-installed":
      return "wacli is not installed";
    case "no-answer":
      return "wacli did not answer in time";
    case "no-read-only-mode":
      return "this wacli has no read-only mode";
    case "not-signed-in":
      return "wacli is not signed in, or its session was revoked";
    case "refused":
      return "wacli refused";
    case "not-json":
      return "wacli answered with something that is not JSON";
    case "unexpected-answer":
      return `wacli gave an unexpected answer in the field ${problem.field}`;
    case "invalid-range":
      return `the range's ${problem.field} is not a whole-second instant before its end`;
    case "incomplete":
      return `the read is incomplete: ${problem.reason}`;
  }
}

/** Why the records in the data folder were not opened, with the path at fault and what to do. */
export function keptStoreWords({ problem, path }: KeptStoreProblem): string {
  switch (problem) {
    case "open-to-others":
      return `${path} is open to others: only you may read, write or enter it (chmod 700 for a folder, 600 for the database)`;
    case "not-a-folder":
      return `${path} is not a folder`;
    case "not-a-file":
      return `${path} is not a plain file`;
  }
}

/** Why a period has no range, by the option of `npm run import` at fault. */
export function periodWords(refusal: PeriodRefusal): string {
  switch (refusal.reason) {
    case "not-a-day":
      return `--${refusal.field} is not a day written as YYYY-MM-DD`;
    case "period-reversed":
      return "the period ends before it starts: --to is a day before --from";
    case "beyond-the-calendar":
      return `--${refusal.field} is beyond the years 0000 to 9999 that an instant can be written in`;
  }
}

/**
 * The direct and group conversations of a listing, one per line, most recent first: its position, counted from 1, its
 * kind, its name, the day of its last message in `zone`, and its id, which `npm run import` takes; then how many others
 * were left out, by kind.
 */
export function conversationLines(listing: Listing, zone: string): readonly string[] {
  const { conversations, leftOut } = listing;
  return [
    `${conversations.length} direct and group conversations, most recent first. Give the id at the end of a line to npm run import as --conversation.`,
    ...conversations.map(
      ({ id, kind, name, lastMessageAt }, index) =>
        `  ${index + 1}. ${kind === "dm" ? "direct" : "group"} ${name === undefined ? "with no name" : JSON.stringify(name)}, ${lastMessageAt === undefined ? "no message" : `last message on ${dayIn(lastMessageAt, zone)}`}: ${id}`,
    ),
    `Left out: newsletters ${leftOut.newsletter}, broadcast lists ${leftOut.broadcast}, of a kind wacli does not name ${leftOut.unknown}.`,
  ];
}

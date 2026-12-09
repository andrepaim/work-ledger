import type { Run } from "../connectors/run.ts";
import { type Fetched, type FetchProblem, fetchAttachment, preflight, type Range } from "../connectors/wacli.ts";
import { type AttachmentRecord, attachmentsToFetch, type Message, recordAttachment } from "../core/conversation.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Store } from "../store/store.ts";

/**
 * A run of fetches to make: the conversation's range whose attachments to fetch, when it is made, and at most how many
 * to fetch, if not all.
 */
export type AttachmentFetchRequest = Range & { readonly at: string; readonly limit?: number };

/**
 * The problems of a fetch that mean wacli cannot be used as it is: it is gone, it lacks the read-only mode, or it
 * answers in a way the connector does not know, which may not say that it recorded nothing. A run stops at the first.
 * Any other problem, but an attachment no longer served, may pass: it is counted, and the attachment is tried again by
 * a later run.
 */
const stopping: ReadonlySet<FetchProblem["problem"]> = new Set([
  "not-installed",
  "no-read-only-mode",
  "not-json",
  "unexpected-answer",
]);

/**
 * What a run did, in counts only: how many attachments the range had to fetch; how many it fetched and how many it
 * found no longer served, by status, both recorded; how many it did not fetch for a problem that may pass, by the
 * problem's name; how many it fetched or found unavailable that the records no longer allowed it to record; how many it
 * left for a later run, beyond the limit or after a stop; and the problem it stopped at, if it stopped.
 */
export type AttachmentFetchReport = {
  readonly toFetch: number;
  readonly fetched: number;
  readonly unavailable: Readonly<Partial<Record<number, number>>>;
  readonly notFetched: Readonly<Partial<Record<FetchProblem["problem"], number>>>;
  readonly notRecorded: number;
  readonly left: number;
  readonly stopped: FetchProblem["problem"] | undefined;
};

export type AttachmentFetchRefusal = { readonly reason: "another-fetch-running" };

/** Makes a run of fetches and says what it did. */
export type FetchAttachments = (
  request: AttachmentFetchRequest,
) => Promise<Outcome<AttachmentFetchReport, AttachmentFetchRefusal>>;

/**
 * The fetching of the attachments of a conversation's range into `folder`, asking wacli through `run`. The attachments
 * to fetch are worked out from what `store` holds; after the preflight they are fetched one after the other, those never
 * tried before those found unavailable, and each outcome is recorded in its own change as soon as it is known, so a run
 * cut short keeps what it did. A
 * run stops when wacli cannot be used, and asks nothing when there is nothing to fetch. While one run is going another
 * is refused at once.
 */
export function attachmentFetcher(store: Store, run: Run, folder: string): FetchAttachments {
  let running = false;
  return async (request) => {
    if (running) {
      return refused({ reason: "another-fetch-running" });
    }
    running = true;
    try {
      return accepted(await fetchAll(store, run, folder, request));
    } finally {
      running = false;
    }
  };
}

async function fetchAll(
  store: Store,
  run: Run,
  folder: string,
  request: AttachmentFetchRequest,
): Promise<AttachmentFetchReport> {
  const { conversation, from, to, at, limit } = request;
  const due = attachmentsToFetch(store.read().conversations, { source: "wacli", conversation, from, to });
  const chosen = due.slice(0, limit);
  let report: AttachmentFetchReport = {
    toFetch: due.length,
    fetched: 0,
    unavailable: {},
    notFetched: {},
    notRecorded: 0,
    left: due.length,
    stopped: undefined,
  };
  if (chosen.length === 0) {
    return report;
  }
  const checked = await preflight(run);
  if (!checked.ok) {
    return { ...report, stopped: checked.refusal.problem };
  }
  for (const message of chosen) {
    const fetched = await fetchAttachment(run, message, folder);
    if (!fetched.ok && stopping.has(fetched.refusal.problem)) {
      return { ...report, stopped: fetched.refusal.problem };
    }
    report = { ...counted(report, store, outcomeOf(message, fetched, at)), left: report.left - 1 };
  }
  return report;
}

/** What a fetch found that is recorded, or the name of the problem that leaves the attachment to a later run. */
function outcomeOf(
  message: Message,
  fetched: Outcome<Fetched, FetchProblem>,
  at: string,
): AttachmentRecord | FetchProblem["problem"] {
  const key = { source: message.source, conversation: message.conversation, message: message.message, at };
  if (fetched.ok) {
    return { ...key, state: "fetched", ...fetched.value };
  }
  const problem = fetched.refusal;
  return problem.problem === "unavailable" ? { ...key, state: "unavailable", status: problem.status } : problem.problem;
}

/** The report after an outcome, which is recorded first when it is one to record. */
function counted(
  report: AttachmentFetchReport,
  store: Store,
  outcome: AttachmentRecord | FetchProblem["problem"],
): AttachmentFetchReport {
  if (typeof outcome === "string") {
    return { ...report, notFetched: plusOne(report.notFetched, outcome) };
  }
  const changed = store.change((records) => {
    const conversations = recordAttachment(records.conversations, outcome);
    return conversations.ok ? accepted({ ...records, conversations: conversations.value }) : conversations;
  });
  if (!changed.ok) {
    return { ...report, notRecorded: report.notRecorded + 1 };
  }
  return outcome.state === "fetched"
    ? { ...report, fetched: report.fetched + 1 }
    : { ...report, unavailable: plusOne(report.unavailable, outcome.status) };
}

function plusOne<Key extends PropertyKey>(
  counts: Readonly<Partial<Record<Key, number>>>,
  key: Key,
): Readonly<Partial<Record<Key, number>>> {
  return { ...counts, [key]: (counts[key] ?? 0) + 1 };
}

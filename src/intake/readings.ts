import type { KeptFileProblem } from "../connectors/kept-files.ts";
import type { Range } from "../connectors/wacli.ts";
import { type FileToRead, filesToRead, type ReadingRecord, recordReading } from "../core/kept-readings.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { DocumentKind, Reading } from "../core/reading.ts";
import { largestDocument, type Reader, type Standing, standingOf } from "../extraction/reader.ts";
import type { Store } from "../store/store.ts";

/**
 * A run of readings to make: the conversation's range whose fetched files to read, when it is made, at most how many to
 * read, if not all, and a signal that interrupts it.
 */
export type AttachmentReadingRequest = Range & {
  readonly at: string;
  readonly limit?: number;
  readonly signal?: AbortSignal;
};

/** What stops a run: a problem that means the model access cannot be used, or `cancelled` when it was interrupted. */
type Stopping = Extract<Standing, { readonly standing: "access" }>["problem"];

/** Why a file was not read for now, and nothing was recorded: a problem that may pass, or one of the kept file. */
type Passing = Extract<Standing, { readonly standing: "may-pass" }>["problem"] | KeptFileProblem["problem"];

/**
 * What a run did, in counts only: how many files the range had to read; how many it read, by the kind of document,
 * `unknown` when the kind was absent or unreadable; how many it found can never be sent, by why, and how many answers
 * were not readings, by the problem, all three recorded; how many it did not read for a problem that may pass, or
 * because the kept file is missing or changed, by the name, recorded as nothing; how many outcomes the records no
 * longer allowed it to record; how many it left for a later run, beyond the limit or after a stop; and what it stopped
 * at, if it stopped: a problem of the model access, or `cancelled` when it was interrupted.
 */
export type AttachmentReadingReport = {
  readonly toRead: number;
  readonly read: Readonly<Partial<Record<DocumentKind | "unknown", number>>>;
  readonly unsupported: Readonly<
    Partial<Record<Extract<Standing, { readonly standing: "document" }>["problem"], number>>
  >;
  readonly failed: Readonly<Partial<Record<Extract<Standing, { readonly standing: "answer" }>["problem"], number>>>;
  readonly notRead: Readonly<Partial<Record<Passing, number>>>;
  readonly notRecorded: number;
  readonly left: number;
  readonly stopped: Stopping | undefined;
};

export type AttachmentReadingRefusal = { readonly reason: "another-reading-running" };

/** Makes a run of readings and says what it did. */
export type ReadAttachments = (
  request: AttachmentReadingRequest,
) => Promise<Outcome<AttachmentReadingReport, AttachmentReadingRefusal>>;

/** What reading one file came to: a reading, or the standing of what stopped it. */
type Attempt = Outcome<Reading, Standing | { readonly standing: "may-pass"; readonly problem: Passing }>;

/** What a run does after an attempt: stop, or record the outcome or count the name that leaves the file for later. */
type Step = { readonly stopped: Stopping } | { readonly outcome: ReadingRecord | Passing };

/**
 * The reading of the fetched files of a conversation's range with `reader`, each loaded by its hash through `file`, and
 * each outcome recorded as read by `model`, the slug of the model `reader` asks. The files to read are worked out from
 * what `store` holds; they are read one after the other, those never tried before those whose answer failed, and each
 * outcome is recorded in its own change as soon as it is known, so a run cut short keeps what it did. A file whose
 * fetch recorded a size above `largestDocument` is recorded as too large without being loaded. A run stops when the
 * model access cannot be used, or when it is interrupted; a problem the interruption caused is not counted. While one
 * run is going another is refused at once.
 */
export function attachmentReader(
  store: Store,
  reader: Reader,
  file: (hash: string) => Promise<Outcome<Uint8Array, KeptFileProblem>>,
  model: string,
): ReadAttachments {
  let running = false;

  async function attempt(each: FileToRead, signal: AbortSignal): Promise<Attempt> {
    if (each.bytes > largestDocument) {
      return refused({ standing: "document", problem: "document-too-large" });
    }
    const bytes = await file(each.hash);
    if (!bytes.ok) {
      return refused({ standing: "may-pass", problem: bytes.refusal.problem });
    }
    const outcome = await reader.read(bytes.value, signal);
    return outcome.ok ? outcome : refused(standingOf(outcome.refusal));
  }

  async function readAll(request: AttachmentReadingRequest): Promise<AttachmentReadingReport> {
    const { conversation, from, to, at, limit, signal = new AbortController().signal } = request;
    const { conversations, readings } = store.read();
    const due = filesToRead(conversations, readings, { source: "wacli", conversation, from, to });
    let report: AttachmentReadingReport = {
      toRead: due.length,
      read: {},
      unsupported: {},
      failed: {},
      notRead: {},
      notRecorded: 0,
      left: due.length,
      stopped: undefined,
    };
    for (const each of due.slice(0, limit)) {
      if (signal.aborted) {
        return { ...report, stopped: "cancelled" };
      }
      const step = stepOf(each.hash, await attempt(each, signal), signal.aborted, { model, at });
      if ("stopped" in step) {
        return { ...report, stopped: step.stopped };
      }
      report = { ...counted(report, store, step.outcome), left: report.left - 1 };
    }
    return report;
  }

  return async (request) => {
    if (running) {
      return refused({ reason: "another-reading-running" });
    }
    running = true;
    try {
      return accepted(await readAll(request));
    } finally {
      running = false;
    }
  };
}

/**
 * What a run does after attempting the file `hash`, by the standing of what came: it records a reading, a file that
 * can never be sent or an answer that failed; it stops at a problem of the access; and it counts a problem that may
 * pass, unless the run was interrupted, which is then taken to have caused it, and the run stops as cancelled.
 */
function stepOf(
  hash: string,
  attempted: Attempt,
  aborted: boolean,
  { model, at }: { readonly model: string; readonly at: string },
): Step {
  if (attempted.ok) {
    return { outcome: { hash, at, state: "read", reading: attempted.value, model } };
  }
  const { refusal } = attempted;
  switch (refusal.standing) {
    case "document":
      return { outcome: { hash, at, state: "unsupported", problem: refusal.problem } };
    case "answer":
      return { outcome: { hash, at, state: "failed", problem: refusal.problem, field: refusal.field, model } };
    case "access":
      return { stopped: refusal.problem };
    case "may-pass":
      return aborted ? { stopped: "cancelled" } : { outcome: refusal.problem };
  }
}

/** The report after an outcome, which is recorded first when it is one to record. */
function counted(
  report: AttachmentReadingReport,
  store: Store,
  outcome: ReadingRecord | Passing,
): AttachmentReadingReport {
  if (typeof outcome === "string") {
    return { ...report, notRead: plusOne(report.notRead, outcome) };
  }
  const changed = store.change((records) => {
    const readings = recordReading(records.readings, records.conversations, outcome);
    return readings.ok ? accepted({ ...records, readings: readings.value }) : readings;
  });
  if (!changed.ok) {
    return { ...report, notRecorded: report.notRecorded + 1 };
  }
  switch (outcome.state) {
    case "read":
      return { ...report, read: plusOne(report.read, kindOf(outcome.reading)) };
    case "unsupported":
      return { ...report, unsupported: plusOne(report.unsupported, outcome.problem) };
    case "failed":
      return { ...report, failed: plusOne(report.failed, outcome.problem) };
  }
}

function kindOf(reading: Reading): DocumentKind | "unknown" {
  return reading.kind.state === "read" ? reading.kind.value : "unknown";
}

function plusOne<Key extends PropertyKey>(
  counts: Readonly<Partial<Record<Key, number>>>,
  key: Key,
): Readonly<Partial<Record<Key, number>>> {
  return { ...counts, [key]: (counts[key] ?? 0) + 1 };
}

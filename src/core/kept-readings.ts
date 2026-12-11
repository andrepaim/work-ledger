import { attachmentRecordOf, type Conversations, clockInstant, inScope, type Scope, sha256 } from "./conversation.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import type { Reading } from "./reading.ts";

/** Why a file can never be sent to the reader as it is: it is empty, too large, or of a type the reader does not send. */
export type UnsupportedProblem = "empty-document" | "document-too-large" | "unsupported-document";

/**
 * Why the model's answer about a file was not a reading: it ended incomplete, it completed with no text, it is not
 * JSON, it is not of the schema's shape, or its content breaks a rule of a reading. The last two name a field.
 */
export type FailedProblem =
  | "answer-incomplete"
  | "answer-empty"
  | "answer-not-json"
  | "answer-of-another-shape"
  | "not-well-formed";

/**
 * What is known of reading one file, under the SHA-256 of its content in hex, so the same content sent twice or
 * forwarded is read once: read, into `reading`, by `model`, the slug of the model that read it; unsupported, as it can
 * never be sent as it is; or failed, as the model answered with something that is not a reading, with the problem and
 * the path of the field at fault when the problem names one. `at` is when it was read, found unsupported or last tried,
 * as the clock writes it: `2026-01-10T13:30:00.000Z`. A content with no record was not tried yet.
 */
export type ReadingRecord = { readonly hash: string; readonly at: string } & (
  | { readonly state: "read"; readonly reading: Reading; readonly model: string }
  | { readonly state: "unsupported"; readonly problem: UnsupportedProblem }
  | {
      readonly state: "failed";
      readonly problem: FailedProblem;
      readonly field: string | undefined;
      readonly model: string;
    }
);

/** How many files were read, how many failed, their answer not being a reading, and how many can never be sent. */
export type ReadingCounts = Readonly<Record<ReadingRecord["state"], number>>;

/** Where reading a file stands: not tried yet, its answer failed, it can never be sent, or it was read. */
export type ReadingState = "none" | ReadingRecord["state"];

/** What moves the reading of a file: the model reads it, its answer is not a reading, or the file cannot be sent. */
export type ReadingEvent = "read" | "answer-failed" | "found-unsupported";

/** Why an outcome of reading a file was not recorded: no fetched file has that content, a field is malformed, or the record is final. */
export type ReadingRefusal =
  | { readonly reason: "not-fetched" | "already-final" }
  | { readonly reason: "malformed"; readonly field: "hash" | "at" | "model" | "problem" | "field" };

/** The slug of a model, as a record keeps it: 1 to 100 printable ASCII characters with no space. */
export const modelSlug = /^[!-~]{1,100}$/;

/** A file to read: the SHA-256 of its content, and its size in bytes as the record of its fetch holds it. */
export type FileToRead = { readonly hash: string; readonly bytes: number };

type Rule = readonly [field: Extract<ReadingRefusal, { readonly reason: "malformed" }>["field"], holds: boolean];

/**
 * The lifecycle of reading a file: for each state, where each event leads. One not yet tried, or whose answer failed,
 * can be read, fail, or be found unsupported; a read or unsupported one is final. An event the chart does not list is
 * refused, except the same final outcome again, which changes nothing.
 */
export function readingChart(): Readonly<Record<ReadingState, Readonly<Partial<Record<ReadingEvent, ReadingState>>>>> {
  const tried = { read: "read", "answer-failed": "failed", "found-unsupported": "unsupported" } as const;
  return { none: tried, failed: tried, unsupported: {}, read: {} };
}

/**
 * Records an outcome of reading the file whose content is `record.hash`. The first outcome for a content adds its
 * record; a later one takes its place, as the chart allows: a read or unsupported record is final, and the same final
 * outcome again, a reading by the same model or the same problem of the document, changes nothing and keeps the first.
 * Refused when a field is malformed, when no attachment record of `conversations` is fetched with that content, or
 * when the outcome goes against a final record. A reading comes checked by the core and is not checked again.
 */
export function recordReading(
  readings: readonly ReadingRecord[],
  conversations: Conversations,
  record: ReadingRecord,
): Outcome<readonly ReadingRecord[], ReadingRefusal> {
  const field = malformedField(record);
  if (field !== undefined) {
    return refused({ reason: "malformed", field });
  }
  if (!conversations.attachments.some((each) => each.state === "fetched" && each.hash === record.hash)) {
    return refused({ reason: "not-fetched" });
  }
  const current = recordOf(readings, record.hash);
  if (current === undefined) {
    return accepted([...readings, record]);
  }
  if (current.state === "failed") {
    return accepted(readings.map((each) => (each === current ? record : each)));
  }
  return sameOutcome(current, record) ? accepted(readings) : refused({ reason: "already-final" });
}

/** How many of `readings` are of each outcome: read, failed or unsupported. */
export function readingCounts(readings: readonly ReadingRecord[]): ReadingCounts {
  const count = (state: ReadingRecord["state"]) => readings.filter((each) => each.state === state).length;
  return { read: count("read"), failed: count("failed"), unsupported: count("unsupported") };
}

/** Where reading the file whose content is `hash` stands, from its record. */
export function readingStateOf(readings: readonly ReadingRecord[], hash: string): ReadingState {
  return recordOf(readings, hash)?.state ?? "none";
}

/**
 * The files to read for a conversation's range: those of the messages the product holds in the scope, not marked
 * missing, with an image or a document whose file was fetched, each content once, where its oldest message is, and
 * neither read nor unsupported. Audio is not read. Those never tried come first, oldest first, then those whose answer
 * failed, least recently tried first, so a run that reads only a few of them gets to every one before trying one again.
 */
export function filesToRead(
  conversations: Conversations,
  readings: readonly ReadingRecord[],
  scope: Scope,
): readonly FileToRead[] {
  const files = fetchedFiles(conversations, scope);
  const failed = files
    .flatMap((file) => {
      const record = recordOf(readings, file.hash);
      return record?.state === "failed" ? [{ file, triedAt: record.at }] : [];
    })
    .toSorted((left, right) => left.triedAt.localeCompare(right.triedAt))
    .map(({ file }) => file);
  return [...files.filter((file) => recordOf(readings, file.hash) === undefined), ...failed];
}

/**
 * The fetched files of a conversation's range, whatever reading them gave: those of the messages the product holds in
 * the scope, not marked missing, with an image or a document whose file was fetched, each content once, where its
 * oldest message is, oldest first.
 */
export function fetchedFiles(conversations: Conversations, scope: Scope): readonly FileToRead[] {
  return conversations.observations
    .filter(
      ({ message, missingSince }) =>
        inScope(scope, message) &&
        (message.attachment?.kind === "image" || message.attachment?.kind === "document") &&
        missingSince === undefined,
    )
    .map(({ message }) => message)
    .toSorted((left, right) => left.at.localeCompare(right.at))
    .flatMap((message) => {
      const record = attachmentRecordOf(conversations, message);
      return record?.state === "fetched" ? [{ hash: record.hash, bytes: record.bytes }] : [];
    })
    .filter((file, index, all) => all.findIndex((other) => other.hash === file.hash) === index);
}

/** The first field of a record that is not as the store keeps it, if any. */
function malformedField(record: ReadingRecord): Rule[0] | undefined {
  const rules: readonly Rule[] = [
    ["hash", sha256.test(record.hash)],
    ["at", clockInstant.test(record.at)],
    ...stateRules(record),
  ];
  return rules.find(([, holds]) => !holds)?.[0];
}

/**
 * The rules of what a record holds for its state: a model's slug is 1 to 100 printable ASCII characters with no space;
 * a problem is one of its state's; and a failure names a field, not blank and at most 200 characters, exactly when its
 * problem is about one.
 */
function stateRules(record: ReadingRecord): readonly Rule[] {
  const slug = (model: string) => modelSlug.test(model);
  switch (record.state) {
    case "read":
      return [["model", slug(record.model)]];
    case "unsupported":
      return [["problem", ["empty-document", "document-too-large", "unsupported-document"].includes(record.problem)]];
    case "failed": {
      const named = ["answer-of-another-shape", "not-well-formed"].includes(record.problem);
      const { field } = record;
      return [
        ["model", slug(record.model)],
        ["problem", named || ["answer-incomplete", "answer-empty", "answer-not-json"].includes(record.problem)],
        ["field", field === undefined ? !named : named && field.trim() !== "" && field.length <= 200],
      ];
    }
  }
}

/**
 * Whether an outcome says the same as the final record `current`: a reading by the same model, whatever its fields, or
 * the same problem of the document.
 */
function sameOutcome(current: Exclude<ReadingRecord, { readonly state: "failed" }>, record: ReadingRecord): boolean {
  if (current.state === "read") {
    return record.state === "read" && record.model === current.model;
  }
  return record.state === "unsupported" && record.problem === current.problem;
}

function recordOf(readings: readonly ReadingRecord[], hash: string): ReadingRecord | undefined {
  return readings.find((each) => each.hash === hash);
}

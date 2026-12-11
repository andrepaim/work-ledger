import type { DayReading } from "./asks.ts";
import { type AskCheck, askChecks, checkedAsks } from "./asks-check.ts";
import { type Conversations, clockInstant, inScope, type Message, type Scope, sha256 } from "./conversation.ts";
import { type Day, dayOf } from "./conversation-day.ts";
import { dayIn, isDay } from "./days.ts";
import { modelSlug, type ReadingRecord } from "./kept-readings.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";

// What reading the days of a conversation gave, kept by conversation and day under the hash of what was sent for the
// day, as a document's reading is kept under the hash of its content: a day whose text is still the one read is not read
// again, and one whose text changed is. The hash is made outside the core, which takes no hash.

/** The conversation a day is of: its source, and its id there. */
export type DayOf = Pick<Message, "source" | "conversation">;

/**
 * Why the model's answer about a day was not what it asks: it ended incomplete, it completed with no text, it is not
 * JSON, it is not of the schema's shape, or one of its asks failed a check against the day. The last two name a field,
 * and the last one the check.
 */
export type DayFailedProblem =
  | "answer-incomplete"
  | "answer-empty"
  | "answer-not-json"
  | "answer-of-another-shape"
  | "ask-refused";

/**
 * What is known of reading one day of a conversation, `day` as `YYYY-MM-DD` in the business's time zone, under `hash`,
 * the SHA-256 in hex of the text sent for it: read, into what the day asks; or failed, as the model answered with
 * something that is not what the day asks, with the problem, the check it failed when it is a refusal and the path of
 * the field at fault when the problem names one, never any of the answer's text. `model` is the slug of the model asked
 * and `at` when it was asked, as the clock writes it. A day with no record was not read yet.
 */
export type DayRecord = DayOf & {
  readonly day: string;
  readonly hash: string;
  readonly model: string;
  readonly at: string;
} & (
    | { readonly state: "read"; readonly reading: DayReading }
    | {
        readonly state: "failed";
        readonly problem: DayFailedProblem;
        readonly check: AskCheck | undefined;
        readonly field: string | undefined;
      }
  );

/** Why the reading of a day was not recorded: a field of it is not as the store keeps it. */
export type DayRecordRefusal = {
  readonly reason: "malformed";
  readonly field: "conversation" | "day" | "hash" | "model" | "at" | "problem" | "check" | "field";
};

/**
 * Whether a day is to be read, by its record: not read yet; read or failed on a text other than the one it sends now,
 * as a message of it or of its context changed, went missing or came, or a document of it was read since (`stale`); or
 * failed on that same text with a problem that may not come again (`failed`). It is not to be read again when it was
 * read on that text (`current`), or when the answer on that text failed a check (`refused`), which the same text would
 * meet again.
 */
export type DayStatus =
  | { readonly toRead: true; readonly status: "unread" | "stale" | "failed" }
  | { readonly toRead: false; readonly status: "current" | "refused" };

/**
 * Why the record of a day was refused when read: it was read on the text the day sends now, and what it keeps of the
 * day's asks fails the check named, at the field named, against the day.
 */
export type KeptDayRefusal = {
  readonly reason: "kept-asks-refused";
  readonly day: string;
  readonly check: AskCheck;
  readonly field: string;
};

type Rule = readonly [field: DayRecordRefusal["field"], holds: boolean];

/**
 * Records the reading of a day: the first for a conversation's day adds its record, and a later one takes its place,
 * whatever either of them holds. Refused when a field is malformed. What the day asks comes checked against the day by
 * the core and is not checked again here.
 */
export function recordDay(
  days: readonly DayRecord[],
  record: DayRecord,
): Outcome<readonly DayRecord[], DayRecordRefusal> {
  const field = malformedField(record);
  if (field !== undefined) {
    return refused({ reason: "malformed", field });
  }
  const current = recordOf(days, record, record.day);
  return accepted(current === undefined ? [...days, record] : days.map((each) => (each === current ? record : each)));
}

/**
 * Where reading `day` of the conversation `of` stands, by its record in `days` and `hash`, the hash of the text the day
 * sends now. A record read on that text is checked again against the day, as the core checks an answer, and refused
 * when it fails a check; a record on another text is stale, and is not checked against a day that changed.
 */
export function dayStatusOf(
  days: readonly DayRecord[],
  of: DayOf,
  day: Day,
  hash: string,
): Outcome<DayStatus, KeptDayRefusal> {
  const record = recordOf(days, of, day.day);
  if (record === undefined) {
    return accepted({ toRead: true, status: "unread" });
  }
  if (record.hash !== hash) {
    return accepted({ toRead: true, status: "stale" });
  }
  if (record.state === "failed") {
    return accepted(
      record.problem === "ask-refused" ? { toRead: false, status: "refused" } : { toRead: true, status: "failed" },
    );
  }
  const checked = checkedAsks(day, record.reading);
  return checked.ok
    ? accepted({ toRead: false, status: "current" })
    : refused({
        reason: "kept-asks-refused",
        day: day.day,
        check: checked.refusal.check,
        field: checked.refusal.field,
      });
}

/**
 * The days of the conversation of `scope` that have a message in its range, in the time zone `zone`, oldest first: of
 * the messages the product holds in the scope, not marked missing, since a day of only such messages is none for
 * `dayOf`. Each is the whole day, as `dayOf` makes it with what `readings` read of its files.
 */
export function daysIn(
  conversations: Conversations,
  readings: readonly ReadingRecord[],
  scope: Scope,
  zone: string,
): readonly Day[] {
  const days = conversations.observations
    .filter(({ message }) => inScope(scope, message))
    .map(({ message }) => dayIn(message.at, zone));
  return [...new Set(days)]
    .toSorted()
    .flatMap((day) => dayOf(conversations, readings, { conversation: scope.conversation, day, zone }) ?? []);
}

function recordOf(days: readonly DayRecord[], of: DayOf, day: string): DayRecord | undefined {
  return days.find((each) => each.source === of.source && each.conversation === of.conversation && each.day === day);
}

/** The first field of a record that is not as the store keeps it, if any. */
function malformedField(record: DayRecord): Rule[0] | undefined {
  const rules: readonly Rule[] = [
    ["conversation", record.conversation.trim() !== ""],
    ["day", isDay(record.day)],
    ["hash", sha256.test(record.hash)],
    ["model", modelSlug.test(record.model)],
    ["at", clockInstant.test(record.at)],
    ...failureRules(record),
  ];
  return rules.find(([, holds]) => !holds)?.[0];
}

/**
 * The rules of a failure: its problem is one of a day's; it names a check exactly when it is a refusal, and then one of
 * the checks; and it names a field, not blank and at most 200 characters, exactly when its problem is about one.
 */
function failureRules(record: DayRecord): readonly Rule[] {
  if (record.state === "read") {
    return [];
  }
  const { problem, check, field } = record;
  const refusal = problem === "ask-refused";
  const named = refusal || problem === "answer-of-another-shape";
  return [
    ["problem", named || ["answer-incomplete", "answer-empty", "answer-not-json"].includes(problem)],
    ["check", check === undefined ? !refusal : refusal && askChecks.includes(check)],
    ["field", field === undefined ? !named : named && field.trim() !== "" && field.length <= 200],
  ];
}

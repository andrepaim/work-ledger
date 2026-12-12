import type { Range } from "../connectors/wacli.ts";
import type { AskKind, DayReading } from "../core/asks.ts";
import type { AskCheck } from "../core/asks-check.ts";
import type { Day } from "../core/conversation-day.ts";
import {
  type DayFailedProblem,
  type DayOf,
  type DayRecord,
  dayStatusOf,
  daysIn,
  type KeptDayRefusal,
  recordDay,
} from "../core/kept-days.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { type ConversationReader, type DayProblem, type DayStanding, dayStandingOf } from "../extraction/reader.ts";
import { dayHash } from "../store/day-hash.ts";
import type { Store } from "../store/store.ts";

/**
 * A run of readings of days to make: the conversation's range whose days to read, when it is made, a signal that
 * interrupts it, and whether it also reads again the days whose answer a check refused on the text they send now
 * (`again`), which only the owner asks for, as the checks and the instructions change between versions.
 */
export type DayReadingRequest = Range & {
  readonly at: string;
  readonly signal?: AbortSignal;
  readonly again?: boolean;
};

/** What stops a run: a problem that means the model access cannot be used, or `cancelled` when it was interrupted. */
type Stopping = Extract<DayStanding, { readonly standing: "access" }>["problem"];

/** Why a day was not read for now, and nothing was recorded: a problem that may pass. */
type Passing = Extract<DayStanding, { readonly standing: "may-pass" }>["problem"];

type Counts<Key extends string> = Readonly<Partial<Record<Key, number>>>;

/**
 * What a run did, in counts only: how many days of the range have a message; how many it read, and the asks they hold,
 * by kind; how many were not read again, being current, read or refused by a check on the text they send now; how
 * many answers were not what a day asks, by the problem, and of them those a check refused, by the check, all recorded;
 * how many it did not read for a problem that may pass, recorded as nothing; how many outcomes it could not record;
 * how many it left for a later run, after a stop; what it stopped at, if it stopped: a problem of the model access, or
 * `cancelled` when it was interrupted; and, only when the request asked to read again the days a check refused, how many
 * of the days it read, into what they ask or into a failure, recorded or not, were read again for that reason alone.
 * `days` is the sum of `read`, `current`, the failures, the days not read, those not recorded and `left`.
 */
export type DayReadingReport = {
  readonly days: number;
  readonly read: number;
  readonly asks: Counts<AskKind>;
  readonly current: number;
  readonly failed: Counts<DayFailedProblem>;
  readonly refused: Counts<AskCheck>;
  readonly notRead: Counts<Passing>;
  readonly notRecorded: number;
  readonly left: number;
  readonly stopped: Stopping | undefined;
  readonly again: number | undefined;
};

/**
 * Why a run of readings of days did nothing: another is running, or the record of a day of the range, read on the text
 * the day sends now, no longer passes the checks against it.
 */
export type DayReadingRefusal = { readonly reason: "another-day-reading-running" } | KeptDayRefusal;

/** Makes a run of readings of days and says what it did. */
export type ReadDays = (request: DayReadingRequest) => Promise<Outcome<DayReadingReport, DayReadingRefusal>>;

/** What a run does after reading a day: stop, record its outcome, or count the name that leaves it for later. */
type Step = { readonly stopped: Stopping } | { readonly outcome: DayRecord | Passing };

/**
 * The reading of the days of a conversation's range with `reader`, in the time zone `zone`, each outcome recorded as
 * read by `model`, the slug of the model `reader` asks. The days are those of the range with a message, as `store`
 * holds them, each made whole with what was read of its files and hashed as it is sent; those to read, oldest first,
 * are read one after the other, and each outcome is recorded in its own change as soon as it is known, so a run cut
 * short keeps what it did. A day is to read when `dayStatusOf` says so, and, when the request asks to read again, also
 * when a check refused its answer on the text it sends now; a day read on that text stays as it is. Before anything is read, a day whose record no longer passes the checks refuses the whole
 * run. A run stops when the model access cannot be used, or when it is interrupted, between two days; a problem the
 * interruption caused is not counted. While one run is going another is refused at once.
 */
export function dayReader(store: Store, reader: ConversationReader, model: string, zone: string): ReadDays {
  let running = false;

  async function readAll(request: DayReadingRequest): Promise<Outcome<DayReadingReport, KeptDayRefusal>> {
    const { conversation, from, to, at, signal = new AbortController().signal, again = false } = request;
    const of: DayOf = { source: "wacli", conversation };
    const planned = dueDays(store, of, { from, to }, zone, again);
    if (!planned.ok) {
      return planned;
    }
    const { range, due } = planned.value;
    let report: DayReadingReport = {
      days: range.length,
      read: 0,
      asks: {},
      current: range.length - due.length,
      failed: {},
      refused: {},
      notRead: {},
      notRecorded: 0,
      left: due.length,
      stopped: undefined,
      again: again ? 0 : undefined,
    };
    for (const { day, hash, again: readAgain } of due) {
      if (signal.aborted) {
        return accepted({ ...report, stopped: "cancelled" });
      }
      const outcome = await reader.read(day, signal);
      const step = stepOf(outcome, signal.aborted, { ...of, day: day.day, hash, model, at });
      if ("stopped" in step) {
        return accepted({ ...report, stopped: step.stopped });
      }
      report = { ...counted(report, store, step.outcome, readAgain), left: report.left - 1 };
    }
    return accepted(report);
  }

  return async (request) => {
    if (running) {
      return refused({ reason: "another-day-reading-running" });
    }
    running = true;
    try {
      return await readAll(request);
    } finally {
      running = false;
    }
  };
}

/** A day to read, the hash of its text, and whether a check refused its answer on that text, so that it is read again. */
type Due = { readonly day: Day; readonly hash: string; readonly again: boolean };

/**
 * The days of the range of the conversation `of` with a message, in the zone `zone`, as `store` holds them, and those
 * of them to read, each with the hash of its text, oldest first: those `dayStatusOf` says are, and, when `again` says
 * so, those whose answer a check refused on that text; refused at the first whose record no longer passes the checks
 * against it.
 */
function dueDays(
  store: Store,
  of: DayOf,
  { from, to }: Pick<Range, "from" | "to">,
  zone: string,
  again: boolean,
): Outcome<{ readonly range: readonly Day[]; readonly due: readonly Due[] }, KeptDayRefusal> {
  const { conversations, readings, days } = store.read();
  const range = daysIn(conversations, readings, { ...of, from, to }, zone);
  const due: Due[] = [];
  for (const day of range) {
    const hash = dayHash(day);
    const status = dayStatusOf(days, of, day, hash);
    if (!status.ok) {
      return status;
    }
    const readAgain = again && status.value.status === "refused";
    if (status.value.toRead || readAgain) {
      due.push({ day, hash, again: readAgain });
    }
  }
  return accepted({ range, due });
}

/**
 * What a run does after reading a day, by the standing of what came: it records what the day asks or an answer that
 * failed; it stops at a problem of the access; and it counts a problem that may pass, unless the run was interrupted,
 * which is then taken to have caused it, and the run stops as cancelled.
 */
function stepOf(
  outcome: Outcome<DayReading, DayProblem>,
  aborted: boolean,
  key: Omit<DayRecord, "state" | "reading" | "problem" | "check" | "field">,
): Step {
  if (outcome.ok) {
    return { outcome: { ...key, state: "read", reading: outcome.value } };
  }
  const standing = dayStandingOf(outcome.refusal);
  switch (standing.standing) {
    case "answer": {
      const { problem, check, field } = standing;
      return { outcome: { ...key, state: "failed", problem, check, field } };
    }
    case "access":
      return { stopped: standing.problem };
    case "may-pass":
      return aborted ? { stopped: "cancelled" } : { outcome: standing.problem };
  }
}

/**
 * The report after an outcome, which is recorded first when it is one to record, counted among the days read again
 * when `again` says the day was read again only because a check had refused it.
 */
function counted(
  report: DayReadingReport,
  store: Store,
  outcome: DayRecord | Passing,
  again: boolean,
): DayReadingReport {
  if (typeof outcome === "string") {
    return { ...report, notRead: plusOne(report.notRead, outcome) };
  }
  return recorded(again ? { ...report, again: (report.again ?? 0) + 1 } : report, store, outcome);
}

/** The report after `outcome`, a day read or failed, which is recorded first. */
function recorded(report: DayReadingReport, store: Store, outcome: DayRecord): DayReadingReport {
  const changed = store.change((records) => {
    const days = recordDay(records.days, outcome);
    return days.ok ? accepted({ ...records, days: days.value }) : days;
  });
  if (!changed.ok) {
    return { ...report, notRecorded: report.notRecorded + 1 };
  }
  if (outcome.state === "read") {
    const asks = outcome.reading.asks.reduce((counts, ask) => plusOne(counts, ask.kind), report.asks);
    return { ...report, read: report.read + 1, asks };
  }
  const refusals = outcome.check === undefined ? report.refused : plusOne(report.refused, outcome.check);
  return { ...report, failed: plusOne(report.failed, outcome.problem), refused: refusals };
}

function plusOne<Key extends string>(counts: Counts<Key>, key: Key): Counts<Key> {
  return { ...counts, [key]: (counts[key] ?? 0) + 1 };
}

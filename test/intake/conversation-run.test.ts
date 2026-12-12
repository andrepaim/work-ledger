import { createHash } from "node:crypto";
import { readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { keptFile } from "../../src/connectors/kept-files.ts";
import type { Run } from "../../src/connectors/run.ts";
import type { DayReading } from "../../src/core/asks.ts";
import { checkedAsks } from "../../src/core/asks-check.ts";
import type { Message } from "../../src/core/conversation.ts";
import { type Day, daySent } from "../../src/core/conversation-day.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import { daysIn } from "../../src/core/kept-days.ts";
import { accepted, type Outcome, refused } from "../../src/core/outcome.ts";
import { checkedReading, type Draft, type Reading } from "../../src/core/reading.ts";
import type { ConversationReader, Reader, ReadingProblem } from "../../src/extraction/reader.ts";
import { attachmentFetcher } from "../../src/intake/attachments.ts";
import {
  type ConversationRunReports,
  type ConversationRunRequest,
  type ConversationRunSteps,
  conversationRun,
} from "../../src/intake/conversation-run.ts";
import { conversationImporter } from "../../src/intake/conversations.ts";
import { dayReader } from "../../src/intake/day-readings.ts";
import { itemProposer } from "../../src/intake/item-proposals.ts";
import { attachmentReader } from "../../src/intake/readings.ts";
import { whoIsWhoProposer } from "../../src/intake/who-is-who.ts";
import { openKeptStore } from "../../src/store/kept-store.ts";
import { emptyRecords, openStore, type Store } from "../../src/store/store.ts";
import { type Reply, scripted, unanswered } from "../connectors/support.ts";
import {
  answered,
  commandOf,
  flagValue,
  fridayLeftOut,
  fridayMessages,
  fridayRange,
  fridayRows,
  holding,
  serving,
} from "../connectors/wacli-support.ts";
import { absent, model, receipt } from "../core/reading-support.ts";
import { fridayAsks } from "../extraction/reading-stand-in.ts";
import { scriptedConversationReader } from "../extraction/scripted-conversation-reader.ts";
import { scriptedReader } from "../extraction/scripted-reader.ts";
import { temporaryFolder } from "../temp.ts";
import { dryRunConversation, dryRunWacli } from "./dry-run.ts";
import { keepSupplierPaid, supplierProposal, supplierReceipt, whoIsWhoReport } from "./support.ts";

// Every database here is in memory or in a temporary folder, and every folder is made for the test; both hold invented
// data only. Every answer of wacli is a recorded answer with invented content, or built from one; every file it
// "downloads" is a few invented bytes, or one of the invented documents; and every reading comes from a scripted
// reader: nothing here reaches wacli or a model.

const root = temporaryFolder("conversation-run");
afterAll(() => rmSync(root, { recursive: true, force: true }));

let folders = 0;
const newFolder = () => join(root, `attachments-${folders++}`);

const [gravel, sand, , , voice, budget, proof] = fridayMessages as readonly [
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  ...Message[],
];

/** The invented content wacli holds as the file of a message, and its SHA-256 in hex. */
const contentOf = (message: Message) => `invented file of ${message.message}`;
const hashOf = (message: Message) => createHash("sha256").update(contentOf(message)).digest("hex");

/** When the run is made: the Saturday after the Friday. */
const at = "2026-01-10T12:30:00.000Z";

const request = (fields: Partial<ConversationRunRequest> = {}): ConversationRunRequest => ({
  id: "saturday",
  ...fridayRange,
  job: "kitchen",
  at,
  ...fields,
});

function readingOf(draft: Draft): Reading {
  const reading = checkedReading(draft);
  if (!reading.ok) {
    throw new Error(`not a reading: ${reading.refusal.field}`);
  }
  return reading.value;
}

const ofKind = (value: "receipt" | "quote" | "payment-proof") =>
  readingOf({ ...receipt, kind: { state: "read", value, excerpt: "Invented excerpt" } });

const reading = (value: Reading): Outcome<Reading, ReadingProblem> => accepted(value);
const problem = (refusal: ReadingProblem): Outcome<Reading, ReadingProblem> => refused(refusal);

/** What reading the Friday's four files gives, oldest first: the gravel and sand receipts, the quote and the proof. */
const fridayReadings = () => [
  reading(ofKind("receipt")),
  reading(readingOf({ ...receipt, date: absent })),
  reading(ofKind("quote")),
  reading(ofKind("payment-proof")),
];

type Answering = (args: readonly string[]) => Reply;

/**
 * A wacli that is signed in and holds the Friday's rows, or those of `rows`, each attachment's file with its own
 * content, except for the messages that `answers` names, whose download it answers as given there.
 */
function holdingFriday(answers: Readonly<Record<string, Answering>> = {}, rows = fridayRows): Answering {
  const reads = holding(rows);
  return (args) => {
    if (commandOf(args) !== "media") {
      return reads(args);
    }
    const id = flagValue(args, "--id") ?? "";
    const message = fridayMessages.find((each) => each.message === id) as Message;
    return (answers[id] ?? serving(contentOf(message)))(args);
  };
}

/** What a program that runs a conversation shares between runs: the store, and the folder of the files fetched. */
type Kept = { readonly store: Store; readonly folder: string };

const keptInMemory = (): Kept => ({ store: openStore(":memory:"), folder: newFolder() });

/** Everything done, in the order it was done: each call to wacli by its command, each file and each day read. */
type Log = string[];

/** A reader of days that reads that the day asks nothing. */
const askingNothing = () => scriptedConversationReader(accepted({ asks: [] }));

/**
 * The six steps on `kept`, asking `wacli`, reading files with `reader` and days with `days`, the import, the fetch and
 * the readings each logging what it asks into `log`.
 */
function stepsOn(
  kept: Kept,
  wacli: Run,
  reader: Reader,
  log: Log = [],
  days: ConversationReader = askingNothing(),
): ConversationRunSteps {
  const logged: Run = (args) => {
    log.push(`wacli ${commandOf(args)}`);
    return wacli(args);
  };
  const logging: Reader = {
    read: (document, signal) => {
      log.push("read");
      return reader.read(document, signal);
    },
  };
  const loggingDays: ConversationReader = {
    read: (day, signal) => {
      log.push("read day");
      return days.read(day, signal);
    },
  };
  return {
    importConversation: conversationImporter(kept.store, logged),
    fetchAttachments: attachmentFetcher(kept.store, logged, kept.folder),
    readAttachments: attachmentReader(kept.store, logging, (hash) => keptFile(kept.folder, hash), model),
    proposeItems: itemProposer(kept.store),
    proposeWhoIsWho: whoIsWhoProposer(kept.store),
    readDays: dayReader(kept.store, loggingDays, model, jobTimeZone),
  };
}

/** A run on `kept` against a wacli that answers `answering`, reading files with `reader` and days with `days`. */
function runOn(kept: Kept, answering: Answering, reader: Reader, days: ConversationReader = askingNothing()) {
  const wacli = scripted(answering);
  const log: Log = [];
  return { run: conversationRun(stepsOn(kept, wacli.run, reader, log, days)), calls: wacli.calls, log };
}

/** What the Saturday import of the Friday records under `id`: eight ordinary messages, four rows left out. */
const imported = (id = "saturday", result = { added: 8, changed: 0, missing: 0, returned: 0 }) => ({
  id,
  source: "wacli",
  ...fridayRange,
  at,
  syncedAt: "2026-01-10T11:58:41Z",
  rows: 12,
  leftOut: fridayLeftOut,
  result,
});

const nothingNew = { added: 0, changed: 0, missing: 0, returned: 0 };

const fetchReport = (fields: Partial<ConversationRunReports["fetched"]> = {}) => ({
  toFetch: 5,
  fetched: 5,
  unavailable: {},
  notFetched: {},
  notRecorded: 0,
  left: 0,
  stopped: undefined,
  ...fields,
});

const readReport = (fields: Partial<ConversationRunReports["read"]> = {}) => ({
  toRead: 4,
  read: { receipt: 2, quote: 1, "payment-proof": 1 },
  unsupported: {},
  failed: {},
  notRead: {},
  notRecorded: 0,
  left: 0,
  stopped: undefined,
  ...fields,
});

const proposeReport = (fields: Partial<ConversationRunReports["proposed"]> = {}) => ({
  readings: 4,
  proposed: 2,
  alreadyProposed: 0,
  notProposed: { quote: 1, "payment-proof": 1 },
  ...fields,
});

/** What reading the Friday's one day reports: read now, unless `fields` says otherwise. */
const daysReport = (fields: Partial<ConversationRunReports["days"]> = {}) => ({
  days: 1,
  read: 1,
  asks: {},
  current: 0,
  failed: {},
  refused: {},
  notRead: {},
  notRecorded: 0,
  left: 0,
  stopped: undefined,
  again: undefined,
  ...fields,
});

/**
 * What proposing who is who after a run of the Friday reports: two entries, the contractor in the chat and the supplier
 * of the documents read, and nothing to propose; one entry, the contractor, when no document was read.
 */
const fridayWho = (entries = 2) => whoIsWhoReport({ entries });

/** What one whole run of the Friday on an empty store reports. */
const wholeRun = () => ({
  ok: true,
  value: {
    imported: imported(),
    fetched: fetchReport(),
    read: readReport(),
    proposed: proposeReport(),
    whoIsWho: fridayWho(),
    days: daysReport(),
  },
});

/** The job of the item that each proposal kept in `store` would record. */
const jobsIn = (store: Store) =>
  store
    .read()
    .proposals.flatMap((each) =>
      each.changes.flatMap((change) => (change.kind === "record-item" ? [change.item.job] : [])),
    );

const proposalsIn = (store: Store) => store.read().proposals.map((each) => `${each.id} ${each.state}`);
const proposed = (...messages: readonly Message[]) => messages.map((each) => `item-proposal:${hashOf(each)} suggested`);

/** What the scripted wacli is asked to read the Friday: the state of the archive, the page, the state again. */
const readsFriday = ["wacli doctor", "wacli messages", "wacli doctor"];
const fetchesFriday = ["wacli doctor", ...[gravel, sand, voice, budget, proof].map(() => "wacli media")];
const readsFour = ["read", "read", "read", "read"];
const readsDay = ["read day"];

describe("accept-run-steps-in-order: a run imports, fetches, reads and proposes, in that order, and reports each step in counts", () => {
  it("imports the period, fetches its attachments, reads the fetched files and proposes the job's items, one step after the other", async () => {
    const kept = keptInMemory();
    const { run, log } = runOn(kept, holdingFriday(), scriptedReader(...fridayReadings()));

    expect(await run(request())).toEqual(wholeRun());
    expect(log).toEqual([...readsFriday, ...fetchesFriday, ...readsFour, ...readsDay]);
    expect(proposalsIn(kept.store)).toEqual(proposed(gravel, sand));
    expect(jobsIn(kept.store)).toEqual(["kitchen", "kitchen"]);
  });

  it("runs on the conversation, the range, the job and the time the request names", async () => {
    const kept = keptInMemory();
    const { run } = runOn(kept, holdingFriday({}, fridayRows.slice(1)), scriptedReader(...fridayReadings().slice(1)));

    const answer = await run(request({ id: "from-sand", from: sand.at, job: "bathroom" }));

    expect(answer).toEqual({
      ok: true,
      value: {
        imported: { ...imported("from-sand", { ...nothingNew, added: 7 }), from: sand.at, rows: 11 },
        fetched: fetchReport({ toFetch: 4, fetched: 4 }),
        read: readReport({ toRead: 3, read: { receipt: 1, quote: 1, "payment-proof": 1 } }),
        proposed: proposeReport({ readings: 3, proposed: 1 }),
        whoIsWho: fridayWho(),
        days: daysReport(),
      },
    });
    const { conversations, readings, days } = kept.store.read();
    expect(conversations.attachments.map((each) => each.at)).toEqual([at, at, at, at]);
    expect(readings.map((each) => each.at)).toEqual([at, at, at]);
    expect(days.map((each) => [each.day, each.at])).toEqual([["2026-01-09", at]]);
    expect(jobsIn(kept.store)).toEqual(["bathroom"]);
  });

  it("takes the invented archive of the dry runs through a whole run: its four documents read, its two receipts proposed", async () => {
    const kept = keptInMemory();
    const steps = stepsOn(kept, dryRunWacli(), scriptedReader(...fridayReadings()));

    const answer = await conversationRun(steps)(request({ conversation: dryRunConversation }));

    expect(answer).toEqual(wholeRun());
    expect(readdirSync(kept.folder)).toHaveLength(5);
  });
});

describe("accept-run-stops-at-refusal: a step that refuses stops the run and is named, with the reports of the steps before it", () => {
  it.each(["", " ", "\t\n"])("refuses a blank job (%j) before anything runs, asking wacli nothing", async (job) => {
    const kept = keptInMemory();
    const reader = scriptedReader(...fridayReadings());
    const { run, calls } = runOn(kept, holdingFriday(), reader);

    expect(await run(request({ job }))).toEqual({
      ok: false,
      refusal: { step: "start", refusal: { reason: "malformed", field: "job" } },
    });
    expect(calls).toEqual([]);
    expect(reader.asked).toEqual([]);
    expect(kept.store.read()).toEqual(emptyRecords);
  });

  it("stops at an import that refused, naming the step at which the import stopped, and fetches, reads and proposes nothing", async () => {
    const kept = keptInMemory();
    const reader = scriptedReader(...fridayReadings());
    const { run, log } = runOn(kept, () => unanswered("not-installed"), reader);

    expect(await run(request())).toEqual({
      ok: false,
      refusal: { step: "import", refusal: { step: "read", problem: { problem: "not-installed" } } },
    });
    expect(log).toEqual(["wacli doctor"]);
    expect(kept.store.read()).toEqual(emptyRecords);
  });

  it("stops at a fetch refused while another runs, with the import's report, and reads and proposes nothing", async () => {
    const kept = keptInMemory();
    const reader = scriptedReader(...fridayReadings());
    const downloads = holdingUntilReleased(holdingFriday(), (args) => commandOf(args) === "media");
    const log: Log = [];
    const run = conversationRun(stepsOn(kept, downloads.run, reader, log));
    const first = run(request({ id: "first" }));
    await downloads.asked;

    expect(await run(request({ id: "second" }))).toEqual({
      ok: false,
      refusal: {
        step: "fetch",
        refusal: { reason: "another-fetch-running" },
        reports: { imported: imported("second", nothingNew) },
      },
    });
    expect(log).toEqual([...readsFriday, "wacli doctor", "wacli media", ...readsFriday]);
    expect(reader.asked).toEqual([]);
    expect(kept.store.read().proposals).toEqual([]);
    downloads.release();
    expect(await first).toEqual({ ...wholeRun(), value: { ...wholeRun().value, imported: imported("first") } });
  });

  it("stops at a reading refused while another runs, with the reports of the import and the fetch, and proposes nothing", async () => {
    const kept = keptInMemory();
    const held = heldReader(scriptedReader(...fridayReadings()));
    const run = conversationRun(stepsOn(kept, scripted(holdingFriday()).run, held.reader));
    const first = run(request({ id: "first" }));
    await held.asked;

    expect(await run(request({ id: "second" }))).toEqual({
      ok: false,
      refusal: {
        step: "read",
        refusal: { reason: "another-reading-running" },
        reports: { imported: imported("second", nothingNew), fetched: fetchReport({ toFetch: 0, fetched: 0 }) },
      },
    });
    expect(kept.store.read().proposals).toEqual([]);
    held.release();
    expect(await first).toEqual({ ...wholeRun(), value: { ...wholeRun().value, imported: imported("first") } });
  });

  it("stops at a proposing that refused, with the reports of the three steps before it", async () => {
    const kept = keptInMemory();
    const steps = stepsOn(kept, scripted(holdingFriday()).run, scriptedReader(...fridayReadings()));
    const refusal = { reason: "malformed", field: "job" } as const;

    const answer = await conversationRun({ ...steps, proposeItems: () => refused(refusal) })(request());

    expect(answer).toEqual({
      ok: false,
      refusal: {
        step: "propose",
        refusal,
        reports: { imported: imported(), fetched: fetchReport(), read: readReport() },
      },
    });
    expect(kept.store.read().proposals).toEqual([]);
  });
});

describe("accept-run-goes-on-with-what-there-is: a fetch or a reading that stopped part-way does not stop the run", () => {
  it("proposes what was read when the reading stopped on the model access, and a later run reads and proposes the rest", async () => {
    const kept = keptInMemory();
    const first = runOn(
      kept,
      holdingFriday(),
      scriptedReader(
        reading(ofKind("receipt")),
        problem({ problem: "usage-limit", status: 429, code: undefined, param: undefined }),
      ),
    );

    expect(await first.run(request({ id: "first" }))).toEqual({
      ok: true,
      value: {
        imported: imported("first"),
        fetched: fetchReport(),
        read: readReport({ read: { receipt: 1 }, left: 3, stopped: "usage-limit" }),
        proposed: proposeReport({ readings: 1, proposed: 1, notProposed: {} }),
        whoIsWho: fridayWho(),
        days: daysReport(),
      },
    });
    expect(proposalsIn(kept.store)).toEqual(proposed(gravel));

    const later = runOn(kept, holdingFriday(), scriptedReader(...fridayReadings().slice(1)));
    expect(await later.run(request({ id: "later" }))).toEqual({
      ok: true,
      value: {
        imported: imported("later", nothingNew),
        fetched: fetchReport({ toFetch: 0, fetched: 0 }),
        read: readReport({ toRead: 3, read: { receipt: 1, quote: 1, "payment-proof": 1 } }),
        proposed: proposeReport({ proposed: 1, alreadyProposed: 1 }),
        whoIsWho: fridayWho(),
        days: daysReport(),
      },
    });
    expect(proposalsIn(kept.store)).toEqual(proposed(gravel, sand));
  });

  it("reads and proposes what was fetched when the fetch stopped, and a later run fetches, reads and proposes the rest", async () => {
    const kept = keptInMemory();
    const strange = () => answered({ unexpected: true });
    const first = runOn(kept, holdingFriday({ [voice.message]: strange }), scriptedReader(...fridayReadings()));

    expect(await first.run(request({ id: "first" }))).toEqual({
      ok: true,
      value: {
        imported: imported("first"),
        fetched: fetchReport({ fetched: 2, left: 3, stopped: "unexpected-answer" }),
        read: readReport({ toRead: 2, read: { receipt: 2 } }),
        proposed: proposeReport({ readings: 2, notProposed: {} }),
        whoIsWho: fridayWho(),
        days: daysReport(),
      },
    });

    const later = runOn(kept, holdingFriday(), scriptedReader(...fridayReadings().slice(2)));
    expect(await later.run(request({ id: "later" }))).toEqual({
      ok: true,
      value: {
        imported: imported("later", nothingNew),
        fetched: fetchReport({ toFetch: 3, fetched: 3 }),
        read: readReport({ toRead: 2, read: { quote: 1, "payment-proof": 1 } }),
        proposed: proposeReport({ proposed: 0, alreadyProposed: 2 }),
        whoIsWho: fridayWho(),
        days: daysReport(),
      },
    });
    expect(proposalsIn(kept.store)).toEqual(proposed(gravel, sand));
  });

  it("passes its signal on to both readings, and proposes what there is once the reading was interrupted", async () => {
    const kept = keptInMemory();
    const interrupt = new AbortController();
    interrupt.abort();
    const reader = scriptedReader(...fridayReadings());
    const { run } = runOn(kept, holdingFriday(), reader);

    expect(await run(request({ signal: interrupt.signal }))).toEqual({
      ok: true,
      value: {
        imported: imported(),
        fetched: fetchReport(),
        read: readReport({ read: {}, left: 4, stopped: "cancelled" }),
        proposed: proposeReport({ readings: 0, proposed: 0, notProposed: {} }),
        whoIsWho: fridayWho(1),
        days: daysReport({ read: 0, left: 1, stopped: "cancelled" }),
      },
    });
    expect(reader.asked).toEqual([]);
    expect(kept.store.read().days).toEqual([]);
  });
});

describe("accept-run-repeatable: running the same period again does nothing already done and proposes nothing twice", () => {
  it("fetches and reads nothing again, files or days, and proposes nothing twice when run again under a new id", async () => {
    const kept = keptInMemory();
    await runOn(kept, holdingFriday(), scriptedReader(...fridayReadings())).run(request({ id: "first" }));
    const after = kept.store.read();
    const reader = scriptedReader(...fridayReadings());
    const again = runOn(kept, holdingFriday(), reader);

    expect(await again.run(request({ id: "again" }))).toEqual({
      ok: true,
      value: {
        imported: imported("again", nothingNew),
        fetched: fetchReport({ toFetch: 0, fetched: 0 }),
        read: readReport({ toRead: 0, read: {} }),
        proposed: proposeReport({ proposed: 0, alreadyProposed: 2 }),
        whoIsWho: fridayWho(),
        days: daysReport({ read: 0, current: 1 }),
      },
    });
    expect(again.log).toEqual(readsFriday);
    expect(reader.asked).toEqual([]);
    expect(kept.store.read().days).toEqual(after.days);
    expect(kept.store.read().proposals).toEqual(after.proposals);
    expect(kept.store.read().readings).toEqual(after.readings);
    expect(kept.store.read().conversations.attachments).toEqual(after.conversations.attachments);
  });

  it("asks wacli nothing at all when run again under the same id, whose import is returned as it was recorded", async () => {
    const kept = keptInMemory();
    await runOn(kept, holdingFriday(), scriptedReader(...fridayReadings())).run(request());
    const again = runOn(kept, holdingFriday(), scriptedReader(...fridayReadings()));

    expect(await again.run(request({ at: "2026-01-11T09:00:00.000Z" }))).toEqual({
      ok: true,
      value: {
        imported: imported(),
        fetched: fetchReport({ toFetch: 0, fetched: 0 }),
        read: readReport({ toRead: 0, read: {} }),
        proposed: proposeReport({ proposed: 0, alreadyProposed: 2 }),
        whoIsWho: fridayWho(),
        days: daysReport({ read: 0, current: 1 }),
      },
    });
    expect(again.log).toEqual([]);
  });
});

describe("accept-database-private: a run keeps what it fetched in the kept store's attachments folder, for its owner only", () => {
  it("fetches into the attachments folder, each file readable by its owner only, in a folder only its owner can open", async () => {
    const opened = openKeptStore(join(root, `data-${folders++}`));
    if (!opened.ok) {
      throw new Error(opened.refusal.problem);
    }
    const { store, attachments } = opened.value;
    const { run } = runOn({ store, folder: attachments }, holdingFriday(), scriptedReader(...fridayReadings()));

    expect(await run(request())).toEqual(wholeRun());
    const files = readdirSync(attachments);
    expect(files.toSorted()).toEqual([gravel, sand, voice, budget, proof].map(hashOf).toSorted());
    expect(files.map((each) => statSync(join(attachments, each)).mode & 0o777)).toEqual(files.map(() => 0o600));
    expect(statSync(attachments).mode & 0o777).toBe(0o700);
    store.close();
  });
});

describe("accept-import-reads-days: a run reads what the days of its range ask last, once their files are read, and reports it", () => {
  it("reads the Friday after its files, its text saying the kind and the total of each document read, and keeps it", async () => {
    const kept = keptInMemory();
    const days = askingNothing();
    const { run, log } = runOn(kept, holdingFriday(), scriptedReader(...fridayReadings()), days);

    expect(await run(request())).toEqual(wholeRun());
    expect(log.slice(-2)).toEqual(["read", "read day"]);
    const sent = daySent(days.asked[0]?.day as Day);
    for (const kind of ["receipt", "quote", "payment-proof"]) {
      expect(sent).toContain(`document read: ${kind}; total 48000 centavos`);
    }
    expect(kept.store.read().days.map((each) => [each.day, each.state, each.model, each.at])).toEqual([
      ["2026-01-09", "read", model, at],
    ]);
  });

  it("reads a day again once its documents were read since, and not again when nothing changed", async () => {
    const kept = keptInMemory();
    const limited = problem({ problem: "usage-limit", status: 429, code: undefined, param: undefined });
    const first = await runOn(kept, holdingFriday(), scriptedReader(reading(ofKind("receipt")), limited)).run(
      request({ id: "first" }),
    );
    const days = askingNothing();
    const later = await runOn(kept, holdingFriday(), scriptedReader(...fridayReadings().slice(1)), days).run(
      request({ id: "later" }),
    );
    const again = await runOn(kept, holdingFriday(), scriptedReader()).run(request({ id: "again" }));

    expect([first, later, again].map((each) => each.ok && each.value.days)).toEqual([
      daysReport(),
      daysReport(),
      daysReport({ read: 0, current: 1 }),
    ]);
    expect(daySent(days.asked[0]?.day as Day)).toContain("document read: quote");
  });

  it("reports the asks read and the days that failed, as the reading of days gives them", async () => {
    const kept = keptInMemory();
    const refusal = { problem: "ask-refused", check: "same-ask", field: "asks[1]" } as const;
    const { run } = runOn(
      kept,
      holdingFriday(),
      scriptedReader(...fridayReadings()),
      scriptedConversationReader(refused(refusal)),
    );

    expect(await run(request())).toEqual({
      ...wholeRun(),
      value: {
        ...wholeRun().value,
        days: daysReport({ read: 0, failed: { "ask-refused": 1 }, refused: { "same-ask": 1 } }),
      },
    });
  });

  it("accept-read-days-again: never reads again a day a check refused, run again on the same period", async () => {
    const kept = keptInMemory();
    const refusal = { problem: "ask-refused", check: "same-ask", field: "asks[1]" } as const;
    await runOn(
      kept,
      holdingFriday(),
      scriptedReader(...fridayReadings()),
      scriptedConversationReader(refused(refusal)),
    ).run(request({ id: "first" }));
    const days = askingNothing();
    const again = await runOn(kept, holdingFriday(), scriptedReader(), days).run(request({ id: "again" }));

    expect(again.ok && again.value.days).toEqual(daysReport({ read: 0, current: 1 }));
    expect(days.asked).toEqual([]);
  });

  it("stops at a reading of days refused while another runs, with the reports of the five steps before it", async () => {
    const kept = keptInMemory();
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = () => resolve();
    });
    let told = () => {};
    const asked = new Promise<void>((resolve) => {
      told = () => resolve();
    });
    const days = askingNothing();
    const held: ConversationReader = {
      read: async (day, signal) => {
        told();
        await released;
        return days.read(day, signal);
      },
    };
    const run = conversationRun(
      stepsOn(kept, scripted(holdingFriday()).run, scriptedReader(...fridayReadings()), [], held),
    );
    const first = run(request({ id: "first" }));
    await asked;

    expect(await run(request({ id: "second" }))).toEqual({
      ok: false,
      refusal: {
        step: "days",
        refusal: { reason: "another-day-reading-running" },
        reports: {
          imported: imported("second", nothingNew),
          fetched: fetchReport({ toFetch: 0, fetched: 0 }),
          read: readReport({ toRead: 0, read: {} }),
          proposed: proposeReport({ proposed: 0, alreadyProposed: 2 }),
          whoIsWho: fridayWho(),
        },
      },
    });
    release();
    expect(await first).toEqual({ ...wholeRun(), value: { ...wholeRun().value, imported: imported("first") } });
  });

  it("stops at the reading of days when the Friday's kept reading no longer passes the checks, having proposed what it read", async () => {
    const kept = keptInMemory();
    await runOn(kept, holdingFriday(), scriptedReader(...fridayReadings())).run(request({ id: "first" }));
    kept.store.change((records) =>
      accepted({
        ...records,
        days: records.days.map((each) =>
          each.state === "read"
            ? { ...each, reading: { asks: [{ ...fridayAsks().asks[1], saidIn: [9] }] } as unknown as DayReading }
            : each,
        ),
      }),
    );
    const days = askingNothing();

    expect(await runOn(kept, holdingFriday(), scriptedReader(), days).run(request({ id: "again" }))).toMatchObject({
      ok: false,
      refusal: {
        step: "days",
        refusal: {
          reason: "kept-asks-refused",
          day: "2026-01-09",
          check: "not-a-message-of-the-day",
          field: "asks[0].saidIn[0]",
        },
      },
    });
    expect(days.asked).toEqual([]);
    expect(proposalsIn(kept.store)).toEqual(proposed(gravel, sand));
  });

  it("finds that what the dry run's stand-in answers for the invented Friday passes the checks against it", async () => {
    const kept = keptInMemory();
    await conversationRun(stepsOn(kept, dryRunWacli(), scriptedReader(...fridayReadings())))(
      request({ conversation: dryRunConversation }),
    );
    const { conversations, readings } = kept.store.read();
    const [friday] = daysIn(conversations, readings, { source: "wacli", ...fridayRange }, jobTimeZone);

    expect(checkedAsks(friday as Day, fridayAsks())).toEqual({ ok: true, value: fridayAsks() });
  });
});

/** How each step but the first can refuse, stopping the run. */
const refusing: Readonly<Record<string, Partial<ConversationRunSteps>>> = {
  import: { importConversation: async () => refused({ step: "start", reason: "another-import-running" }) },
  fetch: { fetchAttachments: async () => refused({ reason: "another-fetch-running" }) },
  read: { readAttachments: async () => refused({ reason: "another-reading-running" }) },
  propose: { proposeItems: () => refused({ reason: "malformed", field: "job" }) },
};

describe("accept-who-after-imports: a run proposes who is who as its last step, from everything kept", () => {
  it("proposes who is who after the items, from the bank kept before and the receipt read now, and reports it with the other steps", async () => {
    const kept = keptInMemory();
    keepSupplierPaid(kept.store);
    const { run } = runOn(
      kept,
      holdingFriday(),
      scriptedReader(reading(readingOf(supplierReceipt)), ...fridayReadings().slice(1)),
    );

    expect(await run(request())).toEqual({
      ok: true,
      value: {
        ...wholeRun().value,
        whoIsWho: whoIsWhoReport({ entries: 4, proposed: { "name-inside": 1 } }),
      },
    });
    expect(proposalsIn(kept.store)).toEqual([...proposed(gravel, sand), `${supplierProposal.id} suggested`]);
  });

  it("proposes nothing more when run again, and says what was proposed already", async () => {
    const kept = keptInMemory();
    keepSupplierPaid(kept.store);
    await runOn(
      kept,
      holdingFriday(),
      scriptedReader(reading(readingOf(supplierReceipt)), ...fridayReadings().slice(1)),
    ).run(request({ id: "first" }));
    const after = kept.store.read().proposals;

    const again = await runOn(kept, holdingFriday(), scriptedReader()).run(request({ id: "again" }));

    expect(again).toMatchObject({
      ok: true,
      value: { whoIsWho: whoIsWhoReport({ entries: 4, alreadyProposed: { "name-inside": 1 } }) },
    });
    expect(kept.store.read().proposals).toEqual(after);
  });

  it.each([
    ["a blank job", "start"],
    ["an import that refused", "import"],
    ["a fetch that refused", "fetch"],
    ["a reading that refused", "read"],
    ["a proposing of items that refused", "propose"],
  ])("does not reach it when %s stopped the run", async (_what, step) => {
    const kept = keptInMemory();
    keepSupplierPaid(kept.store);
    const reader = scriptedReader(reading(readingOf(supplierReceipt)), ...fridayReadings().slice(1));
    const asked: string[] = [];
    const steps: ConversationRunSteps = {
      ...stepsOn(kept, scripted(holdingFriday()).run, reader),
      ...refusing[step],
      proposeWhoIsWho: () => {
        asked.push("who is who");
        return whoIsWhoReport();
      },
    };

    const answer = await conversationRun(steps)(request({ job: step === "start" ? "" : "kitchen" }));

    expect(answer).toMatchObject({ ok: false, refusal: { step } });
    expect(asked).toEqual([]);
    expect(proposalsIn(kept.store).filter((each) => each.startsWith("who-is-who:"))).toEqual([]);
  });
});

/**
 * A wacli that answers as `answering` does, except that the calls for which `held` holds wait until `release` is
 * called; `asked` settles once the first of them is asked.
 */
function holdingUntilReleased(answering: Answering, held: (args: readonly string[]) => boolean) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = () => resolve();
  });
  let told = () => {};
  const asked = new Promise<void>((resolve) => {
    told = () => resolve();
  });
  const run: Run = async (args) => {
    if (held(args)) {
      told();
      await released;
    }
    return answering(args);
  };
  return { run, asked, release };
}

/** A reader that reads as `reader` does once `release` is called; `asked` settles once it is first asked. */
function heldReader(reader: Reader) {
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = () => resolve();
  });
  let told = () => {};
  const asked = new Promise<void>((resolve) => {
    told = () => resolve();
  });
  const held: Reader = {
    read: async (document, signal) => {
      told();
      await released;
      return reader.read(document, signal);
    },
  };
  return { reader: held, asked, release };
}

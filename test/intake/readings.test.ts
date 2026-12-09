import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type KeptFileProblem, keptFile } from "../../src/connectors/kept-files.ts";
import {
  type AttachmentRecord,
  type Conversations,
  type Message,
  recordAttachment,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import { type ReadingRecord, recordReading } from "../../src/core/kept-readings.ts";
import { accepted, type Outcome, refused } from "../../src/core/outcome.ts";
import { checkedReading, type Draft, type Reading } from "../../src/core/reading.ts";
import { largestDocument, type Reader, type ReadingProblem } from "../../src/extraction/reader.ts";
import {
  type AttachmentReadingReport,
  type AttachmentReadingRequest,
  attachmentReader,
} from "../../src/intake/readings.ts";
import { openStore, type Store } from "../../src/store/store.ts";
import { fridayMessages, fridayRange } from "../connectors/wacli-support.ts";
import { chatReading, fetchedFile } from "../core/conversation-support.ts";
import { failedFile, model, readAt, readFile, receipt, unsupportedFile } from "../core/reading-support.ts";
import { scriptedReader } from "../extraction/scripted-reader.ts";
import { temporaryFolder } from "../temp.ts";

// Every database here is in memory and every folder is made for the test in a temporary folder; both hold invented
// data only. Every file is a few invented bytes written by the test, and every reading comes from a scripted reader:
// nothing here reaches a model.

const root = temporaryFolder("reading-intake");
afterAll(() => rmSync(root, { recursive: true, force: true }));

let folders = 0;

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

/** The Friday's messages with an image or a document, oldest first: the files there are to read. */
const toRead = [gravel, sand, budget, proof];

/** The invented content of a message's file, and its SHA-256 in hex. */
const contentOf = (message: Message) => `invented file of ${message.message}`;
const hashOf = (message: Message) => createHash("sha256").update(contentOf(message)).digest("hex");
const bytesOf = (message: Message) => new TextEncoder().encode(contentOf(message));

/** A reading of the invented receipt, with its kind as `kind` says. */
function readingOf(kind: Draft["kind"] = { state: "read", value: "receipt", excerpt: "CUPOM NÃO FISCAL" }): Reading {
  const reading = checkedReading({ ...receipt, kind });
  if (!reading.ok) {
    throw new Error(`not a reading: ${reading.refusal.field}`);
  }
  return reading.value;
}
const ofKind = (value: "receipt" | "quote" | "payment-proof" | "other") =>
  readingOf({ state: "read", value, excerpt: "Invented excerpt" });

const reading = (value = readingOf()): Outcome<Reading, ReadingProblem> => accepted(value);
const problem = (refusal: ReadingProblem): Outcome<Reading, ReadingProblem> => refused(refusal);

type Fetched = {
  readonly store: Store;
  readonly folder: string;
  /** The hashes of the files asked for, in the order asked. */
  readonly loaded: string[];
  readonly file: (hash: string) => Promise<Outcome<Uint8Array, KeptFileProblem>>;
};

/**
 * A store in memory that holds Saturday's import of the Friday with the file of every attachment fetched, each of its
 * own content, unless `records` says otherwise; and a folder that keeps those files under their hashes.
 */
function afterFetching(records: (message: Message) => AttachmentRecord = (each) => fetchedOf(each)): Fetched {
  const store = openStore(":memory:");
  store.change((held) => {
    let conversations: Outcome<Conversations, unknown> = recordConversationImport(
      held.conversations,
      chatReading("saturday", fridayMessages),
    );
    for (const message of [gravel, sand, voice, budget, proof]) {
      conversations = conversations.ok ? recordAttachment(conversations.value, records(message)) : conversations;
    }
    return conversations.ok ? accepted({ ...held, conversations: conversations.value }) : conversations;
  });
  const folder = join(root, `files-${folders++}`);
  mkdirSync(folder);
  for (const message of [gravel, sand, voice, budget, proof]) {
    writeFileSync(join(folder, hashOf(message)), contentOf(message), { mode: 0o600 });
  }
  const loaded: string[] = [];
  const file = (hash: string) => {
    loaded.push(hash);
    return keptFile(folder, hash);
  };
  return { store, folder, loaded, file };
}

/** The record of a message's file fetched with its invented content, of its size unless `bytes` says otherwise. */
const fetchedOf = (message: Message, bytes = bytesOf(message).length) =>
  fetchedFile(message, hashOf(message), { bytes, mimeType: message.attachment?.mimeType });

const request = (fields: Partial<AttachmentReadingRequest> = {}): AttachmentReadingRequest => ({
  ...fridayRange,
  at: readAt,
  ...fields,
});

/** What a run reports, with nothing done unless `fields` says otherwise. */
const report = (fields: Partial<AttachmentReadingReport>): AttachmentReadingReport => ({
  toRead: 4,
  read: {},
  unsupported: {},
  failed: {},
  notRead: {},
  notRecorded: 0,
  left: 0,
  stopped: undefined,
  ...fields,
});

/** Reads the Friday's fetched files with `reader`, with `fields` in the request. */
async function readWith(reader: Reader, fields: Partial<AttachmentReadingRequest> = {}, fetched = afterFetching()) {
  const outcome = await attachmentReader(fetched.store, reader, fetched.file, model)(request(fields));
  return { outcome, ...fetched };
}

/** The messages whose files a scripted reader was given, in the order given. */
const askedFor = (reader: ReturnType<typeof scriptedReader>) =>
  reader.asked.map(({ document }) =>
    fridayMessages.find((each) => new TextDecoder().decode(document) === contentOf(each)),
  );

const readingsIn = (store: Store) => store.read().readings;

/** What a run stopped at. The rows of a table name every problem, so the stopping ones take a cast. */
type Stopped = AttachmentReadingReport["stopped"];

describe("accept-readings-one-by-one: each outcome is recorded as it happens, and a run stops only when the access cannot be used", () => {
  it("reads the Friday's fetched images and documents oldest first, records each reading, and counts them by kind", async () => {
    const reader = scriptedReader(
      reading(ofKind("receipt")),
      reading(ofKind("quote")),
      reading(ofKind("payment-proof")),
      reading(ofKind("other")),
    );
    const { outcome, store, loaded } = await readWith(reader);

    expect(outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 1, quote: 1, "payment-proof": 1, other: 1 } }),
    });
    expect(askedFor(reader)).toEqual(toRead);
    expect(loaded).toEqual(toRead.map(hashOf));
    expect(readingsIn(store)).toEqual([
      readFile(hashOf(gravel), ofKind("receipt")),
      readFile(hashOf(sand), ofKind("quote")),
      readFile(hashOf(budget), ofKind("payment-proof")),
      readFile(hashOf(proof), ofKind("other")),
    ]);
  });

  it("counts a reading whose kind is absent or unreadable under a kind not read", async () => {
    const reader = scriptedReader(
      reading(readingOf({ state: "absent" })),
      reading(readingOf({ state: "unreadable" })),
      reading(),
    );
    const { outcome } = await readWith(reader);

    expect(outcome).toEqual({ ok: true, value: report({ read: { unknown: 2, receipt: 2 } }) });
  });

  it("asks for the next file only once the reading before it has ended", async () => {
    const scripted = scriptedReader(reading());
    let running = 0;
    let most = 0;
    const reader: Reader = {
      read: async (document, signal) => {
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        return scripted.read(document, signal);
      },
    };
    await readWith(reader);

    expect(askedFor(scripted)).toEqual(toRead);
    expect(most).toBe(1);
  });

  it("records each outcome before reading the next file", async () => {
    const fetched = afterFetching();
    const seen: number[] = [];
    const scripted = scriptedReader(
      reading(),
      problem({ problem: "answer-empty" }),
      problem({ problem: "empty-document" }),
    );
    const reader: Reader = {
      read: (document, signal) => {
        seen.push(readingsIn(fetched.store).length);
        return scripted.read(document, signal);
      },
    };
    await readWith(reader, {}, fetched);

    expect(seen).toEqual([0, 1, 2, 3]);
  });

  it("gives the reader the signal of the request, and one never interrupted when the request has none", async () => {
    const signals: AbortSignal[] = [];
    const reader: Reader = {
      read: async (_document, signal) => {
        signals.push(signal);
        return reading();
      },
    };
    const controller = new AbortController();
    await readWith(reader, { signal: controller.signal, limit: 1 });
    await readWith(reader, { limit: 1 });

    expect(signals[0]).toBe(controller.signal);
    expect(signals[1]?.aborted).toBe(false);
  });

  it("records a file that cannot be sent as it is as unsupported, and counts it by why", async () => {
    const reader = scriptedReader(
      problem({ problem: "unsupported-document" }),
      problem({ problem: "empty-document" }),
      reading(),
      problem({ problem: "unsupported-document" }),
    );
    const { outcome, store } = await readWith(reader);

    expect(outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 1 }, unsupported: { "unsupported-document": 2, "empty-document": 1 } }),
    });
    expect(readingsIn(store)).toEqual([
      unsupportedFile(hashOf(gravel), "unsupported-document"),
      unsupportedFile(hashOf(sand), "empty-document"),
      readFile(hashOf(budget), readingOf()),
      unsupportedFile(hashOf(proof), "unsupported-document"),
    ]);
  });

  it("records a file whose size is above the reader's limit as too large, without loading it or asking the reader", async () => {
    const fetched = afterFetching((each) => fetchedOf(each, each === budget ? largestDocument + 1 : undefined));
    const reader = scriptedReader(reading());
    const { outcome, store, loaded } = await readWith(reader, {}, fetched);

    expect(outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 3 }, unsupported: { "document-too-large": 1 } }),
    });
    expect(loaded).toEqual([gravel, sand, proof].map(hashOf));
    expect(askedFor(reader)).toEqual([gravel, sand, proof]);
    expect(readingsIn(store)[2]).toEqual(unsupportedFile(hashOf(budget), "document-too-large"));
  });

  it("loads and reads a file whose size is exactly the reader's limit", async () => {
    const fetched = afterFetching((each) => fetchedOf(each, largestDocument));
    const reader = scriptedReader(reading());
    const { outcome, loaded } = await readWith(reader, { limit: 1 }, fetched);

    expect(outcome).toEqual({ ok: true, value: report({ read: { receipt: 1 }, left: 3 }) });
    expect(loaded).toEqual([hashOf(gravel)]);
  });

  it("records an answer that was not a reading as failed, with the field at fault when it names one, by the model", async () => {
    const reader = scriptedReader(
      problem({ problem: "not-well-formed", field: "total.value" }),
      problem({ problem: "answer-incomplete", reason: "max_output_tokens" }),
      problem({ problem: "answer-of-another-shape", field: "items[0].unit" }),
      problem({ problem: "answer-not-json" }),
    );
    const { outcome, store } = await readWith(reader);

    expect(outcome).toEqual({
      ok: true,
      value: report({
        failed: { "not-well-formed": 1, "answer-incomplete": 1, "answer-of-another-shape": 1, "answer-not-json": 1 },
      }),
    });
    expect(readingsIn(store)).toEqual([
      failedFile(hashOf(gravel), "not-well-formed", "total.value"),
      failedFile(hashOf(sand), "answer-incomplete"),
      failedFile(hashOf(budget), "answer-of-another-shape", "items[0].unit"),
      failedFile(hashOf(proof), "answer-not-json"),
    ]);
  });

  it.each<[string, ReadingProblem]>([
    ["no answer", { problem: "no-answer" }],
    ["an answer cut short", { problem: "interrupted" }],
    ["a time run out", { problem: "timed-out" }],
    ["a server's error", { problem: "refused", status: 503, code: undefined, param: undefined }],
  ])("records nothing for %s, counts it by its name, and goes on to the next", async (_what, passing) => {
    const reader = scriptedReader(reading(), problem(passing), reading(), problem(passing));
    const { outcome, store } = await readWith(reader);

    expect(outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 2 }, notRead: { [passing.problem]: 2 } }),
    });
    expect(askedFor(reader)).toEqual(toRead);
    expect(readingsIn(store)).toEqual([readFile(hashOf(gravel), readingOf()), readFile(hashOf(budget), readingOf())]);
  });

  it("records nothing for a file that is not in the folder or whose content changed, counts each, and goes on", async () => {
    const fetched = afterFetching();
    rmSync(join(fetched.folder, hashOf(sand)));
    writeFileSync(join(fetched.folder, hashOf(proof)), "an invented file changed since it was fetched");
    const reader = scriptedReader(reading());
    const { outcome, store } = await readWith(reader, {}, fetched);

    expect(outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 2 }, notRead: { "file-missing": 1, "content-differs": 1 } }),
    });
    expect(askedFor(reader)).toEqual([gravel, budget]);
    expect(readingsIn(store)).toEqual([readFile(hashOf(gravel), readingOf()), readFile(hashOf(budget), readingOf())]);
  });

  it.each<[string, ReadingProblem]>([
    ["the plan may not be used", { problem: "not-entitled", status: 403, code: undefined, param: undefined }],
    ["the plan's limit is reached", { problem: "usage-limit", status: 429, code: undefined, param: undefined }],
    ["the model is not allowed", { problem: "unsupported-capability", status: 400, code: undefined, param: "model" }],
    ["the sign-in is gone", { problem: "signed-out", status: 401, code: undefined, param: undefined }],
    ["the kept sign-in cannot be read", { problem: "kept-sign-in", path: "/invented/sign-in.json", why: "unreadable" }],
    ["the sign-in was declined", { problem: "declined" }],
    ["the sign-in is not verified", { problem: "id-token-not-verified" }],
    ["the person stopped it", { problem: "cancelled" }],
    ["OpenAI answers with something that is not JSON", { problem: "not-json" }],
    ["OpenAI answers in a way the access does not know", { problem: "unexpected-answer", field: "type" }],
  ])("stops when %s, keeping what was recorded before and trying nothing after", async (_what, stopping) => {
    const reader = scriptedReader(reading(), problem({ problem: "answer-empty" }), problem(stopping), reading());
    const { outcome, store, loaded } = await readWith(reader);

    expect(outcome).toEqual({
      ok: true,
      value: report({
        read: { receipt: 1 },
        failed: { "answer-empty": 1 },
        left: 2,
        stopped: stopping.problem as Stopped,
      }),
    });
    expect(askedFor(reader)).toEqual([gravel, sand, budget]);
    expect(loaded).toEqual([gravel, sand, budget].map(hashOf));
    expect(readingsIn(store)).toEqual([
      readFile(hashOf(gravel), readingOf()),
      failedFile(hashOf(sand), "answer-empty"),
    ]);
  });

  it("reads at most as many as the limit, oldest first, and leaves the others for a later run", async () => {
    const reader = scriptedReader(reading());
    const { outcome, store } = await readWith(reader, { limit: 2 });

    expect(outcome).toEqual({ ok: true, value: report({ read: { receipt: 2 }, left: 2 }) });
    expect(askedFor(reader)).toEqual([gravel, sand]);
    expect(readingsIn(store)).toHaveLength(2);
  });

  it("reads only the files of the range asked for", async () => {
    const reader = scriptedReader(reading());
    const { outcome } = await readWith(reader, { from: sand.at, to: proof.at });

    expect(outcome).toEqual({ ok: true, value: report({ toRead: 2, read: { receipt: 2 } }) });
    expect(askedFor(reader)).toEqual([sand, budget]);
  });

  it("loads and asks nothing when there is nothing to read, or the limit is zero", async () => {
    const none = await readWith(scriptedReader(reading()), { from: "2026-01-09T16:02:45Z" });
    const zeroReader = scriptedReader(reading());
    const zero = await readWith(zeroReader, { limit: 0 });

    expect(none.outcome).toEqual({ ok: true, value: report({ toRead: 0 }) });
    expect(none.loaded).toEqual([]);
    expect(zero.outcome).toEqual({ ok: true, value: report({ left: 4 }) });
    expect(zero.loaded).toEqual([]);
    expect(zeroReader.asked).toEqual([]);
  });

  it("counts as not recorded an outcome the core refuses, and goes on", async () => {
    const fetched = afterFetching();
    const scripted = scriptedReader(
      reading(),
      problem({ problem: "answer-empty" }),
      problem({ problem: "empty-document" }),
    );
    const reader: Reader = {
      read: (document, signal) => {
        if (scripted.asked.length === 1) {
          fetched.store.change((records) => {
            const readings = recordReading(records.readings, records.conversations, unsupportedFile(hashOf(sand)));
            return readings.ok ? accepted({ ...records, readings: readings.value }) : readings;
          });
        }
        return scripted.read(document, signal);
      },
    };
    const { outcome, store } = await readWith(reader, {}, fetched);
    const slugless = await readWith(scriptedReader(reading()), { limit: 1 }, afterFetching());
    const unrecorded = await attachmentReader(
      slugless.store,
      scriptedReader(reading()),
      slugless.file,
      "invented model",
    )(request({ limit: 1 }));

    expect(outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 1 }, unsupported: { "empty-document": 2 }, notRecorded: 1 }),
    });
    expect(readingsIn(store).map((each: ReadingRecord) => each.state)).toEqual([
      "read",
      "unsupported",
      "unsupported",
      "unsupported",
    ]);
    expect(unrecorded).toEqual({ ok: true, value: report({ toRead: 3, notRecorded: 1, left: 2 }) });
  });

  it("reads nothing when interrupted before it starts, and leaves every file for a later run", async () => {
    const reader = scriptedReader(reading());
    const { outcome, store, loaded } = await readWith(reader, { signal: AbortSignal.abort() });

    expect(outcome).toEqual({ ok: true, value: report({ left: 4, stopped: "cancelled" }) });
    expect(loaded).toEqual([]);
    expect(readingsIn(store)).toEqual([]);
  });

  it("stops when interrupted, recording what the reading under way gave but not a problem it caused", async () => {
    const interrupting = (outcome: Outcome<Reading, ReadingProblem>) => {
      const controller = new AbortController();
      const scripted = scriptedReader(reading(), outcome);
      const reader: Reader = {
        read: (document, signal) => {
          if (scripted.asked.length === 1) {
            controller.abort();
          }
          return scripted.read(document, signal);
        },
      };
      return { reader, signal: controller.signal };
    };
    const cut = interrupting(problem({ problem: "no-answer" }));
    const finished = interrupting(reading(ofKind("quote")));
    const failedAnswer = interrupting(problem({ problem: "answer-empty" }));
    const afterCut = await readWith(cut.reader, { signal: cut.signal });
    const afterFinished = await readWith(finished.reader, { signal: finished.signal });
    const afterFailure = await readWith(failedAnswer.reader, { signal: failedAnswer.signal });

    expect(afterCut.outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 1 }, left: 3, stopped: "cancelled" }),
    });
    expect(readingsIn(afterCut.store)).toEqual([readFile(hashOf(gravel), readingOf())]);
    expect(afterFinished.outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 1, quote: 1 }, left: 2, stopped: "cancelled" }),
    });
    expect(readingsIn(afterFinished.store)).toEqual([
      readFile(hashOf(gravel), readingOf()),
      readFile(hashOf(sand), ofKind("quote")),
    ]);
    expect(afterFailure.outcome).toEqual({
      ok: true,
      value: report({ read: { receipt: 1 }, failed: { "answer-empty": 1 }, left: 2, stopped: "cancelled" }),
    });
  });

  it("keeps what it recorded when the run is cut short by an error, and reads the rest the next time", async () => {
    const fetched = afterFetching();
    const scripted = scriptedReader(reading());
    const breaking: Reader = {
      read: (document, signal) =>
        scripted.asked.length === 2
          ? Promise.reject(new Error("the machine went to sleep"))
          : scripted.read(document, signal),
    };

    await expect(attachmentReader(fetched.store, breaking, fetched.file, model)(request())).rejects.toThrow(
      "the machine went to sleep",
    );
    expect(readingsIn(fetched.store)).toEqual([
      readFile(hashOf(gravel), readingOf()),
      readFile(hashOf(sand), readingOf()),
    ]);

    const again = await readWith(scriptedReader(reading()), {}, fetched);
    expect(again.outcome).toEqual({ ok: true, value: report({ toRead: 2, read: { receipt: 2 } }) });
  });

  it("reports counts only: no hash, path, excerpt or value of a reading", async () => {
    const fetched = afterFetching();
    rmSync(join(fetched.folder, hashOf(budget)));
    const reader = scriptedReader(
      reading(),
      problem({ problem: "not-well-formed", field: "total.value" }),
      problem({ problem: "kept-sign-in", path: "/invented/sign-in.json", why: "unreadable" }),
    );
    const { outcome } = await readWith(reader, {}, fetched);
    const text = JSON.stringify(outcome);

    for (const hidden of [...toRead.map(hashOf), fetched.folder, "/invented", "total.value", "CUPOM", "Depósito"]) {
      expect(text).not.toContain(hidden);
    }
  });
});

describe("accept-readings-repeatable: a later run reads nothing already read and tries the failed again", () => {
  it("reads nothing already read or unsupported when run again, and tries what failed after what was never tried", async () => {
    const fetched = afterFetching();
    await readWith(
      scriptedReader(
        reading(),
        problem({ problem: "answer-empty" }),
        problem({ problem: "unsupported-document" }),
        problem({ problem: "no-answer" }),
      ),
      {},
      fetched,
    );
    const reader = scriptedReader(reading());
    const { outcome, store } = await readWith(reader, { at: "2026-01-17T13:30:00.000Z" }, fetched);

    expect(outcome).toEqual({ ok: true, value: report({ toRead: 2, read: { receipt: 2 } }) });
    expect(askedFor(reader)).toEqual([proof, sand]);
    expect(readingsIn(store)).toEqual([
      readFile(hashOf(gravel), readingOf()),
      readFile(hashOf(sand), readingOf(), { at: "2026-01-17T13:30:00.000Z" }),
      unsupportedFile(hashOf(budget), "unsupported-document"),
      readFile(hashOf(proof), readingOf(), { at: "2026-01-17T13:30:00.000Z" }),
    ]);
  });

  it("with the same limit reads every file never tried before trying again one that failed", async () => {
    const fetched = afterFetching();
    const failing = problem({ problem: "answer-not-json" });
    const runs = [];
    for (const day of ["10", "17", "24"]) {
      const reader = scriptedReader(failing);
      runs.push({ reader, ...(await readWith(reader, { limit: 2, at: `2026-01-${day}T13:30:00.000Z` }, fetched)) });
    }

    expect(runs.map(({ reader }) => askedFor(reader))).toEqual([
      [gravel, sand],
      [budget, proof],
      [gravel, sand],
    ]);
    expect(runs.map(({ outcome }) => outcome)).toEqual([
      { ok: true, value: report({ failed: { "answer-not-json": 2 }, left: 2 }) },
      { ok: true, value: report({ failed: { "answer-not-json": 2 }, left: 2 }) },
      { ok: true, value: report({ failed: { "answer-not-json": 2 }, left: 2 }) },
    ]);
  });

  it("refuses another run at once while one is going, without loading, reading or writing anything", async () => {
    const fetched = afterFetching();
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = () => resolve();
    });
    let reach = () => {};
    const reached = new Promise<void>((resolve) => {
      reach = () => resolve();
    });
    const scripted = scriptedReader(reading());
    const held: Reader = {
      read: async (document, signal) => {
        reach();
        await released;
        return scripted.read(document, signal);
      },
    };
    const readAttachments = attachmentReader(fetched.store, held, fetched.file, model);

    const first = readAttachments(request());
    await reached;
    expect(await readAttachments(request())).toEqual({ ok: false, refusal: { reason: "another-reading-running" } });
    expect(fetched.loaded).toEqual([hashOf(gravel)]);
    expect(readingsIn(fetched.store)).toEqual([]);

    release();
    expect(await first).toEqual({ ok: true, value: report({ read: { receipt: 4 } }) });
  });

  it.each<[string, () => Reader, unknown]>([
    ["read everything", () => scriptedReader(reading()), { ok: true, value: report({ read: { receipt: 4 } }) }],
    [
      "stopped because the sign-in is gone",
      () => scriptedReader(problem({ problem: "signed-out", status: 401, code: undefined, param: undefined })),
      { ok: true, value: report({ left: 4, stopped: "signed-out" }) },
    ],
    [
      "failed because its reader threw an error",
      () => ({ read: () => Promise.reject(new Error("the reader broke")) }),
      { message: "the reader broke" },
    ],
  ])("lets the next run go once the one before it %s", async (_what, first, ended) => {
    const fetched = afterFetching();
    const reader = { current: first() };
    const readAttachments = attachmentReader(
      fetched.store,
      { read: (document, signal) => reader.current.read(document, signal) },
      fetched.file,
      model,
    );

    expect(await readAttachments(request()).catch((error: unknown) => error)).toMatchObject(ended as object);
    reader.current = scriptedReader(reading());
    expect(await readAttachments(request())).toMatchObject({ ok: true });
  });
});

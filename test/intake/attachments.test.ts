import { createHash } from "node:crypto";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Run } from "../../src/connectors/run.ts";
import type { FetchProblem } from "../../src/connectors/wacli.ts";
import { type AttachmentRecord, type Message, recordConversationImport } from "../../src/core/conversation.ts";
import { accepted } from "../../src/core/outcome.ts";
import {
  type AttachmentFetchReport,
  type AttachmentFetchRequest,
  attachmentFetcher,
} from "../../src/intake/attachments.ts";
import { openStore, type Store } from "../../src/store/store.ts";
import { failed, type Reply, scripted, unanswered } from "../connectors/support.ts";
import {
  answered,
  asksDoctor,
  commandOf,
  doctor,
  doctorWith,
  download,
  flagValue,
  fridayMessages,
  fridayRange,
  recorded,
  refusing,
  serving,
} from "../connectors/wacli-support.ts";
import { chatReading, fetchedAt, fetchedFile, unavailableFile } from "../core/conversation-support.ts";
import { temporaryFolder } from "../temp.ts";
import { heldBack } from "./support.ts";

// Every database here is in memory and every folder is made for the test in a temporary folder; both hold invented
// data only. Every answer of wacli is a recorded answer with invented content, or built from one, and every file it
// "downloads" is a few invented bytes written by the scripted wacli.

const root = temporaryFolder("attachment-intake");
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

/** The Friday's messages with an image, a document or an audio, oldest first. */
const withFiles = [gravel, sand, voice, budget, proof];

/** The invented content wacli holds as the file of a message, and its SHA-256 in hex. */
const contentOf = (message: Message) => `invented file of ${message.message}`;
const hashOf = (message: Message) => createHash("sha256").update(contentOf(message)).digest("hex");

/** The record of a message's file as a fetch of the scripted wacli leaves it, at `fetchedAt`. */
const kept = (message: Message): AttachmentRecord =>
  fetchedFile(message, hashOf(message), {
    bytes: Buffer.byteLength(contentOf(message)),
    mimeType: download["mime_type"] as string,
  });

type Answering = (args: readonly string[]) => Reply;

/**
 * A wacli that is signed in and holds the Friday's files, each with its own content, except for the messages that
 * `answers` names, whose download it answers as given there. `doctor` answers `doctorAnswer`.
 */
function holdingFiles(answers: Readonly<Record<string, Answering>> = {}, doctorAnswer: Reply = answered(doctor)) {
  return (args: readonly string[]): Reply => {
    if (commandOf(args) === "doctor") {
      return doctorAnswer;
    }
    const id = flagValue(args, "--id") ?? "";
    const message = fridayMessages.find((each) => each.message === id) as Message;
    return (answers[id] ?? serving(contentOf(message)))(args);
  };
}

/** The ids of the messages whose files a list of calls asked for, in the order asked. */
const asked = (calls: readonly (readonly string[])[]) =>
  calls.filter((call) => commandOf(call) === "media").map((call) => flagValue(call, "--id"));
const idsOf = (messages: readonly Message[]) => messages.map((each) => each.message);

/** A store in memory that holds Saturday's import of the Friday, with no attachment yet tried. */
function afterSaturday(): Store {
  const store = openStore(":memory:");
  store.change((records) => {
    const conversations = recordConversationImport(records.conversations, chatReading("saturday", fridayMessages));
    return conversations.ok ? accepted({ ...records, conversations: conversations.value }) : conversations;
  });
  return store;
}

const request = (fields: Partial<AttachmentFetchRequest> = {}): AttachmentFetchRequest => ({
  ...fridayRange,
  at: fetchedAt,
  ...fields,
});

/** What a run reports, with nothing done unless `fields` says otherwise. */
const report = (fields: Partial<AttachmentFetchReport>): AttachmentFetchReport => ({
  toFetch: 5,
  fetched: 0,
  unavailable: {},
  notFetched: {},
  notRecorded: 0,
  left: 0,
  stopped: undefined,
  ...fields,
});

/** Runs the fetch of the Friday's attachments, with `fields` in the request, against a wacli that answers `answering`. */
async function fetchedFrom(
  answering: Answering,
  fields: Partial<AttachmentFetchRequest> = {},
  store = afterSaturday(),
) {
  const wacli = scripted(answering);
  const folder = newFolder();
  const outcome = await attachmentFetcher(store, wacli.run, folder)(request(fields));
  return { outcome, calls: wacli.calls, store, folder };
}

const attachmentsIn = (store: Store) => store.read().conversations.attachments;

describe("accept-chat-attachments-fetched-one-by-one: each outcome is recorded as it happens", () => {
  it("checks wacli, then fetches the Friday's images, documents and audio oldest first, and records each file", async () => {
    const { outcome, calls, store, folder } = await fetchedFrom(holdingFiles());

    expect(outcome).toEqual({ ok: true, value: report({ fetched: 5 }) });
    expect(calls[0]).toEqual(asksDoctor);
    expect(calls.slice(1).map(commandOf)).toEqual(withFiles.map(() => "media"));
    expect(asked(calls)).toEqual(idsOf(withFiles));
    expect(attachmentsIn(store)).toEqual(withFiles.map(kept));
    expect(readdirSync(folder).sort()).toEqual(withFiles.map(hashOf).sort());
  });

  it("asks for the next file only once the download before it has ended", async () => {
    const wacli = scripted(holdingFiles());
    let running = 0;
    let most = 0;
    const run: Run = async (args) => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running -= 1;
      return wacli.run(args);
    };

    await attachmentFetcher(afterSaturday(), run, newFolder())(request());

    expect(asked(wacli.calls)).toEqual(idsOf(withFiles));
    expect(most).toBe(1);
  });

  it("records each outcome before asking for the next file", async () => {
    const store = afterSaturday();
    const seen: number[] = [];
    const answering = holdingFiles();
    const wacli = scripted((args) => {
      if (commandOf(args) === "media") {
        seen.push(attachmentsIn(store).length);
      }
      return answering(args);
    });

    await attachmentFetcher(store, wacli.run, newFolder())(request());

    expect(seen).toEqual([0, 1, 2, 3, 4]);
  });

  it("keeps what it fetched when the run is cut short, and fetches the rest the next time", async () => {
    const store = afterSaturday();
    const answering = holdingFiles();
    let downloads = 0;
    const breaking: Run = (args) => {
      downloads += commandOf(args) === "media" ? 1 : 0;
      return downloads === 3 ? Promise.reject(new Error("the machine went to sleep")) : scripted(answering).run(args);
    };
    const folder = newFolder();
    const fetchAttachments = attachmentFetcher(store, (args) => breaking(args), folder);

    await expect(fetchAttachments(request())).rejects.toThrow("the machine went to sleep");
    expect(attachmentsIn(store)).toEqual([kept(gravel), kept(sand)]);

    const again = await fetchedFrom(answering, {}, store);
    expect(again.outcome).toEqual({ ok: true, value: report({ toFetch: 3, fetched: 3 }) });
    expect(attachmentsIn(store)).toEqual(withFiles.map(kept));
  });

  it("records an attachment WhatsApp no longer serves with the status it answered, and counts it by status", async () => {
    const answers = {
      [gravel.message]: () => refusing("download failed with status code 403"),
      [voice.message]: () => refusing("download failed with status code 410"),
      [proof.message]: () => failed(1, recorded("error-media-expired.json")),
    };
    const { outcome, calls, store } = await fetchedFrom(holdingFiles(answers));

    expect(outcome).toEqual({ ok: true, value: report({ fetched: 2, unavailable: { 403: 2, 410: 1 } }) });
    expect(asked(calls)).toEqual(idsOf(withFiles));
    expect(attachmentsIn(store)).toEqual([
      unavailableFile(gravel, 403),
      kept(sand),
      unavailableFile(voice, 410),
      kept(budget),
      unavailableFile(proof, 403),
    ]);
  });

  it.each<[string, Answering, FetchProblem["problem"]]>([
    [
      "a download that failed with another status",
      () => refusing("download failed with status code 500"),
      "download-failed",
    ],
    ["a download that ran out of time", () => failed(1, recorded("error-deadline.json")), "timed-out"],
    ["wacli not answering", () => unanswered("no-answer"), "no-answer"],
    ["a refusal the connector does not know", () => refusing("database is locked"), "refused"],
    ["wacli holding no media for the message", () => failed(1, recorded("error-no-media.json")), "no-attachment"],
    ["wacli not holding the message", () => failed(1, recorded("error-not-in-archive.json")), "not-in-archive"],
    [
      "a file wacli says it wrote and did not",
      (args) =>
        answered({
          ...download,
          chat: flagValue(args, "--chat"),
          id: flagValue(args, "--id"),
          path: flagValue(args, "--output"),
        }),
      "file-missing",
    ],
    ["a file of another size than wacli says", serving("short", { bytes: 3 }), "size-differs"],
  ])("records nothing for %s, counts it by its name, and goes on to the next", async (_what, answering, problem) => {
    const { outcome, calls, store } = await fetchedFrom(
      holdingFiles({ [sand.message]: answering, [budget.message]: answering }),
    );

    expect(outcome).toEqual({ ok: true, value: report({ fetched: 3, notFetched: { [problem]: 2 } }) });
    expect(asked(calls)).toEqual(idsOf(withFiles));
    expect(attachmentsIn(store)).toEqual([kept(gravel), kept(voice), kept(proof)]);
  });

  it("counts each problem that may pass under its own name", async () => {
    const answers = {
      [gravel.message]: () => unanswered("no-answer"),
      [sand.message]: () => failed(1, recorded("error-deadline.json")),
      [proof.message]: () => unanswered("no-answer"),
    };
    const { outcome } = await fetchedFrom(holdingFiles(answers));

    expect(outcome).toEqual({
      ok: true,
      value: report({ fetched: 2, notFetched: { "no-answer": 2, "timed-out": 1 } }),
    });
  });

  it.each<[string, Answering, FetchProblem["problem"]]>([
    ["wacli is no longer installed", () => unanswered("not-installed"), "not-installed"],
    ["wacli has no read-only mode", () => failed(1, recorded("error-unknown-flag.json")), "no-read-only-mode"],
    ["wacli answers with something that is not JSON", () => failed(1, "panic: runtime error\n"), "not-json"],
    [
      "wacli's answer does not say it recorded nothing",
      serving(contentOf(voice), { recorded: true }),
      "unexpected-answer",
    ],
  ])("stops when %s, keeping what was fetched before and trying nothing after", async (_what, answering, problem) => {
    const { outcome, calls, store } = await fetchedFrom(holdingFiles({ [voice.message]: answering }));

    expect(outcome).toEqual({ ok: true, value: report({ fetched: 2, left: 3, stopped: problem }) });
    expect(asked(calls)).toEqual(idsOf([gravel, sand, voice]));
    expect(attachmentsIn(store)).toEqual([kept(gravel), kept(sand)]);
  });

  it.each<[string, Reply, FetchProblem["problem"]]>([
    ["wacli is not signed in", answered(doctorWith({ authenticated: false })), "not-signed-in"],
    ["wacli's session was revoked", answered(doctorWith({ session_revoked: true })), "not-signed-in"],
    ["wacli has no read-only mode", failed(1, recorded("error-unknown-flag.json")), "no-read-only-mode"],
    ["wacli is not installed", unanswered("not-installed"), "not-installed"],
    ["wacli does not answer", unanswered("no-answer"), "no-answer"],
  ])("fetches nothing and says so when %s", async (_what, doctorAnswer, problem) => {
    const { outcome, calls, store } = await fetchedFrom(holdingFiles({}, doctorAnswer));

    expect(outcome).toEqual({ ok: true, value: report({ left: 5, stopped: problem }) });
    expect(calls).toEqual([asksDoctor]);
    expect(attachmentsIn(store)).toEqual([]);
  });

  it("fetches at most as many as the limit, oldest first, and leaves the others for a later run", async () => {
    const { outcome, calls, store } = await fetchedFrom(holdingFiles(), { limit: 2 });

    expect(outcome).toEqual({ ok: true, value: report({ fetched: 2, left: 3 }) });
    expect(asked(calls)).toEqual(idsOf([gravel, sand]));
    expect(attachmentsIn(store)).toEqual([kept(gravel), kept(sand)]);
  });

  it("fetches only the attachments of the range asked for", async () => {
    const { outcome, calls } = await fetchedFrom(holdingFiles(), { from: sand.at, to: proof.at });

    expect(outcome).toEqual({ ok: true, value: report({ toFetch: 3, fetched: 3 }) });
    expect(asked(calls)).toEqual(idsOf([sand, voice, budget]));
  });

  it("asks wacli nothing when there is nothing to fetch, or the limit is zero", async () => {
    const none = await fetchedFrom(holdingFiles(), { from: "2026-01-09T16:02:45Z" });
    const zero = await fetchedFrom(holdingFiles(), { limit: 0 });

    expect(none.outcome).toEqual({ ok: true, value: report({ toFetch: 0 }) });
    expect(none.calls).toEqual([]);
    expect(zero.outcome).toEqual({ ok: true, value: report({ left: 5 }) });
    expect(zero.calls).toEqual([]);
  });

  it("counts as not recorded a file whose message an import meanwhile found without an attachment", async () => {
    const store = afterSaturday();
    const answering = holdingFiles();
    const withoutPhoto = [{ ...gravel, attachment: undefined }, ...fridayMessages.slice(1)];
    const wacli = scripted((args) => {
      if (flagValue(args, "--id") === gravel.message) {
        store.change((records) => {
          const conversations = recordConversationImport(records.conversations, chatReading("sunday", withoutPhoto));
          return conversations.ok ? accepted({ ...records, conversations: conversations.value }) : conversations;
        });
      }
      return answering(args);
    });

    const outcome = await attachmentFetcher(store, wacli.run, newFolder())(request());

    expect(outcome).toEqual({ ok: true, value: report({ fetched: 4, notRecorded: 1 }) });
    expect(attachmentsIn(store)).toEqual(withFiles.slice(1).map(kept));
  });
});

describe("accept-chat-attachments-repeatable: a later run fetches nothing already fetched", () => {
  it("fetches nothing already fetched when run again, and tries again the unavailable and those not fetched", async () => {
    const store = afterSaturday();
    const first = holdingFiles({
      [gravel.message]: () => refusing("download failed with status code 404"),
      [budget.message]: () => unanswered("no-answer"),
    });
    await fetchedFrom(first, {}, store);
    const { outcome, calls } = await fetchedFrom(holdingFiles(), { at: "2026-01-17T12:30:00.000Z" }, store);

    expect(outcome).toEqual({ ok: true, value: report({ toFetch: 2, fetched: 2 }) });
    expect(asked(calls)).toEqual(idsOf([budget, gravel]));
    expect(attachmentsIn(store)).toEqual([
      { ...kept(gravel), at: "2026-01-17T12:30:00.000Z" },
      kept(sand),
      kept(voice),
      kept(proof),
      { ...kept(budget), at: "2026-01-17T12:30:00.000Z" },
    ]);
  });

  it("records again an attachment still unavailable, with the status and time of the later run", async () => {
    const store = afterSaturday();
    const gone = (status: number) =>
      holdingFiles({ [gravel.message]: () => refusing(`download failed with status code ${status}`) });
    await fetchedFrom(gone(403), {}, store);
    const { outcome } = await fetchedFrom(gone(410), { at: "2026-01-17T12:30:00.000Z" }, store);

    expect(outcome).toEqual({ ok: true, value: report({ toFetch: 1, unavailable: { 410: 1 } }) });
    expect(attachmentsIn(store)[0]).toEqual(unavailableFile(gravel, 410, "2026-01-17T12:30:00.000Z"));
  });

  it("moves on to the next attachments when run again with the same limit", async () => {
    const store = afterSaturday();
    await fetchedFrom(holdingFiles(), { limit: 2 }, store);
    const second = await fetchedFrom(holdingFiles(), { limit: 2 }, store);
    const third = await fetchedFrom(holdingFiles(), { limit: 2 }, store);

    expect(second.outcome).toEqual({ ok: true, value: report({ toFetch: 3, fetched: 2, left: 1 }) });
    expect(asked(second.calls)).toEqual(idsOf([voice, budget]));
    expect(third.outcome).toEqual({ ok: true, value: report({ toFetch: 1, fetched: 1 }) });
    expect(asked(third.calls)).toEqual(idsOf([proof]));
  });

  it("with the same limit tries every attachment not tried yet before trying again one found unavailable", async () => {
    const store = afterSaturday();
    const gone = (status: number) => () => refusing(`download failed with status code ${status}`);
    const wacli = holdingFiles({ [gravel.message]: gone(403), [sand.message]: gone(410), [voice.message]: gone(404) });
    const runs = [];
    for (const day of ["10", "17", "24"]) {
      runs.push(await fetchedFrom(wacli, { limit: 2, at: `2026-01-${day}T12:30:00.000Z` }, store));
    }

    expect(runs.map(({ calls }) => asked(calls))).toEqual([
      idsOf([gravel, sand]),
      idsOf([voice, budget]),
      idsOf([proof, gravel]),
    ]);
    expect(runs.map(({ outcome }) => outcome)).toEqual([
      { ok: true, value: report({ unavailable: { 403: 1, 410: 1 }, left: 3 }) },
      { ok: true, value: report({ fetched: 1, unavailable: { 404: 1 }, left: 3 }) },
      { ok: true, value: report({ toFetch: 4, fetched: 1, unavailable: { 403: 1 }, left: 2 }) },
    ]);
  });

  it("refuses another run at once while one is going, without asking wacli or writing anything", async () => {
    const store = afterSaturday();
    const wacli = heldBack(holdingFiles());
    const fetchAttachments = attachmentFetcher(store, wacli.run, newFolder());

    const first = fetchAttachments(request());
    expect(await fetchAttachments(request())).toEqual({ ok: false, refusal: { reason: "another-fetch-running" } });
    expect(wacli.calls).toEqual([asksDoctor]);
    expect(attachmentsIn(store)).toEqual([]);

    wacli.release();
    expect(await first).toEqual({ ok: true, value: report({ fetched: 5 }) });
  });

  const notInstalled: Run = () => Promise.resolve(unanswered("not-installed"));
  const broken: Run = () => Promise.reject(new Error("the runner broke"));

  it.each([
    ["fetched everything", scripted(holdingFiles()).run, { ok: true, value: report({ fetched: 5 }) }],
    [
      "stopped because wacli is not installed",
      notInstalled,
      { ok: true, value: report({ left: 5, stopped: "not-installed" }) },
    ],
    ["failed because its runner threw an error", broken, { message: "the runner broke" }],
  ])("lets the next run go once the one before it %s", async (_what, first: Run, ended) => {
    const wacli = { run: first };
    const fetchAttachments = attachmentFetcher(afterSaturday(), (args) => wacli.run(args), newFolder());

    expect(await fetchAttachments(request()).catch((error: unknown) => error)).toMatchObject(ended);
    wacli.run = scripted(holdingFiles()).run;
    expect(await fetchAttachments(request())).toMatchObject({ ok: true });
  });
});

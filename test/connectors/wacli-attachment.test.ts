import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { fetchAttachment, type MessageKey } from "../../src/connectors/wacli.ts";
import { temporaryFolder } from "../temp.ts";
import { failed, type Json, printed, type Reply, scripted, unanswered } from "./support.ts";
import {
  answered,
  download,
  flagValue,
  gravel,
  gravelHash,
  kitchen,
  recorded,
  refusing,
  serving,
} from "./wacli-support.ts";

// Every file here is written by the test or by the scripted wacli, in a temporary folder, and holds a few invented
// bytes. Every answer of wacli is a recorded answer with invented content, or built from one.

const root = temporaryFolder("wacli-attachment");
afterAll(() => rmSync(root, { recursive: true, force: true }));

let folders = 0;
/** A path of its own for a test, where nothing is yet. */
const newFolder = () => join(root, `attachments-${folders++}`);
const modeOf = (path: string) => statSync(path).mode & 0o777;

/** The contractor's photo of the receipt for gravel, and the name of the file it is fetched into. */
const photo: MessageKey = { conversation: kitchen, message: "3EB00000000000000001" };
const photoTemporary = "fetching-0fed00d377b1c6f02406fba1425a6db6821da11574b47a9c6f4971fa7035dc95";

/** Fetches the attachment of `key` from a wacli that answers with `reply`, into `folder`, and lists the folder after. */
const fetched = async (reply: (args: readonly string[]) => Reply, key = photo, folder = newFolder()) => {
  const wacli = scripted(reply);
  const outcome = await fetchAttachment(wacli.run, key, folder);
  return { outcome, calls: wacli.calls, folder, files: readdirSync(folder).sort() };
};

const refusal = (problem: Json) => ({ ok: false, refusal: problem });
const unexpected = (field: string) => refusal({ problem: "unexpected-answer", field });
const gravelFetched = { ok: true, value: { hash: gravelHash, bytes: 27, mimeType: "image/jpeg" } };

/** A wacli that writes `content` to the path it was given, as a download cut short would, and then ends as `ending`. */
const writingThen = (content: string, ending: Reply) => (args: readonly string[]) => {
  writeFileSync(flagValue(args, "--output") ?? "", content);
  return ending;
};

describe("accept-chat-attachment-read-only: a fetch asks wacli, read only, for one file into a path of the product's", () => {
  it("asks wacli once, in its read-only mode, to download the message's file into the folder, within ten minutes", async () => {
    const { calls, folder } = await fetched(serving(gravel));

    expect(calls).toEqual([
      [
        "--json",
        "--read-only",
        "media",
        "download",
        "--chat",
        kitchen,
        "--id",
        "3EB00000000000000001",
        "--output",
        join(folder, photoTemporary),
        "--timeout",
        "600s",
      ],
    ]);
  });

  it("names the file it asks for by a hash of the two ids, the same for the same message and another for another", async () => {
    const ids = fc.string({ minLength: 1, maxLength: 40 });
    await fc.assert(
      fc.asyncProperty(fc.tuple(ids, ids), fc.tuple(ids, ids), async ([conversation, message], other) => {
        const folder = newFolder();
        const nameOf = async (key: MessageKey) =>
          basename(
            flagValue((await fetched(() => unanswered("no-answer"), key, folder)).calls[0] ?? [], "--output") ?? "",
          );
        const first = await nameOf({ conversation, message });

        expect(first).toMatch(/^fetching-[0-9a-f]{64}$/);
        expect(await nameOf({ conversation, message })).toBe(first);
        expect((await nameOf({ conversation: other[0], message: other[1] })) === first).toBe(
          other[0] === conversation && other[1] === message,
        );
      }),
      { numRuns: 20 },
    );
  });

  it("gives wacli the whole path of a folder given relative to the working directory", async () => {
    const folder = newFolder();
    const { calls, outcome } = await fetched(serving(gravel), photo, relative(process.cwd(), folder));

    expect(flagValue(calls[0] ?? [], "--output")).toBe(join(folder, photoTemporary));
    expect(outcome).toEqual(gravelFetched);
    expect(readdirSync(folder)).toEqual([gravelHash]);
  });

  it.each([
    ["read_only", false],
    ["read_only", undefined],
    ["read_only", "true"],
    ["recorded", true],
    ["recorded", undefined],
    ["recorded", "false"],
  ])("refuses the fetch, keeping nothing, when wacli's answer gives %s as %j", async (field, value) => {
    const { outcome, files } = await fetched(serving(gravel, { [field]: value }));

    expect(outcome).toEqual(unexpected(field));
    expect(files).toEqual([]);
  });

  it("refuses the answer wacli gives outside its read-only mode, which says the download was recorded", async () => {
    const recording = { read_only: undefined, recorded: true, downloaded_at: "2026-01-10T12:00:00Z" };

    expect((await fetched(serving(gravel, recording))).outcome).toEqual(unexpected("read_only"));
  });

  it("refuses a wacli too old to have the read-only mode", async () => {
    const { outcome, files } = await fetched(() => failed(1, recorded("error-unknown-flag.json")));

    expect(outcome).toEqual(refusal({ problem: "no-read-only-mode" }));
    expect(files).toEqual([]);
  });
});

describe("accept-chat-attachment-by-content: a fetched file is kept once under the hash of its content", () => {
  it("keeps the file under the hash of its content, for its owner only, and says its size and mime type", async () => {
    const { outcome, files, folder } = await fetched(serving(gravel));

    expect(outcome).toEqual(gravelFetched);
    expect(files).toEqual([gravelHash]);
    expect(readFileSync(join(folder, gravelHash), "utf8")).toBe(gravel);
    expect(modeOf(join(folder, gravelHash))).toBe(0o600);
    expect(modeOf(folder)).toBe(0o700);
  });

  it("keeps for its owner only a file that wacli wrote for anyone to read, in a folder it makes", async () => {
    const folder = join(newFolder(), "kept", "attachments");
    const { files } = await fetched(serving(gravel, {}, 0o644), photo, folder);

    expect(files).toEqual([gravelHash]);
    expect(modeOf(join(folder, gravelHash))).toBe(0o600);
    expect(modeOf(folder)).toBe(0o700);
  });

  it("keeps the same content once, fetched twice from the same message or from another", async () => {
    const folder = newFolder();
    const forwarded = { conversation: "5500000000001@s.whatsapp.net", message: "3EB0000000000000000C" };

    expect((await fetched(serving(gravel), photo, folder)).outcome).toEqual(gravelFetched);
    expect((await fetched(serving(gravel), photo, folder)).outcome).toEqual(gravelFetched);
    expect(await fetched(serving(gravel), forwarded, folder)).toMatchObject({
      outcome: gravelFetched,
      files: [gravelHash],
    });
  });

  it("gives the mime type as wacli does, with its parameters, and none when wacli gives an empty one", async () => {
    const voice = await fetched(serving(gravel, { media_type: "audio", mime_type: "audio/ogg; codecs=opus" }));
    const untyped = await fetched(serving(gravel, { mime_type: "" }));

    expect(voice.outcome).toMatchObject({ ok: true, value: { mimeType: "audio/ogg; codecs=opus" } });
    expect(untyped.outcome).toMatchObject({ ok: true, value: { mimeType: undefined } });
  });
});

describe("accept-chat-attachment-unavailable: an attachment that cannot be fetched is named, and nothing is kept", () => {
  it.each([403, 404, 410])("names an attachment WhatsApp no longer serves, with status %s", async (status) => {
    const { outcome, files } = await fetched(() => refusing(`download failed with status code ${status}`));

    expect(outcome).toEqual(refusal({ problem: "unavailable", status }));
    expect(files).toEqual([]);
  });

  it("names the expired attachment as wacli reports it", async () => {
    expect((await fetched(() => failed(1, recorded("error-media-expired.json")))).outcome).toEqual(
      refusal({ problem: "unavailable", status: 403 }),
    );
  });

  it.each([500, 503, 429, 401])(
    "names a download that failed with status %s, which may be tried again",
    async (status) => {
      const { outcome, files } = await fetched(() => refusing(`download failed with status code ${status}`));

      expect(outcome).toEqual(refusal({ problem: "download-failed", status }));
      expect(files).toEqual([]);
    },
  );

  it.each([
    ["error-no-media.json", "no-attachment"],
    ["error-not-in-archive.json", "not-in-archive"],
    ["error-deadline.json", "timed-out"],
  ])("names what wacli says in %s as %s", async (name, problem) => {
    const { outcome, files } = await fetched(() => failed(1, recorded(name)));

    expect(outcome).toEqual(refusal({ problem }));
    expect(files).toEqual([]);
  });

  it.each([
    "download failed with status code ",
    "download failed with status code 40x",
    "media download failed with status code 403",
    "download failed with status code 403 (retry)",
    "message has no downloadable media metadata",
    "sql: no rows in result set; retry",
    "context deadline exceeded after 600s",
  ])("passes on what only resembles a known refusal, %j, in wacli's own words", async (message) => {
    expect((await fetched(() => refusing(message))).outcome).toEqual(refusal({ problem: "refused", message }));
  });

  it.each([
    ["not installed", () => unanswered("not-installed"), { problem: "not-installed" }],
    ["not answering", () => unanswered("no-answer"), { problem: "no-answer" }],
    ["answering with something that is not JSON", () => failed(1, "panic: runtime error\n"), { problem: "not-json" }],
  ])("names a wacli %s, keeping nothing", async (_what, reply, problem) => {
    const { outcome, files } = await fetched(reply);

    expect(outcome).toEqual(refusal(problem));
    expect(files).toEqual([]);
  });
});

describe("accept-chat-attachment-verified: a fetch is refused unless the answer and the file are as expected", () => {
  it.each([
    ["chat", "5500000000001@s.whatsapp.net"],
    ["chat", undefined],
    ["id", "3EB00000000000000002"],
    ["id", undefined],
    ["path", download["path"]],
    ["path", undefined],
    ["bytes", -1],
    ["bytes", 26.5],
    ["bytes", "27"],
    ["bytes", undefined],
    ["mime_type", null],
    ["mime_type", undefined],
  ])("refuses the fetch, keeping nothing, when wacli's answer gives %s as %j", async (field, value) => {
    const { outcome, files } = await fetched(serving(gravel, { [field]: value }));

    expect(outcome).toEqual(unexpected(field));
    expect(files).toEqual([]);
  });

  it("names the first field when the answer holds no record, or says it did not succeed", async () => {
    expect((await fetched(() => answered(null))).outcome).toEqual(unexpected("read_only"));
    expect((await fetched(() => answered([download]))).outcome).toEqual(unexpected("read_only"));
    expect((await fetched(() => printed({ success: false, data: download, error: null }))).outcome).toEqual(
      unexpected("success"),
    );
  });

  it("refuses a fetch when wacli says it wrote a file that is not there", async () => {
    const { outcome, files } = await fetched((args) => answered({ ...download, path: flagValue(args, "--output") }));

    expect(outcome).toEqual(refusal({ problem: "file-missing" }));
    expect(files).toEqual([]);
  });

  it("does not take a file left by an earlier fetch for the one wacli says it wrote, and removes it", async () => {
    const folder = newFolder();
    mkdirSync(folder);
    writeFileSync(join(folder, photoTemporary), gravel);
    const { outcome, files } = await fetched(
      (args) => answered({ ...download, path: flagValue(args, "--output") }),
      photo,
      folder,
    );

    expect(outcome).toEqual(refusal({ problem: "file-missing" }));
    expect(files).toEqual([]);
  });

  it.each([28, 0])("refuses a file of 27 bytes that wacli says has %s, keeping nothing", async (bytes) => {
    const { outcome, files } = await fetched(serving(gravel, { bytes }));

    expect(outcome).toEqual(refusal({ problem: "size-differs", reported: bytes, found: 27 }));
    expect(files).toEqual([]);
  });

  it.each([
    ["stops answering", unanswered("no-answer")],
    ["runs out of time", failed(1, recorded("error-deadline.json"))],
    ["answers with something that is not JSON", printed(undefined)],
  ])("removes the part of a file written before wacli %s", async (_what, ending) => {
    const { outcome, files } = await fetched(writingThen(gravel.slice(0, 10), ending));

    expect(outcome.ok).toBe(false);
    expect(files).toEqual([]);
  });

  it("fetches the same whatever the fields it does not read hold, or when they are absent", async () => {
    const unread = ["media_type", "downloaded", "source", "downloaded_at", "something_new"];
    for (const value of ["drop", null, -1, "cache", { nested: [1] }]) {
      const changes = Object.fromEntries(unread.map((field) => [field, value === "drop" ? undefined : value]));

      expect((await fetched(serving(gravel, changes))).outcome).toEqual(gravelFetched);
    }
  });

  it("keeps, of any fetches into one folder, the content of those that succeed and nothing of the others", async () => {
    const sand = "invented receipt for sand";
    const replies: Readonly<Record<string, (args: readonly string[]) => Reply>> = {
      gravel: serving(gravel),
      sand: serving(sand),
      "wrong size": serving(sand, { bytes: 3 }),
      "other path": serving(sand, { path: download["path"] }),
      recording: serving(sand, { recorded: true }),
      expired: () => refusing("download failed with status code 410"),
      "cut short": writingThen(sand, unanswered("no-answer")),
    };
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.constantFrom(...Object.keys(replies)), { minLength: 1, maxLength: 8 }),
        async (kinds) => {
          const folder = newFolder();
          for (const [index, kind] of kinds.entries()) {
            await fetched(replies[kind] ?? serving(gravel), { conversation: kitchen, message: `3EB0${index}` }, folder);
          }
          const kept = [
            ...(kinds.includes("sand") ? ["5766525908393a1ba6a79bc2b47bd29785822d2832f92a76503c9a412192f9fa"] : []),
            ...(kinds.includes("gravel") ? [gravelHash] : []),
          ];

          expect(readdirSync(folder).sort()).toEqual(kept);
        },
      ),
      { numRuns: 25 },
    );
  });
});

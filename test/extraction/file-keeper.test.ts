import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { afterAll, describe, expect, it, onTestFinished } from "vitest";
import { inFile, signInFile } from "../../src/extraction/chatgpt/file-keeper.ts";
import type { Kept } from "../../src/extraction/chatgpt/session.ts";
import { temporaryFolder } from "../temp.ts";

// Every file here is made for the test in a temporary folder, and holds invented values only.
const base = temporaryFolder("file-keeper");
afterAll(() => rmSync(base, { recursive: true, force: true }));
let cases = 0;

/** A data folder of its own for one test, not yet created, two levels below a folder that exists. */
function fresh(): string {
  cases += 1;
  const folder = join(base, `case-${cases}`, "share", "work-ledger");
  onTestFinished(() => {
    if (existsSync(folder)) {
      chmodSync(folder, 0o700);
    }
  });
  return folder;
}

/** A data folder that exists, with the sign-in file holding `text` with `mode`. */
function holding(text: string, mode = 0o600): { readonly folder: string; readonly file: string } {
  const folder = fresh();
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = join(folder, "sign-in.json");
  writeFileSync(file, text, { mode });
  chmodSync(file, mode);
  return { folder, file };
}

const hostId = "urn:uuid:00000000-0000-4000-8000-000000000001";
const hostOnly: Kept = { hostId, clientId: undefined, credential: undefined };
const registered: Kept = { hostId, clientId: "invented-client-id", credential: undefined };
const signedIn: Kept = {
  hostId,
  clientId: "invented-client-id",
  credential: {
    accessToken: "invented-access-token-1",
    refreshToken: "invented-refresh-token-1",
    expiresAt: Date.parse("2026-01-14T13:00:00Z"),
  },
};
const signedInText = JSON.stringify({
  hostId,
  clientId: "invented-client-id",
  accessToken: "invented-access-token-1",
  refreshToken: "invented-refresh-token-1",
  expiresAt: Date.parse("2026-01-14T13:00:00Z"),
});
const nothing = { ok: true, value: undefined };
const refusal = (path: string, why: string) => ({ ok: false, refusal: { problem: "kept-sign-in", path, why } });
const modeOf = (path: string) => statSync(path).mode & 0o777;

describe("accept-model-credential-kept: a kept sign-in is one file in the data folder that only its owner can read", () => {
  it("is the file sign-in.json in the data folder", () => {
    expect(signInFile("/invented/work-ledger")).toBe("/invented/work-ledger/sign-in.json");
  });

  it("holds nothing when the folder or the file is missing, and reading creates neither", () => {
    const missing = fresh();
    const empty = fresh();
    mkdirSync(empty, { recursive: true, mode: 0o700 });

    expect(inFile(missing).held()).toEqual(nothing);
    expect(inFile(empty).held()).toEqual(nothing);
    expect(existsSync(missing)).toBe(false);
    expect(readdirSync(empty)).toEqual([]);
  });

  it.each([
    ["a host id only", hostOnly],
    ["a host id and its issued client", registered],
    ["a host id, its client and the credential", signedIn],
  ])("gives back what it kept: %s", (_what, kept) => {
    const folder = fresh();

    expect(inFile(folder).keep(kept)).toEqual({ ok: true, value: undefined });
    expect(inFile(folder).held()).toEqual({ ok: true, value: kept });
  });

  it("creates the folder and any missing folder above it with mode 700, and writes the file with mode 600", () => {
    const folder = fresh();
    inFile(folder).keep(signedIn);

    expect(modeOf(folder)).toBe(0o700);
    expect(modeOf(join(folder, ".."))).toBe(0o700);
    expect(modeOf(join(folder, "sign-in.json"))).toBe(0o600);
  });

  it("writes the host id, the client, the two tokens and the expiry, and nothing else", () => {
    const folder = fresh();
    inFile(folder).keep(signedIn);
    inFile(folder).keep(signedIn);

    expect(readFileSync(join(folder, "sign-in.json"), "utf8")).toBe(signedInText);
    expect(readdirSync(folder)).toEqual(["sign-in.json"]);
  });

  it("replaces the file whole, through a new file renamed over it, never by writing into it", () => {
    const folder = fresh();
    const keeper = inFile(folder);
    keeper.keep(registered);
    const before = statSync(join(folder, "sign-in.json")).ino;
    keeper.keep(signedIn);

    expect(statSync(join(folder, "sign-in.json")).ino).not.toBe(before);
    expect(readdirSync(folder)).toEqual(["sign-in.json"]);
  });

  it("forgets the credential and keeps the host id and the client when kept without them", () => {
    const folder = fresh();
    inFile(folder).keep(signedIn);
    inFile(folder).keep(registered);

    expect(readFileSync(join(folder, "sign-in.json"), "utf8")).toBe(
      JSON.stringify({ hostId, clientId: "invented-client-id" }),
    );
  });

  it("reads the file each time, so a change made by another program is seen at once", () => {
    const folder = fresh();
    const one = inFile(folder);
    const other = inFile(folder);
    one.keep(signedIn);

    expect(other.held()).toEqual({ ok: true, value: signedIn });
    one.keep(registered);
    expect(other.held()).toEqual({ ok: true, value: registered });
  });

  it.each([
    ["readable by its group", 0o740],
    ["readable by others", 0o704],
    ["writable by others", 0o702],
    ["searchable by its group", 0o710],
    ["open to everyone", 0o777],
  ])("refuses a folder %s, by name, before reading the file", (_what, mode) => {
    const { folder } = holding(signedInText);
    chmodSync(folder, mode);

    expect(inFile(folder).held()).toEqual(refusal(folder, "open-to-others"));
  });

  it.each([
    ["readable by its group", 0o640],
    ["readable by others", 0o604],
    ["writable by its group", 0o620],
    ["open to everyone", 0o666],
  ])("refuses a file %s, by name", (_what, mode) => {
    const { folder, file } = holding(signedInText, mode);

    expect(inFile(folder).held()).toEqual(refusal(file, "open-to-others"));
  });

  it("refuses a file or a folder with any permission for others, and reads one that only its owner may read", () => {
    /** What reading gives when the folder or the file has `mode`: the owner must be able to enter it, or read it. */
    const expected = (mode: number, at: string, file: string, owner: number) => {
      if ((mode & 0o077) !== 0) {
        return refusal(at, "open-to-others");
      }
      return (mode & owner) === 0 ? refusal(file, "unreadable") : { ok: true, value: signedIn };
    };
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0o777 }), fc.boolean(), (mode, onFolder) => {
        const { folder, file } = holding(signedInText);
        chmodSync(onFolder ? folder : file, mode);
        const held = inFile(folder).held();
        chmodSync(folder, 0o700);

        expect(held).toEqual(expected(mode, onFolder ? folder : file, file, onFolder ? 0o100 : 0o400));
      }),
    );
  });

  it("refuses a file it cannot read, and a data folder below a file, naming the sign-in file", () => {
    const { folder, file } = holding(signedInText, 0o200);
    const below = join(file, "work-ledger");

    expect(inFile(folder).held()).toEqual(refusal(file, "unreadable"));
    expect(inFile(below).held()).toEqual(refusal(join(below, "sign-in.json"), "unreadable"));
  });

  it("refuses a sign-in file that is a link or a folder, and a data folder that is a file", () => {
    const { folder: linked, file: link } = holding(signedInText);
    const target = join(linked, "elsewhere.json");
    writeFileSync(target, signedInText, { mode: 0o600 });
    rmSync(link);
    symlinkSync(target, link);
    const { folder: nested, file: inner } = holding("");
    rmSync(inner);
    mkdirSync(inner, { mode: 0o700 });
    const { file: plain } = holding(signedInText);

    expect(inFile(linked).held()).toEqual(refusal(link, "not-a-file"));
    expect(inFile(nested).held()).toEqual(refusal(inner, "not-a-file"));
    expect(inFile(plain).held()).toEqual(refusal(plain, "not-a-folder"));
  });

  it.each([
    ["text that is not JSON", "{ hostId:"],
    ["an empty file", ""],
    ["a list", JSON.stringify([hostId])],
    ["null", "null"],
    ["a number", "7"],
    ["no host id", JSON.stringify({ clientId: "invented-client-id" })],
    ["an empty host id", JSON.stringify({ hostId: "" })],
    ["a host id that is not text", JSON.stringify({ hostId: 1 })],
    ["an empty client", JSON.stringify({ hostId, clientId: "" })],
    ["a credential without its client", JSON.stringify({ ...JSON.parse(signedInText), clientId: undefined })],
    ["a credential without its expiry", JSON.stringify({ ...JSON.parse(signedInText), expiresAt: undefined })],
    [
      "a credential with an access token only",
      JSON.stringify({ hostId, clientId: "invented-client-id", accessToken: "invented-access-token-1" }),
    ],
    ["an empty access token", JSON.stringify({ ...JSON.parse(signedInText), accessToken: "" })],
    ["an empty refresh token", JSON.stringify({ ...JSON.parse(signedInText), refreshToken: "" })],
    ["an expiry that is text", JSON.stringify({ ...JSON.parse(signedInText), expiresAt: "soon" })],
    ["a fractional expiry", JSON.stringify({ ...JSON.parse(signedInText), expiresAt: 1.5 })],
    ["one more field", JSON.stringify({ ...JSON.parse(signedInText), idToken: "invented-id-token" })],
    ["one more field beside the host id", JSON.stringify({ hostId, email: "invented@example.com" })],
  ])("refuses a file holding %s, and says nothing of its content", (_what, text) => {
    const { folder, file } = holding(text);

    expect(inFile(folder).held()).toEqual(refusal(file, "unexpected-content"));
  });

  it("reads the fields in any order", () => {
    const { folder } = holding(
      JSON.stringify({ expiresAt: signedIn.credential?.expiresAt, ...JSON.parse(signedInText), hostId }),
    );

    expect(inFile(folder).held()).toEqual({ ok: true, value: signedIn });
  });

  it("refuses to write into a folder open to others, or that is a file, and leaves what was there", () => {
    const { folder, file } = holding(JSON.stringify(hostOnly));
    chmodSync(folder, 0o755);
    const { file: plain } = holding(signedInText);

    expect(inFile(folder).keep(signedIn)).toEqual(refusal(folder, "open-to-others"));
    expect(inFile(plain).keep(signedIn)).toEqual(refusal(plain, "not-a-folder"));
    expect(readFileSync(file, "utf8")).toBe(JSON.stringify(hostOnly));
    expect(readFileSync(plain, "utf8")).toBe(signedInText);
  });

  it("names a write that fails, keeps the file as it was, and leaves no new file behind", () => {
    const { folder: locked, file } = holding(JSON.stringify({ hostId }));
    chmodSync(locked, 0o500);
    const { folder: blocked, file: inner } = holding("");
    rmSync(inner);
    mkdirSync(inner, { mode: 0o700 });
    writeFileSync(join(inner, "kept.json"), "{}");

    expect(inFile(locked).keep(signedIn)).toEqual(refusal(file, "unwritable"));
    chmodSync(locked, 0o700);
    expect(readdirSync(locked)).toEqual(["sign-in.json"]);
    expect(readFileSync(file, "utf8")).toBe(JSON.stringify({ hostId }));
    expect(inFile(blocked).keep(signedIn)).toEqual(refusal(inner, "unwritable"));
    expect(readdirSync(blocked)).toEqual(["sign-in.json"]);
  });
});

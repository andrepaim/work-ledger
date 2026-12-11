import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { dayHash, keepByContent, keptFile, privateFolder, sizeOf } from "../../src/connectors/kept-files.ts";
import { daySent } from "../../src/core/conversation-day.ts";
import { dayMessage, dayWith } from "../core/day-support.ts";
import { temporaryFolder } from "../temp.ts";
import { gravel, gravelHash } from "./wacli-support.ts";

// Every file here is written by the test, in a temporary folder, and holds a few invented bytes.

const root = temporaryFolder("kept-files");
afterAll(() => rmSync(root, { recursive: true, force: true }));

let folders = 0;
/** A path of its own for a test, where nothing is yet. */
const newFolder = () => join(root, `folder-${folders++}`);
const modeOf = (path: string) => statSync(path).mode & 0o777;
const sha256 = (content: string | Uint8Array) => createHash("sha256").update(content).digest("hex");

/** A folder made for a test, holding a file that anyone may read, named `fetching`, with `content`. */
const holding = (content: string | Uint8Array) => {
  const folder = newFolder();
  mkdirSync(folder);
  const path = join(folder, "fetching");
  writeFileSync(path, content, { mode: 0o644 });
  return { folder, path };
};

describe("accept-chat-attachment-by-content: a file is kept once under the hash of its content, for its owner only", () => {
  it("keeps a file under the SHA-256 of its content in hex, readable and writable by its owner only", async () => {
    const { folder, path } = holding(gravel);

    expect(await keepByContent(path, folder)).toBe(gravelHash);
    expect(readdirSync(folder)).toEqual([gravelHash]);
    expect(readFileSync(join(folder, gravelHash), "utf8")).toBe(gravel);
    expect(modeOf(join(folder, gravelHash))).toBe(0o600);
  });

  it("keeps the same content once: a second copy is removed and the file kept first stays as it was", async () => {
    const { folder, path } = holding(gravel);
    const kept = join(folder, gravelHash);
    writeFileSync(kept, gravel);
    chmodSync(kept, 0o400);

    expect(await keepByContent(path, folder)).toBe(gravelHash);
    expect(readdirSync(folder)).toEqual([gravelHash]);
    expect(modeOf(kept)).toBe(0o400);
  });

  it("keeps different contents apart", async () => {
    const first = holding(gravel);
    const second = join(first.folder, "second");
    writeFileSync(second, "invented receipt for sand");
    await keepByContent(first.path, first.folder);
    await keepByContent(second, first.folder);

    expect(readdirSync(first.folder).sort()).toEqual([
      "5766525908393a1ba6a79bc2b47bd29785822d2832f92a76503c9a412192f9fa",
      gravelHash,
    ]);
  });

  it("hashes every part of a file larger than one read", async () => {
    const large = Buffer.from(`${gravel}\n`.repeat(12_000));
    const { folder, path } = holding(large);

    expect(large.length).toBeGreaterThan(256 * 1024);
    expect(await keepByContent(path, folder)).toBe(sha256(large));
  });

  it("keeps any content under its own hash, with that content", async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 2000 }), async (content) => {
        const { folder, path } = holding(content);
        const hash = await keepByContent(path, folder);

        expect(hash).toBe(sha256(content));
        expect(readdirSync(folder)).toEqual([hash]);
        expect(new Uint8Array(readFileSync(join(folder, hash)))).toEqual(content);
      }),
      { numRuns: 20 },
    );
  });

  it("makes a missing folder, and any missing on the way to it, for its owner only", async () => {
    const folder = join(newFolder(), "attachments", "kept");
    await privateFolder(folder);

    expect(modeOf(folder)).toBe(0o700);
  });

  it("leaves an existing folder with what it holds, and for its owner only", async () => {
    const { folder, path } = holding(gravel);
    chmodSync(folder, 0o755);
    await privateFolder(folder);

    expect(modeOf(folder)).toBe(0o700);
    expect(readFileSync(path, "utf8")).toBe(gravel);
  });
});

describe("accept-chat-attachment-verified: a file is measured before it is kept", () => {
  it("gives the size of a file in bytes, and nothing when there is no file", () => {
    const { folder, path } = holding("invented receipt for gravel, R$ 480,00");
    writeFileSync(join(folder, "empty"), "");

    expect(sizeOf(path)).toBe(Buffer.byteLength("invented receipt for gravel, R$ 480,00"));
    expect(sizeOf(join(folder, "empty"))).toBe(0);
    expect(sizeOf(join(folder, "none"))).toBeUndefined();
  });
});

describe("accept-kept-file-by-content: a kept file is given by its hash only when its content still has that hash", () => {
  /** A folder made for a test, holding `content` under the name `name`. */
  const keeping = (name: string, content: string | Uint8Array) => {
    const folder = newFolder();
    mkdirSync(folder);
    writeFileSync(join(folder, name), content, { mode: 0o600 });
    return folder;
  };
  const bytesOf = (outcome: Awaited<ReturnType<typeof keptFile>>) =>
    outcome.ok ? new Uint8Array(outcome.value) : outcome;

  it("gives the bytes of a file kept under the SHA-256 of its content", async () => {
    const folder = keeping(gravelHash, gravel);

    expect(bytesOf(await keptFile(folder, gravelHash))).toEqual(new TextEncoder().encode(gravel));
  });

  it("gives any content kept under its own hash, and an empty file under the hash of nothing", async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 2000 }), async (content) => {
        const hash = sha256(content);

        expect(bytesOf(await keptFile(keeping(hash, content), hash))).toEqual(content);
      }),
      { numRuns: 20 },
    );
    expect(bytesOf(await keptFile(keeping(sha256(""), ""), sha256("")))).toEqual(new Uint8Array());
  });

  it("names a file that is not there, also in a folder that is not there", async () => {
    const folder = keeping(gravelHash, gravel);

    expect(await keptFile(folder, sha256("invented receipt for sand"))).toEqual({
      ok: false,
      refusal: { problem: "file-missing" },
    });
    expect(await keptFile(join(folder, "none"), gravelHash)).toEqual({
      ok: false,
      refusal: { problem: "file-missing" },
    });
  });

  it.each([
    ["another content", "invented receipt for sand"],
    ["one character changed", gravel.replace("gravel", "graveL")],
    ["one byte more", `${gravel}\n`],
    ["one byte less", gravel.slice(1)],
    ["nothing", ""],
  ])("names a file whose content no longer has its hash: %s", async (_what, content) => {
    const folder = keeping(gravelHash, content);

    expect(await keptFile(folder, gravelHash)).toEqual({ ok: false, refusal: { problem: "content-differs" } });
  });

  it("hashes every byte of a file larger than one read", async () => {
    const large = Buffer.from(`${gravel}\n`.repeat(12_000));
    const changed = Buffer.from(large);
    changed[changed.length - 1] = 0x20;
    const hash = sha256(large);

    expect(bytesOf(await keptFile(keeping(hash, large), hash))).toEqual(new Uint8Array(large));
    expect(await keptFile(keeping(hash, changed), hash)).toEqual({
      ok: false,
      refusal: { problem: "content-differs" },
    });
  });
});

describe("accept-conversation-day: a day is kept under the SHA-256 of exactly the text sent for it", () => {
  it("hashes the UTF-8 bytes of the text sent, so that a day changed in any way sent has another hash", () => {
    const day = dayWith([dayMessage(1, "Paguei a nota da brita, R$ 480,00")]);
    const changed = dayWith([dayMessage(1, "Paguei a nota da brita, R$ 480,01")]);
    const renumbered = dayWith([dayMessage(1, "Paguei a nota da brita, R$ 480,00", { id: "another-id" })]);

    expect(dayHash(day)).toBe(sha256(Buffer.from(daySent(day), "utf8")));
    expect(dayHash(day)).toMatch(/^[0-9a-f]{64}$/);
    expect(dayHash(changed)).not.toBe(dayHash(day));
    expect(dayHash(renumbered)).toBe(dayHash(day));
  });
});

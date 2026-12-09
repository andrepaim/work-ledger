import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { keepByContent, privateFolder, sizeOf } from "../../src/connectors/kept-files.ts";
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

import { createHash } from "node:crypto";
import { createReadStream, existsSync, statSync } from "node:fs";
import { chmod, mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";

/** Makes `folder`, and any folder missing on the way to it, and leaves it to its owner only. */
export async function privateFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true });
  await chmod(folder, 0o700);
}

/** The size in bytes of the file at `path`, or nothing when there is none. */
export function sizeOf(path: string): number | undefined {
  return statSync(path, { throwIfNoEntry: false })?.size;
}

/**
 * Keeps the file at `path`, which is inside `folder`, as `<folder>/<the SHA-256 of its content in hex>`, readable and
 * writable by its owner only, and returns the hash. A file already kept under that name holds the same content: it
 * stays as it is and `path` is removed, so the same content is kept once.
 */
export async function keepByContent(path: string, folder: string): Promise<string> {
  const hash = await contentHash(path);
  const kept = join(folder, hash);
  if (existsSync(kept)) {
    await rm(path);
  } else {
    await chmod(path, 0o600);
    await rename(path, kept);
  }
  return hash;
}

/** The SHA-256 of a file's content in hex, read a part at a time: a file can be larger than is sensible to hold whole. */
async function contentHash(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const part of createReadStream(path)) {
    hash.update(part as Buffer);
  }
  return hash.digest("hex");
}

import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Check, invalidField, isCount, isText, parsed } from "../../core/fields.ts";
import { accepted, type Outcome, refused } from "../../core/outcome.ts";
import type { Unkept } from "./protocol.ts";
import type { Keeper, Kept } from "./session.ts";

// The only module of extraction that uses the file system. It keeps the sign-in in one file that only its owner can
// read, in the application's data folder, outside the repository and the database. The file is not encrypted: a key kept
// beside it would protect nothing more than its permissions do. It is read every time it is needed, so a change made by
// another program, such as signing out, is seen on the next call. Two programs refreshing at the same moment are not
// guarded against.

/** The file that holds the sign-in, in the data folder `folder`. */
export function signInFile(folder: string): string {
  return join(folder, "sign-in.json");
}

/**
 * A keeper backed by the file `sign-in.json` in `folder`. Reading refuses a folder or a file that anyone but its owner
 * may read, write or enter, a file that is not a plain file, and content of another shape, and never gives the content
 * in the refusal. Writing creates the folder with mode 700 when it is missing and replaces the file whole, with mode
 * 600, through a new file renamed over it, so that the file always holds either what was kept before or what is kept
 * now.
 */
export function inFile(folder: string): Keeper {
  const file = signInFile(folder);
  return {
    held: () => {
      try {
        const refusal = folderRefusal(folder);
        return refusal === undefined ? read(file) : refused(refusal);
      } catch {
        return refused(unkept(file, "unreadable"));
      }
    },
    keep: (kept) => {
      try {
        const refusal = folderRefusal(folder);
        if (refusal !== undefined) {
          return refused(refusal);
        }
        write(folder, file, JSON.stringify({ hostId: kept.hostId, clientId: kept.clientId, ...kept.credential }));
        return accepted(undefined);
      } catch {
        return refused(unkept(file, "unwritable"));
      }
    },
  };
}

/** Why the data folder may not hold the sign-in: it is not a folder, or others may use it. A missing folder may. */
function folderRefusal(folder: string): Unkept | undefined {
  const stats = statSync(folder, { throwIfNoEntry: false });
  if (stats === undefined) {
    return undefined;
  }
  if (!stats.isDirectory()) {
    return unkept(folder, "not-a-folder");
  }
  return openToOthers(stats.mode) ? unkept(folder, "open-to-others") : undefined;
}

function read(file: string): Outcome<Kept | undefined, Unkept> {
  const stats = lstatSync(file, { throwIfNoEntry: false });
  if (stats === undefined) {
    return accepted(undefined);
  }
  if (!stats.isFile()) {
    return refused(unkept(file, "not-a-file"));
  }
  if (openToOthers(stats.mode)) {
    return refused(unkept(file, "open-to-others"));
  }
  const kept = keptOf(readFileSync(file, "utf8"));
  return kept === undefined ? refused(unkept(file, "unexpected-content")) : accepted(kept);
}

/** What the file's text holds, when it is one of its shapes exactly: no field more, none less, none of another kind. */
function keptOf(text: string): Kept | undefined {
  const answer = parsed(text);
  if (!answer.ok || answer.value === null) {
    return undefined;
  }
  // The fields in the order they are needed: a host id, then its client, then the credential's three. The file holds the
  // host id alone, with its client, or with the credential too.
  const checks: readonly Check[] = [
    ["hostId", isFilled],
    ["clientId", isFilled],
    ["accessToken", isFilled],
    ["refreshToken", isFilled],
    ["expiresAt", isCount],
  ];
  const count = Object.keys(answer.value as object).length;
  if (![1, 2, 5].includes(count) || invalidField(answer.value, checks.slice(0, count)) !== undefined) {
    return undefined;
  }
  const { hostId, clientId, accessToken, refreshToken, expiresAt } = answer.value as {
    readonly hostId: string;
    readonly clientId: string | undefined;
    readonly accessToken: string;
    readonly refreshToken: string;
    readonly expiresAt: number;
  };
  // The checks above hold a client wherever there is a credential, as a `Kept` must.
  return { hostId, clientId, credential: count === 5 ? { accessToken, refreshToken, expiresAt } : undefined } as Kept;
}

/**
 * Writes `text` to a new file beside `file` and renames it over `file`: a rename replaces the file whole, so a program
 * stopped at any point leaves either the old file or the new one. Nothing is flushed to the disk, so a power cut just
 * after a write may still find the old one. The new file is removed when the write or the rename fails.
 */
function write(folder: string, file: string, text: string): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const temporary = join(folder, `sign-in.${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, text, { mode: 0o600 });
    renameSync(temporary, file);
  } catch (error) {
    // When the new file was never made this fails too, and either failure means the same: nothing was kept.
    rmSync(temporary);
    throw error;
  }
}

/** Whether anyone but the owner may read, write or enter what has this mode. */
function openToOthers(mode: number): boolean {
  return (mode & 0o077) !== 0;
}

function isFilled(value: unknown): boolean {
  return isText(value) && value !== "";
}

function unkept(path: string, why: Unkept["why"]): Unkept {
  return { problem: "kept-sign-in", path, why };
}

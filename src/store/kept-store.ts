import { existsSync, lstatSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { openStore, type Store } from "./store.ts";

/**
 * The records of the installation, kept in the data folder: the store on the database `work-ledger.db`, and the paths
 * of that database and of the folder `attachments`, where the files fetched are kept under the hash of their content.
 */
export type KeptStore = { readonly store: Store; readonly database: string; readonly attachments: string };

/**
 * Why the records were not opened, with the path at fault: others may read, write or enter it, the data folder or
 * the attachments folder is not a folder, or the database is not a plain file.
 */
export type KeptStoreProblem = {
  readonly problem: "open-to-others" | "not-a-folder" | "not-a-file";
  readonly path: string;
};

/**
 * Opens the records kept in the data folder `folder`, for its owner only, as the sign-in kept there is: the folder,
 * any folder missing above it and the attachments folder are created with mode 700, and the database with mode 600,
 * which SQLite gives its journal too. A folder or a database that anyone else may use is refused, by its path, before
 * anything is created or opened, and so is one that is not what it should be.
 */
export function openKeptStore(folder: string): Outcome<KeptStore, KeptStoreProblem> {
  const database = join(folder, "work-ledger.db");
  const attachments = join(folder, "attachments");
  const refusal = folderRefusal(folder) ?? folderRefusal(attachments) ?? databaseRefusal(database);
  if (refusal !== undefined) {
    return refused(refusal);
  }
  mkdirSync(attachments, { recursive: true, mode: 0o700 });
  if (!existsSync(database)) {
    writeFileSync(database, "", { mode: 0o600 });
  }
  return accepted({ store: openStore(database), database, attachments });
}

/** Why `path` may not be the folder it is meant to be: it is not a folder, or others may use it. A missing one may. */
function folderRefusal(path: string): KeptStoreProblem | undefined {
  const stats = statSync(path, { throwIfNoEntry: false });
  if (stats === undefined) {
    return undefined;
  }
  if (!stats.isDirectory()) {
    return { problem: "not-a-folder", path };
  }
  return openToOthers(stats.mode) ? { problem: "open-to-others", path } : undefined;
}

/** Why `path` may not be the database: it is not a plain file, or others may use it. A missing one may. */
function databaseRefusal(path: string): KeptStoreProblem | undefined {
  const stats = lstatSync(path, { throwIfNoEntry: false });
  if (stats === undefined) {
    return undefined;
  }
  if (!stats.isFile()) {
    return { problem: "not-a-file", path };
  }
  return openToOthers(stats.mode) ? { problem: "open-to-others", path } : undefined;
}

/** Whether anyone but the owner may read, write or enter what has this mode. */
function openToOthers(mode: number): boolean {
  return (mode & 0o077) !== 0;
}

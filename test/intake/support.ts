import Database from "better-sqlite3";
import type { Run } from "../../src/connectors/run.ts";
import { scripted } from "../connectors/support.ts";

// Ways of making an import fail or wait, shared by the tests of every intake.

/** How a scripted source tool answers one call. */
export type Answering = Parameters<typeof scripted>[0];

/**
 * Makes the database at `file` refuse every row written to `table` for which `when` holds, until the returned function
 * is called.
 */
export function refusingRows(file: string, table: string, when = "TRUE"): () => void {
  const database = new Database(file);
  database.exec(
    `CREATE TRIGGER refusing BEFORE INSERT ON ${table} WHEN ${when} BEGIN SELECT RAISE(ABORT, 'the disk is full'); END`,
  );
  return () => {
    database.exec("DROP TRIGGER refusing");
    database.close();
  };
}

/** A `Run` that keeps every call at once and answers each only once `release` is called. */
export function heldBack(answering: Answering) {
  const { run: answer, calls } = scripted(answering);
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = () => resolve();
  });
  const run: Run = async (args) => {
    const answered = answer(args);
    await released;
    return answered;
  };
  return { run, calls, release };
}

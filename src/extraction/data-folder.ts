import { isAbsolute, resolve } from "node:path";
import { accepted, type Outcome, refused } from "../core/outcome.ts";

/** The environment variables a program was started with, as `process.env` gives them. */
export type Environment = Readonly<Record<string, string | undefined>>;

/** Why no data folder can be named: a variable that is not an absolute path, or a dry run without a folder of its own. */
export type FolderProblem =
  | {
      readonly problem: "data-folder-not-absolute";
      readonly variable: "WORK_LEDGER_DATA" | "XDG_DATA_HOME" | "HOME";
    }
  | { readonly problem: "dry-run-needs-its-own-folder" };

/**
 * The application's data folder, outside the repository: `$WORK_LEDGER_DATA` when it is set, else
 * `$XDG_DATA_HOME/work-ledger` when that is set, else `$HOME/.local/share/work-ledger`. The first of these variables
 * that is set decides: when it is empty or relative it is refused, rather than guessed at or passed over.
 */
export function dataFolder(environment: Environment): Outcome<string, FolderProblem> {
  const sources = [
    ["WORK_LEDGER_DATA", ""],
    ["XDG_DATA_HOME", "work-ledger"],
    ["HOME", ".local/share/work-ledger"],
  ] as const;
  const [variable, below] = sources.find(([name]) => environment[name] !== undefined) ?? sources[2];
  const value = environment[variable];
  return value !== undefined && isAbsolute(value)
    ? accepted(resolve(value, below))
    : refused({ problem: "data-folder-not-absolute", variable });
}

/**
 * The data folder of a dry run: the one `$WORK_LEDGER_DATA` names, and never the real one, so that the stand-in's
 * invented sign-in is never kept where a real sign-in would later find it.
 */
export function dryRunFolder(environment: Environment): Outcome<string, FolderProblem> {
  if (environment["WORK_LEDGER_DATA"] === undefined) {
    return refused({ problem: "dry-run-needs-its-own-folder" });
  }
  const chosen = dataFolder(environment);
  const real = dataFolder({ ...environment, WORK_LEDGER_DATA: undefined });
  return chosen.ok && real.ok && chosen.value === real.value
    ? refused({ problem: "dry-run-needs-its-own-folder" })
    : chosen;
}

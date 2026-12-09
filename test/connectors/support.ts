import { readFileSync } from "node:fs";
import type { Answer, Run, Unanswered } from "../../src/connectors/run.ts";
import { accepted, type Outcome, refused } from "../../src/core/outcome.ts";

// Everything Saldo "says" in these tests is either a recorded answer with invented content, from fixtures/saldo/, or
// built from one. The ways of answering a call, from `printed` to `scripted`, serve the tests of every connector.

export type Json = Readonly<Record<string, unknown>>;

/** The text of a recorded answer. */
export function recorded(name: string): string {
  return readFileSync(new URL(`./fixtures/saldo/${name}`, import.meta.url), "utf8");
}

/** A recorded answer, parsed. */
export function fixture(name: string): Json {
  return JSON.parse(recorded(name)) as Json;
}

export const status = fixture("status.json");
export const friday = fixture("transactions-friday.json");
export const fridayRows = friday["rows"] as readonly Json[];

/** How a scripted source tool answers one call. */
export type Reply = Outcome<Answer, Unanswered>;

/** The tool printing `value` as JSON on stdout and ending well. */
export function printed(value: unknown): Reply {
  return accepted({ exitCode: 0, stdout: JSON.stringify(value), stderr: "" });
}

/** The tool printing `text` on stderr and ending with `exitCode`. */
export function failed(exitCode: number, text: string): Reply {
  return accepted({ exitCode, stdout: "", stderr: text });
}

/** A program that never answered. */
export function unanswered(why: Unanswered): Reply {
  return refused(why);
}

/** A `Run` that answers each call with `reply` and keeps the arguments of every call in `calls`. */
export function scripted(reply: (args: readonly string[]) => Reply): { run: Run; calls: string[][] } {
  const calls: string[][] = [];
  const run: Run = (args) => {
    calls.push([...args]);
    return Promise.resolve(reply(args));
  };
  return { run, calls };
}

/** The offset a call to `transaction list` asked for. */
export function offsetOf(args: readonly string[]): number {
  return Number(args[args.indexOf("--offset") + 1]);
}

/** A page of `transaction list` as Saldo prints it, with the Friday's period, categories and accounts. */
export function page(rows: readonly unknown[], fields: { readonly total: number; readonly offset: number }): Json {
  return { ...friday, total: fields.total, limit: 500, offset: fields.offset, rows };
}

/** A Saldo holding `rows` for the period, that answers `transaction list` with the 500 rows from the asked offset. */
export function holding(rows: readonly unknown[]): (args: readonly string[]) => Reply {
  return (args) => {
    const offset = offsetOf(args);
    return printed(page(rows.slice(offset, offset + 500), { total: rows.length, offset }));
  };
}

/** The arguments of the call that reads the page of the Friday's week at `offset`. */
export function listing(offset: number, accounts: readonly string[] = []): string[] {
  return [
    "--json",
    "--read-only",
    "transaction",
    "list",
    "--from",
    "2026-01-05",
    "--to",
    "2026-01-11",
    ...accounts.flatMap((account) => ["--account", account]),
    "--limit",
    "500",
    "--offset",
    String(offset),
    "--sort",
    "date",
    "--dir",
    "asc",
  ];
}

export const fridayWeek = { from: "2026-01-05", to: "2026-01-11", accounts: [] } as const;

/** A copy of the Friday's row at `index` with some fields changed. */
export function fridayRow(index: number, changes: Json = {}): Json {
  return { ...(fridayRows[index] as Json), ...changes };
}

/** `count` rows like the Friday's posted R$ 800,00, each with an identifier of its own. */
export function manyRows(count: number): Json[] {
  return Array.from({ length: count }, (_, index) => fridayRow(2, { id: invented(index) }));
}

/** A made-up transaction identifier, different for each `index`. */
export function invented(index: number): string {
  return `00000000-0000-4000-9000-${index.toString(16).padStart(12, "0")}`;
}

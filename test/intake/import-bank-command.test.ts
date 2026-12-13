import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { openKeptStore } from "../../src/store/kept-store.ts";
import { openStore } from "../../src/store/store.ts";
import { status } from "../connectors/support.ts";
import { receipt } from "../core/reading-support.ts";
import { accepted } from "../core/support.ts";
import { temporaryFolder } from "../temp.ts";
import { keepReading } from "./support.ts";

// The program `npm run import:bank` runs, started as that command starts it. With --dry-run a scripted Saldo answers
// with the invented Friday's week, into a data folder made here, empty or holding the invented Friday's conversation
// with a receipt read. Without it, the path holds only a folder made here, empty or with a stand-in for
// Saldo written by the test, so no real Saldo can ever be found. Its environment holds only the folders named here,
// so it can never find the real data folder.

const root = temporaryFolder("import-bank-command");
afterAll(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;
const newFolder = () => join(root, `data-${++folders}`);

const repository = fileURLToPath(new URL("../../", import.meta.url));
const friday = ["--from", "2026-01-05", "--to", "2026-01-11"];

/** How the program ended: its status, and the lines it printed on stdout and on stderr. */
type Ended = { readonly status: number | null; readonly lines: readonly string[]; readonly errors: readonly string[] };

/** Runs the program with `args` to its end, in an environment that holds only `environment` and the path. */
function ran(args: readonly string[], environment: Readonly<Record<string, string>>): Promise<Ended> {
  const child = spawn(process.execPath, ["bin/import-bank.ts", ...args], {
    cwd: repository,
    env: { PATH: process.env["PATH"] ?? "", ...environment },
  });
  let output = "";
  let errors = "";
  child.stdout.on("data", (part: Buffer) => {
    output += part.toString("utf8");
  });
  child.stderr.on("data", (part: Buffer) => {
    errors += part.toString("utf8");
  });
  const lines = (text: string) => text.split("\n").filter((line) => line !== "");
  return new Promise((resolve) => {
    child.once("close", (status) => resolve({ status, lines: lines(output), errors: lines(errors) }));
  });
}

/** What proposing who is who came to: the entries looked at, the suggestions made now and before, those waiting. */
type Who = { readonly entries: number; readonly made: number; readonly before: number; readonly waiting: number };

/** What proposing who is who after the invented week alone comes to: the client, and nothing to propose. */
const clientAlone: Who = { entries: 1, made: 0, before: 0, waiting: 0 };

const run = (fields: { readonly first: string; readonly kept: string; readonly who?: Who }) => {
  const { entries, made, before, waiting } = fields.who ?? clientAlone;
  return [
    "Dry run: a scripted Saldo answers with invented movements. The real one is not asked.",
    "Importing the bank's movements from 2026-01-05 to 2026-01-11, on every account, from Saldo...",
    "Imported 9 rows of the period from Saldo, whose bank data is available up to 2026-01-10T11:58:41.507112+00:00.",
    `  Movements: 7 read: ${fields.first}.`,
    `  Kept before and missing since this read: ${fields.kept}.`,
    "  Outside posted BRL movements: pending 1, in another currency 1, forecasts 0.",
    "  Pending card purchases now kept separately in this period: 1.",
    "  Of the 7 movements now kept in the period, 6 are on bank accounts and 1 on cards; 2 are not income or expense for the source.",
    `Looked for who is who among the ${entries} entries of everyone the business deals with: ${made} suggestions made now (shown-together 0, name-inside ${made}), and ${before} were proposed already.`,
    "  Left out, their name fitting more than one entry: 0.",
    `  ${waiting} proposals of who is who wait for a decision in the database.`,
    "0 proposals to re-link a payment wait for a decision in the database.",
  ];
};

/**
 * A data folder of its own, kept as `npm run import` keeps one: the invented Friday's messages and the gravel's photo,
 * read as a receipt that the client paid, under a longer name of the client and an invented tax number.
 */
function withClientReceipt(): string {
  const folder = newFolder();
  const { store } = accepted(openKeptStore(folder));
  keepReading(store, {
    ...receipt,
    payer: {
      name: { state: "read", value: "Cliente Inventado da Silva", excerpt: "Cliente: Cliente Inventado da Silva" },
      taxNumber: { state: "read", value: "000.000.001-91", excerpt: "CPF 000.000.001-91" },
    },
  });
  store.close();
  return folder;
}

describe("accept-bank-import-command: npm run import:bank imports the bank's period into the database kept in the data folder", () => {
  it("accept-bank-import-dry-run: imports the invented week into the folder WORK_LEDGER_DATA names, and a second run keeps nothing new", async () => {
    const folder = newFolder();
    const environment = { WORK_LEDGER_DATA: folder, HOME: root };

    const first = await ran([...friday, "--dry-run"], environment);
    const second = await ran([...friday, "--dry-run"], environment);

    expect(first).toEqual({
      status: 0,
      lines: [
        `Database: ${join(folder, "work-ledger.db")}`,
        ...run({ first: "7 new, 0 kept already (0 changed, 0 back again)", kept: "0" }),
      ],
      errors: [],
    });
    expect(second).toEqual({
      status: 0,
      lines: [
        `Database: ${join(folder, "work-ledger.db")}`,
        ...run({ first: "0 new, 7 kept already (0 changed, 0 back again)", kept: "0" }),
      ],
      errors: [],
    });
    expect(statSync(join(folder, "work-ledger.db")).mode & 0o777).toBe(0o600);
  });

  it("accept-who-after-imports-told: proposes who is who from the documents kept before and the bank imported now, and a second run says it made none", async () => {
    const folder = withClientReceipt();
    const environment = { WORK_LEDGER_DATA: folder, HOME: root };

    const first = await ran([...friday, "--dry-run"], environment);
    const second = await ran([...friday, "--dry-run"], environment);

    expect(first.lines.slice(1)).toEqual(
      run({
        first: "7 new, 0 kept already (0 changed, 0 back again)",
        kept: "0",
        who: { entries: 4, made: 1, before: 0, waiting: 1 },
      }),
    );
    expect(second.lines.slice(1)).toEqual(
      run({
        first: "0 new, 7 kept already (0 changed, 0 back again)",
        kept: "0",
        who: { entries: 4, made: 0, before: 1, waiting: 1 },
      }),
    );
    expect(first.lines.join("\n")).not.toMatch(/cliente|silva|00000000191/i);
  });

  it("accept-bank-facts-told: tells the kinds of the movements kept in counts only, never a rail, a classification, a name or an amount", async () => {
    const folder = newFolder();

    const ended = await ran([...friday, "--dry-run"], { WORK_LEDGER_DATA: folder, HOME: root });
    const printed = ended.lines.slice(2).join("\n");

    expect(ended.lines).toContain(
      "  Of the 7 movements now kept in the period, 6 are on bank accounts and 1 on cards; 2 are not income or expense for the source.",
    );
    expect(printed).not.toMatch(
      /PIX|BOLETO|FATURA|RESGATE|TRANSF|internal_transfer|debt_payment|posto|cliente|invent/i,
    );
    expect(printed).not.toMatch(/800|5000|89[.,]9|1000|1\.000|300|45[.,]0/);
  });

  it("asks only for the accounts given, saying how many", async () => {
    const folder = newFolder();
    const card = "00000000-0000-4000-8000-0000000000a2";

    const ended = await ran(["--account", card, "--account", "invented-account", ...friday, "--dry-run"], {
      WORK_LEDGER_DATA: folder,
      HOME: root,
    });

    expect(ended.status).toBe(0);
    expect(ended.lines.slice(2, 5)).toEqual([
      "Importing the bank's movements from 2026-01-05 to 2026-01-11, on the 2 accounts asked for, from Saldo...",
      "Imported 3 rows of the period from Saldo, whose bank data is available up to 2026-01-10T11:58:41.507112+00:00.",
      "  Movements: 1 read: 1 new, 0 kept already (0 changed, 0 back again).",
    ]);
    expect(ended.lines[8]).toBe(
      "  Of the 1 movements now kept in the period, 0 are on bank accounts and 1 on cards; 0 are not income or expense for the source.",
    );
    expect(ended.lines.join("\n")).not.toContain(card);
  });
});

describe("accept-bank-import-refusals: npm run import:bank refuses what it cannot do, in words that say what to do", () => {
  it.each([
    [
      "a period that ends before it starts",
      ["--from", "2026-01-11", "--to", "2026-01-05"],
      "the period ends before it starts: --to is a day before --from.",
    ],
    [
      "a day that is not one",
      ["--from", "2026-02-30", "--to", "2026-03-01"],
      "--from is not a day written as YYYY-MM-DD.",
    ],
    [
      "a period without its last day",
      ["--from", "2026-01-05"],
      "usage: node bin/import-bank.ts --from <day> --to <day> [--account <id>]... [--dry-run]",
    ],
  ])("refuses %s with status 2, before creating or asking anything", async (_what, args, words) => {
    const folder = newFolder();

    const ended = await ran([...args, "--dry-run"], { WORK_LEDGER_DATA: folder, HOME: root });

    expect(ended).toEqual({ status: 2, lines: [], errors: [words] });
    expect(existsSync(folder)).toBe(false);
  });

  it("refuses a data folder open to others with status 1, naming it, before creating or opening anything in it", async () => {
    const folder = newFolder();
    mkdirSync(folder);
    chmodSync(folder, 0o755);

    const ended = await ran([...friday, "--dry-run"], { WORK_LEDGER_DATA: folder, HOME: root });

    expect(ended).toEqual({
      status: 1,
      lines: [],
      errors: [
        `${folder} is open to others: only you may read, write or enter it (chmod 700 for a folder, 600 for the database).`,
      ],
    });
    expect(existsSync(join(folder, "work-ledger.db"))).toBe(false);
  });
});

/** A folder for the path of the program, holding nothing, or only `saldo`, a shell script whose text is `script`. */
function pathFolder(script?: string): string {
  const folder = newFolder();
  mkdirSync(folder);
  if (script !== undefined) {
    writeFileSync(join(folder, "saldo"), `#!/bin/sh\n${script}`, { mode: 0o700 });
  }
  return folder;
}

/** The imports of the bank the database of the data folder `folder` holds. */
function importsIn(folder: string) {
  const store = openStore(join(folder, "work-ledger.db"));
  const { imports } = store.read().bank;
  store.close();
  return imports;
}

describe("accept-bank-import-refusals: without --dry-run, Saldo not ready and an import not made end with status 1 and no import", () => {
  it("says Saldo is not ready when no Saldo can be found on the path, and imports nothing", async () => {
    const folder = newFolder();

    const ended = await ran(friday, { WORK_LEDGER_DATA: folder, PATH: pathFolder() });

    expect(ended).toEqual({
      status: 1,
      lines: [
        `Database: ${join(folder, "work-ledger.db")}`,
        "Importing the bank's movements from 2026-01-05 to 2026-01-11, on every account, from Saldo...",
        "Saldo is not ready: Saldo is not installed here: install it, so that saldo runs from this terminal. Nothing was imported.",
        "0 proposals to re-link a payment wait for a decision in the database.",
      ],
      errors: [],
    });
    expect(importsIn(folder)).toEqual([]);
  });

  it("says the import stopped when Saldo answers its status and refuses the read, and imports nothing", async () => {
    const folder = newFolder();
    const refusing = pathFolder(
      [
        `if [ "$3" = status ]; then printf '%s\\n' '${JSON.stringify(status)}'; exit 0; fi`,
        `printf '%s\\n' '{"error":{"code":"VALIDATION_ERROR","message":"invented refusal"}}' >&2`,
        "exit 1",
        "",
      ].join("\n"),
    );

    const ended = await ran(friday, { WORK_LEDGER_DATA: folder, PATH: refusing });

    expect(ended).toEqual({
      status: 1,
      lines: [
        `Database: ${join(folder, "work-ledger.db")}`,
        "Importing the bank's movements from 2026-01-05 to 2026-01-11, on every account, from Saldo...",
        "The import of the bank stopped: Saldo could not be read: Saldo refused, with code VALIDATION_ERROR: check that Saldo works on its own, then try again. Nothing was imported.",
        "0 proposals to re-link a payment wait for a decision in the database.",
      ],
      errors: [],
    });
    expect(importsIn(folder)).toEqual([]);
  });
});

describe("accept-bank-import-dry-run: a dry run needs a folder of its own", () => {
  it("refuses to run without WORK_LEDGER_DATA, with status 2, before creating anything", async () => {
    const home = join(root, "home");

    const ended = await ran([...friday, "--dry-run"], { HOME: home });

    expect(ended.status).toBe(2);
    expect(ended.lines).toEqual([]);
    expect(ended.errors.join("\n")).toContain("set WORK_LEDGER_DATA to one");
    expect(existsSync(home)).toBe(false);
  });
});

import { spawn } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { jobTimeZone } from "../../src/core/days.ts";
import { daysIn, recordDay } from "../../src/core/kept-days.ts";
import { inFile } from "../../src/extraction/chatgpt/file-keeper.ts";
import { dayHash } from "../../src/store/day-hash.ts";
import { openKeptStore } from "../../src/store/kept-store.ts";
import { openStore } from "../../src/store/store.ts";
import { kitchen } from "../connectors/wacli-support.ts";
import { receipt } from "../core/reading-support.ts";
import { accepted } from "../core/support.ts";
import { access, issuedClient, refresh } from "../extraction/stand-in.ts";
import { temporaryFolder } from "../temp.ts";
import { keepReading } from "./support.ts";

// The program `npm run read:days` runs, started as that command starts it, always with --dry-run: a scripted stand-in
// on 127.0.0.1 answers for OpenAI, on an invented sign-in kept in a data folder made here, which holds the invented
// Friday's messages with a receipt read. Its environment holds only the folders named here, so it can never find the
// real data folder, and nothing it does reaches wacli or OpenAI.

const root = temporaryFolder("read-days-command");
afterAll(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;
const newFolder = () => join(root, `data-${++folders}`);

const repository = fileURLToPath(new URL("../../", import.meta.url));
const friday = ["--conversation", kitchen, "--from", "2026-01-09", "--to", "2026-01-09"];

/** How the program ended: its status, and the lines it printed on stdout and on stderr. */
type Ended = { readonly status: number | null; readonly lines: readonly string[]; readonly errors: readonly string[] };

/** Runs the program with `args` to its end, in an environment that holds only `environment` and the path. */
function ran(args: readonly string[], environment: Readonly<Record<string, string>>): Promise<Ended> {
  const child = spawn(process.execPath, ["bin/read-days.ts", ...args], {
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

/** A data folder of its own holding the invented Friday with the gravel's receipt read, and an invented sign-in. */
function keptFriday({ signedIn = true } = {}): string {
  const folder = newFolder();
  const { store } = accepted(openKeptStore(folder));
  keepReading(store, receipt);
  store.close();
  if (signedIn) {
    inFile(folder).keep({
      hostId: "urn:uuid:00000000-0000-4000-8000-000000000001",
      clientId: issuedClient,
      credential: { accessToken: access(1), refreshToken: refresh(1), expiresAt: Date.now() + 3_600_000 },
    });
  }
  return folder;
}

const opening = (folder: string) => [
  `Database: ${join(folder, "work-ledger.db")}`,
  "Dry run: a scripted stand-in on 127.0.0.1 answers for OpenAI. Nothing leaves this machine.",
  "models listed: invented-model-a, invented-model-b",
];

describe("accept-read-days-command: npm run read:days reads the days the database holds, with the kept sign-in, and keeps them", () => {
  it("reads the invented Friday the data folder holds into its two asks, keeps it, and a second run reads nothing", async () => {
    const folder = keptFriday();
    const environment = { WORK_LEDGER_DATA: folder, HOME: root };

    const first = await ran([...friday, "--dry-run"], environment);
    const second = await ran([...friday, "--model", "invented-model-b", "--dry-run"], environment);

    expect(first).toEqual({
      status: 0,
      lines: [
        ...opening(folder),
        "using invented-model-a",
        "Reading what each day of the period asks, with the model...",
        "Of the 1 days of the period with messages, read: 1, with asks: reimbursement 1, payment-notice 1. Already read on what they say now: 0.",
        "  Answers that were not what a day asks: none; refused by a check, read again only once the day changes or when asked to: none.",
        "  Not read for now, to try again later: none. Not recorded: 0. Left for a later run: 0.",
      ],
      errors: [],
    });
    expect(second).toEqual({
      status: 0,
      lines: [
        ...opening(folder),
        "using invented-model-b",
        "Reading what each day of the period asks, with the model...",
        "Of the 1 days of the period with messages, read: 0, with asks: none. Already read on what they say now: 1.",
        "  Answers that were not what a day asks: none; refused by a check, read again only once the day changes or when asked to: none.",
        "  Not read for now, to try again later: none. Not recorded: 0. Left for a later run: 0.",
      ],
      errors: [],
    });
    const store = openStore(join(folder, "work-ledger.db"));
    const { days, conversations } = store.read();
    store.close();

    expect(days.map((each) => [each.day, each.state, each.model])).toEqual([
      ["2026-01-09", "read", "invented-model-a"],
    ]);
    expect(days[0]?.state === "read" && days[0].reading.asks.map((ask) => ask.kind)).toEqual([
      "reimbursement",
      "payment-notice",
    ]);
    expect(first.lines.join("\n")).not.toMatch(/brita|areia|800|empreiteiro|cliente|3EB0|@g\.us/i);
    expect(conversations.imports).toHaveLength(1);
  });

  it("accept-read-days-again: with --again reads again the Friday a check refused, saying so, and without it does not", async () => {
    const folder = keptFriday();
    const store = openStore(join(folder, "work-ledger.db"));
    store.change((records) => {
      const scope = {
        source: "wacli",
        conversation: kitchen,
        from: "2026-01-09T03:00:00Z",
        to: "2026-01-10T03:00:00Z",
      } as const;
      const [day] = daysIn(records.conversations, records.readings, scope, jobTimeZone);
      if (day === undefined) {
        throw new Error("no Friday");
      }
      const refusal = {
        source: "wacli",
        conversation: kitchen,
        day: "2026-01-09",
        hash: dayHash(day),
        model: "invented-model-a",
        at: "2026-01-10T12:00:00.000Z",
        state: "failed",
        problem: "ask-refused",
        check: "amount-not-in-excerpt",
        field: "asks[0].amount.value",
      } as const;
      const days = recordDay(records.days, refusal);
      return days.ok ? { ok: true, value: { ...records, days: days.value } } : days;
    });
    store.close();
    const environment = { WORK_LEDGER_DATA: folder, HOME: root };

    const without = await ran([...friday, "--dry-run"], environment);
    const asked = await ran([...friday, "--again", "--dry-run"], environment);

    expect(without.lines.slice(-3)).toEqual([
      "Of the 1 days of the period with messages, read: 0, with asks: none. Already read on what they say now: 1.",
      "  Answers that were not what a day asks: none; refused by a check, read again only once the day changes or when asked to: none.",
      "  Not read for now, to try again later: none. Not recorded: 0. Left for a later run: 0.",
    ]);
    expect(asked).toEqual({
      status: 0,
      lines: [
        ...opening(folder),
        "using invented-model-a",
        "Reading what each day of the period asks, with the model...",
        "Of the 1 days of the period with messages, read: 1, with asks: reimbursement 1, payment-notice 1. Already read on what they say now: 0.",
        "  Answers that were not what a day asks: none; refused by a check, read again only once the day changes or when asked to: none.",
        "  Not read for now, to try again later: none. Not recorded: 0. Left for a later run: 0.",
        "  Read again as asked, a check having refused them on the same text: 1.",
      ],
      errors: [],
    });
    const kept = openStore(join(folder, "work-ledger.db"));
    const { days } = kept.read();
    kept.close();

    expect(days.map((each) => [each.day, each.state])).toEqual([["2026-01-09", "read"]]);
  });

  it("reads no day of a conversation or a period the database holds no message of, saying so in counts", async () => {
    const folder = keptFriday();

    const ended = await ran(["--conversation", kitchen, "--from", "2026-01-10", "--to", "2026-01-11", "--dry-run"], {
      WORK_LEDGER_DATA: folder,
      HOME: root,
    });

    expect(ended.status).toBe(0);
    expect(ended.lines.slice(-3, -2)).toEqual([
      "Of the 0 days of the period with messages, read: 0, with asks: none. Already read on what they say now: 0.",
    ]);
  });

  it("reads nothing with no sign-in kept, saying to sign in first, and fails", async () => {
    const folder = keptFriday({ signedIn: false });

    const ended = await ran([...friday, "--dry-run"], { WORK_LEDGER_DATA: folder, HOME: root });

    expect(ended.status).toBe(1);
    expect(ended.lines).toEqual([
      `Database: ${join(folder, "work-ledger.db")}`,
      "Dry run: a scripted stand-in on 127.0.0.1 answers for OpenAI. Nothing leaves this machine.",
      "kept sign-in: signed out or revoked: sign in again (status -, code -, param -)",
      "run npm run sign-in first, then try again",
    ]);
  });

  it.each<[string, readonly string[], string]>([
    ["no conversation", ["--from", "2026-01-09", "--to", "2026-01-09"], "usage: node bin/read-days.ts"],
    ["an option it does not know", [...friday, "--job", "kitchen"], "usage: node bin/read-days.ts"],
    [
      "a day that is not one",
      ["--conversation", kitchen, "--from", "2026-02-30", "--to", "2026-03-01"],
      "--from is not a day",
    ],
    ["a period reversed", ["--conversation", kitchen, "--from", "2026-01-10", "--to", "2026-01-09"], "the period ends"],
  ])("refuses %s with status 2, before anything is created", async (_what, args, words) => {
    const folder = newFolder();

    const ended = await ran([...args, "--dry-run"], { WORK_LEDGER_DATA: folder, HOME: root });

    expect(ended.status).toBe(2);
    expect(ended.lines).toEqual([]);
    expect(ended.errors.join("\n")).toContain(words);
    expect(existsSync(folder)).toBe(false);
  });

  it("refuses a dry run without WORK_LEDGER_DATA, with status 2, before creating anything", async () => {
    const home = join(root, "home");

    const ended = await ran([...friday, "--dry-run"], { HOME: home });

    expect(ended.status).toBe(2);
    expect(ended.errors.join("\n")).toContain("set WORK_LEDGER_DATA to one");
    expect(existsSync(home)).toBe(false);
  });
});

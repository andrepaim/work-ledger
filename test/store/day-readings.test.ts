import { rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";
import { type DayRecord, dayStatusOf, recordDay } from "../../src/core/kept-days.ts";
import { accepted } from "../../src/core/outcome.ts";
import { migrations } from "../../src/store/schema.ts";
import { emptyRecords, openStore, type Records, type Store } from "../../src/store/store.ts";
import { inventedAsks, inventedDay, inventedReading } from "../core/asks-support.ts";
import { hashOf } from "../core/conversation-support.ts";
import { chat, dayReadAt, failedDay, readDay } from "../core/day-support.ts";
import { temporaryFolder } from "../temp.ts";

// The records of reading the days of an invented conversation, kept in a database made for the test, in a temporary
// folder. Every id, text, amount and hash is invented.

const folder = temporaryFolder("day-readings");
afterAll(() => rmSync(folder, { recursive: true, force: true }));
let files = 0;
const newFile = () => join(folder, `store-${files++}.sqlite`);

const day = "2026-01-14";

/** Records each of `records` in turn, as the intake does, each in its own change. */
function keep(store: Store, ...records: readonly DayRecord[]): void {
  for (const record of records) {
    const changed = store.change((held) => {
      const days = recordDay(held.days, record);
      return days.ok ? accepted({ ...held, days: days.value }) : days;
    });
    if (!changed.ok) {
      throw new Error(`not recorded: ${JSON.stringify(changed.refusal)}`);
    }
  }
}

/** The days of the file's database, in the order of their rows. */
function rowsOf(file: string): readonly unknown[] {
  const database = new Database(file);
  const rows = database.prepare("SELECT day, state FROM day_readings ORDER BY position").all();
  database.close();
  return rows;
}

/** A day's record of every kind: read with asks and with none, and failed with and without a check and a field. */
const everyKind = (): readonly DayRecord[] => [
  readDay("2026-01-12", hashOf(1), inventedReading()),
  readDay("2026-01-13", hashOf(2), { asks: [] }),
  failedDay(day, hashOf(3), "ask-refused", { check: "excerpt-not-in-message", field: "asks[0].what.excerpt" }),
  failedDay("2026-01-15", hashOf(4), "answer-of-another-shape"),
  failedDay("2026-01-16", hashOf(5), "answer-incomplete"),
  readDay(day, hashOf(6), { asks: [] }, { conversation: "5500000000002@s.whatsapp.net" }),
];

describe("accept-day-records-kept: the record of each day read is kept, a later reading of the day in its place", () => {
  it("reads back every kind of record as it was written, after each change and after the database is opened again", () => {
    const file = newFile();
    const store = openStore(file);
    let expected: readonly DayRecord[] = [];
    for (const record of everyKind()) {
      keep(store, record);
      expected = [...expected, record];

      expect(store.read().days).toEqual(expected);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual({ ...emptyRecords, days: everyKind() } satisfies Records);
    reopened.close();
  });

  it("writes a later reading of a day over its row, which keeps its place, the others as they were", () => {
    const file = newFile();
    const store = openStore(file);
    keep(store, ...everyKind());
    const again = readDay(day, hashOf(7), inventedReading(), {
      model: "invented-model-b",
      at: "2026-01-15T09:00:00.000Z",
    });
    keep(store, again);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().days).toEqual(
      everyKind().map((each) => (each.day === day && each.conversation === chat ? again : each)),
    );
    reopened.close();
    expect(rowsOf(file)).toEqual([
      { day: "2026-01-12", state: "read" },
      { day: "2026-01-13", state: "read" },
      { day, state: "read" },
      { day: "2026-01-15", state: "failed" },
      { day: "2026-01-16", state: "failed" },
      { day, state: "read" },
    ]);
  });
});

describe("accept-day-records-kept: the database refuses a day's row that breaks a rule it can state", () => {
  type Row = Record<string, string | number | null>;

  const valid: Row = {
    source: "wacli",
    conversation: chat,
    day,
    hash: hashOf(1),
    state: "read",
    asks: '{"asks":[]}',
    problem: null,
    ask_check: null,
    field: null,
    model: "invented-model-a",
    at: dayReadAt,
  };
  const refusal: Row = { state: "failed", asks: null, problem: "ask-refused", ask_check: "same-ask", field: "asks[1]" };

  /** A new database of the latest version. */
  function direct(): InstanceType<typeof Database> {
    const file = newFile();
    openStore(file).close();
    return new Database(file);
  }

  function insert(database: InstanceType<typeof Database>, changed: Row = {}): void {
    const row = { ...valid, ...changed };
    const columns = Object.keys(row);
    database
      .prepare(`INSERT INTO day_readings (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
      .run(...Object.values(row));
  }

  /** The code SQLite refused the write with, or "written" if it went through. */
  function codeOf(write: () => void): string {
    try {
      write();
    } catch (error) {
      return String((error as { readonly code?: unknown }).code);
    }
    return "written";
  }

  it.each<[string, Row]>([
    ["read", {}],
    ["refused by a check", refusal],
    ["of another shape, with its field", { ...refusal, problem: "answer-of-another-shape", ask_check: null }],
    ["empty", { ...refusal, problem: "answer-empty", ask_check: null, field: null }],
    ["on another conversation's same day", { conversation: "5500000000002@s.whatsapp.net" }],
  ])("admits a day %s", (_what, changed) => {
    const database = direct();
    insert(database, { day: "2026-01-13" });

    expect(() => insert(database, changed)).not.toThrow();
    database.close();
  });

  it.each<[string, Row]>([
    ["of another source", { source: "whatsapp" }],
    ["of a blank conversation", { conversation: "  " }],
    ["of a day that is not a real one", { day: "2026-02-30" }],
    ["of a day written otherwise", { day: "14/01/2026" }],
    ["under a hash in capitals", { hash: "F".repeat(64) }],
    ["under a hash of 63 characters", { hash: hashOf(1).slice(1) }],
    ["of another state", { state: "unsupported" }],
    ["read without its asks", { asks: null }],
    ["read with asks that are not JSON", { asks: "{asks" }],
    ["read with a problem", { problem: "answer-empty" }],
    ["failed with asks", { ...refusal, asks: '{"asks":[]}' }],
    ["failed without a problem", { ...refusal, problem: null, ask_check: null, field: null }],
    ["failed with a problem of a document", { ...refusal, problem: "not-well-formed", ask_check: null }],
    ["refused without its check", { ...refusal, ask_check: null }],
    ["refused by a check that is not one", { ...refusal, ask_check: "same" }],
    ["with a check on another problem", { ...refusal, problem: "answer-of-another-shape" }],
    ["refused without its field", { ...refusal, field: null }],
    ["with a field on a problem that names none", { ...refusal, problem: "answer-not-json", ask_check: null }],
    ["with a blank field", { ...refusal, field: " " }],
    ["with a field of 201 characters", { ...refusal, field: "f".repeat(201) }],
    ["by an empty model", { model: "" }],
    ["by a model with a space", { model: "invented model" }],
    ["by a model of 101 characters", { model: "m".repeat(101) }],
    ["at a time not as the clock writes it", { at: "2026-01-14T22:00:00Z" }],
    ["kept twice", { day }],
  ])("refuses a day %s", (_what, changed) => {
    const database = direct();
    insert(database);

    expect(codeOf(() => insert(database, { day: "2026-01-13", ...changed }))).toMatch(/^SQLITE_CONSTRAINT/);
    database.close();
  });

  /** A new database holding the record of the invented day read into `asks`, written there directly. */
  function holding(asks: unknown): string {
    const file = newFile();
    openStore(file).close();
    const database = new Database(file);
    insert(database, { asks: JSON.stringify(asks) });
    database.close();
    return file;
  }

  it("reads asks written by another program when they are of the answer's shape", () => {
    const store = openStore(holding(inventedReading()));

    expect(store.read().days).toEqual([readDay(day, hashOf(1), inventedReading())]);
    store.close();
  });

  it.each<[string, unknown, string]>([
    ["not an object", [], "asks"],
    ["an ask of a kind not in the list", { asks: [{ ...inventedAsks().asks[0], kind: "invoice" }] }, "asks[0].kind"],
    ["a field beside the asks", { asks: [], reason: "nada" }, "reason"],
  ])("refuses to read a database whose kept asks are %s, naming the field", (_what, asks, field) => {
    const store = openStore(holding(asks));
    const refused = `day_readings: what is kept as the reading of the day ${day} is not what a day asks, at ${field}`;

    expect(() => store.read()).toThrow(refused);
    expect(() => store.change((records) => accepted(records))).toThrow(refused);
    store.close();
  });

  it("accept-day-record: reads asks of the shape that a check refuses, and the core refuses them against the day they were read on", () => {
    const [first, ...rest] = inventedAsks().asks;
    const tampered = {
      asks: [...rest, { ...first, amount: { state: "read", value: 48001, message: 2, excerpt: "480,00" } }],
    };
    const store = openStore(holding(tampered));
    const { days } = store.read();
    store.close();

    expect(dayStatusOf(days, { source: "wacli", conversation: chat }, inventedDay(), hashOf(1))).toEqual({
      ok: false,
      refusal: { reason: "kept-asks-refused", day, check: "amount-not-in-excerpt", field: "asks[2].amount.value" },
    });
    expect(dayStatusOf(days, { source: "wacli", conversation: chat }, inventedDay(), hashOf(2))).toEqual({
      ok: true,
      value: { toRead: true, status: "stale" },
    });
  });
});

describe("accept-day-records-kept: a database of the last version is brought forward with no day read", () => {
  const schemaOf = (file: string) => {
    const database = new Database(file);
    const schema = database.prepare("SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY name").all();
    database.close();
    return schema;
  };

  /** A database as the twelve steps before the days made it, holding the invented conversation's import. */
  function versionTwelve(): string {
    const file = newFile();
    const database = new Database(file);
    for (const step of migrations.slice(0, 12)) {
      database.exec(step);
    }
    database.pragma("user_version = 12");
    database
      .prepare(
        `INSERT INTO conversation_imports (id, source, conversation, from_instant, to_instant, at, synced_at, rows_read,
          left_out_reaction, left_out_revoked, left_out_deleted_for_me, left_out_sticker, left_out_empty, added, changed,
          missing, returned) VALUES (?, 'wacli', ?, ?, ?, ?, NULL, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)`,
      )
      .run("saturday", chat, "2026-01-14T03:00:00Z", "2026-01-15T03:00:00Z", dayReadAt);
    database.close();
    return file;
  }

  it("opens it with its records intact and no day read, keeps days from then on, and ends with the schema of a new one", () => {
    const file = versionTwelve();
    const store = openStore(file);
    const before = store.read();

    expect(before.days).toEqual([]);
    expect(before.conversations.imports.map((each) => each.id)).toEqual(["saturday"]);
    keep(store, ...everyKind());
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual({ ...before, days: everyKind() });
    reopened.close();
    const created = newFile();
    openStore(created).close();

    expect(schemaOf(file)).toEqual(schemaOf(created));
    expect(schemaOf(created).map((each) => (each as { readonly name: string }).name)).toContain("day_readings");
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(13);
    database.close();
  });
});

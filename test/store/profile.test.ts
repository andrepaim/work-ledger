import { rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";
import { accepted } from "../../src/core/outcome.ts";
import { defaultProfile, type Profile } from "../../src/core/profile.ts";
import { migrations } from "../../src/store/schema.ts";
import { emptyRecords, openStore, type Store } from "../../src/store/store.ts";
import { temporaryFolder } from "../temp.ts";

// The business's profile kept in a database made for the test, in a temporary folder. Every word is invented or among
// those offered.

const folder = temporaryFolder("profile");
afterAll(() => rmSync(folder, { recursive: true, force: true }));
let files = 0;
const newFile = () => join(folder, `store-${files++}.sqlite`);

const bakery: Profile = { work: { singular: "encomenda", plural: "encomendas", gender: "f" } };
const services: Profile = { work: { singular: "serviço", plural: "serviços", gender: "m" } };

/** Keeps `profile` as the records' profile, in one change. */
function keep(store: Store, profile: Profile): void {
  store.change((records) => accepted({ ...records, profile }));
}

/** The rows of the profile's table of the file's database, in order. */
function rowsOf(file: string): readonly unknown[] {
  const database = new Database(file);
  const rows = database.prepare("SELECT * FROM profile ORDER BY position").all();
  database.close();
  return rows;
}

type Row = Record<string, string | number | null>;

const valid: Row = { work_singular: "obra", work_plural: "obras", work_gender: "f" };

/** A new database of the latest version, open directly. */
function direct(file = newFile()): InstanceType<typeof Database> {
  openStore(file).close();
  return new Database(file);
}

function insert(database: InstanceType<typeof Database>, changed: Row = {}): void {
  const row = { ...valid, ...changed };
  const columns = Object.keys(row);
  database
    .prepare(`INSERT INTO profile (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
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

describe("accept-profile-kept: the business's profile is kept as one row, and none reads as the default", () => {
  it("reads the default from a new database, which holds no profile", () => {
    const file = newFile();
    const store = openStore(file);

    expect(store.read().profile).toEqual(defaultProfile);
    store.close();
    expect(rowsOf(file)).toEqual([]);
  });

  it("keeps a profile written with a change as one row, and reads it back after the database is opened again", () => {
    const file = newFile();
    const store = openStore(file);
    keep(store, bakery);

    expect(store.read()).toEqual({ ...emptyRecords, profile: bakery });
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().profile).toEqual(bakery);
    reopened.close();
    expect(rowsOf(file)).toEqual([
      { position: 1, settings: null, work_singular: "encomenda", work_plural: "encomendas", work_gender: "f" },
    ]);
  });

  it("writes a later profile in the place of the one kept, whole, and the default as any other", () => {
    const file = newFile();
    const store = openStore(file);
    keep(store, bakery);
    keep(store, services);

    expect(store.read().profile).toEqual(services);
    keep(store, defaultProfile);
    store.close();

    expect(rowsOf(file)).toEqual([
      { position: 1, settings: null, work_singular: "obra", work_plural: "obras", work_gender: "f" },
    ]);
    const reopened = openStore(file);

    expect(reopened.read().profile).toEqual(defaultProfile);
    reopened.close();
  });

  it("keeps the profile through a change of anything else, and writes nothing when a change is refused", () => {
    const file = newFile();
    const store = openStore(file);
    keep(store, services);
    store.change((records) =>
      accepted({ ...records, people: [{ id: "p", name: "Pessoa Inventada", identifiers: [] }] }),
    );

    expect(store.read().profile).toEqual(services);
    store.change(() => ({ ok: false, refusal: "no" }) as const);
    store.close();

    expect(rowsOf(file)).toHaveLength(1);
  });
});

describe("accept-profile-kept: the database refuses a profile's row that breaks a rule it can state", () => {
  it("admits one row of either gender", () => {
    for (const gender of ["f", "m"]) {
      const database = direct();

      expect(codeOf(() => insert(database, { work_gender: gender }))).toBe("written");
      database.close();
    }
  });

  it.each<[string, Row]>([
    ["with no word for one", { work_singular: null }],
    ["with no word for many", { work_plural: null }],
    ["with no gender", { work_gender: null }],
    ["of a gender that is neither", { work_gender: "n" }],
    ["at another place than the first", { position: 2 }],
  ])("refuses a row %s", (_what, changed) => {
    const database = direct();

    expect(codeOf(() => insert(database, changed))).toMatch(/^SQLITE_CONSTRAINT/);
    database.close();
  });

  it("refuses a second row", () => {
    const database = direct();
    insert(database);

    expect(codeOf(() => insert(database, { work_singular: "turma", work_plural: "turmas" }))).toMatch(
      /^SQLITE_CONSTRAINT/,
    );
    database.close();
  });

  /** A new database holding a profile written there directly, `changed` from a well-formed one. */
  function holding(changed: Row): string {
    const file = newFile();
    const database = direct(file);
    insert(database, changed);
    database.close();
    return file;
  }

  it("reads a well-formed word written by another program", () => {
    const store = openStore(holding({ work_singular: "turma", work_plural: "turmas" }));

    expect(store.read().profile).toEqual({ work: { singular: "turma", plural: "turmas", gender: "f" } });
    store.close();
  });

  it.each<[string, Row]>([
    ["a word for one in capitals", { work_singular: "Obra" }],
    ["a word for many with a digit", { work_plural: "obras2" }],
    ["a blank word for many", { work_plural: " " }],
    ["a word for one with a space at its end", { work_singular: "obra " }],
    ["a word for one of 31 characters", { work_singular: "o".repeat(31) }],
  ])("refuses to read a database whose kept word has %s", (_what, changed) => {
    const store = openStore(holding(changed));

    expect(() => store.read()).toThrow("profile: what is kept as the word for a piece of work is not well formed");
    expect(() => store.change((records) => accepted(records))).toThrow("profile:");
    store.close();
  });
});

describe("accept-profile-kept: a database of the last version is brought forward with no profile", () => {
  const schemaOf = (file: string) => {
    const database = new Database(file);
    const schema = database.prepare("SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY name").all();
    database.close();
    return schema;
  };

  /** A database as the thirteen steps before the profile made it, holding an invented person. */
  function versionThirteen(): string {
    const file = newFile();
    const database = new Database(file);
    for (const step of migrations.slice(0, 13)) {
      database.exec(step);
    }
    database.pragma("user_version = 13");
    database.prepare("INSERT INTO people (id, name) VALUES ('p', 'Pessoa Inventada')").run();
    database.close();
    return file;
  }

  it("opens it with its records intact and the default profile, keeps a profile from then on, and ends with the schema of a new one", () => {
    const file = versionThirteen();
    const store = openStore(file);
    const before = store.read();

    expect(before).toEqual({ ...emptyRecords, people: [{ id: "p", name: "Pessoa Inventada", identifiers: [] }] });
    expect(rowsOf(file)).toEqual([]);
    keep(store, services);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual({ ...before, profile: services });
    reopened.close();
    const created = newFile();
    openStore(created).close();

    expect(schemaOf(file)).toEqual(schemaOf(created));
    expect(schemaOf(created).map((each) => (each as { readonly name: string }).name)).toContain("profile");
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(17);
    database.close();
  });
});

describe("accept-business-settings: profile options survive a restart", () => {
  const settings = {
    client: "responsável",
    closing: "Dia de acertar",
    rhythm: "fortnight",
    shapes: ["recurring", "pack"],
    costs: false,
    team: true,
    agenda: true,
  } as const;
  it("stores the choices and accepts an older row with only the original word", () => {
    const file = newFile();
    const db = new Database(file);
    for (const step of migrations.slice(0, 15)) db.exec(step);
    db.pragma("user_version = 15");
    insert(db);
    db.close();
    const store = openStore(file);
    expect(store.read().profile).toEqual(defaultProfile);
    keep(store, { ...bakery, settings });
    store.close();
    const again = openStore(file);
    expect(again.read().profile).toEqual({ ...bakery, settings });
    again.close();
  });
  it.each([
    null,
    ...[
      { client: null },
      { client: "Abc" },
      { closing: null },
      { closing: "123" },
      { rhythm: "toString" },
      { rhythm: ["job"] },
      { shapes: null },
      { shapes: ["tab", "other"] },
      { agenda: 1 },
      { team: "yes" },
      { costs: null },
    ].map((change) => ({ ...settings, ...change })),
  ])("refuses malformed preferences %j", (value) => {
    const file = newFile();
    const db = direct(file);
    insert(db, { settings: JSON.stringify(value) });
    db.close();
    const store = openStore(file);
    expect(() => store.read()).toThrow("profile: invalid business settings");
    store.close();
  });
});

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";
import type { Run } from "../../src/connectors/run.ts";
import type { Movement } from "../../src/core/bank.ts";
import { bankImporter, type IntakeRequest } from "../../src/intake/bank.ts";
import { openStore } from "../../src/store/store.ts";
import {
  failed,
  fridayRow,
  fridayRows,
  fridayWeek,
  holding,
  type Json,
  listing,
  page,
  printed,
  recorded,
  scripted,
  status,
  unanswered,
} from "../connectors/support.ts";
import { fridayMovements } from "../core/support.ts";

// Every database here is created for the test, in memory or in a temporary folder, and holds invented data only. Every
// answer of Saldo is a recorded answer with invented content, or built from one.

const folder = mkdtempSync(join(tmpdir(), "work-ledger-intake-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `intake-${files++}.sqlite`);

type Answering = Parameters<typeof scripted>[0];

const asksStatus = ["--json", "--read-only", "status"];
const readsWeek = [asksStatus, listing(0), asksStatus];
const sync = status["latestSync"] as Json;

/** A Saldo whose status is `standing` throughout, holding `rows` for any period it is asked. */
const holdingRows =
  (rows: readonly unknown[], standing: Json = status): Answering =>
  (args) =>
    args[2] === "status" ? printed(standing) : holding(rows)(args);

/** The invented Friday's week as Saldo holds it after Saturday's synchronisation. */
const fridaySaldo = holdingRows(fridayRows);

/** A Saldo that answers each call for its status with the next of `statuses`, and each read with the Friday's week. */
const standing = (...statuses: readonly Json[]): Answering => {
  let asked = 0;
  return (args) => {
    if (args[2] !== "status") {
      return holding(fridayRows)(args);
    }
    asked += 1;
    return printed(statuses[asked - 1]);
  };
};

/** The request to import the Friday's week under `id`, asked on the Saturday, unless `fields` says otherwise. */
const request = (id: string, fields: Partial<IntakeRequest> = {}): IntakeRequest => ({
  id,
  ...fridayWeek,
  at: "2026-01-10T12:00:00.000Z",
  ...fields,
});

const [transfer] = fridayMovements as [Movement, Movement, Movement];
const [checking, savings] = ["00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2"];

/** What the Saturday import of the Friday's week records: three posted movements in BRL, two rows left out. */
const saturday = {
  id: "saturday",
  source: "saldo",
  from: "2026-01-05",
  to: "2026-01-11",
  accounts: [],
  at: "2026-01-10T12:00:00.000Z",
  availableUpTo: "2026-01-10T11:58:41.507112+00:00",
  rows: 5,
  leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
  result: { added: 3, changed: 0, missing: 0, returned: 0 },
};

const nothingDone = { added: 0, changed: 0, missing: 0, returned: 0 };

/** The observation the Saturday import keeps of `movement`, unless `fields` says otherwise. */
const kept = (movement: Movement, fields: Json = {}) => ({
  movement,
  firstImport: "saturday",
  missingSince: undefined,
  previous: [],
  ...fields,
});

/** A store, by default in memory, that already holds the Saturday import, made through the operation itself. */
async function afterSaturday(path = ":memory:") {
  const store = openStore(path);
  await bankImporter(store, scripted(fridaySaldo).run)(request("saturday"));
  return { store, before: store.read() };
}

/** Makes the database at `file` refuse every bank observation written to it, until the returned function is called. */
function refusingObservations(file: string): () => void {
  const database = new Database(file);
  database.exec(
    "CREATE TRIGGER refusing BEFORE INSERT ON bank_observations BEGIN SELECT RAISE(ABORT, 'the disk is full'); END",
  );
  return () => {
    database.exec("DROP TRIGGER refusing");
    database.close();
  };
}

/** A `Run` that keeps every call at once and answers each only once `release` is called. */
function heldBack(answering: Answering) {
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

describe("accept-bank-intake-whole: an import reads the range and records it whole, or writes nothing", () => {
  it("reads the period while Saldo stands still and records the import with every movement it kept", async () => {
    const file = newFile();
    const store = openStore(file);
    const saldo = scripted(fridaySaldo);

    expect(await bankImporter(store, saldo.run)(request("saturday"))).toEqual({ ok: true, value: saturday });
    expect(saldo.calls).toEqual(readsWeek);
    store.close();
    const reopened = openStore(file);
    expect(reopened.read().bank).toEqual({
      imports: [saturday],
      observations: fridayMovements.map((each) => kept(each)),
    });
    reopened.close();
  });

  it("asks Saldo only for the accounts requested, and records them as asked", async () => {
    const store = openStore(":memory:");
    const saldo = scripted(fridaySaldo);

    expect(await bankImporter(store, saldo.run)(request("saturday", { accounts: [checking] }))).toEqual({
      ok: true,
      value: { ...saturday, accounts: [checking] },
    });
    expect(saldo.calls).toEqual([asksStatus, listing(0, [checking]), asksStatus]);
    expect(store.read().bank.imports).toEqual([{ ...saturday, accounts: [checking] }]);
  });

  it.each([
    ["is still running", { ...sync, status: "running", completedAt: null }],
    ["failed", { ...sync, status: "failed", error: "PLUGGY_UNAVAILABLE" }],
    ["never happened", null],
  ])(
    "records no time the statement is available up to when Saldo's latest synchronisation %s",
    async (_what, latestSync) => {
      const store = openStore(":memory:");
      const saldo = scripted(holdingRows(fridayRows, { ...status, latestSync }));
      const made = { ...saturday, availableUpTo: undefined };

      expect(await bankImporter(store, saldo.run)(request("saturday"))).toEqual({ ok: true, value: made });
      expect(store.read().bank.imports).toEqual([made]);
    },
  );

  it.each([
    ["Saldo is not installed", () => unanswered("not-installed"), { problem: "not-installed" }, [asksStatus]],
    [
      "Saldo has no read-only mode",
      () => failed(2, recorded("error-no-read-only-option.json")),
      { problem: "no-read-only-mode" },
      [asksStatus],
    ],
    [
      "a page brings fewer rows than its total",
      (args: readonly string[]) =>
        args[2] === "status" ? printed(status) : printed(page([fridayRow(2)], { total: 2, offset: 0 })),
      { problem: "incomplete", reason: "rows-differ-from-total" },
      [asksStatus, listing(0)],
    ],
    [
      "Saldo synchronised during the read",
      standing(status, { ...status, transactions: 419 }),
      { problem: "incomplete", reason: "changed-during-read" },
      readsWeek,
    ],
  ])("writes nothing and says the read failed when %s", async (_what, answering, problem, calls) => {
    const { store, before } = await afterSaturday();
    const saldo = scripted(answering);

    expect(await bankImporter(store, saldo.run)(request("sunday"))).toEqual({
      ok: false,
      refusal: { step: "read", problem },
    });
    expect(saldo.calls).toEqual(calls);
    expect(store.read()).toEqual(before);
  });

  it.each([
    [
      "brings a movement dated after the range",
      holdingRows([
        ...fridayRows,
        fridayRow(2, { id: "00000000-0000-4000-9000-000000000001", date: "2026-01-12T09:00:00.000Z" }),
      ]),
      {},
      { reason: "outside-range", transaction: "00000000-0000-4000-9000-000000000001" },
    ],
    [
      "brings a movement on an account not asked for",
      fridaySaldo,
      { accounts: [savings] },
      { reason: "outside-accounts", transaction: transfer.transaction },
    ],
    [
      "asks for a range that ends before it starts",
      fridaySaldo,
      { from: "2026-01-11", to: "2026-01-05" },
      { reason: "range-reversed" },
    ],
  ])(
    "writes nothing and says what was read does not hold together when the read %s",
    async (_what, answering, fields, refusal) => {
      const { store, before } = await afterSaturday();

      expect(await bankImporter(store, scripted(answering).run)(request("sunday", fields))).toEqual({
        ok: false,
        refusal: { step: "record", refusal },
      });
      expect(store.read()).toEqual(before);
    },
  );

  it("writes neither the import nor any observation when the database fails part way, and passes the error on", async () => {
    const file = newFile();
    const { store, before } = await afterSaturday(file);
    const allowObservations = refusingObservations(file);

    await expect(bankImporter(store, scripted(fridaySaldo).run)(request("sunday"))).rejects.toThrow("the disk is full");
    expect(store.read()).toEqual(before);
    allowObservations();
    store.close();
  });
});

describe("accept-bank-intake-repeatable: an import is made once, and the same reading again changes nothing", () => {
  it("returns an import already recorded without asking Saldo anything, whatever else the request says", async () => {
    const { store, before } = await afterSaturday();
    const saldo = scripted(fridaySaldo);
    const again = request("saturday", { from: "2026-01-12", to: "2026-01-18", at: "2026-01-19T12:00:00.000Z" });

    expect(await bankImporter(store, saldo.run)(again)).toEqual({ ok: true, value: saturday });
    expect(saldo.calls).toEqual([]);
    expect(store.read()).toEqual(before);
  });

  it("adds, changes and marks nothing when the same reading is imported again under a new id", async () => {
    const { store, before } = await afterSaturday();
    const sunday = { ...saturday, id: "sunday", at: "2026-01-11T12:00:00.000Z", result: nothingDone };

    expect(
      await bankImporter(store, scripted(fridaySaldo).run)(request("sunday", { at: "2026-01-11T12:00:00.000Z" })),
    ).toEqual({ ok: true, value: sunday });
    expect(store.read().bank).toEqual({ imports: [saturday, sunday], observations: before.bank.observations });
  });

  it("marks as missing in the database a transaction that a later read of the range no longer brings", async () => {
    const { store } = await afterSaturday();
    const withoutTransfer = holdingRows(fridayRows.filter((row) => row["id"] !== transfer.transaction));

    expect(await bankImporter(store, scripted(withoutTransfer).run)(request("monday"))).toMatchObject({
      ok: true,
      value: { id: "monday", rows: 4, result: { ...nothingDone, missing: 1 } },
    });
    const [first, ...others] = fridayMovements;
    expect(store.read().bank.observations).toEqual([
      kept(first as Movement, { missingSince: "monday" }),
      ...others.map((each) => kept(each)),
    ]);
  });
});

describe("accept-bank-intake-one-at-a-time: one import runs at a time, and the next runs once it ends", () => {
  it("refuses another import at once while one is running, without asking Saldo or writing anything", async () => {
    const store = openStore(":memory:");
    const saldo = heldBack(fridaySaldo);
    const importBank = bankImporter(store, saldo.run);
    const before = store.read();

    const first = importBank(request("saturday"));
    expect(await importBank(request("sunday"))).toEqual({
      ok: false,
      refusal: { step: "start", reason: "another-import-running" },
    });
    expect(await importBank(request("saturday"))).toEqual({
      ok: false,
      refusal: { step: "start", reason: "another-import-running" },
    });
    expect(saldo.calls).toEqual([asksStatus]);
    expect(store.read()).toEqual(before);

    saldo.release();
    expect(await first).toEqual({ ok: true, value: saturday });
    expect(saldo.calls).toEqual(readsWeek);
  });

  const notInstalled: Run = () => Promise.resolve(unanswered("not-installed"));
  const broken: Run = () => Promise.reject(new Error("the runner broke"));

  it.each([
    ["was recorded", scripted(fridaySaldo).run, {}, { ok: true, value: saturday }],
    [
      "was refused because Saldo could not be read",
      notInstalled,
      {},
      { ok: false, refusal: { step: "read", problem: { problem: "not-installed" } } },
    ],
    [
      "was refused because what was read did not hold together",
      scripted(fridaySaldo).run,
      { accounts: [savings] },
      {
        ok: false,
        refusal: { step: "record", refusal: { reason: "outside-accounts", transaction: transfer.transaction } },
      },
    ],
    ["failed because its runner threw an error", broken, {}, { message: "the runner broke" }],
  ])("lets the next import run once the one before it %s", async (_what, first: Run, fields, ended) => {
    const store = openStore(":memory:");
    const saldo = { run: first };
    const importBank = bankImporter(store, (args) => saldo.run(args));

    expect(await importBank(request("saturday", fields)).catch((error: unknown) => error)).toMatchObject(ended);
    saldo.run = scripted(fridaySaldo).run;
    expect(await importBank(request("sunday"))).toMatchObject({ ok: true, value: { id: "sunday" } });
  });

  it("lets the next import run once the one before it failed because the database threw an error", async () => {
    const file = newFile();
    const store = openStore(file);
    const importBank = bankImporter(store, scripted(fridaySaldo).run);
    const allowObservations = refusingObservations(file);

    await expect(importBank(request("saturday"))).rejects.toThrow("the disk is full");
    allowObservations();
    expect(await importBank(request("saturday"))).toEqual({ ok: true, value: saturday });
    store.close();
  });
});

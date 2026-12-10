import { describe, expect, it } from "vitest";
import type { PeriodRefusal } from "../../src/core/days.ts";
import { bankImporter, type IntakeRequest } from "../../src/intake/bank.ts";
import { bankPeriodRefusal, bankRun } from "../../src/intake/bank-run.ts";
import { openStore } from "../../src/store/store.ts";
import {
  failed,
  fridayRow,
  fridayRows,
  fridayWeek,
  holding,
  type Json,
  listing,
  printed,
  recorded,
  scripted,
  status,
  unanswered,
} from "../connectors/support.ts";
import { fridayTransactions } from "../core/support.ts";
import { dryRunSaldo } from "./dry-run.ts";
import type { Answering } from "./support.ts";

// Every database here is in memory and holds invented data only. Every answer of Saldo is a recorded answer with
// invented content, or built from one; nothing here reaches Saldo.

const asksStatus = ["--json", "--read-only", "status"];
const [checking, card] = ["00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2"];

/** A Saldo whose status is the recorded one throughout, holding `rows` for any period it is asked. */
const holdingRows =
  (rows: readonly unknown[]): Answering =>
  (args) =>
    args[2] === "status" ? printed(status) : holding(rows)(args);

/** The request to import the Friday's week under `id`, made on the Saturday, unless `fields` says otherwise. */
const request = (id: string, fields: Partial<IntakeRequest> = {}): IntakeRequest => ({
  id,
  ...fridayWeek,
  at: "2026-01-10T12:00:00.000Z",
  ...fields,
});

/** What the Saturday import of the Friday's week records: three posted movements in BRL, two rows left out. */
const saturday = {
  id: "saturday",
  source: "saldo",
  ...fridayWeek,
  at: "2026-01-10T12:00:00.000Z",
  availableUpTo: "2026-01-10T11:58:41.507112+00:00",
  rows: 5,
  leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
  result: { added: 3, changed: 0, missing: 0, returned: 0 },
};

describe("accept-bank-import-refusals: a period that is not two real days in order, Saldo not ready and an import not made are refused", () => {
  it.each<[string, { readonly from: string; readonly to: string }, PeriodRefusal]>([
    ["a first day that is no day", { from: "2026-02-30", to: "2026-03-01" }, { reason: "not-a-day", field: "from" }],
    ["a last day that is no day", { from: "2026-01-05", to: "2026-13-01" }, { reason: "not-a-day", field: "to" }],
    ["a day not written as YYYY-MM-DD", { from: "2026-1-5", to: "2026-01-11" }, { reason: "not-a-day", field: "from" }],
    ["two days that are none", { from: "", to: "tomorrow" }, { reason: "not-a-day", field: "from" }],
    [
      "a period that ends the day before it starts",
      { from: "2026-01-11", to: "2026-01-10" },
      { reason: "period-reversed" },
    ],
    [
      "a period that ends a year before it starts",
      { from: "2027-01-01", to: "2026-12-31" },
      { reason: "period-reversed" },
    ],
  ])("refuses %s, by the option at fault", (_what, period, refusal) => {
    expect(bankPeriodRefusal(period)).toEqual(refusal);
  });

  it.each([
    ["a week", { from: "2026-01-05", to: "2026-01-11" }],
    ["one day", { from: "2026-01-09", to: "2026-01-09" }],
    ["a leap day", { from: "2024-02-29", to: "2024-02-29" }],
    ["the whole calendar, since the bank's days are plain days", { from: "0000-01-01", to: "9999-12-31" }],
  ])("takes %s", (_what, period) => {
    expect(bankPeriodRefusal(period)).toBeUndefined();
  });

  it.each([
    ["Saldo is not installed", () => unanswered("not-installed"), { problem: "not-installed" }],
    [
      "Saldo has no read-only mode",
      () => failed(2, recorded("error-no-read-only-option.json")),
      { problem: "no-read-only-mode" },
    ],
    [
      "Saldo's database needs migrating",
      () => failed(1, recorded("error-conflict.json")),
      { problem: "database-needs-migrating" },
    ],
  ])("asks Saldo nothing more and imports nothing when %s", async (_what, answering, problem) => {
    const store = openStore(":memory:");
    const saldo = scripted(answering);

    expect(await bankRun(store, saldo.run)(request("saturday"))).toEqual({
      ok: false,
      refusal: { step: "preflight", problem },
    });
    expect(saldo.calls).toEqual([asksStatus]);
    expect(store.read().bank.imports).toEqual([]);
  });

  it.each([
    [
      "Saldo could not be read",
      (args: readonly string[]) => (args[2] === "status" ? printed(status) : unanswered("no-answer")),
      { step: "read", problem: { problem: "no-answer" } },
    ],
    [
      "what Saldo gave does not hold together",
      holdingRows([
        ...fridayRows,
        fridayRow(2, { id: "00000000-0000-4000-9000-000000000001", date: "2026-01-12T09:00:00.000Z" }),
      ]),
      { step: "record", refusal: { reason: "outside-range", transaction: "00000000-0000-4000-9000-000000000001" } },
    ],
  ])("passes on, as the import's, the refusal of an import when %s", async (_what, answering, refusal) => {
    const store = openStore(":memory:");

    expect(await bankRun(store, scripted(answering).run)(request("saturday"))).toEqual({
      ok: false,
      refusal: { step: "import", refusal },
    });
    expect(store.read().bank.imports).toEqual([]);
  });

  it("passes on, as the import's, the refusal of an import while another is running", async () => {
    const store = openStore(":memory:");
    const saldo = scripted(holdingRows(fridayRows));
    const run = bankRun(store, saldo.run);

    const first = run(request("saturday"));
    expect(await run(request("sunday"))).toEqual({
      ok: false,
      refusal: { step: "import", refusal: { step: "start", reason: "another-import-running" } },
    });
    expect(await first).toMatchObject({ ok: true, value: { imported: saturday } });
  });
});

describe("accept-bank-import-command: the bank's period is imported after Saldo is checked, and one already recorded asks nothing", () => {
  it("checks Saldo first, then imports the period as the bank's import does, and says it was not recorded before", async () => {
    const store = openStore(":memory:");
    const saldo = scripted(holdingRows(fridayRows));

    expect(await bankRun(store, saldo.run)(request("saturday"))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: false },
    });
    expect(saldo.calls).toEqual([asksStatus, asksStatus, listing(0), asksStatus]);
    expect(store.read().bank.imports).toEqual([saturday]);
  });

  it("asks Saldo only for the accounts requested", async () => {
    const store = openStore(":memory:");
    const saldo = scripted(holdingRows(fridayRows.filter((row) => row["accountId"] === checking)));

    expect(await bankRun(store, saldo.run)(request("saturday", { accounts: [checking, card] }))).toMatchObject({
      ok: true,
      value: { imported: { accounts: [checking, card] } },
    });
    expect(saldo.calls[2]).toEqual(listing(0, [checking, card]));
  });

  it("returns an import already recorded as it was, saying so, and asks Saldo nothing at all, not even to check it", async () => {
    const store = openStore(":memory:");
    await bankImporter(store, scripted(holdingRows(fridayRows)).run)(request("saturday"));
    const before = store.read();
    const saldo = scripted(() => unanswered("not-installed"));

    expect(await bankRun(store, saldo.run)(request("saturday", { at: "2026-01-11T12:00:00.000Z" }))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: true },
    });
    expect(saldo.calls).toEqual([]);
    expect(store.read()).toEqual(before);
  });

  it("imports again under a new id, keeping nothing new from the same reading", async () => {
    const store = openStore(":memory:");
    const run = bankRun(store, scripted(holdingRows(fridayRows)).run);
    await run(request("saturday"));

    expect(await run(request("sunday"))).toMatchObject({
      ok: true,
      value: {
        imported: { id: "sunday", result: { added: 0, changed: 0, missing: 0, returned: 0 } },
        recordedBefore: false,
      },
    });
  });
});

describe("accept-bank-import-dry-run: the scripted Saldo of a dry run answers with invented movements, as Saldo does", () => {
  it("holds the invented Friday's week, which the bank's import keeps whole", async () => {
    const store = openStore(":memory:");

    expect(await bankRun(store, dryRunSaldo())(request("saturday"))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: false },
    });
    expect(store.read().bank.observations.map((each) => each.movement.transaction)).toEqual(
      Object.values(fridayTransactions),
    );
  });

  it.each<[string, Partial<IntakeRequest>, Json]>([
    ["the days asked for", { from: "2026-01-07", to: "2026-01-09" }, { rows: 4, result: { added: 3 } }],
    ["a day with no movement", { from: "2026-01-08", to: "2026-01-08" }, { rows: 0, result: { added: 0 } }],
    ["the accounts asked for", { accounts: [card] }, { rows: 2, result: { added: 0 } }],
    ["every account asked for", { accounts: [card, checking] }, { rows: 5, result: { added: 3 } }],
  ])("answers with the rows of %s only", async (_what, fields, made) => {
    const store = openStore(":memory:");

    expect(await bankRun(store, dryRunSaldo())(request("saturday", fields))).toMatchObject({
      ok: true,
      value: { imported: made },
    });
  });
});

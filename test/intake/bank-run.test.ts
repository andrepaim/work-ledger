import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Run } from "../../src/connectors/run.ts";
import { recordImport } from "../../src/core/bank.ts";
import type { PeriodRefusal } from "../../src/core/days.ts";
import { bankImporter, type IntakeRequest } from "../../src/intake/bank.ts";
import { bankPeriodRefusal, bankRun } from "../../src/intake/bank-run.ts";
import { whoIsWhoProposer } from "../../src/intake/who-is-who.ts";
import { openStore, type Store } from "../../src/store/store.ts";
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
import { beforeFacts, fridayMovements, fridayTransactions, reading, saturdayTransactions } from "../core/support.ts";
import { temporaryFolder } from "../temp.ts";
import { dryRunSaldo } from "./dry-run.ts";
import { type Answering, keepSupplierReceipt, refusingRows, supplierProposal, whoIsWhoReport } from "./support.ts";

// Every database here is in memory, or in a temporary folder, and holds invented data only. Every answer of Saldo is a
// recorded answer with invented content, or built from one; nothing here reaches Saldo.

const folder = temporaryFolder("bank-run");
afterAll(() => rmSync(folder, { recursive: true, force: true }));
let files = 0;
const newFile = () => join(folder, `bank-${files++}.sqlite`);

/** The run of the bank's import on `store`, asking Saldo through `run`, then proposing who is who in `store`. */
const runOn = (store: Store, run: Run) => bankRun(store, run, whoIsWhoProposer(store));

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

/** What proposing who is who reports after the Friday's week alone: one entry, the client, and nothing to propose. */
const clientAlone = whoIsWhoReport({ entries: 1 });

/**
 * What the Saturday import of the Friday's week records: the Friday's three posted movements in BRL and the Saturday
 * morning's four, and two rows left out.
 */
const saturday = {
  id: "saturday",
  source: "saldo",
  ...fridayWeek,
  at: "2026-01-10T12:00:00.000Z",
  availableUpTo: "2026-01-10T11:58:41.507112+00:00",
  rows: 9,
  leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
  result: { added: 7, changed: 0, missing: 0, returned: 0 },
};

/**
 * The movements kept of the Friday's week, by kind: six on the checking account and the fuel on the card; the card's
 * bill paid and the transfer to the savings are not income or expense for Saldo, and the redemption it does not
 * classify.
 */
const weekKept = { bank: 6, card: 1, kindNotKnown: 0, notIncomeOrExpense: 2 };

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

    expect(await runOn(store, saldo.run)(request("saturday"))).toEqual({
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

    expect(await runOn(store, scripted(answering).run)(request("saturday"))).toEqual({
      ok: false,
      refusal: { step: "import", refusal },
    });
    expect(store.read().bank.imports).toEqual([]);
  });

  it("passes on, as the import's, the refusal of an import while another is running", async () => {
    const store = openStore(":memory:");
    const saldo = scripted(holdingRows(fridayRows));
    const run = runOn(store, saldo.run);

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

    expect(await runOn(store, saldo.run)(request("saturday"))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: false, pendingCards: 1, kept: weekKept, whoIsWho: clientAlone },
    });
    expect(saldo.calls).toEqual([asksStatus, asksStatus, listing(0), asksStatus]);
    expect(store.read().bank.imports).toEqual([saturday]);
  });

  it("asks Saldo only for the accounts requested", async () => {
    const store = openStore(":memory:");
    const saldo = scripted(holdingRows(fridayRows.filter((row) => row["accountId"] === checking)));

    expect(await runOn(store, saldo.run)(request("saturday", { accounts: [checking, card] }))).toMatchObject({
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

    expect(await runOn(store, saldo.run)(request("saturday", { at: "2026-01-11T12:00:00.000Z" }))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: true, pendingCards: 1, kept: weekKept, whoIsWho: clientAlone },
    });
    expect(saldo.calls).toEqual([]);
    expect(store.read()).toEqual(before);
  });

  it("imports again under a new id, keeping nothing new from the same reading", async () => {
    const store = openStore(":memory:");
    const run = runOn(store, scripted(holdingRows(fridayRows)).run);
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

    expect(await runOn(store, dryRunSaldo())(request("saturday"))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: false, pendingCards: 1, kept: weekKept, whoIsWho: clientAlone },
    });
    expect(store.read().bank.observations.map((each) => each.movement.transaction)).toEqual([
      ...Object.values(fridayTransactions),
      ...Object.values(saturdayTransactions),
    ]);
  });

  it.each<[string, Partial<IntakeRequest>, Json]>([
    ["the days asked for", { from: "2026-01-07", to: "2026-01-09" }, { rows: 4, result: { added: 3 } }],
    ["a day with no movement", { from: "2026-01-08", to: "2026-01-08" }, { rows: 0, result: { added: 0 } }],
    ["the accounts asked for", { accounts: [card] }, { rows: 3, result: { added: 1 } }],
    ["every account asked for", { accounts: [card, checking] }, { rows: 9, result: { added: 7 } }],
  ])("answers with the rows of %s only", async (_what, fields, made) => {
    const store = openStore(":memory:");

    expect(await runOn(store, dryRunSaldo())(request("saturday", fields))).toMatchObject({
      ok: true,
      value: { imported: made },
    });
  });
});

describe("accept-bank-facts-told: a bank run counts the movements now kept in its period, by kind of account and by classification", () => {
  it("counts only the movements of its days and accounts that the bank still brings", async () => {
    const store = openStore(":memory:");
    const run = runOn(store, dryRunSaldo());
    await run(request("saturday"));

    expect(await run(request("friday", { from: "2026-01-09", to: "2026-01-09" }))).toMatchObject({
      ok: true,
      value: { pendingCards: 0, kept: { bank: 3, card: 0, kindNotKnown: 0, notIncomeOrExpense: 0 } },
    });
    expect(await run(request("card", { accounts: [card] }))).toMatchObject({
      ok: true,
      value: { pendingCards: 1, kept: { bank: 0, card: 1, kindNotKnown: 0, notIncomeOrExpense: 0 } },
    });
    const withoutCardBill = (args: readonly string[]) =>
      args[2] === "status"
        ? printed(status)
        : holding(fridayRows.filter((row) => row["id"] !== saturdayTransactions.cardBill))(args);

    expect(await runOn(store, scripted(withoutCardBill).run)(request("monday"))).toMatchObject({
      ok: true,
      value: { kept: { bank: 5, card: 1, kindNotKnown: 0, notIncomeOrExpense: 1 } },
    });
  });

  it("counts apart the movements kept before the kind of their account was read, for an import recorded then", async () => {
    const store = openStore(":memory:");
    const earlier = reading("saturday", fridayMovements().map(beforeFacts), { rows: 3 });
    store.change((records) => {
      const bank = recordImport(records.bank, earlier);
      return bank.ok ? { ok: true, value: { ...records, bank: bank.value } } : bank;
    });

    expect(await runOn(store, scripted(() => unanswered("not-installed")).run)(request("saturday"))).toMatchObject({
      ok: true,
      value: { recordedBefore: true, kept: { bank: 0, card: 0, kindNotKnown: 3, notIncomeOrExpense: 0 } },
    });
  });
});

/** The Friday's week, its bill paid to the invented supplier under its short name. */
const supplierPaidRows = () =>
  fridayRows.map((row, index) => (index === 4 ? fridayRow(4, { counterparty: "DEPOSITO CENTRAL" }) : row));

/** What proposing who is who reports once the supplier is both paid and read: the person proposed. */
const supplierFound = whoIsWhoReport({ entries: 4, proposed: { "name-inside": 1 } });

describe("accept-who-after-imports: a bank run that made or found its import proposes who is who from everything kept", () => {
  it("proposes who is who after the import, from the receipt read before and the short name paid now", async () => {
    const store = openStore(":memory:");
    keepSupplierReceipt(store);

    expect(await runOn(store, scripted(holdingRows(supplierPaidRows())).run)(request("saturday"))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: false, pendingCards: 1, kept: weekKept, whoIsWho: supplierFound },
    });
    expect(store.read().proposals).toEqual([supplierProposal]);
  });

  it("proposes who is who after an import recorded already too, asking Saldo nothing", async () => {
    const store = openStore(":memory:");
    await bankImporter(store, scripted(holdingRows(supplierPaidRows())).run)(request("saturday"));
    keepSupplierReceipt(store);
    const saldo = scripted(() => unanswered("not-installed"));

    expect(await runOn(store, saldo.run)(request("saturday"))).toEqual({
      ok: true,
      value: { imported: saturday, recordedBefore: true, pendingCards: 1, kept: weekKept, whoIsWho: supplierFound },
    });
    expect(saldo.calls).toEqual([]);
    expect(store.read().proposals).toEqual([supplierProposal]);
  });

  it("proposes nothing more when run again, and says what was proposed already", async () => {
    const store = openStore(":memory:");
    keepSupplierReceipt(store);
    const run = runOn(store, scripted(holdingRows(supplierPaidRows())).run);
    await run(request("saturday"));

    expect(await run(request("sunday"))).toMatchObject({
      ok: true,
      value: { whoIsWho: whoIsWhoReport({ entries: 4, alreadyProposed: { "name-inside": 1 } }) },
    });
    expect(store.read().proposals).toEqual([supplierProposal]);
  });

  it.each([
    ["Saldo is not ready", () => unanswered("not-installed"), "preflight"],
    [
      "the import was not made",
      (args: readonly string[]) => (args[2] === "status" ? printed(status) : unanswered("no-answer")),
      "import",
    ],
  ])("proposes nothing when %s", async (_what, answering, step) => {
    const store = openStore(":memory:");
    keepSupplierReceipt(store);
    const asked: string[] = [];
    const run = bankRun(store, scripted(answering).run, () => {
      asked.push("who is who");
      return whoIsWhoReport();
    });

    expect(await run(request("saturday"))).toMatchObject({ ok: false, refusal: { step } });
    expect(asked).toEqual([]);
    expect(store.read().proposals).toEqual([]);
  });

  it("keeps the import when the proposing fails, in a transaction of its own, and passes the error on", async () => {
    const file = newFile();
    const store = openStore(file);
    keepSupplierReceipt(store);
    const allow = refusingRows(file, "proposals", "NEW.id LIKE 'who-is-who:%'");

    await expect(runOn(store, scripted(holdingRows(supplierPaidRows())).run)(request("saturday"))).rejects.toThrow(
      "the disk is full",
    );
    expect(store.read().bank.imports).toEqual([saturday]);
    expect(store.read().proposals).toEqual([]);
    allow();
    store.close();
  });
});

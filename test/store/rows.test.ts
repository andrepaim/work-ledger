import { describe, expect, it } from "vitest";
import { defaults } from "../../src/core/profile.ts";
import { emptyRecords, fromRows, toRows } from "../../src/store/rows.ts";
import { bought, ledgerOf, owed, paid } from "../core/support.ts";

// Inspect these values before SQLite binds missing values to NULL and hides a change of row shape.
describe("accept-profile-kept: earlier databases can lack preferences, dates and schedules", () => {
  it("writes explicit nulls for missing values, including reimbursement terms", () => {
    const expense = bought("receipt", 20);
    const contract = owed("work", 40);
    const reimbursement = owed("supplies", 20, { purpose: { kind: "reimbursement", item: expense.id } });
    const payment = paid("pay", 40);
    const ledger = ledgerOf([payment], [contract, reimbursement], [], [expense]);
    const rows = toRows({ ...emptyRecords, ledger });
    expect(rows.profile[0]?.settings).toBeNull();
    expect(rows.payments[0]?.stated_day).toBeNull();
    expect(rows.obligations.map((o) => o.plan)).toStrictEqual([null, null]);
    expect(fromRows(rows).ledger).toStrictEqual(ledger);
  });
  it("preserves chosen preferences instead of replacing them with the defaults", () => {
    const settings = { ...defaults, agenda: !defaults.agenda };
    const profile = { ...emptyRecords.profile, settings };
    const rows = toRows({ ...emptyRecords, profile });
    expect(rows.profile[0]?.settings).toBe(JSON.stringify(settings));
    expect(fromRows(rows).profile).toStrictEqual(profile);
  });
  it("accept-agreement-plans: preserves dated terms independently of the purpose of the charge", () => {
    const expense = bought("receipt", 20);
    const plan = { shape: "single", part: 1, count: 1, due: "2026-04-01", group: "work" } as const;
    const contract = owed("work", 40, { plan });
    const reimbursement = owed("supplies", 20, {
      purpose: { kind: "reimbursement", item: expense.id },
      plan: { ...plan, group: "supplies" },
    });
    const ledger = ledgerOf([], [contract, reimbursement], [], [expense]);
    const rows = toRows({ ...emptyRecords, ledger });
    expect(rows.obligations.map((o) => o.plan)).toEqual([JSON.stringify(plan), JSON.stringify(reimbursement.plan)]);
    expect(fromRows(rows).ledger).toStrictEqual(ledger);
  });
});

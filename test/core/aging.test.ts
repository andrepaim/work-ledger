import { describe, expect, it } from "vitest";
import { aging, totals } from "../../src/core/aging.ts";
import { type Obligation, ownSide } from "../../src/core/ledger.ts";
import type { Change } from "../../src/core/proposals.ts";
import { allocation, ledgerOf, owed, paid } from "./support.ts";

const end = "2026-02-24";
const party = { debtor: "cliente", creditor: ownSide };
const planned = (id: string, due: string, fields: Partial<Obligation> = {}) =>
  ({
    ...owed(id, 100, { ...party, ...fields }),
    plan: { shape: "single", due, group: id, part: 1, count: 1 },
  }) as Obligation;
const old = planned("yesterday", "2026-02-23");
const today = planned("today", end);
const week = planned("week", "2026-03-03");
const later = planned("later", "2026-03-04", { debtor: "second" });
const unknown = owed("undated", 33, party);
const payable = planned("payable", "2026-02-25", { debtor: ownSide, creditor: "cliente" });
const payment = paid("in", 140, { payer: "cliente", receiver: ownSide });
const unrelated = owed("other", 80);
const paidOff = planned("paid", "2026-02-20");
const ledger = ledgerOf(
  [payment],
  [old, later, today, week, unknown, payable, unrelated, paidOff],
  [allocation(payment, paidOff, 100), allocation(payment, today, 15)],
);
const waiting = (each: Obligation, n: number, p = payment): Change => ({
  kind: "allocate",
  allocation: allocation(p, each, n),
});

describe("accept-balance-aging: current open shares by person and due date, money awaiting review counted once", () => {
  it("uses the day before, reference day, seventh and eighth day, undated, closed and the opposite side", () => {
    const rows = aging(ledger, [], end, "receber");
    expect(rows.map((row) => [row.person, row.lines.map((line) => line.obligation.id), totals(row.lines)])).toEqual([
      [
        "cliente",
        ["yesterday", "today", "week", "undated"],
        { waiting: 0, late: 10000, soon: 18500, later: 0, undated: 3300, total: 31800 },
      ],
      ["second", ["later"], { waiting: 0, late: 0, soon: 0, later: 10000, undated: 0, total: 10000 }],
    ]);
    expect(aging(ledger, [], end, "pagar").map((row) => [row.person, totals(row.lines)])).toEqual([
      ["cliente", { waiting: 0, late: 0, soon: 10000, later: 0, undated: 0, total: 10000 }],
    ]);
    expect(aging(ledgerOf([], []), [], end, "pagar")).toEqual([]);
  });
  it("keeps a share already paid at the bank out of overdue, capped by both open and available", () => {
    const more = paid("more", 200, { payer: "cliente", receiver: ownSide });
    const books = { ...ledger, payments: [payment, more] };
    const rows = aging(
      books,
      [
        waiting(old, 20),
        waiting(today, 55),
        waiting(week, 100, more),
        waiting(week, 100, more),
        waiting(unknown, 20, more),
      ],
      end,
      "receber",
    );
    expect(rows[0]?.lines.map(({ waiting, open }) => [waiting, open])).toEqual([
      [2000, 10000],
      [500, 8500],
      [10000, 10000],
      [2000, 3300],
    ]);
    expect(totals(rows.flatMap((row) => row.lines))).toEqual({
      waiting: 14500,
      late: 8000,
      soon: 8000,
      later: 10000,
      undated: 1300,
      total: 41800,
    });
  });
  it("ignores unsupported or stale suggestions, counts a withdrawn share again, and treats invalid due dates as unknown", () => {
    const declared = paid("cash", 100, { payer: "cliente", receiver: ownSide, origin: "statement" });
    const wrong = paid("wrong", 100);
    const books = {
      ...ledger,
      obligations: [...ledger.obligations, planned("bad", "2026-02-30")],
      payments: [payment, declared, wrong],
      withdrawals: ["in-to-paid"],
    };
    const changes: Change[] = [
      waiting(old, 100, declared),
      waiting(today, 50, wrong),
      waiting(old, 0),
      waiting(old, -10),
      waiting(owed("missing", 100), 100),
      waiting(old, 100, paid("gone", 200)),
      { kind: "record-payment", payment },
    ];
    expect(totals(aging(books, changes, end, "receber").flatMap((row) => row.lines))).toEqual({
      waiting: 0,
      late: 20000,
      soon: 18500,
      later: 10000,
      undated: 13300,
      total: 61800,
    });
  });
});

import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import { planAgreement, type Schedule } from "../../src/core/plans.ts";
import { emptyRecords, openStore } from "../../src/store/store.ts";
import { accepted } from "./support.ts";

const a = { name: "Lia", id: "a", identifiers: [] };
const b = { name: "Rui", id: "b", identifiers: [] };
const records = { ...emptyRecords, people: [a, b] };
const input: Schedule = {
  shape: "staged",
  due: "2026-12-31",
  count: 3,
  people: [a],
  amount: centavos(1001),
  job: "Sala",
  payer: "person",
  request: "one",
  at: "2026-01-01T10:00:00Z",
  author: "owner",
};
describe("accept-agreement-plans: the parts of a plan are real, individually payable obligations", () => {
  it("shares the centavos exactly, preserves the first day where possible and persists the terms for every part", () => {
    const book = accepted(planAgreement(records, input));
    const parts = book.ledger.obligations;
    expect(parts.map((p) => p.amount)).toEqual([334, 334, 333]);
    expect(parts.map((p) => p.plan)).toEqual(
      ["2026-12-31", "2027-01-31", "2027-02-28"].map((due, i) => ({
        shape: "staged",
        due,
        group: "one",
        part: i + 1,
        count: 3,
      })),
    );
    expect(parts.map((p) => p.id)).toEqual(["agreement:plan:one:1", "agreement:plan:one:2", "agreement:plan:one:3"]);
    expect(book.proposals).toHaveLength(3);
    expect(accepted(planAgreement(book, input))).toEqual(book);
    const store = openStore(":memory:");
    store.change(() => ({ ok: true, value: { ...records, ...book } }));
    expect(store.read()).toEqual({ ...records, ...book });
    store.close();
    for (const change of [{ count: 4 }, { due: "2026-12-30" }, { shape: "recurring" as const }])
      expect(planAgreement(book, { ...input, ...change }).ok).toBe(false);
  });
  it("charges the monthly price for each month including a leap day, without drifting in March", () => {
    const parts = accepted(
      planAgreement(records, { ...input, shape: "recurring", due: "2028-01-31", payer: "own-side" }),
    ).ledger.obligations;
    expect(parts.map((p) => [p.amount, p.plan?.due, p.debtor])).toEqual(
      ["2028-01-31", "2028-02-29", "2028-03-31"].map((day) => [1001, day, "own-side"]),
    );
  });
  it("splits one total among different people on the same day, and refuses a stale second part atomically", () => {
    const pool: Schedule = { ...input, shape: "pool", people: [b, a], count: 2 };
    const book = accepted(planAgreement(records, pool));
    expect(book.ledger.obligations.map((p) => [p.amount, p.plan?.due, p.debtor])).toEqual([
      [501, input.due, "b"],
      [500, input.due, "a"],
    ]);
    const prior = {
      ...records,
      proposals: book.proposals.slice(1),
      ledger: { ...book.ledger, obligations: book.ledger.obligations.slice(1) },
    };
    expect(planAgreement(prior, { ...pool, people: [a, b] }).ok).toBe(false);
    expect(prior.ledger.obligations).toHaveLength(1);
  });
  it.each(["pack", "single", "tab"] as const)("charges the price only once for %s", (shape) => {
    const count = shape === "pack" ? 10 : 1;
    const parts = accepted(planAgreement(records, { ...input, shape, count })).ledger.obligations;
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ amount: 1001, plan: { shape, count, due: input.due, part: 1 } });
  });
  it.each([
    { count: 0 },
    { count: 61 },
    { count: 1.5 },
    { shape: "tab", count: 2 },
    { shape: "single", count: 2 },
    { shape: "pool", people: [a, b], count: 3 },
    { shape: "pool", people: [a, a], count: 2 },
    { shape: "pool", people: [a], count: 1 },
    { shape: "pack", count: 1 },
    { shape: "staged", count: 1 },
    { people: [] },
    { people: [a, b] },
    { due: "2027-02-29" },
    { due: "9999-12-31" },
    { amount: centavos(2) },
  ] as const)("refuses invalid plan %j", (change) => {
    expect(planAgreement(records, { ...input, ...change }).ok).toBe(false);
  });
  it("rejects an unrepresentable total", () => {
    expect(planAgreement(records, { ...input, shape: "recurring", amount: centavos(Number.MAX_SAFE_INTEGER) }).ok).toBe(
      false,
    );
  });
  it("reports invalid shares before attempting to record them, and checks every selected person", () => {
    expect(planAgreement(records, { ...input, amount: centavos(2) })).toEqual({ ok: false, refusal: "terms" });
    expect(planAgreement(records, { ...input, shape: "pool", count: 2, people: [a, b, a] }).ok).toBe(false);
    const large = accepted(planAgreement(records, { ...input, count: 2, amount: centavos(Number.MAX_SAFE_INTEGER) }));
    expect(large.ledger.obligations.map((p) => p.amount)).toEqual([4503599627370496, 4503599627370495]);
  });
  it("accepts the full range and a one-cent share", () => {
    expect(
      accepted(planAgreement(records, { ...input, count: 60, amount: centavos(60) })).ledger.obligations,
    ).toHaveLength(60);
  });
});

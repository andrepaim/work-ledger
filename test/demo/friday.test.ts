import { describe, expect, it } from "vitest";
import {
  allocate,
  emptyLedger,
  type Ledger,
  recordItem,
  recordObligation,
  recordPayment,
} from "../../src/core/ledger.ts";
import type { Outcome } from "../../src/core/outcome.ts";
import { jobTotals } from "../../src/core/totals.ts";
import { demoBusiness, demoJob, friday } from "../../src/demo/friday.ts";
import { openStore } from "../../src/store/store.ts";
import { reais } from "../core/support.ts";

describe("the invented Friday that the demonstration shows", () => {
  it("is a ledger the core accepts, entry by entry", () => {
    const steps: readonly ((ledger: Ledger) => Outcome<Ledger, unknown>)[] = [
      ...friday.ledger.items.map((item) => (ledger: Ledger) => recordItem(ledger, item)),
      ...friday.ledger.payments.map((payment) => (ledger: Ledger) => recordPayment(ledger, payment)),
      ...friday.ledger.obligations.map((obligation) => (ledger: Ledger) => recordObligation(ledger, obligation)),
      ...friday.ledger.allocations.map((allocation) => (ledger: Ledger) => allocate(ledger, allocation)),
    ];
    const replayed = steps.reduce((ledger, step) => {
      const outcome = step(ledger);
      expect(outcome).toMatchObject({ ok: true });
      return outcome.ok ? outcome.value : ledger;
    }, emptyLedger);

    expect(replayed).toEqual(friday.ledger);
  });

  it("holds the receipt each reimbursement names, of its job and of the amount it repays", () => {
    const reimbursed = friday.ledger.obligations.flatMap(({ purpose, job, amount }) =>
      purpose.kind === "reimbursement" ? [{ id: purpose.item, job, amount }] : [],
    );

    expect(friday.ledger.items.map(({ id, job, amount }) => ({ id, job, amount }))).toEqual(reimbursed);
    expect(reimbursed.map((each) => each.id)).toEqual(["nota-brita", "nota-areia", "nota-cimento"]);
  });

  it("names every party, job, item and entry", () => {
    const texts = (value: unknown): string[] =>
      typeof value === "string" ? [value] : Object.values(value ?? {}).flatMap(texts);
    const names = texts([friday, demoBusiness, demoJob]);

    expect(names.length).toBeGreaterThan(40);
    expect(names.filter((name) => name.trim() === "")).toEqual([]);
  });

  it("is a set of records the database accepts", () => {
    const store = openStore(":memory:");
    store.change(() => ({ ok: true, value: friday }));

    expect(store.read()).toEqual(friday);
    store.close();
  });

  it("adds up to the figures of the design document, plus one receipt still to be reimbursed", () => {
    const nothing = reais(0);

    expect(jobTotals(friday.ledger, demoBusiness, demoJob)).toEqual({
      received: {
        total: reais(5800),
        contract: reais(5000),
        service: nothing,
        reimbursement: reais(800),
        toIdentify: nothing,
        declared: nothing,
      },
      paid: {
        total: reais(1200),
        contract: nothing,
        service: reais(1200),
        reimbursement: nothing,
        toIdentify: nothing,
        declared: reais(1200),
      },
      advancesToRecover: reais(150),
    });
  });
});

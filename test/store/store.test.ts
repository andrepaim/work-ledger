import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import {
  allocate,
  assignJob,
  type Ledger,
  recordObligation,
  recordPayment,
  recordRefund,
  withdraw,
} from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { accepted, type Outcome, refused } from "../../src/core/outcome.ts";
import { type Action, type Books, type Change, type Command, decide, suggest } from "../../src/core/proposals.ts";
import { close, newSettlement, reopen, type Settlement } from "../../src/core/settlements.ts";
import { emptyRecords, openStore, type Records } from "../../src/store/store.ts";
import { allocation, ledgerOf, owed, paid, reais } from "../core/support.ts";

// Every database here is created for the test, in memory or in a temporary folder, and holds invented data only.

const folder = mkdtempSync(join(tmpdir(), "work-ledger-store-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `store-${files++}.sqlite`);

type Step = (records: Records) => Outcome<Records, unknown>;

const onLedger =
  (change: (ledger: Ledger) => Outcome<Ledger, unknown>): Step =>
  (records) => {
    const outcome = change(records.ledger);
    return outcome.ok ? accepted({ ...records, ledger: outcome.value }) : outcome;
  };

const onBooks =
  (change: (books: Books) => Outcome<Books, unknown>): Step =>
  (records) => {
    const outcome = change(records);
    return outcome.ok ? accepted({ ...records, ...outcome.value }) : outcome;
  };

const onSettlement =
  (id: string, change: (ledger: Ledger, settlement: Settlement) => Outcome<Settlement, unknown>): Step =>
  (records) => {
    const settlement = records.settlements.find((each) => each.id === id);
    if (settlement === undefined) {
      return refused("no such settlement");
    }
    const outcome = change(records.ledger, settlement);
    return outcome.ok
      ? accepted({
          ...records,
          settlements: records.settlements.map((each) => (each === settlement ? outcome.value : each)),
        })
      : outcome;
  };

const openSettlement =
  (id: string, job: string): Step =>
  (records) =>
    records.settlements.some((each) => each.id === id)
      ? refused("settlement exists")
      : accepted({ ...records, settlements: [...records.settlements, newSettlement(id, job)] });

// The invented Friday, built through a proposal a person confirmed and closed as a settlement that was then reopened.

const gravel = owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } });
const sand = owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } });
const stage = owed("stage", 5000);
const reimbursed = paid("reimbursed", 800);
const instalment = paid("instalment", 5000, { job: undefined, origin: "statement" });
const click = (id: string, proposal: string, action: Action, expectedVersion = 1) => ({
  id,
  proposal,
  expectedVersion,
  author: "operator",
  at: "2026-01-09T18:00:00-03:00",
  action,
});

const fridaySteps: readonly Step[] = [
  onLedger(() => accepted(ledgerOf([reimbursed, instalment], [gravel, sand, stage]))),
  onBooks((books) =>
    suggest(books, {
      id: "covers-both",
      changes: [
        { kind: "allocate", allocation: allocation(reimbursed, gravel, 480) },
        { kind: "allocate", allocation: allocation(reimbursed, sand, 320) },
        { kind: "record-payment", payment: paid("cash", 30, { job: undefined }) },
      ],
    }),
  ),
  onBooks((books) => decide(books, click("click-1", "covers-both", "defer") as Command)),
  onBooks((books) => decide(books, click("click-2", "covers-both", "confirm", 2) as Command)),
  onBooks((books) => suggest(books, { id: "stage", changes: [{ kind: "assign-job", payment: "missing", job: "x" }] })),
  onBooks((books) =>
    decide(books, {
      ...click("click-3", "stage", "correct"),
      action: "correct",
      changes: [
        { kind: "assign-job", payment: "instalment", job: "kitchen" },
        { kind: "allocate", allocation: allocation(instalment, stage, 5000) },
      ],
    }),
  ),
  openSettlement("friday", "kitchen"),
  onSettlement("friday", (ledger, settlement) =>
    close(ledger, settlement, { revision: 1, obligations: ["gravel", "sand", "stage"] }),
  ),
  onLedger((ledger) => withdraw(ledger, "reimbursed-to-sand")),
  onLedger((ledger) => recordRefund(ledger, { id: "returned", payment: "reimbursed", amount: reais(320) })),
  onSettlement("friday", (_ledger, settlement) => reopen(settlement, { revision: 1, reason: "sand was returned" })),
  onSettlement("friday", (ledger, settlement) => close(ledger, settlement, { revision: 2, obligations: ["gravel"] })),
];

function run(steps: readonly Step[], records = emptyRecords): Records {
  return steps.reduce((current, step) => {
    const outcome = step(current);
    return outcome.ok ? outcome.value : current;
  }, records);
}

const friday = run(fridaySteps);

describe("accept-store-round-trip: what is written to the database is read back the same", () => {
  it("starts with nothing", () => {
    const store = openStore(":memory:");

    expect(store.read()).toEqual(emptyRecords);
    expect(emptyRecords).toEqual({
      ledger: { payments: [], obligations: [], allocations: [], withdrawals: [], refunds: [] },
      proposals: [],
      settlements: [],
    });
    store.close();
  });

  it("reads back the invented Friday after every step, and after the database is closed and opened again", () => {
    const file = newFile();
    const store = openStore(file);
    let expected = emptyRecords;

    for (const step of fridaySteps) {
      expected = run([step], expected);
      const outcome = store.change(step);

      expect(outcome.ok).toBe(true);
      expect(store.read()).toEqual(expected);
    }
    store.close();

    const reopened = openStore(file);

    expect(expected).toEqual(friday);
    expect(friday.proposals.map((each) => each.state)).toEqual(["confirmed", "corrected"]);
    expect(friday.settlements[0]?.closed).toHaveLength(2);
    expect(reopened.read()).toEqual(friday);
    reopened.close();
  });

  it("keeps the closed versions of each settlement apart", () => {
    const store = openStore(":memory:");
    const steps: readonly Step[] = [
      ...fridaySteps,
      openSettlement("next-friday", "kitchen"),
      onSettlement("next-friday", (ledger, settlement) =>
        close(ledger, settlement, { revision: 1, obligations: ["stage"] }),
      ),
    ];
    for (const step of steps) {
      store.change(step);
    }

    expect(store.read()).toEqual(run(steps));
    expect(store.read().settlements.map((each) => each.closed.length)).toEqual([2, 1]);
    store.close();
  });

  it("returns what the change produced", () => {
    const store = openStore(":memory:");
    const steps = fridaySteps.slice(0, 2);

    expect(steps.map((step) => store.change(step))).toEqual([
      { ok: true, value: run(steps.slice(0, 1)) },
      { ok: true, value: run(steps) },
    ]);
    store.close();
  });

  it("reads back the same as a plain run of any sequence of changes", () => {
    const party = fc.constantFrom("contractor", "client", "supplier");
    const job = fc.constantFrom("kitchen", "bathroom");
    const amount = fc.integer({ min: 1, max: 500_00 }).map(centavos);
    const index = fc.nat(3);
    const payment = fc.record({
      id: index.map((n) => `p${n}`),
      payer: party,
      receiver: party,
      amount,
      job: fc.option(job, { nil: undefined }),
      origin: fc.constantFrom("bank" as const, "statement" as const),
    });
    const obligation = fc.record({
      id: index.map((n) => `o${n}`),
      debtor: party,
      creditor: party,
      amount,
      job,
      purpose: fc.oneof(
        fc.constantFrom({ kind: "contract" as const }, { kind: "service" as const }),
        index.map((n) => ({ kind: "reimbursement" as const, item: `item${n}` })),
      ),
    });
    const allocated = fc.record({
      id: fc.nat(7).map((n) => `a${n}`),
      payment: index.map((n) => `p${n}`),
      obligation: index.map((n) => `o${n}`),
      amount,
    });
    const refund = fc.record({ id: index.map((n) => `r${n}`), payment: index.map((n) => `p${n}`), amount });
    const withdrawn = fc.nat(7).map((n) => `a${n}`);
    const assigned = fc.record({ payment: index.map((n) => `p${n}`), job });
    const change: fc.Arbitrary<Change> = fc.oneof(
      payment.map((each) => ({ kind: "record-payment" as const, payment: each })),
      obligation.map((each) => ({ kind: "record-obligation" as const, obligation: each })),
      allocated.map((each) => ({ kind: "allocate" as const, allocation: each })),
      withdrawn.map((each) => ({ kind: "withdraw" as const, allocation: each })),
      refund.map((each) => ({ kind: "refund" as const, refund: each })),
      assigned.map((each) => ({ kind: "assign-job" as const, ...each })),
    );
    const changes = fc.array(change, { minLength: 1, maxLength: 3 });
    const proposal = fc.nat(2).map((n) => `q${n}`);
    const settlement = fc.nat(1).map((n) => `s${n}`);
    const revision = fc.integer({ min: 1, max: 3 });
    const decision = fc
      .record({
        id: fc.nat(9).map((n) => `c${n}`),
        proposal,
        expectedVersion: revision,
        action: fc.constantFrom<Action>("confirm", "correct", "reject", "defer"),
        changes,
      })
      .map(
        ({ action, changes: corrected, ...rest }): Command =>
          action === "correct"
            ? { ...click(rest.id, rest.proposal, action, rest.expectedVersion), action, changes: corrected }
            : { ...click(rest.id, rest.proposal, action, rest.expectedVersion), action },
      );
    const step: fc.Arbitrary<Step> = fc.oneof(
      payment.map((each) => onLedger((ledger) => recordPayment(ledger, each))),
      obligation.map((each) => onLedger((ledger) => recordObligation(ledger, each))),
      allocated.map((each) => onLedger((ledger) => allocate(ledger, each))),
      withdrawn.map((each) => onLedger((ledger) => withdraw(ledger, each))),
      refund.map((each) => onLedger((ledger) => recordRefund(ledger, each))),
      assigned.map((each) => onLedger((ledger) => assignJob(ledger, each.payment, each.job))),
      fc.record({ id: proposal, changes }).map((each) => onBooks((books) => suggest(books, each))),
      decision.map((each) => onBooks((books) => decide(books, each))),
      fc.tuple(settlement, job).map(([id, of]) => openSettlement(id, of)),
      fc
        .tuple(settlement, revision, fc.subarray(["o0", "o1", "o2", "o3"]))
        .map(([id, at, obligations]) =>
          onSettlement(id, (ledger, each) => close(ledger, each, { revision: at, obligations })),
        ),
      fc
        .tuple(settlement, revision)
        .map(([id, at]) => onSettlement(id, (_ledger, each) => reopen(each, { revision: at, reason: "a correction" }))),
    );

    fc.assert(
      fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
        const store = openStore(":memory:");
        let expected = emptyRecords;

        for (const each of steps) {
          expected = run([each], expected);
          store.change(each);

          expect(store.read()).toEqual(expected);
        }
        store.close();
      }),
    );
  });
});

describe("accept-store-all-or-nothing: a change is written whole, or not at all", () => {
  const seeded = () => {
    const store = openStore(":memory:");
    store.change(fridaySteps[0] as Step);
    return { store, before: store.read() };
  };

  it("writes nothing when the change is refused, and returns the refusal", () => {
    const { store, before } = seeded();
    const refusal = store.change(onLedger((ledger) => recordPayment(ledger, reimbursed)));

    expect(refusal).toEqual({ ok: false, refusal: { reason: "duplicate-id", id: "reimbursed" } });
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("writes nothing when the database refuses part of the change", () => {
    const { store, before } = seeded();
    const broken: Step = (records) =>
      accepted({
        ...records,
        ledger: {
          ...records.ledger,
          payments: [...records.ledger.payments, paid("valid", 10)],
          allocations: [{ id: "nowhere", payment: "missing", obligation: "gravel", amount: reais(1) }],
        },
      });

    expect(() => store.change(broken)).toThrow(/FOREIGN KEY/);
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("writes nothing when the change fails with an error", () => {
    const { store, before } = seeded();
    const failing: Step = () => {
      throw new Error("failed half way");
    };

    expect(() => store.change(failing)).toThrow("failed half way");
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("refuses a change that would drop something already stored", () => {
    const { store, before } = seeded();
    const dropping: Step = (records) =>
      accepted({ ...records, ledger: { ...records.ledger, payments: records.ledger.payments.slice(1) } });

    expect(() => store.change(dropping)).toThrow("payments: a stored row is missing from the new records");
    expect(store.read()).toEqual(before);
    store.close();
  });
});

describe("accept-store-refuses-invalid-rows: the database refuses rows that break the rules it can state", () => {
  type Row = Record<string, string | number | null>;

  const valid: Readonly<Record<string, Row>> = {
    payments: { id: "p", payer: "client", receiver: "contractor", amount: 100, job: "kitchen", origin: "bank" },
    obligations: {
      id: "o",
      debtor: "client",
      creditor: "contractor",
      amount: 100,
      job: "kitchen",
      purpose: "reimbursement",
      item: "receipt",
    },
    allocations: { id: "a", payment: "reimbursed", obligation: "gravel", amount: 100 },
    withdrawals: { allocation: "reimbursed-to-gravel" },
    refunds: { id: "r", payment: "reimbursed", amount: 100 },
    proposals: { id: "q", state: "suggested", version: 1, changes: "[]" },
    decisions: {
      proposal: "covers-both",
      id: "c",
      expected_version: 1,
      author: "operator",
      at: "2026-01-09T18:00:00-03:00",
      action: "correct",
      changes: "[]",
    },
    settlements: { id: "s", job: "kitchen", state: "open", revision: 1, reason: null },
    closed_revisions: { settlement: "friday", number: 3, reason: null, lines: "[]" },
  };

  /** A database holding the invented Friday, opened directly, the way another program or a person could. */
  function direct(): InstanceType<typeof Database> {
    const file = newFile();
    const store = openStore(file);
    for (const step of fridaySteps) {
      store.change(step);
    }
    store.close();
    const database = new Database(file);
    database.pragma("foreign_keys = ON");
    return database;
  }

  function insert(database: InstanceType<typeof Database>, table: string, changed: Row = {}): void {
    const row = { ...valid[table], ...changed };
    const columns = Object.keys(row);
    database
      .prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
      .run(...Object.values(row));
  }

  /** The code SQLite refused the write with, or "written" if it went through. */
  function refusalOf(write: () => void): string {
    try {
      write();
    } catch (error) {
      return String((error as { readonly code?: unknown }).code);
    }
    return "written";
  }

  it.each(Object.keys(valid))("admits a valid row in %s", (table) => {
    const database = direct();

    expect(() => insert(database, table)).not.toThrow();
    database.close();
  });

  it.each<[string, string, Row]>([
    ["a payment of zero", "payments", { amount: 0 }],
    ["a payment of a fraction of a centavo", "payments", { amount: 0.5 }],
    ["a payment from a party to itself", "payments", { receiver: "client" }],
    ["a payment of unknown origin", "payments", { origin: "rumour" }],
    ["a second payment under the same identifier", "payments", { id: "reimbursed" }],
    ["an obligation of zero", "obligations", { amount: 0 }],
    ["an obligation of a party to itself", "obligations", { creditor: "client" }],
    ["an obligation with no job", "obligations", { job: null }],
    ["an obligation of an unknown purpose", "obligations", { purpose: "gift", item: null }],
    ["a reimbursement without an item", "obligations", { item: null }],
    ["an item on what is not a reimbursement", "obligations", { purpose: "contract" }],
    ["a second obligation under the same identifier", "obligations", { id: "gravel" }],
    ["an allocation of zero", "allocations", { amount: 0 }],
    ["an allocation from a payment that does not exist", "allocations", { payment: "missing" }],
    ["an allocation to an obligation that does not exist", "allocations", { obligation: "missing" }],
    ["a second allocation under the same identifier", "allocations", { id: "reimbursed-to-gravel" }],
    ["the withdrawal of an allocation that does not exist", "withdrawals", { allocation: "missing" }],
    ["a second withdrawal of the same allocation", "withdrawals", { allocation: "reimbursed-to-sand" }],
    ["a refund of zero", "refunds", { amount: 0 }],
    ["a refund of a payment that does not exist", "refunds", { payment: "missing" }],
    ["a second refund under the same identifier", "refunds", { id: "returned" }],
    ["a proposal in an unknown state", "proposals", { state: "maybe" }],
    ["a proposal at version zero", "proposals", { version: 0 }],
    ["a proposal whose changes are not valid JSON", "proposals", { changes: "[" }],
    ["a second proposal under the same identifier", "proposals", { id: "stage" }],
    ["a decision on a proposal that does not exist", "decisions", { proposal: "missing" }],
    ["a decision of an unknown kind", "decisions", { action: "undo" }],
    ["a decision whose changes are not valid JSON", "decisions", { changes: "[" }],
    ["a correction without its changes", "decisions", { changes: null }],
    ["changes on a decision that is not a correction", "decisions", { action: "confirm" }],
    ["the same request recorded twice for a proposal", "decisions", { id: "click-1" }],
    ["a settlement in an unknown state", "settlements", { state: "paused" }],
    ["a settlement at revision zero", "settlements", { revision: 0 }],
    ["a second settlement under the same identifier", "settlements", { id: "friday" }],
    ["a closed version of a settlement that does not exist", "closed_revisions", { settlement: "missing" }],
    ["a second closed version under the same number", "closed_revisions", { number: 1 }],
    ["a closed version whose lines are not valid JSON", "closed_revisions", { lines: "[" }],
  ])("refuses %s", (_what, table, changed) => {
    const database = direct();

    expect(refusalOf(() => insert(database, table, changed))).toMatch(/^SQLITE_CONSTRAINT/);
    database.close();
  });
});

describe("opening a database", () => {
  it("refuses one made by a later version of the program, and leaves it untouched", () => {
    const file = newFile();
    openStore(file).close();
    const database = new Database(file);
    database.pragma("user_version = 99");
    database.close();

    expect(() => openStore(file)).toThrow("the database is at schema version 99; this program knows up to version 1");
  });

  it("cannot be used once it is closed", () => {
    const store = openStore(":memory:");
    store.close();

    expect(() => store.read()).toThrow("The database connection is not open");
  });

  it("enforces the links between rows on its own connection", () => {
    const store = openStore(":memory:");
    const orphan: Step = (records) =>
      accepted({
        ...records,
        ledger: { ...records.ledger, refunds: [{ id: "r", payment: "missing", amount: reais(1) }] },
      });

    expect(() => store.change(orphan)).toThrow(/FOREIGN KEY/);
    store.close();
  });
});

import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Run } from "../../src/connectors/run.ts";
import { type Movement, recordImport } from "../../src/core/bank.ts";
import { bankConfirmation } from "../../src/core/evidence.ts";
import type { BankEvidence } from "../../src/core/ledger.ts";
import { type Books, type Change, type Command, decide, type Proposal, suggest } from "../../src/core/proposals.ts";
import { jobTotals } from "../../src/core/totals.ts";
import { bankImporter, type IntakeRequest } from "../../src/intake/bank.ts";
import { openStore, type Records, type Store } from "../../src/store/store.ts";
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
import {
  accepted,
  allocation,
  fridayMovements,
  fridayTransactions,
  gravelReceipt,
  owed,
  paid,
  pendingCard,
  reading,
  sandReceipt,
  weekMovements,
} from "../core/support.ts";
import { perTest } from "../per-test.ts";
import { temporaryFolder } from "../temp.ts";
import { type Answering, heldBack, refusingRows } from "./support.ts";

// Every database here is created for the test, in memory or in a temporary folder, and holds invented data only. Every
// answer of Saldo is a recorded answer with invented content, or built from one.

const folder = temporaryFolder("intake");
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `intake-${files++}.sqlite`);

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

const transfer = () => fridayMovements()[0];
const [checking, savings] = ["00000000-0000-4000-8000-0000000000a1", "00000000-0000-4000-8000-0000000000a2"];

/**
 * What the Saturday import of the Friday's week records: the Friday's three posted movements in BRL and the Saturday
 * morning's four, and two rows left out.
 */
const saturday = {
  id: "saturday",
  source: "saldo",
  from: "2026-01-05",
  to: "2026-01-11",
  accounts: [],
  at: "2026-01-10T12:00:00.000Z",
  availableUpTo: "2026-01-10T11:58:41.507112+00:00",
  rows: 9,
  leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
  result: { added: 7, changed: 0, missing: 0, returned: 0 },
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
      pendingCards: [kept(pendingCard())],
      observations: weekMovements().map((each) => kept(each)),
    });
    reopened.close();
  });

  it("keeps a corrected authorization through reopening and retires it once the purchase posts", async () => {
    const file = newFile();
    const { store } = await afterSaturday(file);
    const changed = { description: "Loja corrigida" };
    for (const [id, status] of [
      ["sunday", "PENDING"],
      ["monday", "POSTED"],
    ] as const) {
      const saldo = scripted(holdingRows([fridayRow(0, { ...changed, status }), ...fridayRows.slice(1)]));
      expect((await bankImporter(store, saldo.run)(request(id))).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);
    const { bank } = reopened.read();
    const purchase = { ...pendingCard(), ...changed };
    expect(bank.pendingCards).toEqual([kept(purchase, { previous: [pendingCard()], missingSince: "monday" })]);
    expect(bank.observations).toEqual([
      ...weekMovements().map((each) => kept(each)),
      kept(purchase, { firstImport: "monday" }),
    ]);
    reopened.close();
  });

  it("asks Saldo only for the accounts requested, and records them as asked", async () => {
    const store = openStore(":memory:");
    const saldo = scripted(holdingRows(fridayRows.filter((row) => row["accountId"] === checking)));
    const onChecking = {
      ...saturday,
      accounts: [checking],
      rows: 6,
      leftOut: { forecast: 0, pending: 0, otherCurrency: 0 },
      result: { ...nothingDone, added: 6 },
    };

    expect(await bankImporter(store, saldo.run)(request("saturday", { accounts: [checking] }))).toEqual({
      ok: true,
      value: onChecking,
    });
    expect(saldo.calls).toEqual([asksStatus, listing(0, [checking]), asksStatus]);
    expect(store.read().bank.imports).toEqual([onChecking]);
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
      { reason: "outside-accounts", transaction: fridayTransactions.transfer },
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

  it.each(["bank_observations", "pending_card_purchases"])(
    "rolls back the whole import if %s fails and passes the error on",
    async (table) => {
      const file = newFile();
      const { store, before } = await afterSaturday(file);
      const allowObservations = refusingRows(file, table);

      await expect(bankImporter(store, scripted(fridaySaldo).run)(request("sunday"))).rejects.toThrow(
        "the disk is full",
      );
      expect(store.read()).toEqual(before);
      allowObservations();
      store.close();
    },
  );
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
    expect(store.read().bank).toEqual({ ...before.bank, imports: [saturday, sunday] });
  });

  it("marks as missing in the database a transaction that a later read of the range no longer brings", async () => {
    const { store } = await afterSaturday();
    const withoutTransfer = holdingRows(fridayRows.filter((row) => row["id"] !== transfer().transaction));

    expect(await bankImporter(store, scripted(withoutTransfer).run)(request("monday"))).toMatchObject({
      ok: true,
      value: { id: "monday", rows: 8, result: { ...nothingDone, missing: 1 } },
    });
    const [first, ...others] = weekMovements();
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
        refusal: { step: "record", refusal: { reason: "outside-accounts", transaction: fridayTransactions.transfer } },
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
    const allowObservations = refusingRows(file, "bank_observations");

    await expect(importBank(request("saturday"))).rejects.toThrow("the disk is full");
    allowObservations();
    expect(await importBank(request("saturday"))).toEqual({ ok: true, value: saturday });
    store.close();
  });
});

// The invented Friday in the books: the two receipts, and the R$ 800,00 transfer recorded as one payment, allocated
// R$ 480,00 and R$ 320,00 to the two reimbursements of those receipts, and linked to the bank's observation of the transfer, all through one proposal the operator
// confirmed. Monday's read of the same week no longer brings the transfer.

const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));
const sand = perTest(() => owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } }));
const reimbursed = perTest(() => paid("reimbursed", 800));
const first = perTest(
  (): BankEvidence => ({ id: "first", payment: reimbursed().id, source: "saldo", transaction: transfer().transaction }),
);
const fridayChanges = perTest((): readonly Change[] => [
  { kind: "record-item", item: gravelReceipt() },
  { kind: "record-item", item: sandReceipt() },
  { kind: "record-payment", payment: reimbursed() },
  { kind: "record-obligation", obligation: gravel() },
  { kind: "record-obligation", obligation: sand() },
  { kind: "allocate", allocation: allocation(reimbursed(), gravel(), 480) },
  { kind: "allocate", allocation: allocation(reimbursed(), sand(), 320) },
  { kind: "link-bank-evidence", evidence: first() },
]);

/** The operator's decision on the proposal `proposal`, at version 1. */
const operator = (proposal: string, action: "confirm" | "reject"): Command => ({
  id: `${action}-${proposal}`,
  proposal,
  expectedVersion: 1,
  author: "operator",
  at: "2026-01-12T18:00:00-03:00",
  action,
});

/** Has the store work out new books from its records, which the test expects it can. */
function changeBooks(store: Store, change: (records: Records) => Books) {
  return store.change((records) => ({ ok: true as const, value: { ...records, ...change(records) } }));
}

/** A store, by default in memory, holding the Saturday import and the invented Friday in the books. */
async function fridayInBooks(path = ":memory:") {
  const { store } = await afterSaturday(path);
  changeBooks(store, (records) =>
    accepted(
      decide(accepted(suggest(records, { id: "friday", changes: fridayChanges() })), operator("friday", "confirm")),
    ),
  );
  return { store, before: store.read() };
}

const reissuedId = "00000000-0000-4000-8000-000000000106";
const alsoReissuedId = "00000000-0000-4000-8000-000000000107";
const rowsWithoutTransfer = fridayRows.filter((row) => row["id"] !== fridayTransactions.transfer);
/** The Friday's week as Saldo holds it on Monday: no transfer, and `rows` besides. */
const mondaySaldo = (...rows: readonly Json[]) => holdingRows([...rowsWithoutTransfer, ...rows]);
/** A row like the transfer's under another id, a day later, unless `changes` says otherwise. */
const reissuedRow = (id: string, changes: Json = {}) =>
  fridayRow(2, { id, date: "2026-01-10T09:15:00.000Z", ...changes });

const monday = (fields: Partial<IntakeRequest> = {}) =>
  request("monday", { at: "2026-01-12T12:00:00.000Z", ...fields });
const tuesday = request("tuesday", { at: "2026-01-13T12:00:00.000Z" });

const relinkId = (transaction: string) => `relink:${JSON.stringify(["first", "saldo", transaction])}`;

/** The link that replaces the transfer's evidence with `transaction`. */
const relinkEvidence = (transaction: string): BankEvidence => ({
  id: relinkId(transaction),
  payment: reimbursed().id,
  source: "saldo",
  transaction,
});

/** The proposal to replace the transfer's evidence with `transaction`, as an import first suggests it. */
const relinkTo = (transaction: string): Proposal => ({
  id: relinkId(transaction),
  state: "suggested",
  version: 1,
  changes: [{ kind: "relink-bank-evidence", evidence: relinkEvidence(transaction), replaces: first().id }],
  decisions: [],
});

const totalsOf = (records: Records) => jobTotals(records.ledger, "contractor", "kitchen");
const confirmationOf = (records: Records) => bankConfirmation(records.ledger, records.bank, reimbursed().id);

describe("accept-relink-proposed-not-applied: an import proposes replacing missing evidence, and re-links nothing", () => {
  it.each([
    ["on the same instant", fridayRow(2)["date"] as string],
    ["two days later", "2026-01-11T23:30:00.000Z"],
  ])(
    "proposes, with Monday's import, replacing the transfer by the one brought under another id %s",
    async (_when, date) => {
      const { store, before } = await fridayInBooks();

      const imported = await bankImporter(
        store,
        scripted(mondaySaldo(reissuedRow(reissuedId, { date }))).run,
      )(monday());
      const after = store.read();

      expect(imported).toEqual({ ok: true, value: after.bank.imports.at(-1) });
      expect(imported).toMatchObject({ value: { id: "monday", result: { ...nothingDone, added: 1, missing: 1 } } });
      expect(after.proposals).toEqual([...before.proposals, relinkTo(reissuedId)]);
      expect(after.ledger).toEqual(before.ledger);
      expect(totalsOf(after)).toEqual(totalsOf(before));
      expect(confirmationOf(before)).toBe("confirmed");
      expect(confirmationOf(after)).toBe("to-re-link");
    },
  );

  it("re-links once the operator confirms, with the payment, its allocations and the job's totals as they were", async () => {
    const { store, before } = await fridayInBooks();
    await bankImporter(store, scripted(mondaySaldo(reissuedRow(reissuedId))).run)(monday());

    changeBooks(store, (records) => accepted(decide(records, operator(relinkId(reissuedId), "confirm"))));
    const after = store.read();

    expect(confirmationOf(after)).toBe("re-linked");
    expect(after.ledger).toEqual({ ...before.ledger, bankEvidence: [first(), relinkEvidence(reissuedId)] });
    expect(totalsOf(after)).toEqual(totalsOf(before));
  });

  it("proposes for a payment whose evidence went missing in an earlier import, once a later one brings a candidate", async () => {
    const { store, before } = await fridayInBooks();
    const importBank = bankImporter(store, (args) => saldo.run(args));
    const saldo = { run: scripted(mondaySaldo()).run };

    await importBank(monday());
    expect(store.read().proposals).toEqual(before.proposals);
    saldo.run = scripted(mondaySaldo(reissuedRow(reissuedId))).run;
    expect(await importBank(tuesday)).toMatchObject({ ok: true, value: { id: "tuesday", result: { added: 1 } } });
    expect(store.read().proposals).toEqual([...before.proposals, relinkTo(reissuedId)]);
  });

  it("writes neither the import nor any proposal when the database fails part way, and passes the error on", async () => {
    const file = newFile();
    const { store, before } = await fridayInBooks(file);
    const allowProposals = refusingRows(file, "proposals", "NEW.id LIKE 'relink:%'");

    await expect(bankImporter(store, scripted(mondaySaldo(reissuedRow(reissuedId))).run)(monday())).rejects.toThrow(
      "the disk is full",
    );
    expect(store.read()).toEqual(before);
    allowProposals();
    store.close();
  });
});

describe("accept-relink-candidates: an import proposes no transaction that matches in amount alone", () => {
  const weeks = { from: "2026-01-01", to: "2026-01-20" };

  it.each<[string, Json, Partial<IntakeRequest>]>([
    ["is on another account", { accountId: savings }, {}],
    ["goes the other way", { transactionType: "DEBIT" }, {}],
    ["has another bank text", { importedDescription: "PIX RECEBIDO OUTRO CLIENTE INVENTADO" }, {}],
    ["is dated six days later", { date: "2026-01-15T08:00:00.000Z" }, weeks],
  ])("proposes nothing when the transaction under another id %s", async (_what, changes, fields) => {
    const { store, before } = await fridayInBooks();

    expect(
      await bankImporter(store, scripted(mondaySaldo(reissuedRow(reissuedId, changes))).run)(monday(fields)),
    ).toMatchObject({ ok: true, value: { result: { added: 1, missing: 1 } } });
    expect(store.read().proposals).toEqual(before.proposals);
  });

  it("proposes a transaction whose description its owner renamed, while the bank's own text is the same", async () => {
    const { store, before } = await fridayInBooks();
    const renamed = reissuedRow(reissuedId, { description: "Reembolso de areia e brita", hasOverride: 1 });

    await bankImporter(store, scripted(mondaySaldo(renamed)).run)(monday());
    expect(store.read().proposals).toEqual([...before.proposals, relinkTo(reissuedId)]);
  });
});

describe("accept-relink-proposed-once: an import does not propose again what was proposed", () => {
  it("adds no second proposal when the week is imported again", async () => {
    const { store } = await fridayInBooks();
    const importBank = bankImporter(store, scripted(mondaySaldo(reissuedRow(reissuedId))).run);
    await importBank(monday());
    const proposed = store.read().proposals;

    expect(await importBank(tuesday)).toMatchObject({ ok: true, value: { id: "tuesday", result: nothingDone } });
    expect(store.read().proposals).toEqual(proposed);
    expect(proposed).toHaveLength(2);
  });

  it("does not propose again a replacement the operator rejected", async () => {
    const { store } = await fridayInBooks();
    const importBank = bankImporter(store, scripted(mondaySaldo(reissuedRow(reissuedId))).run);
    await importBank(monday());
    changeBooks(store, (records) => accepted(decide(records, operator(relinkId(reissuedId), "reject"))));
    const rejected = store.read();

    await importBank(tuesday);
    expect(store.read().proposals).toEqual(rejected.proposals);
    expect(rejected.proposals.map((each) => each.state)).toEqual(["confirmed", "rejected"]);
    expect(confirmationOf(store.read())).toBe("to-re-link");
  });

  it("accept-bank-intake-repeatable: returns an import already recorded without proposing anything", async () => {
    const { store } = await fridayInBooks();
    const movements = [...fridayMovements().slice(1), { ...transfer(), transaction: reissuedId }];
    changeBooks(store, (records) => ({
      ...records,
      bank: accepted(recordImport(records.bank, reading("monday", movements))),
    }));
    const recorded = store.read();
    const saldo = scripted(mondaySaldo(reissuedRow(reissuedId)));

    expect(await bankImporter(store, saldo.run)(monday())).toEqual({ ok: true, value: recorded.bank.imports.at(-1) });
    expect(saldo.calls).toEqual([]);
    expect(store.read()).toEqual(recorded);
    expect(confirmationOf(recorded)).toBe("to-re-link");
  });
});

describe("accept-relink-operator-chooses: with two candidates the operator confirms one, and the other is refused", () => {
  it("proposes both, re-links to the one confirmed, and then refuses the other and changes nothing", async () => {
    const { store, before } = await fridayInBooks();
    const importBank = bankImporter(
      store,
      scripted(mondaySaldo(reissuedRow(reissuedId), reissuedRow(alsoReissuedId, { date: "2026-01-11T10:00:00.000Z" })))
        .run,
    );
    await importBank(monday());

    expect(store.read().proposals).toEqual([...before.proposals, relinkTo(reissuedId), relinkTo(alsoReissuedId)]);
    changeBooks(store, (records) => accepted(decide(records, operator(relinkId(alsoReissuedId), "confirm"))));
    const confirmed = store.read();

    expect(confirmationOf(confirmed)).toBe("re-linked");
    expect(
      store.change((records) => {
        const decided = decide(records, operator(relinkId(reissuedId), "confirm"));
        return decided.ok ? { ok: true, value: { ...records, ...decided.value } } : decided;
      }),
    ).toEqual({
      ok: false,
      refusal: {
        reason: "change-refused",
        index: 0,
        refusal: { reason: "stale-evidence", current: relinkId(alsoReissuedId) },
      },
    });
    expect(store.read()).toEqual(confirmed);
    await importBank(tuesday);
    expect(store.read().proposals).toEqual(confirmed.proposals);
    expect(totalsOf(confirmed)).toEqual(totalsOf(before));
  });
});

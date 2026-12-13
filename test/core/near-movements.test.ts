import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Bank, emptyBank, type ImportRequest, type Movement, recordImport } from "../../src/core/bank.ts";
import { daysBetween, jobTimeZone } from "../../src/core/days.ts";
import { movementDay, movementPayments } from "../../src/core/document-payments.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import {
  type BankEvidence,
  emptyLedger,
  type Item,
  type Ledger,
  ownSide,
  type Payment,
} from "../../src/core/ledger.ts";
import { lookedFor } from "../../src/core/looked-for.ts";
import { centavos } from "../../src/core/money.ts";
import { moneyMoved } from "../../src/core/money-moved.ts";
import { type Candidate, nearDays, nearDocuments, nearMovements } from "../../src/core/near-movements.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import { absent, receipt, unreadable } from "./reading-support.ts";
import { accepted, nothingSaid, reading } from "./support.ts";

// A receipt and a proof read from documents, and the bank's movements that may be what paid them: invented movements
// around 21 January 2026, of the receipt's R$ 2.020,00 and of other amounts. Every name, text and amount is invented.

const hash = "a".repeat(64);

/**
 * A receipt of R$ 2.020,00 of 21 January 2026, to the invented depot, from the invented contractor, unless `changes`
 * say, kept under `content`, by default the hash of all `a`.
 */
function document(changes: Partial<Draft> = {}, content = hash): ReadingRecord {
  const said = (value: string) => ({ state: "read", value, excerpt: value }) as const;
  const draft: Draft = {
    ...receipt,
    total: { state: "read", value: 2_020_00, excerpt: "TOTAL R$ 2.020,00" },
    date: said("2026-01-21"),
    receiver: { name: said("Depósito Central Ltda"), taxNumber: absent },
    payer: { name: said("Empreiteiro Inventado"), taxNumber: absent },
    ...changes,
  };
  return {
    hash: content,
    state: "read",
    reading: accepted(checkedReading(draft)),
    model: "invented-model-a",
    at: "2026-01-22T10:00:00.000Z",
  };
}

/** An invented movement of R$ 2.020,00 at noon in São Paulo of `day` of January 2026, out by PIX, unless `fields` say. */
function moved(transaction: string, day: number, fields: Partial<Movement> = {}): Movement {
  return {
    source: "saldo",
    transaction,
    account: "00000000-0000-4000-8000-0000000000a1",
    date: `2026-01-${String(day).padStart(2, "0")}T15:00:00.000Z`,
    amount: centavos(2_020_00),
    direction: "out",
    description: `Movimento ${transaction}`,
    bankDescription: `MOVIMENTO ${transaction}`,
    counterparty: undefined,
    accountKind: "bank",
    rail: "PIX",
    classification: "expense",
    ...fields,
  };
}

/** A bank that kept `movements` in one import of January 2026, unless `fields` say other days. */
function bankOf(movements: readonly Movement[], fields: Partial<ImportRequest> = {}): Bank {
  return accepted(
    recordImport(emptyBank, reading("january", movements, { from: "2026-01-01", to: "2026-01-31", ...fields })),
  );
}

/** A bank of no movement whose imports covered each of `ranges`, in order. */
function coveredBy(...ranges: readonly (readonly [string, string])[]): Bank {
  return ranges.reduce(
    (bank, [from, to], index) => accepted(recordImport(bank, reading(`import-${index}`, [], { from, to }))),
    emptyBank,
  );
}

const transactionsOf = (candidates: readonly Candidate[] | undefined) =>
  candidates?.map(({ row }) => row.movement.transaction);

const near = (bank: Bank, record: ReadingRecord = document(), ledger: Ledger = emptyLedger) =>
  nearMovements(bank, ledger, record, jobTimeZone, nothingSaid);

describe("accept-near-movements: a receipt or a proof read with a total and a date has the bank's movements near it", () => {
  it("reserves receipt matching for posted movements", () => {
    const card = moved("card", 21, { accountKind: "card", rail: undefined });
    expect(transactionsOf(near(bankOf([], { pendingCards: [card] }))?.candidates)).toEqual([]);
    expect(transactionsOf(near(bankOf([card]))?.candidates)).toEqual(["card"]);
  });

  it("looks at receipts and proofs of payment read with their total and their date", () => {
    const bank = bankOf([moved("t", 21)]);

    expect(transactionsOf(near(bank)?.candidates)).toEqual(["t"]);
    expect(
      transactionsOf(
        near(bank, document({ kind: { state: "read", value: "payment-proof", excerpt: "PIX" } }))?.candidates,
      ),
    ).toEqual(["t"]);
  });

  it("gives nothing for a quote, a document of another kind or of a kind not read, one with no total or no date read, or a file not read", () => {
    const bank = bankOf([moved("t", 21)]);
    const not: readonly ReadingRecord[] = [
      document({ kind: { state: "read", value: "quote", excerpt: "ORÇAMENTO" } }),
      document({ kind: { state: "read", value: "other", excerpt: "OUTRO" } }),
      document({ kind: absent }),
      document({ kind: unreadable }),
      document({ total: absent }),
      document({ total: unreadable }),
      document({ date: absent }),
      document({ date: unreadable }),
      {
        hash,
        state: "failed",
        problem: "answer-not-json",
        field: undefined,
        model: "invented-model-a",
        at: "2026-01-22T10:00:00.000Z",
      },
      { hash, state: "unsupported", problem: "unsupported-document", at: "2026-01-22T10:00:00.000Z" },
    ];

    for (const record of not) {
      expect(near(bank, record)).toBeUndefined();
    }
  });

  it("takes the movements of exactly the total, in or out, whose day is at most three days from the document's", () => {
    const bank = bankOf([
      moved("before-window", 17),
      moved("first-day", 18),
      moved("cent-less", 21, { amount: centavos(2_019_99) }),
      moved("cent-more", 21, { amount: centavos(2_020_01) }),
      moved("same-day-in", 21, { direction: "in", rail: "TED", classification: "income" }),
      moved("last-day", 24),
      moved("after-window", 25),
    ]);
    const found = near(bank);

    expect(nearDays).toBe(3);
    expect(found?.window).toEqual({ from: "2026-01-18", to: "2026-01-24" });
    expect(found?.total).toBe(2_020_00);
    expect(transactionsOf(found?.candidates)).toEqual(["same-day-in", "last-day", "first-day"]);
    expect(found?.candidates.map(({ daysAfter }) => daysAfter)).toEqual([0, 3, -3]);
  });

  it("counts a movement on its day in the zone given: late in the evening in São Paulo is the day before in UTC", () => {
    const late = moved("late", 25, { date: "2026-01-25T02:30:00.000Z" });
    const early = moved("early", 18, { date: "2026-01-18T02:30:00.000Z" });
    const bank = bankOf([late, early]);

    expect(transactionsOf(near(bank)?.candidates)).toEqual(["late"]);
    expect(near(bank)?.candidates.map(({ row }) => row.day)).toEqual(["2026-01-24"]);
    expect(transactionsOf(nearMovements(bank, emptyLedger, document(), "UTC", nothingSaid)?.candidates)).toEqual([
      "early",
    ]);
  });

  it("leaves nothing out for being between the owner's own accounts, and leaves out what the bank no longer brings", () => {
    const own = moved("own", 22, { classification: "internal_transfer" });
    const gone = moved("gone", 21);
    const first = bankOf([own, gone]);
    const again = accepted(recordImport(first, reading("again", [own], { from: "2026-01-01", to: "2026-01-31" })));

    expect(near(again)?.candidates).toEqual([
      {
        row: { movement: own, day: "2026-01-22", own: { why: "transfer", saidBy: "classification" } },
        daysAfter: 1,
        sameName: false,
      },
    ]);
  });

  it("gives each candidate its row as the money screen shows it, how many days after the document it is, and whether the name is the same", () => {
    const movement = moved("t", 19, { counterparty: "DEPOSITO CENTRAL" });
    const bank = bankOf([movement]);

    expect(near(bank)?.candidates).toEqual([
      { row: moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows[0], daysAfter: -2, sameName: true },
    ]);
  });

  it("calls the name the same when the counterparty's key and the receiver's or the payer's are equal, or one holds the other as whole words", () => {
    const named = (counterparty: string | undefined) => {
      const found = near(bankOf([moved("t", 21, { counterparty })]));
      return found?.candidates[0]?.sameName;
    };

    expect(named("DEPOSITO CENTRAL")).toBe(true);
    expect(named("Depósito Central Materiais Ltda")).toBe(true);
    expect(named("EMPREITEIRO INVENTADO ME")).toBe(true);
    expect(named("Empreiteiro")).toBe(false);
    expect(named("Central Depósito")).toBe(false);
    expect(named("Depósito Centralizado")).toBe(false);
    expect(named("---")).toBe(false);
    expect(named(undefined)).toBe(false);
    const short = document({
      receiver: { name: { state: "read", value: "Central", excerpt: "Central" }, taxNumber: absent },
      payer: { name: absent, taxNumber: absent },
    });
    expect(near(bankOf([moved("t", 21, { counterparty: "Depósito Central" })]), short)?.candidates[0]?.sameName).toBe(
      false,
    );
    expect(near(bankOf([moved("t", 21, { counterparty: "Central" })]), short)?.candidates[0]?.sameName).toBe(true);
    const inner = document({
      receiver: { name: { state: "read", value: "Depósito Central Materiais", excerpt: "x" }, taxNumber: absent },
    });
    expect(near(bankOf([moved("t", 21, { counterparty: "DEPOSITO CENTRAL" })]), inner)?.candidates[0]?.sameName).toBe(
      true,
    );
  });

  it("reads no name from a party whose name is not read or has no letter or digit", () => {
    const unnamed = document({
      receiver: { name: { state: "read", value: "—", excerpt: "—" }, taxNumber: absent },
      payer: { name: unreadable, taxNumber: absent },
    });
    const found = near(bankOf([moved("t", 21, { counterparty: "Depósito Central" }), moved("u", 21)]), unnamed);

    expect(found?.candidates.map(({ sameName }) => sameName)).toEqual([false, false]);
  });

  it("puts first those of the same name, then the nearest day, the same day first, then the newest", () => {
    const bank = bankOf([
      moved("far-named", 18, { counterparty: "Depósito Central" }),
      moved("same-day", 21, { date: "2026-01-21T13:00:00.000Z" }),
      moved("same-day-later", 21, { date: "2026-01-21T20:00:00.000Z" }),
      moved("day-before", 20),
      moved("day-after", 22),
      moved("near-named", 23, { counterparty: "EMPREITEIRO INVENTADO" }),
      moved("same-instant-a", 24, { date: "2026-01-24T15:00:00.000Z" }),
      moved("same-instant-b", 24, { date: "2026-01-24T15:00:00.000Z" }),
    ]);

    expect(transactionsOf(near(bank)?.candidates)).toEqual([
      "near-named",
      "far-named",
      "same-day-later",
      "same-day",
      "day-after",
      "day-before",
      "same-instant-a",
      "same-instant-b",
    ]);
  });
});

describe("accept-near-movements: what the bank kept says of the days near a document", () => {
  it("says the window is covered when every one of its days is in an import's days, and up to when the bank was imported", () => {
    expect(near(coveredBy(["2026-01-18", "2026-01-24"]))).toMatchObject({ covered: "all", importedTo: "2026-01-24" });
    expect(near(coveredBy(["2026-01-01", "2026-01-20"], ["2026-01-21", "2026-02-10"]))).toMatchObject({
      covered: "all",
      importedTo: "2026-02-10",
    });
  });

  it("says part of it is covered when a day of it is in no import's days, at its end, at its start or between", () => {
    expect(near(coveredBy(["2026-01-01", "2026-01-23"]))).toMatchObject({ covered: "part", importedTo: "2026-01-23" });
    expect(near(coveredBy(["2026-01-19", "2026-02-10"]))).toMatchObject({ covered: "part", importedTo: "2026-02-10" });
    expect(near(coveredBy(["2026-01-01", "2026-01-20"], ["2026-01-22", "2026-02-10"]))).toMatchObject({
      covered: "part",
    });
    expect(near(coveredBy(["2026-01-24", "2026-01-24"]))).toMatchObject({ covered: "part" });
    expect(near(coveredBy(["2026-01-18", "2026-01-18"]))).toMatchObject({ covered: "part" });
  });

  it("says none of it is covered when no import's days reach it, and nothing of how far when nothing was imported", () => {
    expect(near(coveredBy(["2026-01-01", "2026-01-17"]))).toMatchObject({ covered: "none", importedTo: "2026-01-17" });
    expect(near(coveredBy(["2026-01-25", "2026-02-10"]))).toMatchObject({ covered: "none", importedTo: "2026-02-10" });
    expect(near(emptyBank)).toEqual({
      total: 2_020_00,
      date: "2026-01-21",
      window: { from: "2026-01-18", to: "2026-01-24" },
      candidates: [],
      covered: "none",
      importedTo: undefined,
      unlikeReading: [],
    });
  });

  it("keeps the window within the calendar for a document dated at its ends", () => {
    const dated = (value: string) => document({ date: { state: "read", value, excerpt: value } });

    expect(near(emptyBank, dated("0000-01-02"))?.window).toEqual({ from: "0000-01-01", to: "0000-01-05" });
    expect(near(emptyBank, dated("9999-12-30"))?.window).toEqual({ from: "9999-12-27", to: "9999-12-31" });
  });
});

/** Invented movements of January 2026, of a few amounts so that some are the document's, with any facts. */
const someMovements = fc
  .array(
    fc.record({
      day: fc.integer({ min: 1, max: 31 }),
      second: fc.integer({ min: 0, max: 86_399 }),
      amount: fc.constantFrom(2_020_00, 2_020_01, 480_00),
      direction: fc.constantFrom("in" as const, "out" as const),
      classification: fc.constantFrom("expense", "internal_transfer", undefined),
      counterparty: fc.constantFrom("Depósito Central", "DEPOSITO CENTRAL MATERIAIS", "Outro Nome", undefined),
    }),
    { maxLength: 14 },
  )
  .map((list) =>
    list.map(({ day, second, amount, ...facts }, index) =>
      moved(`t${index}`, day, {
        ...facts,
        date: `2026-01-${String(day).padStart(2, "0")}T${[Math.floor(second / 3600), Math.floor(second / 60) % 60, second % 60].map((each) => String(each).padStart(2, "0")).join(":")}.000Z`,
        amount: centavos(amount),
      }),
    ),
  );

/** A receipt of a day of January 2026 and of a total some movements have, with that total and that day. */
const someDocument = fc
  .record({ day: fc.integer({ min: 1, max: 31 }), total: fc.constantFrom(2_020_00, 480_00) })
  .map(({ day, total }) => {
    const date = `2026-01-${String(day).padStart(2, "0")}`;
    const record = document({
      date: { state: "read", value: date, excerpt: date },
      total: { state: "read", value: total, excerpt: "x" },
    });
    return { record, total, date };
  });

describe("accept-near-movements: properties of the movements near a document", () => {
  it("gives only movements of exactly the total within the window, and leaves none of them out", () => {
    fc.assert(
      fc.property(someMovements, someDocument, (movements, { record, total, date }) => {
        const bank = bankOf(movements);
        const found = near(bank, record);
        const within = moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows.filter(
          (row) => row.movement.amount === total && Math.abs(daysBetween(date, row.day)) <= nearDays,
        );

        expect(
          found?.candidates.every(
            ({ row, daysAfter }) => row.movement.amount === total && daysAfter === daysBetween(date, row.day),
          ),
        ).toBe(true);
        expect(
          found?.candidates
            .map(({ row }) => row)
            .toSorted((left, right) => left.movement.transaction.localeCompare(right.movement.transaction)),
        ).toEqual(
          within.toSorted((left, right) => left.movement.transaction.localeCompare(right.movement.transaction)),
        );
      }),
    );
  });

  it("orders them by the same name first, then the nearest day, then the newest instant, and else as the bank keeps them", () => {
    fc.assert(
      fc.property(someMovements, someDocument, (movements, { record }) => {
        const candidates = near(bankOf(movements), record)?.candidates ?? [];
        const kept = movements.map(({ transaction }) => transaction);
        for (const [index, earlier] of candidates.entries()) {
          const later = candidates[index + 1];
          if (later !== undefined) {
            const order = [
              Number(later.sameName) - Number(earlier.sameName),
              Math.abs(earlier.daysAfter) - Math.abs(later.daysAfter),
              later.row.movement.date.localeCompare(earlier.row.movement.date),
              kept.indexOf(earlier.row.movement.transaction) - kept.indexOf(later.row.movement.transaction),
            ].find((each) => each !== 0);
            expect(order).toBeLessThan(0);
          }
        }
      }),
    );
  });

  it("gives none for a document that is not a receipt or a proof, or lacks its total or its date", () => {
    const notPaying = fc.oneof(
      fc
        .constantFrom("quote" as const, "other" as const)
        .map((value) => ({ kind: { state: "read", value, excerpt: value } }) as const),
      fc.constant({ kind: absent }),
      fc.constant({ total: unreadable }),
      fc.constant({ date: absent }),
    );
    fc.assert(
      fc.property(someMovements, notPaying, (movements, changes) => {
        expect(near(bankOf(movements), document(changes))).toBeUndefined();
      }),
    );
  });
});

/** An item registered from the document `content`, the receipt's by default, of `amount` centavos and on `day`. */
const registered = (amount: number, day: string | undefined, content = hash, id = `item:${content}`): Item => ({
  id,
  job: "cozinha",
  amount: centavos(amount),
  description: "Brita 2 m³",
  day,
  supplierName: undefined,
  supplierTaxNumber: undefined,
  evidence: [content],
});

/** A ledger of `items`, in order, and nothing else. */
const holdingItems = (...items: readonly Item[]): Ledger => ({ ...emptyLedger, items });

/** What `record`, the receipt by default, is looked for by at the bank, on `ledger`; nothing for a file not read. */
const sought = (ledger: Ledger, record: ReadingRecord = document()) =>
  record.state === "read" ? lookedFor(ledger, record.hash, record.reading) : undefined;

const otherContent = "b".repeat(64);

describe("accept-near-by-registered: a document is looked for at the bank by what was registered from it", () => {
  it("looks for a document by the total and the date read while the ledger holds no item that has it in its evidence", () => {
    const other = holdingItems(registered(490_00, "2026-01-23", otherContent));

    for (const ledger of [emptyLedger, other]) {
      expect(sought(ledger)).toEqual({ amount: 2_020_00, day: "2026-01-21" });
      expect(sought(ledger, document({ date: absent }))).toEqual({ amount: 2_020_00, day: undefined });
      expect(sought(ledger, document({ total: unreadable }))).toEqual({ amount: undefined, day: "2026-01-21" });
    }
  });

  it("looks for it by the amount and the day of the first item, in the ledger's order, that has it in its evidence", () => {
    const first = { ...registered(490_00, "2026-01-23"), evidence: [otherContent, hash] };
    const ledger = holdingItems(
      registered(1_00, "2026-01-02", otherContent),
      first,
      registered(500_00, "2026-01-24", hash, "second"),
    );

    expect(sought(ledger)).toEqual({ amount: 490_00, day: "2026-01-23" });
    expect(sought(holdingItems(registered(490_00, undefined)))).toEqual({ amount: 490_00, day: undefined });
  });

  it("finds the movements of the item's amount within three days of the item's day, saying what differs from what was read", () => {
    const bank = bankOf([
      moved("read", 21),
      moved("registered", 26, { amount: centavos(2_030_00) }),
      moved("registered-far", 21, { amount: centavos(2_030_00) }),
    ]);
    const found = near(bank, document(), holdingItems(registered(2_030_00, "2026-01-25")));

    expect(transactionsOf(found?.candidates)).toEqual(["registered"]);
    expect(found).toMatchObject({
      total: 2_030_00,
      date: "2026-01-25",
      window: { from: "2026-01-22", to: "2026-01-28" },
      unlikeReading: [
        { field: "amount", read: 2_020_00 },
        { field: "day", read: "2026-01-21" },
      ],
    });
    expect(found?.candidates[0]?.daysAfter).toBe(1);
  });

  it("says only the amount, only the day, or nothing differs, as each does", () => {
    const unlike = (amount: number, day: string) =>
      near(emptyBank, document(), holdingItems(registered(amount, day)))?.unlikeReading;

    expect(unlike(2_030_00, "2026-01-21")).toEqual([{ field: "amount", read: 2_020_00 }]);
    expect(unlike(2_020_00, "2026-01-22")).toEqual([{ field: "day", read: "2026-01-21" }]);
    expect(unlike(2_020_00, "2026-01-21")).toEqual([]);
  });

  it("gives no window, so nothing, for an item whose day was emptied, though a date was read", () => {
    const bank = bankOf([moved("read", 21)]);

    expect(near(bank, document(), holdingItems(registered(2_020_00, undefined)))).toBeUndefined();
  });

  it("looks by the item for a receipt read with no date or no total, saying that none was read", () => {
    const bank = bankOf([moved("read", 21)]);
    const ledger = holdingItems(registered(2_020_00, "2026-01-21"));
    const undated = near(bank, document({ date: absent }), ledger);
    const unsummed = near(bank, document({ total: unreadable }), ledger);

    expect(transactionsOf(undated?.candidates)).toEqual(["read"]);
    expect(undated?.unlikeReading).toEqual([{ field: "day", read: undefined }]);
    expect(transactionsOf(unsummed?.candidates)).toEqual(["read"]);
    expect(unsummed?.unlikeReading).toEqual([{ field: "amount", read: undefined }]);
  });

  it("keeps the kind and the names read: a quote or a file not read has none, a proof has them, the name compared is the one read", () => {
    const bank = bankOf([moved("named", 22, { amount: centavos(2_030_00), counterparty: "DEPOSITO CENTRAL" })]);
    const ledger = holdingItems(registered(2_030_00, "2026-01-22"));
    const failed: ReadingRecord = {
      hash,
      state: "failed",
      problem: "answer-not-json",
      field: undefined,
      model: "invented-model-a",
      at: "2026-01-22T10:00:00.000Z",
    };

    expect(near(bank, document({ kind: { state: "read", value: "quote", excerpt: "x" } }), ledger)).toBeUndefined();
    expect(near(bank, failed, ledger)).toBeUndefined();
    expect(
      near(bank, document({ kind: { state: "read", value: "payment-proof", excerpt: "PIX" } }), ledger)?.candidates,
    ).toMatchObject([{ sameName: true }]);
  });
});

/** An item of the receipt, of an amount some movements have and of a day of January 2026 or none. */
const someItem = fc
  .record({
    amount: fc.constantFrom(2_020_00, 2_020_01, 480_00),
    day: fc.option(fc.integer({ min: 1, max: 31 }), { nil: undefined }),
  })
  .map(({ amount, day }) =>
    registered(amount, day === undefined ? undefined : `2026-01-${String(day).padStart(2, "0")}`),
  );

describe("accept-near-by-registered: properties of looking for a document by what was registered from it", () => {
  it("finds, for any reading and any item registered from it, what a reading that had the item's amount and day finds", () => {
    fc.assert(
      fc.property(someMovements, someDocument, someItem, (movements, { record, total, date }, item) => {
        const bank = bankOf(movements);
        const ledger = holdingItems(registered(2_020_00, date, otherContent), item);
        const found = near(bank, record, ledger);
        const asIf = near(
          bank,
          document({
            total: { state: "read", value: item.amount, excerpt: "x" },
            date: item.day === undefined ? absent : { state: "read", value: item.day, excerpt: item.day },
          }),
        );
        const unlike = [
          ...(item.amount === total ? [] : [{ field: "amount", read: total }]),
          ...(item.day === date ? [] : [{ field: "day", read: date }]),
        ];

        expect(found === undefined ? undefined : { ...found, unlikeReading: [] }).toEqual(asIf);
        expect(found?.unlikeReading).toEqual(item.day === undefined ? undefined : unlike);
      }),
    );
  });

  it("finds what it found before for a document no item of the ledger has in its evidence", () => {
    fc.assert(
      fc.property(someMovements, someDocument, someItem, (movements, { record }, item) => {
        const bank = bankOf(movements);
        const ledger = holdingItems({ ...item, evidence: [otherContent] });

        expect(near(bank, record, ledger)).toEqual(near(bank, record));
      }),
    );
  });
});

/** A document of `changes` kept under a hash of its own, `n`. */
const documentNumber = (n: number, changes: Partial<Draft> = {}) => document(changes, n.toString(16).padStart(64, "0"));

const dated = (day: string) => ({ date: { state: "read", value: day, excerpt: day } }) as const;

const documentsNear = (bank: Bank, readings: readonly ReadingRecord[], ledger: Ledger = emptyLedger) =>
  nearDocuments(bank, ledger, readings, jobTimeZone, nothingSaid);

describe("accept-near-documents: a movement has the documents it is near", () => {
  it("gives a movement every document read that has it among its movements, in the order the readings are kept, each with its date", () => {
    const bank = bankOf([
      moved("both", 21),
      moved("first-only", 18),
      moved("other-amount", 21, { amount: centavos(1_00) }),
    ]);
    const proof = documentNumber(1, {
      kind: { state: "read", value: "payment-proof", excerpt: "PIX" },
      ...dated("2026-01-23"),
    });
    const quote = documentNumber(2, { kind: { state: "read", value: "quote", excerpt: "ORÇAMENTO" } });
    const first = documentNumber(3);
    const failed: ReadingRecord = {
      hash: "f".repeat(64),
      state: "failed",
      problem: "answer-not-json",
      field: undefined,
      model: "invented-model-a",
      at: "2026-01-22T10:00:00.000Z",
    };
    const documents = documentsNear(bank, [proof, quote, failed, first]);

    expect(documents({ source: "saldo", transaction: "both" })).toEqual([
      { record: proof, date: "2026-01-23" },
      { record: first, date: "2026-01-21" },
    ]);
    expect(documents({ source: "saldo", transaction: "first-only" })).toEqual([{ record: first, date: "2026-01-21" }]);
    expect(documentsNear(bank, [first, proof])({ source: "saldo", transaction: "both" })).toEqual([
      { record: first, date: "2026-01-21" },
      { record: proof, date: "2026-01-23" },
    ]);
  });

  it("gives none to a movement no document is near, to one the bank does not keep, and to one of another source", () => {
    const bank = bankOf([moved("near", 21), moved("far", 28), moved("other-amount", 21, { amount: centavos(1_00) })]);
    const documents = documentsNear(bank, [document()]);
    const elsewhere = "elsewhere" as string as Movement["source"];

    expect(documents({ source: "saldo", transaction: "near" })).toHaveLength(1);
    expect(documents({ source: "saldo", transaction: "far" })).toEqual([]);
    expect(documents({ source: "saldo", transaction: "other-amount" })).toEqual([]);
    expect(documents({ source: "saldo", transaction: "not-kept" })).toEqual([]);
    expect(documents({ source: elsewhere, transaction: "near" })).toEqual([]);
    expect(documentsNear(bank, [])({ source: "saldo", transaction: "near" })).toEqual([]);
  });

  it("finds a movement in the zone given, as the document's movements do", () => {
    const bank = bankOf([moved("late", 25, { date: "2026-01-25T02:30:00.000Z" })]);

    expect(documentsNear(bank, [document()])({ source: "saldo", transaction: "late" })).toHaveLength(1);
    expect(
      nearDocuments(bank, emptyLedger, [document()], "UTC", nothingSaid)({ source: "saldo", transaction: "late" }),
    ).toEqual([]);
  });
});

/** Documents kept under hashes of their own: receipts, proofs and quotes of a day of January 2026 and some total. */
const someDocuments = fc
  .array(
    fc.record({
      day: fc.integer({ min: 1, max: 31 }),
      total: fc.constantFrom(2_020_00, 480_00),
      kind: fc.constantFrom("receipt" as const, "payment-proof" as const, "quote" as const),
    }),
    { maxLength: 6 },
  )
  .map((list) =>
    list.map(({ day, total, kind }, index) =>
      documentNumber(index, {
        kind: { state: "read", value: kind, excerpt: kind },
        total: { state: "read", value: total, excerpt: "x" },
        ...dated(`2026-01-${String(day).padStart(2, "0")}`),
      }),
    ),
  );

describe("accept-near-documents: properties of the documents near a movement", () => {
  it("puts a document among a movement's documents if and only if the movement is among the document's, in the order the readings are kept", () => {
    fc.assert(
      fc.property(someMovements, someDocuments, (movements, readings) => {
        const bank = bankOf(movements);
        const documents = documentsNear(bank, readings);
        for (const { movement } of moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows) {
          const holding = readings.filter((record) =>
            near(bank, record)?.candidates.some(({ row }) => row.movement.transaction === movement.transaction),
          );

          expect(documents(movement).map(({ record }) => record)).toEqual(holding);
        }
      }),
    );
  });

  it("gives each document with the date its movements are near, and no movement the bank does not bring", () => {
    fc.assert(
      fc.property(someMovements, someDocuments, (movements, readings) => {
        const bank = bankOf(movements);
        const documents = documentsNear(bank, readings);
        for (const record of readings) {
          for (const { row } of near(bank, record)?.candidates ?? []) {
            expect(documents(row.movement)).toContainEqual({ record, date: near(bank, record)?.date });
          }
        }
        expect(documents({ source: "saldo", transaction: "not-kept" })).toEqual([]);
      }),
    );
  });
});

describe("accept-near-by-registered: a movement has the documents it is near by what was registered from them", () => {
  it("puts a document near the movements of its item's amount and day, with the item's day, and no longer near those of what was read", () => {
    const bank = bankOf([moved("read", 21), moved("registered", 23, { amount: centavos(2_030_00) })]);
    const record = document();
    const documents = documentsNear(bank, [record], holdingItems(registered(2_030_00, "2026-01-23")));

    expect(documents(saldo("registered"))).toEqual([{ record, date: "2026-01-23" }]);
    expect(documents(saldo("read"))).toEqual([]);
    expect(documentsNear(bank, [record])(saldo("read"))).toEqual([{ record, date: "2026-01-21" }]);
  });

  it("puts a document among a movement's documents if and only if the movement is among the document's, whatever items are registered", () => {
    const someItems = fc.array(
      fc.record({ document: fc.integer({ min: 0, max: 5 }), item: someItem }).map(({ document: n, item }) => ({
        ...item,
        evidence: [documentNumber(n).hash],
      })),
      { maxLength: 4 },
    );
    fc.assert(
      fc.property(someMovements, someDocuments, someItems, (movements, readings, items) => {
        const bank = bankOf(movements);
        const ledger = holdingItems(...items.map((item, index) => ({ ...item, id: `item-${index}` })));
        const documents = documentsNear(bank, readings, ledger);
        for (const { movement } of moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows) {
          const holding = readings.flatMap((record) => {
            const found = near(bank, record, ledger);
            return found?.candidates.some(({ row }) => row.movement.transaction === movement.transaction)
              ? [{ record, date: found.date }]
              : [];
          });

          expect(documents(movement)).toEqual(holding);
        }
      }),
    );
  });
});

/** A payment of R$ 2.020,00 from the business's own side under `id`, naming `documents`, unless `fields` say. */
const payment = (id: string, documents: readonly string[] = [], fields: Partial<Payment> = {}): Payment => ({
  id,
  payer: ownSide,
  receiver: "person:deposito",
  amount: centavos(2_020_00),
  job: undefined,
  origin: "bank",
  documents,
  ...fields,
});

/** A link of the payment `paying` to the movement `transaction` of Saldo, under `id`. */
const link = (id: string, paying: string, transaction: string): BankEvidence => ({
  id,
  payment: paying,
  source: "saldo",
  transaction,
});

/** A ledger of `payments` and their `links`, in order, and nothing else. */
const ledgerWith = (payments: readonly Payment[], links: readonly BankEvidence[] = []): Ledger => ({
  ...emptyLedger,
  payments,
  bankEvidence: links,
});

const saldo = (transaction: string) => ({ source: "saldo", transaction }) as const;

describe("accept-movement-pays: what a movement pays, as one lookup for all the rows of a page", () => {
  it("gives the payment whose current evidence the movement is, with its documents in its order, each with its reading when kept and its date when read", () => {
    const first = documentNumber(1);
    const failed: ReadingRecord = {
      hash: "f".repeat(64),
      state: "unsupported",
      problem: "unsupported-document",
      at: "x",
    };
    const undated = documentNumber(3, { date: absent });
    const notKept = "e".repeat(64);
    const paying = payment("paid", [undated.hash, first.hash, notKept, failed.hash]);
    const ledger = ledgerWith([payment("other", [first.hash]), paying], [link("l", "paid", "t")]);

    expect(movementPayments(ledger, [first, failed, undated])(saldo("t"))).toEqual({
      payment: paying,
      documents: [
        { hash: undated.hash, record: undated, date: undefined },
        { hash: first.hash, record: first, date: "2026-01-21" },
        { hash: notKept, record: undefined, date: undefined },
        { hash: failed.hash, record: failed, date: undefined },
      ],
    });
  });

  it("accept-near-by-registered: gives a paid document the day it is looked for by: its registered item's, or none when that item has none", () => {
    const first = documentNumber(1);
    const undated = documentNumber(3, { date: absent });
    const ledger = {
      ...ledgerWith([payment("paid", [first.hash, undated.hash, hash])], [link("l", "paid", "t")]),
      items: [
        registered(2_020_00, "2026-01-23", first.hash),
        registered(2_020_00, "2026-01-24", undated.hash),
        registered(2_020_00, undefined, hash),
      ],
    };

    expect(movementPayments(ledger, [first, undated, document()])(saldo("t"))?.documents).toEqual([
      { hash: first.hash, record: first, date: "2026-01-23" },
      { hash: undated.hash, record: undated, date: "2026-01-24" },
      { hash, record: document(), date: undefined },
    ]);
  });

  it("gives a payment that names no document with none", () => {
    const ledger = ledgerWith([payment("paid")], [link("l", "paid", "t")]);

    expect(movementPayments(ledger, [document()])(saldo("t"))).toEqual({ payment: payment("paid"), documents: [] });
  });

  it("gives nothing for a movement that is no payment's evidence, one whose link was replaced, or of another source", () => {
    const ledger = ledgerWith(
      [payment("paid", [hash]), payment("unlinked", [hash])],
      [link("earlier", "paid", "replaced"), link("now", "paid", "current")],
    );
    const pays = movementPayments(ledger, [document()]);
    const elsewhere = "elsewhere" as string as Movement["source"];

    expect(pays(saldo("current"))?.payment.id).toBe("paid");
    expect(pays(saldo("replaced"))).toBeUndefined();
    expect(pays(saldo("other"))).toBeUndefined();
    expect(pays({ source: elsewhere, transaction: "current" })).toBeUndefined();
    expect(movementPayments(emptyLedger, [document()])(saldo("current"))).toBeUndefined();
  });

  it("tells the day of a payment's movement in the zone given, as the bank keeps it, gone from the bank or not", () => {
    const late = moved("late", 25, { date: "2026-01-25T02:30:00.000Z" });
    const first = bankOf([late, moved("gone", 21)]);
    const bank = accepted(recordImport(first, reading("again", [late], { from: "2026-01-01", to: "2026-01-31" })));

    expect(movementDay(bank, saldo("late"), jobTimeZone)).toBe("2026-01-24");
    expect(movementDay(bank, saldo("late"), "UTC")).toBe("2026-01-25");
    expect(movementDay(bank, saldo("gone"), jobTimeZone)).toBe("2026-01-21");
    expect(movementDay(bank, saldo("not-kept"), jobTimeZone)).toBeUndefined();
    expect(movementDay(bank, undefined, jobTimeZone)).toBeUndefined();
  });
});

describe("accept-movement-pays: the likeness gives way to the fact", () => {
  it("leaves a movement that is a payment's current evidence near no document, and the others as they were", () => {
    const bank = bankOf([moved("paying", 21), moved("free", 22)]);
    const other = documentNumber(2);
    const ledger = ledgerWith([payment("paid", [hash])], [link("l", "paid", "paying")]);
    const documents = documentsNear(bank, [other], ledger);

    expect(documents(saldo("paying"))).toEqual([]);
    expect(documents(saldo("free"))).toEqual([{ record: other, date: "2026-01-21" }]);
  });

  it("leaves a document a payment names near no movement, whether or not the payment has a movement", () => {
    const bank = bankOf([moved("a", 21), moved("b", 22)]);
    const named = documentNumber(1);
    const free = documentNumber(2);
    const ledger = ledgerWith([payment("statement", [named.hash], { origin: "statement" })]);
    const documents = documentsNear(bank, [named, free], ledger);

    expect(documents(saldo("a"))).toEqual([{ record: free, date: "2026-01-21" }]);
    expect(documents(saldo("b"))).toEqual([{ record: free, date: "2026-01-21" }]);
  });

  it("makes a movement whose link was replaced near its documents again", () => {
    const bank = bankOf([moved("replaced", 21), moved("current", 22)]);
    const free = documentNumber(2);
    const ledger = ledgerWith(
      [payment("paid", [hash])],
      [link("earlier", "paid", "replaced"), link("now", "paid", "current")],
    );
    const documents = documentsNear(bank, [free], ledger);

    expect(documents(saldo("replaced"))).toEqual([{ record: free, date: "2026-01-21" }]);
    expect(documents(saldo("current"))).toEqual([]);
  });

  it("still offers, among a document's own movements, one that pays another document", () => {
    const bank = bankOf([moved("paying", 21)]);
    const ledger = ledgerWith([payment("paid", [documentNumber(1).hash])], [link("l", "paid", "paying")]);

    expect(transactionsOf(near(bank, documentNumber(2))?.candidates)).toEqual(["paying"]);
    expect(documentsNear(bank, [documentNumber(2)], ledger)(saldo("paying"))).toEqual([]);
  });
});

/**
 * Payments of the documents numbered 0 to 5, some of them linked to one of the movements `t0` to `t13`, each movement
 * the current evidence of one payment at most, some of the links having replaced an earlier one.
 */
const someLedger = fc
  .array(
    fc.record({
      documents: fc.uniqueArray(fc.integer({ min: 0, max: 5 }), { maxLength: 2 }),
      movement: fc.option(fc.integer({ min: 0, max: 13 }), { nil: undefined }),
      earlier: fc.option(fc.integer({ min: 0, max: 13 }), { nil: undefined }),
    }),
    { maxLength: 4 },
  )
  .map((links) => {
    const taken = new Set<number>();
    const payments = links.map(({ documents }, index) =>
      payment(
        `p${index}`,
        documents.map((each) => documentNumber(each).hash),
      ),
    );
    const evidence = links.flatMap(({ movement, earlier }, index) => {
      if (movement === undefined || taken.has(movement)) {
        return [];
      }
      taken.add(movement);
      const current = link(`now${index}`, `p${index}`, `t${movement}`);
      return earlier === undefined ? [current] : [link(`before${index}`, `p${index}`, `t${earlier}`), current];
    });
    return ledgerWith(payments, evidence);
  });

/** Whether `ledger` holds a payment whose last link is to the movement `transaction` and that names the document `named`. */
const holds = (ledger: Ledger, transaction: string, named: string) =>
  ledger.payments.some(
    ({ id, documents }) =>
      ledger.bankEvidence.filter((each) => each.payment === id).at(-1)?.transaction === transaction &&
      documents.includes(named),
  );

describe("accept-movement-pays: properties of what a movement pays", () => {
  it("shows a movement as paying a document if and only if a payment has the movement as its current evidence and names the document", () => {
    fc.assert(
      fc.property(someMovements, someDocuments, someLedger, (movements, readings, ledger) => {
        const pays = movementPayments(ledger, readings);
        const hashes = Array.from({ length: 6 }, (_, index) => documentNumber(index).hash);
        for (const transaction of [...movements.map((each) => each.transaction), "not-kept"]) {
          for (const named of hashes) {
            const shown = pays(saldo(transaction))?.documents.some((each) => each.hash === named) ?? false;

            expect(shown).toBe(holds(ledger, transaction, named));
          }
        }
      }),
    );
  });

  it("never shows a movement and a document so linked as a likeness, from either side", () => {
    fc.assert(
      fc.property(someMovements, someDocuments, someLedger, (movements, readings, ledger) => {
        const bank = bankOf(movements);
        const documents = documentsNear(bank, readings, ledger);
        const linked = moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows.flatMap(({ movement }) =>
          readings
            .filter((record) => holds(ledger, movement.transaction, record.hash))
            .map((record) => ({ movement, record })),
        );
        for (const { movement, record } of linked) {
          expect(documents(movement)).toEqual([]);
          for (const { movement: any } of moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows) {
            expect(documents(any).map((each) => each.record)).not.toContain(record);
          }
        }
      }),
    );
  });

  it("leaves a movement no payment's current evidence near exactly the documents near it that no payment names", () => {
    fc.assert(
      fc.property(someMovements, someDocuments, someLedger, (movements, readings, ledger) => {
        const bank = bankOf(movements);
        const documents = documentsNear(bank, readings, ledger);
        const pays = movementPayments(ledger, readings);
        const named = new Set(ledger.payments.flatMap((each) => each.documents));
        for (const { movement } of moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows) {
          const expected =
            pays(movement) === undefined
              ? readings.filter(
                  (record) =>
                    !named.has(record.hash) &&
                    near(bank, record)?.candidates.some(({ row }) => row.movement.transaction === movement.transaction),
                )
              : [];

          expect(documents(movement).map(({ record }) => record)).toEqual(expected);
        }
      }),
    );
  });
});

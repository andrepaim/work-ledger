import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Bank, emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import { jobReceipts } from "../../src/core/job-receipts.ts";
import {
  type BankEvidence,
  emptyLedger,
  type Item,
  type Ledger,
  ownSide,
  type Payment,
} from "../../src/core/ledger.ts";
import { centavos, sum } from "../../src/core/money.ts";
import { jobItems } from "../../src/core/totals.ts";
import { accepted, bought, paid, reading, reais } from "./support.ts";

// A kitchen's receipts and who paid them: invented items, the documents of their evidence by invented hashes, and
// payments the owner said, from the documents' pages, invented movements paid. Every name, hash and amount is invented.

/** The invented hash of the document numbered `n`. */
const doc = (n: number) => n.toString(16).padStart(64, "0");

/** An invented movement out of R$ 1,00 at `date`, under `transaction`. */
const movement = (transaction: string, date: string): Movement => ({
  source: "saldo",
  transaction,
  account: "00000000-0000-4000-8000-0000000000a1",
  date,
  amount: centavos(1_00),
  direction: "out",
  description: "Pagamento",
  bankDescription: "PAGAMENTO",
  counterparty: undefined,
  accountKind: "bank",
  rail: "PIX",
  classification: "expense",
});

/** A bank that kept `movements` in one import of January 2026. */
const bankOf = (movements: readonly Movement[]): Bank =>
  accepted(recordImport(emptyBank, reading("january", movements, { from: "2026-01-01", to: "2026-01-31" })));

const link = (id: string, payment: string, transaction: string): BankEvidence => ({
  id,
  payment,
  source: "saldo",
  transaction,
});

const ledgerWith = (items: readonly Item[], payments: readonly Payment[], links: readonly BankEvidence[]): Ledger => ({
  ...emptyLedger,
  items,
  payments,
  bankEvidence: links,
});

/** The business paying the depot for `documents`. */
const byOwnSide = (id: string, documents: readonly string[], fields: Partial<Payment> = {}) =>
  paid(id, 1, { payer: ownSide, receiver: "person:deposito", job: "kitchen", documents, ...fields });

describe("accept-job-paid-receipts: a job's receipts with the payment of each, and what the business paid", () => {
  it("gives each item, in the order of the job's items, the payment naming a document of its evidence, the document and the day of its movement", () => {
    const gravel = bought("gravel", 480, { day: "2026-01-14", evidence: [doc(1)] });
    const sand = bought("sand", 320, { day: "2026-01-08", evidence: [doc(2), doc(3)] });
    const paint = bought("paint", 2410, { evidence: [doc(4)] });
    const tiles = bought("tiles", 100, { job: "bathroom", evidence: [doc(5)] });
    const gravelPaid = byOwnSide("gravel-paid", [doc(1)]);
    const sandPaid = byOwnSide("sand-paid", [doc(9), doc(3)]);
    const ledger = ledgerWith(
      [paint, gravel, tiles, sand],
      [byOwnSide("tiles-paid", [doc(5)]), sandPaid, gravelPaid],
      [link("l1", "gravel-paid", "late"), link("l2", "sand-paid", "noon")],
    );
    const bank = bankOf([movement("late", "2026-01-16T02:30:00.000Z"), movement("noon", "2026-01-09T15:00:00.000Z")]);
    const found = jobReceipts(ledger, bank, "kitchen", jobTimeZone);

    expect(found.receipts).toEqual([
      { item: gravel, paid: { payment: gravelPaid, document: doc(1), day: "2026-01-15" } },
      { item: sand, paid: { payment: sandPaid, document: doc(3), day: "2026-01-09" } },
      { item: paint, paid: undefined },
    ]);
    expect(found.receipts.map(({ item }) => item)).toEqual(jobItems(ledger, "kitchen").items);
    expect(found.total).toBe(reais(3210));
    expect(found.paidByOwnSide).toEqual({ total: reais(800), count: 2 });
    expect(jobReceipts(ledger, bank, "kitchen", "UTC").receipts[0]?.paid?.day).toBe("2026-01-16");
  });

  it("takes, of the documents of an item's evidence, the first a payment names, and of that document the first payment kept", () => {
    const sand = bought("sand", 320, { evidence: [doc(2), doc(3)] });
    const first = byOwnSide("first", [doc(3)]);
    const second = byOwnSide("second", [doc(2)]);
    const third = byOwnSide("third", [doc(2)]);
    const found = jobReceipts(ledgerWith([sand], [first, second, third], []), emptyBank, "kitchen", jobTimeZone);

    expect(found.receipts).toEqual([{ item: sand, paid: { payment: second, document: doc(2), day: undefined } }]);
  });

  it("gives a payment with no movement, or one the bank does not keep, no day", () => {
    const gravel = bought("gravel", 480, { evidence: [doc(1)] });
    const sand = bought("sand", 320, { evidence: [doc(2)] });
    const ledger = ledgerWith(
      [gravel, sand],
      [byOwnSide("a", [doc(1)], { origin: "statement" }), byOwnSide("b", [doc(2)])],
      [link("l", "b", "not-kept")],
    );

    expect(jobReceipts(ledger, emptyBank, "kitchen", jobTimeZone).receipts.map(({ paid: each }) => each?.day)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("counts as paid by the business only the items whose payment is from its own side", () => {
    const gravel = bought("gravel", 480, { evidence: [doc(1)] });
    const sand = bought("sand", 320, { evidence: [doc(2)] });
    const ledger = ledgerWith(
      [gravel, sand],
      [
        byOwnSide("own", [doc(1)]),
        paid("client", 1, { payer: "person:cliente", receiver: ownSide, documents: [doc(2)] }),
      ],
      [],
    );
    const found = jobReceipts(ledger, emptyBank, "kitchen", jobTimeZone);

    expect(found.receipts.map(({ paid: each }) => each?.payment.id)).toEqual(["own", "client"]);
    expect(found.paidByOwnSide).toEqual({ total: reais(480), count: 1 });
  });

  it("gives a job with no item, or none paid, nothing paid", () => {
    const ledger = ledgerWith([bought("gravel", 480, { evidence: [doc(1)] })], [], []);

    expect(jobReceipts(ledger, emptyBank, "kitchen", jobTimeZone).paidByOwnSide).toEqual({ total: reais(0), count: 0 });
    expect(jobReceipts(ledger, emptyBank, "garden", jobTimeZone)).toEqual({
      receipts: [],
      total: reais(0),
      paidByOwnSide: { total: reais(0), count: 0 },
    });
  });
});

/**
 * Items of the kitchen and of the bathroom, each of documents among the first six, and payments of any amount naming
 * some of those documents and of two more, by the business or by its client.
 */
const someJob = fc
  .record({
    items: fc.array(
      fc.record({
        job: fc.constantFrom("kitchen", "bathroom"),
        amount: fc.integer({ min: 1, max: 500_00 }),
        evidence: fc.uniqueArray(fc.integer({ min: 0, max: 5 }), { maxLength: 2 }),
      }),
      { maxLength: 8 },
    ),
    payments: fc.array(
      fc.record({
        own: fc.boolean(),
        documents: fc.uniqueArray(fc.integer({ min: 0, max: 7 }), { maxLength: 2 }),
      }),
      { maxLength: 6 },
    ),
  })
  .map(({ items, payments }) => {
    const kept = items.map(({ job, amount, evidence }, index) =>
      bought(`i${index}`, amount / 100, { job, evidence: evidence.map(doc) }),
    );
    return ledgerWith(
      kept,
      payments.map(({ own, documents }, index) =>
        paid(`p${index}`, 1, {
          payer: own ? ownSide : "person:cliente",
          receiver: own ? "person:deposito" : ownSide,
          documents: documents.map(doc),
        }),
      ),
      [],
    );
  });

describe("accept-job-paid-receipts: properties of a job's paid receipts", () => {
  it("never counts as paid by the business more than the job's receipts, nor more items than it has, whatever the payments' amounts", () => {
    fc.assert(
      fc.property(someJob, fc.constantFrom("kitchen", "bathroom"), (ledger, job) => {
        const found = jobReceipts(ledger, emptyBank, job, jobTimeZone);

        expect(found.paidByOwnSide.total).toBeLessThanOrEqual(found.total);
        expect(found.paidByOwnSide.count).toBeLessThanOrEqual(found.receipts.length);
      }),
    );
  });

  it("gives an item a payment exactly when a payment names a document of its evidence, and adds up the business's", () => {
    fc.assert(
      fc.property(someJob, fc.constantFrom("kitchen", "bathroom"), (ledger, job) => {
        const found = jobReceipts(ledger, emptyBank, job, jobTimeZone);
        for (const { item, paid: each } of found.receipts) {
          const naming = ledger.payments.filter(({ documents }) => documents.some((d) => item.evidence.includes(d)));

          expect(each !== undefined).toBe(naming.length > 0);
          expect(
            each === undefined ||
              (each.payment.documents.includes(each.document) && item.evidence.includes(each.document)),
          ).toBe(true);
        }
        const own = found.receipts.filter(({ paid: each }) => each?.payment.payer === ownSide);
        expect(found.paidByOwnSide).toEqual({ total: sum(own.map(({ item }) => item.amount)), count: own.length });
      }),
    );
  });
});

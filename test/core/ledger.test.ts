import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  allocate,
  assignJob,
  available,
  emptyLedger,
  type Item,
  netAmount,
  type Obligation,
  openBalance,
  ownSide,
  type Payment,
  recordItem,
  recordObligation,
  recordOfParty,
  recordPayment,
  recordRefund,
  reimbursement,
  removeAllocation,
  removeObligation,
  removePayment,
  sameObligation,
  unassignJob,
  withdraw,
} from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { paymentJob } from "../../src/core/totals.ts";
import { perTest } from "../per-test.ts";
import { hashOf } from "./conversation-support.ts";
import { accepted, allocation, bought, gravelReceipt, ledgerOf, owed, paid, reais, sandReceipt } from "./support.ts";

describe("accept-allocation-within-payment: a payment is never allocated beyond what it has available", () => {
  const transfer = perTest(() => paid("transfer", 800));
  const gravel = perTest(() => owed("gravel", 480));
  const sand = perTest(() => owed("sand", 320));
  const stage = perTest(() => owed("stage", 5000));

  it("refuses an allocation larger than the payment, and says how much was available", () => {
    const ledger = ledgerOf([transfer()], [stage()]);

    expect(allocate(ledger, allocation(transfer(), stage(), 800.01))).toEqual({
      ok: false,
      refusal: { reason: "exceeds-available", available: reais(800) },
    });
  });

  it("admits an allocation of exactly what is available, leaving nothing", () => {
    const ledger = accepted(allocate(ledgerOf([transfer()], [stage()]), allocation(transfer(), stage(), 800)));

    expect(available(ledger, transfer())).toBe(0);
  });

  it("counts what the payment already had allocated", () => {
    const afterGravel = accepted(
      allocate(ledgerOf([transfer()], [gravel(), sand()]), allocation(transfer(), gravel(), 480)),
    );

    expect(available(afterGravel, transfer())).toBe(reais(320));
    expect(allocate(afterGravel, allocation(transfer(), sand(), 320.01))).toEqual({
      ok: false,
      refusal: { reason: "exceeds-available", available: reais(320) },
    });
    expect(allocate(afterGravel, allocation(transfer(), sand(), 320)).ok).toBe(true);
  });

  it("keeps each payment's allocations apart from another's", () => {
    const other = paid("other", 100);
    const ledger = accepted(allocate(ledgerOf([transfer(), other], [stage()]), allocation(transfer(), stage(), 800)));

    expect(available(ledger, other)).toBe(reais(100));
  });

  it.each([0, -1])("refuses an allocation of %s centavos", (amount) => {
    const ledger = ledgerOf([transfer()], [stage()]);

    expect(
      allocate(ledger, { id: "a", payment: transfer().id, obligation: stage().id, amount: centavos(amount) }),
    ).toEqual({
      ok: false,
      refusal: { reason: "amount-not-positive" },
    });
  });

  it("refuses an allocation that names a payment or an obligation the ledger does not hold", () => {
    const ledger = ledgerOf([transfer()], [stage()]);

    expect(allocate(ledger, { id: "a", payment: "missing", obligation: stage().id, amount: reais(1) })).toEqual({
      ok: false,
      refusal: { reason: "unknown-payment", id: "missing" },
    });
    expect(allocate(ledger, { id: "a", payment: transfer().id, obligation: "missing", amount: reais(1) })).toEqual({
      ok: false,
      refusal: { reason: "unknown-obligation", id: "missing" },
    });
  });

  it("holds for any sequence of allocation attempts, and matches a plain tally of what is left", () => {
    const amounts = fc.array(fc.integer({ min: 1, max: 1_000_00 }), { minLength: 1, maxLength: 4 });
    const attempt = fc.record({
      payment: fc.nat(4),
      obligation: fc.nat(4),
      amount: fc.integer({ min: -1, max: 400_00 }),
    });

    fc.assert(
      fc.property(amounts, amounts, fc.array(attempt, { maxLength: 25 }), (payments, obligations, attempts) => {
        const paidList = payments.map((amount, index) => paid(`p${index}`, amount / 100));
        const owedList = obligations.map((amount, index) => owed(`o${index}`, amount / 100));
        const left = [...payments];
        const open = [...obligations];
        let ledger = ledgerOf(paidList, owedList);

        for (const { payment, obligation, amount } of attempts) {
          const before = structuredClone(ledger);
          const fits = amount > 0 && amount <= (left[payment] ?? 0) && amount <= (open[obligation] ?? 0);
          const outcome = allocate(ledger, {
            id: `a${ledger.allocations.length}`,
            payment: `p${payment}`,
            obligation: `o${obligation}`,
            amount: centavos(amount),
          });

          expect(outcome.ok).toBe(fits);
          expect(ledger).toEqual(before);
          if (outcome.ok) {
            ledger = outcome.value;
            left[payment] = (left[payment] ?? 0) - amount;
            open[obligation] = (open[obligation] ?? 0) - amount;
          }
        }

        expect(paidList.map((payment) => available(ledger, payment))).toEqual(left);
        expect(owedList.map((obligation) => openBalance(ledger, obligation))).toEqual(open);
        expect(Math.min(...left, ...open)).toBeGreaterThanOrEqual(0);
      }),
    );
  });
});

describe("accept-open-balance: an obligation's open balance is its amount minus what was allocated to it", () => {
  const receipt = perTest(() => owed("receipt", 500));
  const transfer = perTest(() => paid("transfer", 300));
  const later = perTest(() => paid("later", 1000));

  it("shows the whole amount open before anything is allocated", () => {
    expect(openBalance(ledgerOf([transfer()], [receipt()]), receipt())).toBe(reais(500));
  });

  it("shows R$ 200 open on a R$ 500 obligation with R$ 300 allocated", () => {
    const ledger = accepted(allocate(ledgerOf([transfer()], [receipt()]), allocation(transfer(), receipt(), 300)));

    expect(openBalance(ledger, receipt())).toBe(reais(200));
  });

  it("keeps each obligation's allocations apart from another's", () => {
    const other = owed("other", 70);
    const ledger = accepted(
      allocate(ledgerOf([transfer()], [receipt(), other]), allocation(transfer(), receipt(), 300)),
    );

    expect(openBalance(ledger, other)).toBe(reais(70));
  });

  it("refuses an allocation above the open balance, and says how much was open", () => {
    const partly = accepted(
      allocate(ledgerOf([transfer(), later()], [receipt()]), allocation(transfer(), receipt(), 300)),
    );

    expect(allocate(partly, allocation(later(), receipt(), 200.01))).toEqual({
      ok: false,
      refusal: { reason: "exceeds-open-balance", open: reais(200) },
    });
  });

  it("admits an allocation of exactly the open balance, which settles the obligation", () => {
    const partly = accepted(
      allocate(ledgerOf([transfer(), later()], [receipt()]), allocation(transfer(), receipt(), 300)),
    );
    const settled = accepted(allocate(partly, allocation(later(), receipt(), 200)));

    expect(openBalance(settled, receipt())).toBe(0);
    expect(available(settled, later())).toBe(reais(800));
  });
});

describe("accept-split-payment: one payment can settle several obligations", () => {
  const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));
  const sand = perTest(() => owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } }));
  const stage = perTest(() => owed("stage", 5000));
  const reimbursed = perTest(() => paid("reimbursed", 800));
  const instalment = perTest(() => paid("instalment", 5000));

  const receipts = perTest(() => [gravelReceipt(), sandReceipt()]);

  it("settles a R$ 480 and a R$ 320 obligation with one R$ 800 payment, with nothing left available", () => {
    const start = ledgerOf([reimbursed()], [gravel(), sand()], [], receipts());
    const ledger = [allocation(reimbursed(), gravel(), 480), allocation(reimbursed(), sand(), 320)].reduce(
      (current, each) => accepted(allocate(current, each)),
      start,
    );

    expect(openBalance(ledger, gravel())).toBe(0);
    expect(openBalance(ledger, sand())).toBe(0);
    expect(available(ledger, reimbursed())).toBe(0);
  });

  it("settles the invented Friday: two receipts reimbursed by one transfer, and a contract stage by another", () => {
    const start = ledgerOf([reimbursed(), instalment()], [gravel(), sand(), stage()], [], receipts());
    const ledger = [
      allocation(reimbursed(), gravel(), 480),
      allocation(reimbursed(), sand(), 320),
      allocation(instalment(), stage(), 5000),
    ].reduce((current, each) => accepted(allocate(current, each)), start);

    expect([gravel(), sand(), stage()].map((obligation) => openBalance(ledger, obligation))).toEqual([0, 0, 0]);
    expect([reimbursed(), instalment()].map((payment) => available(ledger, payment))).toEqual([0, 0]);
  });
});

describe("accept-excess-to-identify: what a payment has beyond its allocations stays available", () => {
  it("shows R$ 50 available on a R$ 900 payment with R$ 850 allocated", () => {
    const transfer = paid("transfer", 900);
    const documents = owed("documents", 850);
    const ledger = accepted(allocate(ledgerOf([transfer], [documents]), allocation(transfer, documents, 850)));

    expect(available(ledger, transfer)).toBe(reais(50));
    expect(openBalance(ledger, documents)).toBe(0);
  });
});

describe("accept-reimbursement-needs-parties: a reimbursement names who paid, who repays and the item", () => {
  const request = perTest(() => ({
    id: "gravel",
    amount: reais(480),
    paidUpFrontBy: "contractor",
    repaidBy: "client",
    item: "gravel-receipt",
    job: "kitchen",
  }));

  it("recognises a complete request as owed by who repays to who paid up front", () => {
    expect(reimbursement(request())).toEqual({
      ok: true,
      value: {
        id: "gravel",
        debtor: "client",
        creditor: "contractor",
        job: "kitchen",
        amount: reais(480),
        purpose: { kind: "reimbursement", item: "gravel-receipt" },
      },
    });
  });

  it.each([
    ["who paid up front", { paidUpFrontBy: undefined }, ["who-paid-up-front"]],
    ["who repays", { repaidBy: undefined }, ["who-repays"]],
    ["the item", { item: undefined }, ["item"]],
    ["a blank name", { paidUpFrontBy: "", repaidBy: "  ", item: "\t" }, ["who-paid-up-front", "who-repays", "item"]],
  ])("refuses a request without %s, and names what is missing", (_what, gap, missing) => {
    expect(reimbursement({ ...request(), ...gap })).toEqual({
      ok: false,
      refusal: { reason: "reimbursement-incomplete", missing },
    });
  });

  it("refuses to record one where the same party paid and repays", () => {
    const toSelf = accepted(reimbursement({ ...request(), repaidBy: "contractor" }));

    expect(recordObligation(emptyLedger, toSelf)).toEqual({ ok: false, refusal: { reason: "same-party" } });
  });
});

describe("accept-advance-then-obligation: a payment with no obligation is an advance until one exists", () => {
  const fromCustomer = { payer: "customer", receiver: "salon", job: "appointment" };
  const deposit = perTest(() => paid("deposit", 100, fromCustomer));
  const onTheWayOut = perTest(() => paid("on-the-way-out", 150, fromCustomer));
  const appointment = perTest(() =>
    owed("appointment", 250, {
      debtor: "customer",
      creditor: "salon",
      job: "appointment",
      purpose: { kind: "service" },
    }),
  );

  it("holds the whole R$ 100 deposit available while the ledger has no obligation", () => {
    const ledger = accepted(recordPayment(emptyLedger, deposit()));

    expect(ledger.obligations).toEqual([]);
    expect(available(ledger, deposit())).toBe(reais(100));
  });

  it("leaves R$ 150 open once the deposit goes to the later R$ 250 obligation, and a further R$ 150 settles it", () => {
    const booked = accepted(recordPayment(emptyLedger, deposit()));
    const attended = accepted(recordObligation(booked, appointment()));
    const afterDeposit = accepted(allocate(attended, allocation(deposit(), appointment(), 100)));

    expect(openBalance(afterDeposit, appointment())).toBe(reais(150));
    expect(available(afterDeposit, deposit())).toBe(0);

    const leaving = accepted(recordPayment(afterDeposit, onTheWayOut()));
    const settled = accepted(allocate(leaving, allocation(onTheWayOut(), appointment(), 150)));

    expect(openBalance(settled, appointment())).toBe(0);
    expect(available(settled, onTheWayOut())).toBe(0);
  });
});

describe("recording payments and obligations", () => {
  it("keeps what was recorded, in order", () => {
    const first = paid("first", 10);
    const second = paid("second", 20);
    const stage = owed("stage", 30);
    const extra = owed("extra", 40);

    expect(ledgerOf([first, second], [stage, extra])).toEqual({
      items: [],
      payments: [first, second],
      obligations: [stage, extra],
      allocations: [],
      withdrawals: [],
      refunds: [],
      bankEvidence: [],
    });
  });

  it.each([0, -1])("refuses a payment or an obligation of %s centavos", (amount) => {
    const refusal = { ok: false, refusal: { reason: "amount-not-positive" } };

    expect(recordPayment(emptyLedger, { ...paid("transfer", 1), amount: centavos(amount) })).toEqual(refusal);
    expect(recordObligation(emptyLedger, { ...owed("stage", 1), amount: centavos(amount) })).toEqual(refusal);
  });

  it("admits the smallest amount, one centavo", () => {
    expect(recordPayment(emptyLedger, paid("transfer", 0.01)).ok).toBe(true);
    expect(recordObligation(emptyLedger, owed("stage", 0.01)).ok).toBe(true);
  });

  it("refuses a payment from a party to itself", () => {
    expect(recordPayment(emptyLedger, paid("transfer", 10, { receiver: "client" }))).toEqual({
      ok: false,
      refusal: { reason: "same-party" },
    });
  });

  it("refuses a second payment or obligation under an identifier already used", () => {
    const ledger = ledgerOf([paid("transfer", 10)], [owed("stage", 10)]);

    expect(recordPayment(ledger, paid("transfer", 20))).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "transfer" },
    });
    expect(recordObligation(ledger, owed("stage", 20))).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "stage" },
    });
  });

  it("lets a payment and an obligation share an identifier", () => {
    expect(ledgerOf([paid("same", 10)], [owed("same", 10)]).obligations).toHaveLength(1);
  });

  it("returns a new ledger and leaves the one it was given as it was", () => {
    const transfer = paid("transfer", 10);
    const stage = owed("stage", 10);
    const ledger = ledgerOf([transfer], [stage]);

    accepted(recordPayment(ledger, paid("another", 5)));
    accepted(recordObligation(ledger, owed("more", 5)));
    accepted(allocate(ledger, allocation(transfer, stage, 10)));
    accepted(recordItem(ledger, bought("tiles-receipt", 5)));

    expect(ledger).toEqual({ ...emptyLedger, payments: [transfer], obligations: [stage] });
    expect(emptyLedger).toEqual({
      items: [],
      payments: [],
      obligations: [],
      allocations: [],
      withdrawals: [],
      refunds: [],
      bankEvidence: [],
    });
  });
});

describe("accept-uncertain-job-excluded: a payment goes only to obligations of the job it is assigned to", () => {
  const stage = perTest(() => owed("stage", 5000));

  it("refuses to allocate a payment assigned to another job", () => {
    const elsewhere = paid("elsewhere", 100, { job: "bathroom" });

    expect(allocate(ledgerOf([elsewhere], [stage()]), allocation(elsewhere, stage(), 100))).toEqual({
      ok: false,
      refusal: { reason: "other-job" },
    });
  });

  it("refuses to allocate a payment whose job is not confirmed", () => {
    const uncertain = paid("uncertain", 100, { job: undefined });

    expect(allocate(ledgerOf([uncertain], [stage()]), allocation(uncertain, stage(), 100))).toEqual({
      ok: false,
      refusal: { reason: "other-job" },
    });
  });
});

describe("accept-payment-job: the ledger's own rules read only the job a payment was confirmed to", () => {
  const receipt = perTest(() => bought("gravel", 100, { evidence: [hashOf(1)] }));
  const shown = perTest(() => paid("shown", 100, { job: undefined, documents: [hashOf(1)] }));

  it("refuses to allocate a payment confirmed to no job, though its document is the evidence of an item of the obligation's job", () => {
    const stage = owed("stage", 5000);
    const ledger = ledgerOf([shown()], [stage], [], [receipt()]);

    expect(paymentJob(ledger, shown())).toBe("kitchen");
    expect(allocate(ledger, allocation(shown(), stage, 100))).toEqual({ ok: false, refusal: { reason: "other-job" } });
  });

  it("confirms such a payment to a job once, which it then counts for, whatever its document's item says", () => {
    const ledger = accepted(assignJob(ledgerOf([shown()], [], [], [receipt()]), "shown", "bathroom"));

    expect(paymentJob(ledger, ledger.payments[0] as Payment)).toBe("bathroom");
    expect(assignJob(ledger, "shown", "kitchen")).toEqual({
      ok: false,
      refusal: { reason: "job-already-confirmed", job: "bathroom" },
    });
  });
});

describe("confirming the job of a payment", () => {
  const uncertain = perTest(() => paid("uncertain", 100, { job: undefined }));
  const other = perTest(() => paid("other", 50, { job: undefined }));

  it("assigns the job to that payment only, and keeps the order of the payments", () => {
    const ledger = accepted(assignJob(ledgerOf([other(), uncertain()], []), "uncertain", "kitchen"));

    expect(ledger.payments).toEqual([other(), { ...uncertain(), job: "kitchen" }]);
  });

  it("lets the payment be allocated to the job's obligations afterwards", () => {
    const stage = owed("stage", 5000);
    const assigned = accepted(assignJob(ledgerOf([uncertain()], [stage]), "uncertain", "kitchen"));

    expect(allocate(assigned, allocation(uncertain(), stage, 100)).ok).toBe(true);
  });

  it("refuses a payment the ledger does not hold", () => {
    expect(assignJob(ledgerOf([uncertain()], []), "missing", "kitchen")).toEqual({
      ok: false,
      refusal: { reason: "unknown-payment", id: "missing" },
    });
  });

  it("refuses a payment whose job is already confirmed, and says which job", () => {
    expect(assignJob(ledgerOf([paid("transfer", 100)], []), "transfer", "bathroom")).toEqual({
      ok: false,
      refusal: { reason: "job-already-confirmed", job: "kitchen" },
    });
  });
});

describe("allocations have an identity", () => {
  const transfer = perTest(() => paid("transfer", 800));
  const stage = perTest(() => owed("stage", 5000));

  it("refuses a second allocation under an identifier already used, even a withdrawn one", () => {
    const first = allocation(transfer(), stage(), 100, "first");
    const allocated = ledgerOf([transfer()], [stage()], [first]);
    const refusal = { ok: false, refusal: { reason: "duplicate-id", id: "first" } };

    expect(allocate(allocated, allocation(transfer(), stage(), 50, "first"))).toEqual(refusal);
    expect(allocate(accepted(withdraw(allocated, "first")), allocation(transfer(), stage(), 50, "first"))).toEqual(
      refusal,
    );
  });
});

describe("withdrawing an allocation", () => {
  const transfer = perTest(() => paid("transfer", 800));
  const gravel = perTest(() => owed("gravel", 480));
  const sand = perTest(() => owed("sand", 320));
  const toGravel = perTest(() => allocation(transfer(), gravel(), 480));
  const toSand = perTest(() => allocation(transfer(), sand(), 320));
  const settled = perTest(() => ledgerOf([transfer()], [gravel(), sand()], [toGravel(), toSand()]));

  it("gives the amount back to the payment and reopens the obligation, leaving other allocations alone", () => {
    const ledger = accepted(withdraw(settled(), toGravel().id));

    expect(available(ledger, transfer())).toBe(reais(480));
    expect(openBalance(ledger, gravel())).toBe(reais(480));
    expect(openBalance(ledger, sand())).toBe(0);
  });

  it("keeps the allocation in the record, marked as withdrawn", () => {
    const ledger = accepted(withdraw(settled(), toGravel().id));

    expect(ledger.allocations).toEqual([toGravel(), toSand()]);
    expect(ledger.withdrawals).toEqual([toGravel().id]);
  });

  it("refuses an allocation the ledger does not hold, or one already withdrawn", () => {
    const refusal = (id: string) => ({ ok: false, refusal: { reason: "unknown-allocation", id } });

    expect(withdraw(settled(), "missing")).toEqual(refusal("missing"));
    expect(withdraw(accepted(withdraw(settled(), toGravel().id)), toGravel().id)).toEqual(refusal(toGravel().id));
  });
});

describe("accept-refund-adjusts-payment: a refund lowers what the original payment amounts to", () => {
  const deposit = perTest(() => paid("deposit", 100, { payer: "customer", receiver: "salon", job: "appointment" }));
  const booked = perTest(() => ledgerOf([deposit()], []));
  const returned = perTest(() => ({ id: "returned", payment: "deposit", amount: reais(100) }));

  it("returns the deposit example's advance to zero when the salon gives the R$ 100 back", () => {
    const ledger = accepted(recordRefund(booked(), returned()));

    expect(netAmount(ledger, deposit())).toBe(0);
    expect(available(ledger, deposit())).toBe(0);
  });

  it("keeps the history: the payment as it was made, and each refund", () => {
    const half = { id: "half", payment: "deposit", amount: reais(40) };
    const rest = { id: "rest", payment: "deposit", amount: reais(60) };
    const ledger = accepted(recordRefund(accepted(recordRefund(booked(), half)), rest));

    expect(ledger.payments).toEqual([deposit()]);
    expect(ledger.refunds).toEqual([half, rest]);
    expect(netAmount(ledger, deposit())).toBe(0);
  });

  it("lowers only the payment it refers to", () => {
    const other = paid("other", 30, { payer: "customer", receiver: "salon", job: "appointment" });
    const ledger = accepted(recordRefund(ledgerOf([deposit(), other], []), returned()));

    expect(netAmount(ledger, other)).toBe(reais(30));
    expect(available(ledger, other)).toBe(reais(30));
  });

  it("refuses a refund above what the payment still has available, and says how much that is", () => {
    const partly = accepted(recordRefund(booked(), { id: "part", payment: "deposit", amount: reais(40) }));

    expect(recordRefund(partly, { id: "more", payment: "deposit", amount: reais(60.01) })).toEqual({
      ok: false,
      refusal: { reason: "exceeds-available", available: reais(60) },
    });
    expect(recordRefund(partly, { id: "more", payment: "deposit", amount: reais(60) }).ok).toBe(true);
  });

  it("refuses to refund money that is allocated, until the allocation is withdrawn", () => {
    const visit = owed("visit", 250, { debtor: "customer", creditor: "salon", job: "appointment" });
    const used = allocation(deposit(), visit, 100);
    const attended = ledgerOf([deposit()], [visit], [used]);

    expect(recordRefund(attended, returned())).toEqual({
      ok: false,
      refusal: { reason: "exceeds-available", available: reais(0) },
    });
    expect(recordRefund(accepted(withdraw(attended, used.id)), returned()).ok).toBe(true);
  });

  it.each([0, -1])("refuses a refund of %s centavos", (amount) => {
    expect(recordRefund(booked(), { ...returned(), amount: centavos(amount) })).toEqual({
      ok: false,
      refusal: { reason: "amount-not-positive" },
    });
  });

  it("refuses a refund of a payment the ledger does not hold, or under an identifier already used", () => {
    const once = accepted(recordRefund(booked(), { ...returned(), amount: reais(10) }));

    expect(recordRefund(booked(), { ...returned(), payment: "missing" })).toEqual({
      ok: false,
      refusal: { reason: "unknown-payment", id: "missing" },
    });
    expect(recordRefund(once, { ...returned(), amount: reais(10) })).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "returned" },
    });
  });
});

describe("accept-item-recorded: an item records a purchase for a job, and is refused by name when malformed or taken", () => {
  it("keeps each purchase with its job, amount, description, day, supplier and evidence, in the order recorded", () => {
    const gravel = { ...gravelReceipt(), evidence: [hashOf(1), hashOf(3)] };
    const ledger = ledgerOf([], [], [], [gravel, sandReceipt()]);

    expect(ledger).toEqual({ ...emptyLedger, items: [gravel, sandReceipt()] });
    expect(ledger.items[0]).toEqual({
      id: "gravel-receipt",
      job: "kitchen",
      amount: reais(480),
      description: "Brita 2 m³",
      day: "2026-01-08",
      supplierName: "Depósito Exemplo Ltda",
      supplierTaxNumber: "00000000000000",
      evidence: [hashOf(1), hashOf(3)],
    });
  });

  it("admits a purchase of which only the amount and what was bought are known", () => {
    const tiles = bought("tiles-receipt", 60, { job: "bathroom" });

    expect(recordItem(emptyLedger, tiles)).toEqual({ ok: true, value: { ...emptyLedger, items: [tiles] } });
  });

  it.each<[string, number, Partial<Item>]>([
    ["one centavo", 0.01, {}],
    ["a description of 200 characters", 1, { description: "d".repeat(200) }],
    ["a leap day", 1, { day: "2024-02-29" }],
    ["the first day there is", 1, { day: "0000-01-01" }],
    ["the last day there is", 1, { day: "9999-12-31" }],
    ["a supplier's name of 200 characters", 1, { supplierName: "n".repeat(200) }],
    ["a supplier's tax number of 11 digits", 1, { supplierTaxNumber: "00000000000" }],
    ["a supplier's tax number of 14 digits", 1, { supplierTaxNumber: "98765432109876" }],
    ["one reading as evidence", 1, { evidence: [hashOf(9)] }],
    ["several readings as evidence", 1, { evidence: [hashOf(1), "ab".repeat(32), hashOf(2)] }],
  ])("admits a purchase with %s", (_what, amount, fields) => {
    const item = bought("receipt", amount, fields);

    expect(recordItem(emptyLedger, item)).toEqual({ ok: true, value: { ...emptyLedger, items: [item] } });
  });

  it.each<[string, Partial<Item>, string]>([
    ["an empty description", { description: "" }, "description"],
    ["a blank description", { description: " \t\n" }, "description"],
    ["a description of 201 characters", { description: "d".repeat(201) }, "description"],
    ["a day that does not exist", { day: "2026-02-29" }, "day"],
    ["a day of a month that does not exist", { day: "2026-13-01" }, "day"],
    ["a day written another way", { day: "08/01/2026" }, "day"],
    ["a day with a time", { day: "2026-01-08T00:00:00.000Z" }, "day"],
    ["an empty supplier's name", { supplierName: "" }, "supplierName"],
    ["a blank supplier's name", { supplierName: "  " }, "supplierName"],
    ["a supplier's name of 201 characters", { supplierName: "n".repeat(201) }, "supplierName"],
    ["a tax number of 10 digits", { supplierTaxNumber: "0".repeat(10) }, "supplierTaxNumber"],
    ["a tax number of 12 digits", { supplierTaxNumber: "0".repeat(12) }, "supplierTaxNumber"],
    ["a tax number of 13 digits", { supplierTaxNumber: "0".repeat(13) }, "supplierTaxNumber"],
    ["a tax number of 15 digits", { supplierTaxNumber: "0".repeat(15) }, "supplierTaxNumber"],
    ["a tax number as it is printed", { supplierTaxNumber: "000.000.000-00" }, "supplierTaxNumber"],
    ["a tax number with a letter before its digits", { supplierTaxNumber: `x${"0".repeat(11)}` }, "supplierTaxNumber"],
    ["a tax number with a letter after its digits", { supplierTaxNumber: `${"0".repeat(14)}x` }, "supplierTaxNumber"],
    ["a tax number with a letter among 11", { supplierTaxNumber: "0000000000x" }, "supplierTaxNumber"],
    ["an empty tax number", { supplierTaxNumber: "" }, "supplierTaxNumber"],
    ["evidence that is not a hash", { evidence: ["receipt.jpg"] }, "evidence"],
    ["evidence whose hash is in capitals", { evidence: ["AB".repeat(32)] }, "evidence"],
    ["evidence whose hash is a character short", { evidence: [hashOf(1).slice(1)] }, "evidence"],
    ["evidence whose hash is a character long", { evidence: [`${hashOf(1)}0`] }, "evidence"],
    ["evidence that is not a hash after one that is", { evidence: [hashOf(1), "receipt.jpg"] }, "evidence"],
    ["the same reading twice as evidence", { evidence: [hashOf(1), hashOf(2), hashOf(1)] }, "evidence"],
  ])("refuses a purchase with %s, naming the field", (_what, fields, field) => {
    expect(recordItem(emptyLedger, bought("receipt", 10, fields))).toEqual({
      ok: false,
      refusal: { reason: "malformed", field },
    });
  });

  it("names the first field at fault, in the order of the item's fields", () => {
    const item = bought("receipt", 10, { day: "2026-02-30", supplierName: " ", evidence: ["x"] });

    expect(recordItem(emptyLedger, item)).toEqual({ ok: false, refusal: { reason: "malformed", field: "day" } });
  });

  it.each([0, -1])("refuses a purchase of %s centavos", (amount) => {
    expect(recordItem(emptyLedger, { ...bought("receipt", 1), amount: centavos(amount) })).toEqual({
      ok: false,
      refusal: { reason: "amount-not-positive" },
    });
  });

  it("refuses a second item under an identifier already used, even for another job, and changes nothing", () => {
    const ledger = ledgerOf([], [], [], [gravelReceipt()]);
    const again = bought("gravel-receipt", 15, { job: "bathroom" });

    expect(recordItem(ledger, again)).toEqual({ ok: false, refusal: { reason: "duplicate-id", id: "gravel-receipt" } });
    expect(ledger.items).toEqual([gravelReceipt()]);
  });

  it("lets an item share its identifier with a payment or an obligation", () => {
    const ledger = ledgerOf([paid("same", 10)], [owed("same", 10)]);

    expect(recordItem(ledger, bought("same", 10)).ok).toBe(true);
  });
});

describe("accept-reimbursement-item-exists: a reimbursement is recorded only for an item of its job the ledger holds", () => {
  const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));

  it("records a reimbursement for an item of its job", () => {
    const ledger = ledgerOf([], [], [], [sandReceipt(), gravelReceipt()]);

    expect(recordObligation(ledger, gravel())).toEqual({ ok: true, value: { ...ledger, obligations: [gravel()] } });
  });

  it("records the reimbursement a complete request makes, once its item is held", () => {
    const request = {
      id: "gravel",
      amount: reais(480),
      paidUpFrontBy: "contractor",
      repaidBy: "client",
      item: "gravel-receipt",
      job: "kitchen",
    };
    const obligation = accepted(reimbursement(request));

    expect(recordObligation(emptyLedger, obligation)).toEqual({
      ok: false,
      refusal: { reason: "unknown-item", id: "gravel-receipt" },
    });
    expect(recordObligation(ledgerOf([], [], [], [gravelReceipt()]), obligation).ok).toBe(true);
  });

  it("refuses one whose item the ledger does not hold, naming the item, while it holds others", () => {
    const ledger = ledgerOf([paid("gravel-receipt", 480)], [owed("gravel-receipt", 480)], [], [sandReceipt()]);

    expect(recordObligation(ledger, gravel())).toEqual({
      ok: false,
      refusal: { reason: "unknown-item", id: "gravel-receipt" },
    });
  });

  it("refuses one whose item is of another job, naming that job", () => {
    const ledger = ledgerOf([], [], [], [{ ...gravelReceipt(), job: "bathroom" }]);

    expect(recordObligation(ledger, gravel())).toEqual({
      ok: false,
      refusal: { reason: "item-of-another-job", job: "bathroom" },
    });
  });

  it("asks no item of a contract instalment or a service", () => {
    const contract = owed("stage", 5000);
    const service = owed("visit", 250, { purpose: { kind: "service" } });

    expect(ledgerOf([], [contract, service]).obligations).toEqual([contract, service]);
  });
});

describe("accept-payment-documents: a payment names the documents read that show it, in order, each once, possibly none", () => {
  it("keeps each payment with its documents, in the order given, and a payment with none", () => {
    const shown = paid("transfer", 800, { documents: [hashOf(3), hashOf(1)] });
    const bare = paid("cash", 30, { origin: "statement" });
    const ledger = ledgerOf([shown, bare], []);

    expect(ledger.payments).toEqual([shown, bare]);
    expect(ledger.payments.map((each) => each.documents)).toEqual([[hashOf(3), hashOf(1)], []]);
  });

  it.each<[string, readonly string[]]>([
    ["one document", [hashOf(9)]],
    ["several documents", [hashOf(1), "ab".repeat(32), hashOf(2)]],
  ])("admits a payment shown by %s", (_what, documents) => {
    const payment = paid("transfer", 800, { documents });

    expect(recordPayment(emptyLedger, payment)).toEqual({ ok: true, value: { ...emptyLedger, payments: [payment] } });
  });

  it.each<[string, readonly string[]]>([
    ["a document that is not a hash", ["proof.jpg"]],
    ["a document whose hash is in capitals", ["AB".repeat(32)]],
    ["a document whose hash is a character short", [hashOf(1).slice(1)]],
    ["a document whose hash is a character long", [`${hashOf(1)}0`]],
    ["a document that is not a hash after one that is", [hashOf(1), "proof.jpg"]],
    ["the same document twice", [hashOf(1), hashOf(2), hashOf(1)]],
  ])("refuses a payment with %s, naming the field documents, and changes nothing", (_what, documents) => {
    const ledger = ledgerOf([paid("cash", 30)], []);

    expect(recordPayment(ledger, paid("transfer", 800, { documents }))).toEqual({
      ok: false,
      refusal: { reason: "malformed", field: "documents" },
    });
    expect(ledger.payments).toEqual([paid("cash", 30)]);
  });

  it("lets two payments be shown by the same document, as two items may rest on the same reading", () => {
    const ledger = ledgerOf(
      [paid("transfer", 800, { documents: [hashOf(1)] }), paid("cash", 30, { documents: [hashOf(1)] })],
      [],
    );

    expect(ledger.payments).toHaveLength(2);
  });
});

describe("accept-own-side: the business's own side is one constant among the parties", () => {
  it("is the text own-side, a party of a payment or an obligation like any other", () => {
    const received = paid("transfer", 800, { receiver: ownSide });
    const owing = owed("stage", 800, { creditor: ownSide });

    expect(ownSide).toBe("own-side");
    expect(ledgerOf([received], [owing])).toEqual({ ...emptyLedger, payments: [received], obligations: [owing] });
    expect(recordPayment(emptyLedger, paid("transfer", 800, { payer: ownSide, receiver: ownSide }))).toEqual({
      ok: false,
      refusal: { reason: "same-party" },
    });
  });
});

describe("accept-undo-payment: a payment is taken out only as it was recorded, and only when nothing names it", () => {
  const transfer = perTest(() => paid("transfer", 800, { documents: [hashOf(1), hashOf(2)] }));
  const stage = perTest(() => owed("stage", 800));

  it("takes out the payment, the others keeping their order, and gives back the ledger before it was recorded", () => {
    const before = ledgerOf([paid("first", 10)], [stage()]);
    const recorded = accepted(recordPayment(before, transfer()));
    const after = accepted(recordPayment(recorded, paid("last", 20)));

    expect(removePayment(recorded, transfer())).toEqual({ ok: true, value: before });
    expect(accepted(removePayment(after, transfer())).payments).toEqual([paid("first", 10), paid("last", 20)]);
    expect(recorded.payments).toEqual([paid("first", 10), transfer()]);
  });

  it("refuses a payment the ledger does not hold", () => {
    expect(removePayment(ledgerOf([paid("other", 800)], []), transfer())).toEqual({
      ok: false,
      refusal: { reason: "unknown-payment", id: "transfer" },
    });
  });

  it.each<[string, Partial<Payment>]>([
    ["another payer", { payer: "supplier" }],
    ["another receiver", { receiver: ownSide }],
    ["another amount", { amount: reais(800.01) }],
    ["a job confirmed since", { job: "bathroom" }],
    ["another origin", { origin: "statement" }],
    ["fewer documents", { documents: [hashOf(1)] }],
    ["more documents", { documents: [hashOf(1), hashOf(2), hashOf(3)] }],
    ["its documents in another order", { documents: [hashOf(2), hashOf(1)] }],
    ["another document", { documents: [hashOf(1), hashOf(3)] }],
  ])("refuses a payment kept with %s than it was recorded with", (_what, fields) => {
    const ledger = { ...emptyLedger, payments: [{ ...transfer(), ...fields }] };

    expect(removePayment(ledger, transfer())).toEqual({
      ok: false,
      refusal: { reason: "payment-changed", payment: "transfer" },
    });
  });

  it("refuses a payment whose job was confirmed since it was recorded without one", () => {
    const unassigned = paid("transfer", 800, { job: undefined });
    const ledger = accepted(assignJob(ledgerOf([unassigned], []), "transfer", "kitchen"));

    expect(removePayment(ledger, unassigned)).toEqual({
      ok: false,
      refusal: { reason: "payment-changed", payment: "transfer" },
    });
  });

  it.each<[string, () => ReturnType<typeof ledgerOf>, unknown]>([
    [
      "an allocation in force",
      () => ledgerOf([transfer()], [stage()], [allocation(transfer(), stage(), 100)]),
      { record: "allocation", id: "transfer-to-stage" },
    ],
    [
      "an allocation withdrawn, kept as the ledger's history",
      () =>
        accepted(
          withdraw(ledgerOf([transfer()], [stage()], [allocation(transfer(), stage(), 100)]), "transfer-to-stage"),
        ),
      { record: "allocation", id: "transfer-to-stage" },
    ],
    [
      "a refund",
      () => accepted(recordRefund(ledgerOf([transfer()], []), { id: "back", payment: "transfer", amount: reais(10) })),
      { record: "refund", id: "back" },
    ],
    [
      "a bank evidence",
      () => ({
        ...ledgerOf([transfer()], []),
        bankEvidence: [{ id: "link", payment: "transfer", source: "saldo", transaction: "t-1" }],
      }),
      { record: "bank-evidence", id: "link" },
    ],
    [
      "an allocation, a refund and a bank evidence, naming the allocation first",
      () => ({
        ...accepted(
          recordRefund(ledgerOf([transfer()], [stage()], [allocation(transfer(), stage(), 100)]), {
            id: "back",
            payment: "transfer",
            amount: reais(10),
          }),
        ),
        bankEvidence: [{ id: "link", payment: "transfer", source: "saldo", transaction: "t-1" }],
      }),
      { record: "allocation", id: "transfer-to-stage" },
    ],
    [
      "a refund and a bank evidence, naming the refund first",
      () => ({
        ...accepted(recordRefund(ledgerOf([transfer()], []), { id: "back", payment: "transfer", amount: reais(10) })),
        bankEvidence: [{ id: "link", payment: "transfer", source: "saldo", transaction: "t-1" }],
      }),
      { record: "refund", id: "back" },
    ],
  ])("refuses a payment %s names, saying which", (_what, ledger, record) => {
    expect(removePayment(ledger(), transfer())).toEqual({
      ok: false,
      refusal: { reason: "payment-rested-on", payment: "transfer", ...(record as object) },
    });
  });

  it("takes out a payment when what names a payment names only another", () => {
    const other = paid("other", 800);
    const ledger = {
      ...accepted(
        recordRefund(ledgerOf([other, transfer()], [stage()], [allocation(other, stage(), 100)]), {
          id: "back",
          payment: "other",
          amount: reais(10),
        }),
      ),
      bankEvidence: [{ id: "link", payment: "other", source: "saldo" as const, transaction: "t-1" }],
    };

    expect(accepted(removePayment(ledger, transfer())).payments).toEqual([other]);
  });

  it("finds the first payment, else the first obligation, of which a party is the payer, receiver, debtor or creditor", () => {
    const ledger = ledgerOf(
      [paid("in", 10, { payer: "client", receiver: ownSide }), paid("out", 10, { payer: ownSide, receiver: "mason" })],
      [
        owed("owing", 10, { debtor: "depot", creditor: ownSide }),
        owed("owed", 10, { debtor: ownSide, creditor: "electrician" }),
      ],
    );

    expect(recordOfParty(ledger, "client")).toEqual({ record: "payment", id: "in" });
    expect(recordOfParty(ledger, "mason")).toEqual({ record: "payment", id: "out" });
    expect(recordOfParty(ledger, ownSide)).toEqual({ record: "payment", id: "in" });
    expect(recordOfParty(ledger, "depot")).toEqual({ record: "obligation", id: "owing" });
    expect(recordOfParty(ledger, "electrician")).toEqual({ record: "obligation", id: "owed" });
    expect(recordOfParty(ledger, "nobody")).toBeUndefined();
  });
});

describe("accept-obligation-removed: an obligation is taken out only as it was recorded, and only while no allocation names it", () => {
  const stage = perTest(() => owed("stage", 5000, { debtor: "client", creditor: ownSide }));
  const transfer = perTest(() => paid("transfer", 800, { payer: "client", receiver: ownSide }));

  it("takes out the obligation, the others keeping their order, and gives back the ledger before it was recorded", () => {
    const before = ledgerOf([transfer()], [owed("first", 10)]);
    const recorded = accepted(recordObligation(before, stage()));
    const after = accepted(recordObligation(recorded, owed("last", 20)));

    expect(removeObligation(recorded, stage())).toEqual({ ok: true, value: before });
    expect(accepted(removeObligation(after, stage())).obligations).toEqual([owed("first", 10), owed("last", 20)]);
    expect(recorded.obligations).toEqual([owed("first", 10), stage()]);
  });

  it("refuses an obligation the ledger does not hold", () => {
    expect(removeObligation(ledgerOf([], [owed("other", 5000)]), stage())).toEqual({
      ok: false,
      refusal: { reason: "unknown-obligation", id: "stage" },
    });
  });

  it.each<[string, Partial<Obligation>]>([
    ["another debtor", { debtor: "depot" }],
    ["another creditor", { creditor: "contractor" }],
    ["another amount", { amount: reais(5000.01) }],
    ["another job", { job: "bathroom" }],
    ["another purpose", { purpose: { kind: "service" } }],
  ])("refuses an obligation kept with %s than it was recorded with", (_what, fields) => {
    const ledger = { ...emptyLedger, obligations: [{ ...stage(), ...fields }] };

    expect(removeObligation(ledger, stage())).toEqual({
      ok: false,
      refusal: { reason: "obligation-changed", obligation: "stage" },
    });
  });

  it("tells two reimbursements apart by the item each points at, and a reimbursement from any other purpose", () => {
    const repay = (item: string) => owed("repay", 150, { purpose: { kind: "reimbursement", item } });

    expect(sameObligation(repay("cement"), repay("cement"))).toBe(true);
    expect(sameObligation(repay("cement"), repay("lime"))).toBe(false);
    expect(sameObligation(repay("cement"), owed("repay", 150, { purpose: { kind: "contract" } }))).toBe(false);
    expect(sameObligation(owed("repay", 150), owed("repay", 150, { id: "other" }))).toBe(true);
  });

  it.each<[string, () => ReturnType<typeof ledgerOf>]>([
    ["an allocation in force", () => ledgerOf([transfer()], [stage()], [allocation(transfer(), stage(), 100)])],
    [
      "an allocation withdrawn, kept as the ledger's history",
      () =>
        accepted(
          withdraw(ledgerOf([transfer()], [stage()], [allocation(transfer(), stage(), 100)]), "transfer-to-stage"),
        ),
    ],
  ])("refuses an obligation %s names, saying which", (_what, ledger) => {
    expect(removeObligation(ledger(), stage())).toEqual({
      ok: false,
      refusal: { reason: "obligation-rested-on", obligation: "stage", allocation: "transfer-to-stage" },
    });
  });

  it("names the first allocation that names it, and takes it out when allocations and refunds name only others", () => {
    const other = owed("other", 5000, { debtor: "client", creditor: ownSide });
    const allocations = [
      allocation(transfer(), other, 100),
      allocation(transfer(), stage(), 100, "first"),
      allocation(transfer(), stage(), 100, "second"),
    ];
    const named = ledgerOf([transfer()], [other, stage()], allocations);
    const elsewhere = accepted(
      recordRefund(ledgerOf([transfer()], [other, stage()], allocations.slice(0, 1)), {
        id: "back",
        payment: "transfer",
        amount: reais(10),
      }),
    );

    expect(removeObligation(named, stage())).toEqual({
      ok: false,
      refusal: { reason: "obligation-rested-on", obligation: "stage", allocation: "first" },
    });
    expect(accepted(removeObligation(elsewhere, stage())).obligations).toEqual([other]);
  });
});

describe("accept-allocation-removed: an allocation is taken out, and a payment's job taken back, only as they were made and while nothing rests on them", () => {
  const transfer = perTest(() => paid("transfer", 800, { job: undefined }));
  const stage = perTest(() => owed("stage", 500, { debtor: "client", creditor: "contractor" }));
  const wall = perTest(() => owed("wall", 300, { debtor: "client", creditor: "contractor" }));
  /** The transfer confirmed to the kitchen, with the stage and the wall owed. */
  const confirmed = perTest(() =>
    accepted(assignJob(ledgerOf([transfer()], [stage(), wall()]), "transfer", "kitchen")),
  );
  const toStage = perTest(() => allocation(transfer(), stage(), 500));
  const toWall = perTest(() => allocation(transfer(), wall(), 300));

  it("takes out the allocation, the others keeping their order, giving back the ledger before it was made", () => {
    const one = accepted(allocate(confirmed(), toStage()));
    const two = accepted(allocate(one, toWall()));

    expect(removeAllocation(one, toStage())).toEqual({ ok: true, value: confirmed() });
    expect(removeAllocation(two, toWall())).toEqual({ ok: true, value: one });
    expect(accepted(removeAllocation(two, toStage())).allocations).toEqual([toWall()]);
    expect(available(accepted(removeAllocation(two, toStage())), { ...transfer(), job: "kitchen" })).toBe(reais(500));
    expect(openBalance(accepted(removeAllocation(two, toStage())), stage())).toBe(reais(500));
  });

  it("refuses an allocation the ledger does not hold", () => {
    expect(removeAllocation(confirmed(), toStage())).toEqual({
      ok: false,
      refusal: { reason: "unknown-allocation", id: "transfer-to-stage" },
    });
  });

  it.each<[string, Partial<ReturnType<typeof toStage>>]>([
    ["another payment", { payment: "other" }],
    ["another obligation", { obligation: "wall" }],
    ["another amount", { amount: reais(499.99) }],
  ])("refuses an allocation kept with %s than it was made with", (_what, fields) => {
    const ledger = { ...accepted(allocate(confirmed(), toStage())) };

    expect(removeAllocation(ledger, { ...toStage(), ...fields })).toEqual({
      ok: false,
      refusal: { reason: "allocation-changed", allocation: "transfer-to-stage" },
    });
  });

  it("refuses an allocation withdrawn, which the ledger keeps as its history, and leaves it as it was", () => {
    const withdrawn = accepted(withdraw(accepted(allocate(confirmed(), toStage())), "transfer-to-stage"));

    expect(removeAllocation(withdrawn, toStage())).toEqual({
      ok: false,
      refusal: { reason: "allocation-withdrawn", allocation: "transfer-to-stage" },
    });
  });

  it("takes back a payment's job, giving back the ledger before it was confirmed, the other payments as they were", () => {
    const before = ledgerOf([paid("first", 10), transfer(), paid("last", 20)], []);
    const assigned = accepted(assignJob(before, "transfer", "kitchen"));

    expect(unassignJob(assigned, "transfer", "kitchen")).toEqual({ ok: true, value: before });
    expect(accepted(unassignJob(assigned, "transfer", "kitchen")).payments[1]?.job).toBeUndefined();
  });

  it("refuses to take back the job of a payment the ledger does not hold, or whose job is not the one given", () => {
    expect(unassignJob(confirmed(), "absent", "kitchen")).toEqual({
      ok: false,
      refusal: { reason: "unknown-payment", id: "absent" },
    });
    expect(unassignJob(confirmed(), "transfer", "bathroom")).toEqual({
      ok: false,
      refusal: { reason: "job-changed", payment: "transfer", job: "kitchen" },
    });
    expect(unassignJob(ledgerOf([transfer()], []), "transfer", "kitchen")).toEqual({
      ok: false,
      refusal: { reason: "job-changed", payment: "transfer", job: undefined },
    });
  });

  it("refuses to take back the job of a payment an allocation names, in force or withdrawn, naming the first", () => {
    const allocated = accepted(allocate(accepted(allocate(confirmed(), toStage())), toWall()));
    const withdrawn = accepted(withdraw(accepted(allocate(confirmed(), toWall())), "transfer-to-wall"));
    const others = ledgerOf([paid("other", 100)], [stage()], [allocation(paid("other", 100), stage(), 100)]);
    const elsewhere = accepted(assignJob(accepted(recordPayment(others, transfer())), "transfer", "kitchen"));

    expect(unassignJob(allocated, "transfer", "kitchen")).toEqual({
      ok: false,
      refusal: { reason: "payment-rested-on", payment: "transfer", record: "allocation", id: "transfer-to-stage" },
    });
    expect(unassignJob(withdrawn, "transfer", "kitchen")).toEqual({
      ok: false,
      refusal: { reason: "payment-rested-on", payment: "transfer", record: "allocation", id: "transfer-to-wall" },
    });
    expect(accepted(unassignJob(elsewhere, "transfer", "kitchen")).payments.map(({ job }) => job)).toEqual([
      "kitchen",
      undefined,
    ]);
  });

  it("says, of a payment whose job was confirmed and that an allocation names, what rests on it before how it changed", () => {
    const allocated = accepted(allocate(confirmed(), toStage()));

    expect(removePayment(allocated, transfer())).toEqual({
      ok: false,
      refusal: { reason: "payment-rested-on", payment: "transfer", record: "allocation", id: "transfer-to-stage" },
    });
    expect(removePayment(accepted(removeAllocation(allocated, toStage())), transfer())).toEqual({
      ok: false,
      refusal: { reason: "payment-changed", payment: "transfer" },
    });
  });

  it("for any ledger, putting a payment towards an obligation and taking it out gives the ledger back, and an obligation or a payment is refused while it rests on them and taken out once it is gone", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 900 }),
        fc.integer({ min: 1, max: 900 }),
        fc.integer({ min: 1, max: 900 }),
        fc.boolean(),
        fc.subarray(["first", "second"]),
        (paying, owing, putting, assigning, earlier) => {
          const payment = paid("p", paying, { job: assigning ? undefined : "kitchen" });
          const obligation = owed("o", owing);
          const others = earlier.map((id) => paid(id, 10));
          const before = ledgerOf([...others, payment], [obligation]);
          const amount = Math.min(paying, owing, putting);
          const each = allocation(payment, obligation, amount, "a");
          const assigned = assigning ? accepted(assignJob(before, "p", "kitchen")) : before;
          const allocated = accepted(allocate(assigned, each));
          const taken = accepted(removeAllocation(allocated, each));

          expect(taken).toEqual(assigned);
          expect(assigning ? accepted(unassignJob(taken, "p", "kitchen")) : taken).toEqual(before);
          expect(removeObligation(allocated, obligation)).toMatchObject({
            ok: false,
            refusal: { reason: "obligation-rested-on", allocation: "a" },
          });
          expect(removePayment(allocated, payment)).toMatchObject({
            ok: false,
            refusal: { reason: "payment-rested-on", record: "allocation", id: "a" },
          });
          expect(accepted(removeObligation(taken, obligation)).obligations).toEqual([]);
          const unassigned = assigning ? accepted(unassignJob(taken, "p", "kitchen")) : taken;
          expect(accepted(removePayment(unassigned, payment)).payments).toEqual(others);
        },
      ),
    );
  });
});

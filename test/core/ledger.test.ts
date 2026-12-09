import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  allocate,
  assignJob,
  available,
  emptyLedger,
  netAmount,
  openBalance,
  recordObligation,
  recordPayment,
  recordRefund,
  reimbursement,
  withdraw,
} from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { perTest } from "../per-test.ts";
import { accepted, allocation, ledgerOf, owed, paid, reais } from "./support.ts";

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

  it("settles a R$ 480 and a R$ 320 obligation with one R$ 800 payment, with nothing left available", () => {
    const start = ledgerOf([reimbursed()], [gravel(), sand()]);
    const ledger = [allocation(reimbursed(), gravel(), 480), allocation(reimbursed(), sand(), 320)].reduce(
      (current, each) => accepted(allocate(current, each)),
      start,
    );

    expect(openBalance(ledger, gravel())).toBe(0);
    expect(openBalance(ledger, sand())).toBe(0);
    expect(available(ledger, reimbursed())).toBe(0);
  });

  it("settles the invented Friday: two receipts reimbursed by one transfer, and a contract stage by another", () => {
    const start = ledgerOf([reimbursed(), instalment()], [gravel(), sand(), stage()]);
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

    expect(ledger).toEqual({ ...emptyLedger, payments: [transfer], obligations: [stage] });
    expect(emptyLedger).toEqual({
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

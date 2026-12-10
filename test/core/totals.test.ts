import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  allocate,
  type Ledger,
  type Obligation,
  type Payment,
  recordItem,
  recordRefund,
  withdraw,
} from "../../src/core/ledger.ts";
import { centavos, sum } from "../../src/core/money.ts";
import { type Flow, jobItems, jobs, jobTotals, paymentJob, recordedFor } from "../../src/core/totals.ts";
import { perTest } from "../per-test.ts";
import { hashOf } from "./conversation-support.ts";
import { accepted, allocation, bought, gravelReceipt, ledgerOf, owed, paid, reais, sandReceipt } from "./support.ts";

// The invented Friday of the design document, seen by the contractor.

const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));
const sand = perTest(() => owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } }));
const stage = perTest(() => owed("stage", 5000));
const reimbursed = perTest(() => paid("reimbursed", 800));
const instalment = perTest(() => paid("instalment", 5000));

const receipts = perTest(() => [gravelReceipt(), sandReceipt()]);
const requested = perTest(() => ledgerOf([], [gravel(), sand(), stage()], [], receipts()));
const friday = perTest(() =>
  ledgerOf(
    [reimbursed(), instalment()],
    [gravel(), sand(), stage()],
    [
      allocation(reimbursed(), gravel(), 480),
      allocation(reimbursed(), sand(), 320),
      allocation(instalment(), stage(), 5000),
    ],
    receipts(),
  ),
);

const nothing = perTest(
  (): Flow => ({
    total: reais(0),
    contract: reais(0),
    service: reais(0),
    reimbursement: reais(0),
    toIdentify: reais(0),
    declared: reais(0),
  }),
);

const kitchen = (ledger: Ledger) => jobTotals(ledger, "contractor", "kitchen");

describe("accept-received-by-kind: what the business received for a job, split by what it was for", () => {
  it("shows R$ 5,800 received on the invented Friday: R$ 5,000 contract price and R$ 800 reimbursed material", () => {
    expect(kitchen(friday()).received).toEqual({
      ...nothing(),
      total: reais(5800),
      contract: reais(5000),
      reimbursement: reais(800),
    });
  });

  it("counts a payment once, however many obligations it was split across", () => {
    const split = ledgerOf(
      [reimbursed()],
      [gravel(), sand()],
      [allocation(reimbursed(), gravel(), 480), allocation(reimbursed(), sand(), 320)],
      receipts(),
    );

    expect(kitchen(split).received.total).toBe(reais(800));
  });

  it("shows a service performed apart from contract price", () => {
    const visit = owed("visit", 250, { purpose: { kind: "service" } });
    const fee = paid("fee", 250);

    expect(kitchen(ledgerOf([fee], [visit], [allocation(fee, visit, 250)])).received).toEqual({
      ...nothing(),
      total: reais(250),
      service: reais(250),
    });
  });

  it("takes a refund off what was received", () => {
    const transfer = paid("transfer", 900);
    const inCash = paid("in-cash", 40, { origin: "statement" });
    const ledger = [
      { id: "back", payment: "transfer", amount: reais(50) },
      { id: "cash-back", payment: "in-cash", amount: reais(10) },
    ].reduce((current, refund) => accepted(recordRefund(current, refund)), ledgerOf([transfer, inCash], []));

    expect(kitchen(ledger).received).toEqual({
      ...nothing(),
      total: reais(880),
      toIdentify: reais(880),
      declared: reais(30),
    });
  });

  it("stops counting an allocation once it is withdrawn", () => {
    const ledger = accepted(withdraw(friday(), "reimbursed-to-gravel"));

    expect(kitchen(ledger).received).toEqual({
      ...nothing(),
      total: reais(5800),
      contract: reais(5000),
      reimbursement: reais(320),
      toIdentify: reais(480),
    });
    expect(kitchen(ledger).advancesToRecover).toBe(reais(480));
  });

  it("leaves out money the business did not receive", () => {
    const toSomeoneElse = paid("to-someone-else", 70, { receiver: "supplier" });

    expect(kitchen(ledgerOf([toSomeoneElse], [])).received).toEqual(nothing());
  });

  it("shows nothing received and nothing paid for a job with no payments", () => {
    expect(kitchen(requested())).toEqual({ received: nothing(), paid: nothing(), advancesToRecover: reais(800) });
  });
});

describe("accept-advance-to-recover: material paid up front is an advance until it is reimbursed", () => {
  it("shows the R$ 800 of material as an advance to recover while no reimbursement is allocated", () => {
    expect(kitchen(requested()).advancesToRecover).toBe(reais(800));
    expect(kitchen(requested()).received.reimbursement).toBe(0);
  });

  it("shows it as recovered, and no longer to recover, once the reimbursement is allocated", () => {
    expect(kitchen(friday()).advancesToRecover).toBe(0);
    expect(kitchen(friday()).received.reimbursement).toBe(reais(800));
  });

  it("keeps to recover what a partial reimbursement did not cover", () => {
    const partly = ledgerOf(
      [paid("part", 480)],
      [gravel(), sand()],
      [allocation(paid("part", 480), gravel(), 480)],
      receipts(),
    );

    expect(kitchen(partly).advancesToRecover).toBe(reais(320));
  });

  it("does not count contract price still to receive as an advance", () => {
    expect(kitchen(ledgerOf([], [stage()])).advancesToRecover).toBe(0);
  });

  it("counts only reimbursements owed to the business, for this job", () => {
    const owedByTheBusiness = owed("to-a-helper", 90, {
      debtor: "contractor",
      creditor: "helper",
      purpose: { kind: "reimbursement", item: "screws-receipt" },
    });
    const anotherJob = owed("tiles", 60, {
      job: "bathroom",
      purpose: { kind: "reimbursement", item: "tiles-receipt" },
    });

    const items = [gravelReceipt(), bought("screws-receipt", 90), bought("tiles-receipt", 60, { job: "bathroom" })];

    expect(kitchen(ledgerOf([], [gravel(), owedByTheBusiness, anotherJob], [], items)).advancesToRecover).toBe(
      reais(480),
    );
  });
});

describe("accept-declared-cost-separate: what the business paid is shown beside what it received", () => {
  const work = perTest(() =>
    owed("wiring", 1200, { debtor: "contractor", creditor: "electrician", purpose: { kind: "service" } }),
  );
  const cash = perTest(() => paid("cash", 1200, { payer: "contractor", receiver: "electrician", origin: "statement" }));
  const withCost = perTest(() =>
    ledgerOf(
      [...friday().payments, cash()],
      [...friday().obligations, work()],
      [...friday().allocations, allocation(cash(), work(), 1200)],
      friday().items,
    ),
  );

  it("shows the R$ 1,200 paid to an electrician under the job's costs, as the contractor's own statement", () => {
    expect(kitchen(withCost()).paid).toEqual({
      ...nothing(),
      total: reais(1200),
      service: reais(1200),
      declared: reais(1200),
    });
  });

  it("leaves the R$ 5,800 received as it was", () => {
    expect(kitchen(withCost()).received).toEqual(kitchen(friday()).received);
    expect(kitchen(withCost()).received.total).toBe(reais(5800));
  });

  it("does not mark a cost the bank confirmed as a statement", () => {
    const transfer = paid("transfer", 300, { payer: "contractor", receiver: "supplier" });

    expect(kitchen(ledgerOf([transfer], [])).paid).toEqual({
      ...nothing(),
      total: reais(300),
      toIdentify: reais(300),
    });
  });

  it("marks a received amount known only from a statement, too", () => {
    const inCash = paid("in-cash", 40, { origin: "statement" });

    expect(kitchen(ledgerOf([inCash], [])).received.declared).toBe(reais(40));
  });
});

describe("accept-uncertain-job-excluded: only payments confirmed to the job enter its totals", () => {
  it("leaves a payment whose job is not confirmed out of every job's totals", () => {
    const uncertain = ledgerOf([paid("uncertain", 500, { job: undefined })], []);

    expect(kitchen(uncertain).received).toEqual(nothing());
    expect(jobTotals(uncertain, "contractor", "bathroom").received).toEqual(nothing());
  });

  it("leaves a payment assigned to another job out of this one's totals", () => {
    const elsewhere = ledgerOf([paid("elsewhere", 500, { job: "bathroom" })], []);

    expect(kitchen(elsewhere).received).toEqual(nothing());
    expect(jobTotals(elsewhere, "contractor", "bathroom").received.total).toBe(reais(500));
  });

  it('counts a payment confirmed to the job with no known purpose under "to identify"', () => {
    const unexplained = ledgerOf([paid("unexplained", 500)], []);

    expect(kitchen(unexplained).received).toEqual({ ...nothing(), total: reais(500), toIdentify: reais(500) });
  });

  it('counts under "to identify" only the part of a payment that nothing explains', () => {
    const documents = owed("documents", 850);
    const transfer = paid("transfer", 900);
    const ledger = ledgerOf([transfer], [documents], [allocation(transfer, documents, 850)]);

    expect(kitchen(ledger).received).toEqual({
      ...nothing(),
      total: reais(900),
      contract: reais(850),
      toIdentify: reais(50),
    });
  });
});

describe("the totals of any ledger", () => {
  const parties = ["contractor", "client", "supplier"] as const;
  const jobs = ["kitchen", "bathroom"] as const;
  const kinds = ["contract", "service", "reimbursement"] as const;
  const amount = fc.integer({ min: 1, max: 500_00 });
  const pair = fc
    .constantFrom(...parties)
    .chain((from) => fc.constantFrom(...parties.filter((party) => party !== from)).map((to) => [from, to] as const));
  const payment = fc.record({
    amount,
    pair,
    job: fc.constantFrom(...jobs, undefined),
    origin: fc.constantFrom("bank", "statement"),
  });
  const obligation = fc.record({ amount, pair, job: fc.constantFrom(...jobs), kind: fc.constantFrom(...kinds) });
  const attempt = fc.record({ payment: fc.nat(4), obligation: fc.nat(4), amount });
  const undo = fc.record({ withdraw: fc.nat(8), refund: fc.nat(4), amount });
  const purchase = fc.record({ amount, job: fc.constantFrom(...jobs) });

  const ledgers = fc
    .tuple(
      fc.array(payment, { maxLength: 5 }),
      fc.array(obligation, { maxLength: 5 }),
      fc.array(attempt, { maxLength: 25 }),
      fc.array(undo, { maxLength: 6 }),
      fc.array(purchase, { maxLength: 3 }),
    )
    .map(([payments, obligations, attempts, undone, purchases]) => {
      const paidList = payments.map(
        ({ amount, pair: [payer, receiver], job, origin }, index): Payment => ({
          id: `p${index}`,
          payer,
          receiver,
          amount: centavos(amount),
          job,
          origin,
          documents: [],
        }),
      );
      const owedList = obligations.map(
        ({ amount, pair: [debtor, creditor], job, kind }, index): Obligation => ({
          id: `o${index}`,
          debtor,
          creditor,
          amount: centavos(amount),
          job,
          purpose: kind === "reimbursement" ? { kind, item: `item${index}` } : { kind },
        }),
      );
      // The item each reimbursement points at, of the job and the amount it repays, and items no obligation points at.
      const items = [
        ...obligations.flatMap(({ amount, job, kind }, index) =>
          kind === "reimbursement" ? [bought(`item${index}`, amount / 100, { job })] : [],
        ),
        ...purchases.map(({ amount, job }, index) => bought(`extra${index}`, amount / 100, { job })),
      ];
      const allocated = attempts.reduce(
        (ledger, each) => {
          const outcome = allocate(ledger, {
            id: `a${ledger.allocations.length}`,
            payment: `p${each.payment}`,
            obligation: `o${each.obligation}`,
            amount: centavos(each.amount),
          });
          return outcome.ok ? outcome.value : ledger;
        },
        ledgerOf(paidList, owedList, [], items),
      );
      return undone.reduce((ledger, each, index) => {
        const withdrawn = withdraw(ledger, `a${each.withdraw}`);
        const before = withdrawn.ok ? withdrawn.value : ledger;
        const refunded = recordRefund(before, {
          id: `r${index}`,
          payment: `p${each.refund}`,
          amount: centavos(each.amount),
        });
        return refunded.ok ? refunded.value : before;
      }, allocated);
    });

  const amountsOf = (entries: readonly { readonly amount: number }[]) =>
    sum(entries.map((entry) => centavos(entry.amount)));

  it("split every flow into parts that add up to its total", () => {
    fc.assert(
      fc.property(ledgers, fc.constantFrom(...jobs), (ledger, job) => {
        const { received, paid: paidOut } = jobTotals(ledger, "contractor", job);

        for (const flow of [received, paidOut]) {
          expect(flow.contract + flow.service + flow.reimbursement + flow.toIdentify).toBe(flow.total);
        }
      }),
    );
  });

  it("total and mark as declared exactly the job's payments in each direction", () => {
    fc.assert(
      fc.property(ledgers, fc.constantFrom(...jobs), (ledger, job) => {
        const { received, paid: paidOut } = jobTotals(ledger, "contractor", job);
        const inJob = ledger.payments.filter((each) => each.job === job);
        const incoming = inJob.filter((each) => each.receiver === "contractor");
        const outgoing = inJob.filter((each) => each.payer === "contractor");

        const net = (payments: readonly Payment[]) => {
          const ids = new Set(payments.map((each) => each.id));
          return amountsOf(payments) - amountsOf(ledger.refunds.filter((each) => ids.has(each.payment)));
        };

        expect(received.total).toBe(net(incoming));
        expect(paidOut.total).toBe(net(outgoing));
        expect(received.declared).toBe(net(incoming.filter((each) => each.origin === "statement")));
        expect(paidOut.declared).toBe(net(outgoing.filter((each) => each.origin === "statement")));
      }),
    );
  });

  it("show as recovered or still to recover every reimbursement owed to the business", () => {
    fc.assert(
      fc.property(ledgers, fc.constantFrom(...jobs), (ledger, job) => {
        const advances = ledger.obligations.filter(
          (each) => each.job === job && each.creditor === "contractor" && each.purpose.kind === "reimbursement",
        );
        const ids = new Set(advances.map((each) => each.id));
        const inForce = ledger.allocations.filter((each) => !ledger.withdrawals.includes(each.id));
        const recovered = amountsOf(inForce.filter((each) => ids.has(each.obligation)));

        expect(jobTotals(ledger, "contractor", job).advancesToRecover + recovered).toBe(amountsOf(advances));
      }),
    );
  });

  it("accept-item-proves-no-payment: stay as they were when any item is recorded, which adds nothing but the item", () => {
    const item = fc
      .record({ purchase, evidence: fc.uniqueArray(fc.nat(9)) })
      .map(({ purchase: { amount: cost, job }, evidence }) =>
        bought("new-item", cost / 100, { job, evidence: evidence.map(hashOf) }),
      );

    fc.assert(
      fc.property(ledgers, item, fc.constantFrom(...jobs), (ledger, each, job) => {
        const recorded = accepted(recordItem(ledger, each));

        expect(recorded).toEqual({ ...ledger, items: [...ledger.items, each] });
        expect(jobTotals(recorded, "contractor", job)).toEqual(jobTotals(ledger, "contractor", job));
      }),
    );
  });
});

describe("accept-item-proves-no-payment: a receipt recorded as an item is no payment and nothing owed", () => {
  it("records the Friday's two receipts with no payment, no obligation, nothing received or paid and nothing to recover", () => {
    const ledger = ledgerOf([], [], [], receipts());

    expect(ledger.payments).toEqual([]);
    expect(ledger.obligations).toEqual([]);
    expect(ledger.allocations).toEqual([]);
    expect(kitchen(ledger)).toEqual({ received: nothing(), paid: nothing(), advancesToRecover: reais(0) });
  });

  it("leaves the totals of the invented Friday as they were when a further receipt is recorded", () => {
    const cement = bought("cement-receipt", 150, { description: "Cimento 50 kg", day: "2026-01-08" });

    expect(kitchen(accepted(recordItem(friday(), cement)))).toEqual(kitchen(friday()));
    expect(kitchen(friday()).advancesToRecover).toBe(0);
  });

  it("changes a job's totals only by a payment confirmed to no job that names a document of its evidence, and no earlier item's", () => {
    const [shownHash, earlierHash] = [hashOf(1), hashOf(2)];
    const shown = paid("shown", 480, { job: undefined, documents: [shownHash] });
    const earlier = paid("earlier", 90, { job: undefined, documents: [earlierHash] });
    const ledger = ledgerOf(
      [shown, earlier],
      [],
      [],
      [bought("tiles", 90, { job: "bathroom", evidence: [earlierHash] })],
    );
    const recorded = accepted(recordItem(ledger, bought("gravel", 480, { evidence: [earlierHash, shownHash] })));

    expect(kitchen(ledger)).toEqual({ received: nothing(), paid: nothing(), advancesToRecover: reais(0) });
    expect(kitchen(recorded).received).toEqual({ ...nothing(), total: reais(480), toIdentify: reais(480) });
    expect(jobTotals(recorded, "contractor", "bathroom")).toEqual(jobTotals(ledger, "contractor", "bathroom"));
  });

  it("shows a receipt as an advance to recover only once a reimbursement for it is recorded", () => {
    const withReceipts = ledgerOf([], [stage()], [], receipts());

    expect(kitchen(withReceipts).advancesToRecover).toBe(0);
    expect(kitchen(requested()).advancesToRecover).toBe(reais(800));
  });
});

describe("accept-jobs-from-items: the jobs of a ledger", () => {
  it("lists each job once, in the order it first appears among payments and then obligations", () => {
    const ledger = ledgerOf(
      [paid("a", 1, { job: "bathroom" }), paid("b", 1, { job: undefined }), paid("c", 1)],
      [owed("d", 1, { job: "garden" }), owed("e", 1, { job: "bathroom" })],
    );

    expect(jobs(ledger)).toEqual(["bathroom", "kitchen", "garden"]);
  });

  it("lists none for an empty ledger", () => {
    expect(jobs(ledgerOf([], []))).toEqual([]);
  });

  it("lists after them the jobs only an item names, in the order the items are kept, each once", () => {
    const items = [
      bought("tiles-receipt", 60, { job: "bathroom" }),
      bought("paint-receipt", 30, { job: "porch" }),
      bought("sand-receipt", 20, { job: "roof" }),
      bought("lime-receipt", 10, { job: "porch" }),
      bought("nails-receipt", 5),
    ];

    expect(jobs(ledgerOf([paid("a", 1)], [owed("b", 1, { job: "garden" })], [], items))).toEqual([
      "kitchen",
      "garden",
      "bathroom",
      "porch",
      "roof",
    ]);
    expect(jobs(ledgerOf([], [], [], items))).toEqual(["bathroom", "porch", "roof", "kitchen"]);
  });

  it("lists exactly the jobs any payment, obligation or item names, each once", () => {
    const job = fc.constantFrom("kitchen", "bathroom", "garden", "roof");
    const ledgers = fc
      .record({
        payments: fc.array(fc.option(job, { nil: undefined }), { maxLength: 4 }),
        obligations: fc.array(job, { maxLength: 4 }),
        items: fc.array(job, { maxLength: 4 }),
      })
      .map(({ payments, obligations, items }) =>
        ledgerOf(
          payments.map((each, index) => paid(`p${index}`, 1, { job: each })),
          obligations.map((each, index) => owed(`o${index}`, 1, { job: each })),
          [],
          items.map((each, index) => bought(`i${index}`, 1, { job: each })),
        ),
      );

    fc.assert(
      fc.property(ledgers, (ledger) => {
        const named = [...ledger.payments, ...ledger.obligations, ...ledger.items].flatMap((each) => each.job ?? []);

        expect(jobs(ledger).toSorted()).toEqual([...new Set(named)].toSorted());
      }),
    );
  });
});

describe("accept-job-items: the items of a job, the most recent day first", () => {
  it("lists the job's items by day, the most recent first, those with no day last, each day's in the order kept, and adds them up", () => {
    const items = [
      bought("a", 10, { day: "2026-01-08" }),
      bought("b", 20),
      bought("c", 30, { day: "2026-01-14" }),
      bought("elsewhere", 40, { job: "bathroom", day: "2026-01-20" }),
      bought("d", 50, { day: "2026-01-08" }),
      bought("e", 60),
      bought("f", 70, { day: "2025-12-31" }),
    ];
    const listed = jobItems(ledgerOf([], [], [], items), "kitchen");

    expect(listed.items.map((each) => each.id)).toEqual(["c", "a", "d", "f", "b", "e"]);
    expect(listed.total).toBe(reais(240));
  });

  it("lists none, adding up to zero, for a job with no item and for a job the ledger does not know", () => {
    const ledger = ledgerOf([paid("a", 1)], [], [], [bought("tiles", 60, { job: "bathroom" })]);

    expect(jobItems(ledger, "kitchen")).toEqual({ items: [], total: reais(0) });
    expect(jobItems(ledger, "garden")).toEqual({ items: [], total: reais(0) });
  });

  const someItems = fc
    .array(
      fc.record({
        job: fc.constantFrom("kitchen", "bathroom"),
        amount: fc.integer({ min: 1, max: 500_00 }),
        day: fc.option(fc.constantFrom("2025-12-31", "2026-01-08", "2026-01-14", "2026-02-01"), { nil: undefined }),
      }),
      { maxLength: 12 },
    )
    .map((drawn) =>
      ledgerOf(
        [],
        [],
        [],
        drawn.map(({ job, amount, day }, index) => bought(`i${index}`, amount / 100, { job, day })),
      ),
    );

  it("lists exactly the ledger's items of the job, each once, and gives their sum as the total", () => {
    fc.assert(
      fc.property(someItems, fc.constantFrom("kitchen", "bathroom", "garden"), (ledger, job) => {
        const ofJob = ledger.items.filter((each) => each.job === job);
        const listed = jobItems(ledger, job);

        expect(listed.items.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual(
          ofJob.toSorted((a, b) => a.id.localeCompare(b.id)),
        );
        expect(listed.total).toBe(sum(ofJob.map((each) => each.amount)));
      }),
    );
  });

  it("puts a more recent day before an older one, a day before none, and keeps the order kept otherwise", () => {
    fc.assert(
      fc.property(someItems, fc.constantFrom("kitchen", "bathroom"), (ledger, job) => {
        const listed = jobItems(ledger, job).items;
        const kept = (id: string) => ledger.items.findIndex((each) => each.id === id);
        for (const [earlier, later] of listed.slice(1).map((each, index) => [listed[index], each] as const)) {
          const [before, after] = [earlier?.day ?? "", later.day ?? ""];

          expect(before >= after).toBe(true);
          if (before === after) {
            expect(kept(earlier?.id ?? "")).toBeLessThan(kept(later.id));
          }
        }
      }),
    );
  });
});

describe("accept-job-own-side: whether anything of a job is recorded for the side viewed", () => {
  it("is so for a payment of the job of which the side is the payer or the receiver, and an obligation of which it is the debtor or the creditor", () => {
    const recorded = (payments: readonly Payment[], obligations: readonly Obligation[] = []) =>
      recordedFor(ledgerOf(payments, obligations), "contractor", "kitchen");

    expect(recorded([paid("p", 1, { payer: "contractor", receiver: "supplier" })])).toBe(true);
    expect(recorded([paid("p", 1)])).toBe(true);
    expect(recorded([], [owed("o", 1, { debtor: "contractor", creditor: "supplier" })])).toBe(true);
    expect(recorded([], [owed("o", 1)])).toBe(true);
  });

  it("is not so for a job with nothing of the side's, another side's or another job's, nor for a job of items only", () => {
    const ledger = ledgerOf(
      [paid("elsewhere", 1, { job: "bathroom" }), paid("others", 1, { payer: "client", receiver: "supplier" })],
      [owed("elsewhere", 1, { job: "bathroom" }), owed("others", 1, { debtor: "client", creditor: "supplier" })],
      [],
      [bought("gravel", 480)],
    );

    expect(recordedFor(ledger, "contractor", "kitchen")).toBe(false);
    expect(recordedFor(ledger, "contractor", "bathroom")).toBe(true);
    expect(recordedFor(ledger, "supplier", "kitchen")).toBe(true);
    expect(recordedFor(ledgerOf([], [], [], [bought("gravel", 480)]), "contractor", "kitchen")).toBe(false);
  });
});

describe("accept-payment-job: the job a payment counts for", () => {
  const [gravelHash, sandHash, quoteHash] = [hashOf(1), hashOf(2), hashOf(3)];
  /** A payment from the contractor to the depot of R$ 480, confirmed to no job, showing `documents`, unless `fields` say. */
  const unassigned = (id: string, documents: readonly string[], fields: Partial<Payment> = {}) =>
    paid(id, 480, { payer: "contractor", receiver: "depot", job: undefined, documents, ...fields });
  const gravelItem = (job: string, evidence = [gravelHash]) => bought(`gravel-${job}`, 480, { job, evidence });

  it("is the job the payment was confirmed to belong to, whatever its documents' items say", () => {
    const ledger = ledgerOf([], [], [], [gravelItem("bathroom")]);
    const confirmed = unassigned("p", [gravelHash], { job: "kitchen" });

    expect(paymentJob(ledger, confirmed)).toBe("kitchen");
    expect(paymentJob(ledgerOf([], []), confirmed)).toBe("kitchen");
  });

  it("is otherwise the job of the first item, in the ledger's order, with one of its documents in its evidence", () => {
    const items = [
      bought("unrelated", 1, { job: "garden", evidence: [quoteHash] }),
      gravelItem("bathroom", [sandHash, gravelHash]),
      gravelItem("kitchen"),
    ];
    const ledger = ledgerOf([], [], [], items);

    expect(paymentJob(ledger, unassigned("p", [gravelHash]))).toBe("bathroom");
    expect(paymentJob(ledger, unassigned("p", [hashOf(9), gravelHash]))).toBe("bathroom");
    expect(paymentJob(ledger, unassigned("p", [quoteHash, gravelHash]))).toBe("garden");
  });

  it("is none when no item has any of its documents in its evidence, or it has none", () => {
    const ledger = ledgerOf([], [], [], [gravelItem("kitchen"), bought("nothing-read", 1)]);

    expect(paymentJob(ledger, unassigned("p", [sandHash]))).toBeUndefined();
    expect(paymentJob(ledger, unassigned("p", []))).toBeUndefined();
  });

  it("counts a payment confirmed to no job, in the totals and in what is recorded for a side, for the job of its document's item", () => {
    const ledger = ledgerOf([unassigned("p", [gravelHash])], [], [], [gravelItem("kitchen")]);

    expect(jobTotals(ledger, "contractor", "kitchen").paid).toEqual({
      ...nothing(),
      total: reais(480),
      toIdentify: reais(480),
    });
    expect(recordedFor(ledger, "contractor", "kitchen")).toBe(true);
    expect(recordedFor(ledger, "depot", "kitchen")).toBe(true);
    expect(recordedFor(ledger, "contractor", "bathroom")).toBe(false);
    expect(jobTotals(ledger, "contractor", "bathroom").paid).toEqual(nothing());
  });

  it("counts a payment whose documents are the evidence of items of two jobs for the first item's job only, once", () => {
    const items = [gravelItem("bathroom", [sandHash]), gravelItem("kitchen")];
    const ledger = ledgerOf([unassigned("p", [gravelHash, sandHash])], [], [], items);

    expect(jobTotals(ledger, "contractor", "bathroom").paid.total).toBe(reais(480));
    expect(jobTotals(ledger, "contractor", "kitchen").paid.total).toBe(0);
    expect(recordedFor(ledger, "contractor", "kitchen")).toBe(false);
  });

  it("leaves a payment confirmed to a job in that job, though its document is the evidence of another job's item", () => {
    const ledger = ledgerOf([unassigned("p", [gravelHash], { job: "bathroom" })], [], [], [gravelItem("kitchen")]);

    expect(jobTotals(ledger, "contractor", "bathroom").paid.total).toBe(reais(480));
    expect(jobTotals(ledger, "contractor", "kitchen").paid.total).toBe(0);
    expect(recordedFor(ledger, "depot", "kitchen")).toBe(false);
  });

  it("lists the job of such a payment among the payments', before the obligations' and the items' jobs", () => {
    const items = [bought("tiles", 60, { job: "bathroom" }), gravelItem("kitchen")];
    const ledger = ledgerOf([unassigned("p", [gravelHash])], [owed("o", 1, { job: "garden" })], [], items);

    expect(jobs(ledger)).toEqual(["kitchen", "garden", "bathroom"]);
  });

  const hashes = [gravelHash, sandHash, quoteHash] as const;
  const someLedger = fc
    .record({
      payments: fc.array(
        fc.record({
          job: fc.option(fc.constantFrom("kitchen", "bathroom"), { nil: undefined }),
          documents: fc.subarray([...hashes]),
          toContractor: fc.boolean(),
          amount: fc.integer({ min: 1, max: 500_00 }),
        }),
        { maxLength: 5 },
      ),
      items: fc.array(
        fc.record({ job: fc.constantFrom("kitchen", "bathroom", "garden"), evidence: fc.subarray([...hashes]) }),
        { maxLength: 4 },
      ),
    })
    .map(({ payments, items }) =>
      ledgerOf(
        payments.map(({ job, documents, toContractor, amount }, index) =>
          paid(`p${index}`, amount / 100, {
            job,
            documents,
            ...(toContractor ? {} : { payer: "contractor", receiver: "depot" }),
          }),
        ),
        [],
        [],
        items.map(({ job, evidence }, index) => bought(`i${index}`, 1, { job, evidence })),
      ),
    );

  it("counts each payment for at most one job: the jobs' totals add up to the payments that count for a job", () => {
    fc.assert(
      fc.property(someLedger, (ledger) => {
        const counted = ledger.payments.filter((each) => paymentJob(ledger, each) !== undefined);
        const totals = jobs(ledger).map((job) => jobTotals(ledger, "contractor", job));
        const of = (side: "payer" | "receiver") =>
          sum(counted.filter((each) => each[side] === "contractor").map((each) => each.amount));

        expect(sum(totals.map(({ received }) => received.total))).toBe(of("receiver"));
        expect(sum(totals.map(({ paid: out }) => out.total))).toBe(of("payer"));
      }),
    );
  });

  it("gives a payment's explicit job when it has one, else that of the first item holding one of its documents", () => {
    fc.assert(
      fc.property(someLedger, (ledger) => {
        for (const payment of ledger.payments) {
          const holder = ledger.items.find((item) => item.evidence.some((hash) => payment.documents.includes(hash)));

          expect(paymentJob(ledger, payment)).toBe(payment.job ?? holder?.job);
        }
      }),
    );
  });
});

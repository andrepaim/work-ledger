import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Bank, emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { bankConfirmation, linkBankEvidence, relinkBankEvidence } from "../../src/core/evidence.ts";
import { type BankEvidence, type Ledger, recordPayment } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import {
  type Action,
  type Books,
  type Command,
  decide,
  type Proposal,
  type ProposalState,
} from "../../src/core/proposals.ts";
import { proposeRelinks, relinkCandidates, toRelink } from "../../src/core/relink.ts";
import { jobTotals } from "../../src/core/totals.ts";
import { perTest } from "../per-test.ts";
import {
  accepted,
  allocation,
  fridayMovements,
  gravelReceipt,
  ledgerOf,
  owed,
  paid,
  reading,
  sandReceipt,
} from "./support.ts";

// The invented Friday: the R$ 800,00 transfer received, recorded as one payment allocated R$ 480,00 and R$ 320,00 to
// two reimbursements, and linked to the bank's observation of that transfer. Monday's re-read of the weeks around it
// no longer brings the transfer and brings other transactions of R$ 800,00, some of which could have replaced it.
// Every identifier, account, text and amount is invented.

const transfer = () => fridayMovements()[0];
const stage = () => fridayMovements()[1];
const bill = () => fridayMovements()[2];
const savings = "00000000-0000-4000-8000-0000000000a2";

/** A transaction like the transfer, under a made-up id of its own, with `fields` changed. */
const like = (number: number, fields: Partial<Movement> = {}): Movement => ({
  ...transfer(),
  transaction: `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`,
  ...fields,
});

const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));
const sand = perTest(() => owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } }));
const reimbursed = perTest(() => paid("reimbursed", 800));
const twin = perTest(() => paid("twin", 800));
const friday = perTest(() =>
  ledgerOf(
    [reimbursed()],
    [gravel(), sand()],
    [allocation(reimbursed(), gravel(), 480), allocation(reimbursed(), sand(), 320)],
    [gravelReceipt(), sandReceipt()],
  ),
);

const evidence = (id: string, movement: Movement, payment = reimbursed().id): BankEvidence => ({
  id,
  payment,
  source: movement.source,
  transaction: movement.transaction,
});

/** The weeks around the Friday, wide enough for a transaction six days either side of it. */
const weeks = { from: "2026-01-01", to: "2026-01-20" } as const;

/** The bank after a read of the weeks around the Friday under `id`, bringing `movements`. */
const read = (bank: Bank, id: string, movements: readonly Movement[]) =>
  accepted(recordImport(bank, reading(id, movements, weeks)));

const saturday = perTest(() => accepted(recordImport(emptyBank, reading("saturday", fridayMovements()))));
/** Monday's re-read: no transfer, the Friday's other movements, and `movements`. */
const monday = (...movements: readonly Movement[]) => read(saturday(), "monday", [stage(), bill(), ...movements]);

const first = perTest(() => evidence("first", transfer()));
const linked = perTest(() => accepted(linkBankEvidence(friday(), saturday(), first())));
const withTwin = (ledger: Ledger) => accepted(recordPayment(ledger, twin()));

/** Something only another bank source would carry. The connector knows one source, so it takes a cast to make. */
const elsewhere = "elsewhere" as string as Movement["source"];

const sameDay = perTest(() => like(201));
const fiveLater = perTest(() => like(202, { date: "2026-01-14T23:59:59.999Z" }));
const fiveEarlier = perTest(() => like(203, { date: "2026-01-04T00:00:00.000Z" }));
const renamed = perTest(() =>
  like(204, {
    date: "2026-01-10T09:15:00.000Z",
    description: "Reembolso de areia e brita",
    counterparty: undefined,
  }),
);

const books = (ledger: Ledger, bank: Bank, proposals: readonly Proposal[] = []): Books => ({
  ledger,
  bank,
  people: [],
  proposals,
});

/** The identifier a proposal to replace the link `replaced` by `movement` gets, and the new link with it. */
const relinkId = (replaced: string, movement: Movement) =>
  `relink:${JSON.stringify([replaced, movement.source, movement.transaction])}`;

/** The proposal to replace the link `replaced` of `payment` by `movement`, as it is first suggested. */
const relinking = (replaced: string, movement: Movement, payment = reimbursed().id): Proposal => ({
  id: relinkId(replaced, movement),
  state: "suggested",
  version: 1,
  changes: [
    {
      kind: "relink-bank-evidence",
      evidence: evidence(relinkId(replaced, movement), movement, payment),
      replaces: replaced,
    },
  ],
  decisions: [],
});

const transactionsOf = (observations: readonly { readonly movement: Movement }[]) =>
  observations.map((each) => each.movement.transaction);

/** A decision that takes no changes of its own. */
type Verdict = Exclude<Action, "correct">;

/** The operator's decision to `action` the proposal, at the version it has. */
const decision = (proposal: Proposal, action: Verdict): Command => ({
  id: `${action}-${proposal.id}`,
  proposal: proposal.id,
  expectedVersion: proposal.version,
  author: "operator",
  at: "2026-01-12T18:00:00-03:00",
  action,
});

/** The transactions the proposals would make the evidence of `payment`, in the proposals' order. */
const proposedFor = (proposals: readonly Proposal[], payment: string) =>
  proposals
    .flatMap((proposal) => proposal.changes)
    .flatMap((change) =>
      change.kind === "relink-bank-evidence" && change.evidence.payment === payment
        ? [change.evidence.transaction]
        : [],
    );

/** Everything about a ledger except its bank evidence. */
const withoutEvidence = ({ bankEvidence: _, ...rest }: Ledger) => rest;

describe("accept-relink-candidates: a replacement is suggested only for a transaction like the one that went missing", () => {
  it("lists the payments whose bank confirmation is to re-link, in the ledger's order, each with its current evidence", () => {
    const x = like(205);
    const y = like(206);
    const bank = read(saturday(), "monday", [transfer(), stage(), bill(), x, y]);
    const ledger = accepted(linkBankEvidence(withTwin(linked()), bank, evidence("twin-first", x, twin().id)));
    const third = paid("third", 800);
    const withThird = accepted(
      linkBankEvidence(accepted(recordPayment(ledger, third)), bank, evidence("third-first", y, third.id)),
    );
    const later = read(bank, "tuesday", [stage(), bill(), y]);

    expect(toRelink(withThird, later)).toEqual([
      { payment: reimbursed(), evidence: first(), gone: later.observations[0] },
      { payment: twin(), evidence: evidence("twin-first", x, twin().id), gone: later.observations[3] },
    ]);
    expect(later.observations[0]?.movement).toBe(transfer());
    expect(later.observations[3]?.movement).toBe(x);
    expect(toRelink(linked(), saturday())).toEqual([]);
    expect(toRelink(friday(), monday())).toEqual([]);
  });

  it("lists a re-linked payment whose replacement went missing too, with the replacement as its current evidence", () => {
    const bank = monday(sameDay());
    const second = evidence("second", sameDay());
    const relinked = accepted(relinkBankEvidence(linked(), bank, second, first().id));
    const gone = read(bank, "tuesday", [stage(), bill()]);

    expect(toRelink(relinked, bank)).toEqual([]);
    expect(toRelink(relinked, gone)).toEqual([{ payment: reimbursed(), evidence: second, gone: gone.observations[3] }]);
    expect(gone.observations[3]?.movement).toBe(sameDay());
  });

  it("finds the transactions the bank still brings with the same account, amount, direction, bank text and nearby day, in the bank's order", () => {
    const bank = monday(
      like(211, { account: savings }),
      fiveLater(),
      like(215, { date: "2026-01-15T00:00:00.000Z" }),
      sameDay(),
      like(212, { direction: "out" }),
      fiveEarlier(),
      renamed(),
    );

    expect(transactionsOf(relinkCandidates(linked(), bank, reimbursed().id))).toEqual(
      [fiveLater(), sameDay(), fiveEarlier(), renamed()].map((each) => each.transaction),
    );
    expect(relinkCandidates(linked(), bank, reimbursed().id)[0]).toBe(bank.observations[4]);
  });

  it.each<[string, () => Movement]>([
    ["under another id on the same instant", sameDay],
    ["five days later, to the last millisecond of the day", fiveLater],
    ["five days earlier, from the first millisecond of the day", fiveEarlier],
    ["whose description its owner renamed, while the bank's own text is the same", renamed],
    ["on another rail", () => like(205, { rail: "TED" })],
    ["with no rail given", () => like(206, { rail: undefined })],
    ["that the source takes for something else", () => like(207, { classification: "internal_transfer" })],
    ["that the source does not classify", () => like(208, { classification: undefined })],
  ])("finds a transaction %s", (_what, candidate) => {
    const movement = candidate();

    expect(transactionsOf(relinkCandidates(linked(), monday(movement), reimbursed().id))).toEqual([
      movement.transaction,
    ]);
  });

  const supporting = perTest(() => like(217));
  const goneAgain = perTest(() => like(218));
  const withTwinOn = (movement: Movement) =>
    accepted(linkBankEvidence(withTwin(linked()), monday(movement), evidence("twin-first", movement, twin().id)));
  const otherSource = perTest(() => ({ ...like(219), source: elsewhere }));

  it.each<[string, () => readonly [Ledger, Bank]]>([
    ["on another account", () => [linked(), monday(like(211, { account: savings }))]],
    ["in the other direction", () => [linked(), monday(like(212, { direction: "out" }))]],
    [
      "with another bank text, even under the same description",
      () => [linked(), monday(like(213, { bankDescription: "PIX RECEBIDO OUTRO CLIENTE INVENTADO" }))],
    ],
    ["of one centavo more", () => [linked(), monday(like(214, { amount: centavos(800_01) }))]],
    [
      "six days later, from the first millisecond of the day",
      () => [linked(), monday(like(215, { date: "2026-01-15T00:00:00.000Z" }))],
    ],
    [
      "six days earlier, to the last millisecond of the day",
      () => [linked(), monday(like(216, { date: "2026-01-03T23:59:59.999Z" }))],
    ],
    ["that is the current evidence of another payment", () => [withTwinOn(supporting()), monday(supporting())]],
    ["that the bank no longer brings", () => [linked(), read(monday(goneAgain()), "tuesday", [stage(), bill()])]],
    [
      "from another source",
      () => [
        linked(),
        accepted(recordImport(monday(), reading("elsewhere", [otherSource()], { ...weeks, source: elsewhere }))),
      ],
    ],
  ])("never finds a transaction of the payment's amount %s", (_what, world) => {
    const [ledger, bank] = world();

    expect(relinkCandidates(ledger, bank, reimbursed().id)).toEqual([]);
    expect(proposeRelinks(books(ledger, bank)).proposals).toEqual([]);
  });

  it("finds a transaction that was only the earlier evidence of another payment", () => {
    const x = like(205);
    const y = like(206);
    const tuesday = read(saturday(), "tuesday", [transfer(), stage(), bill(), x]);
    const twinOnX = accepted(linkBankEvidence(withTwin(linked()), tuesday, evidence("twin-first", x, twin().id)));
    const wednesday = read(tuesday, "wednesday", [transfer(), stage(), bill(), y]);
    const twinOnY = accepted(
      relinkBankEvidence(twinOnX, wednesday, evidence("twin-second", y, twin().id), "twin-first"),
    );
    const thursday = read(wednesday, "thursday", [stage(), bill(), x, y]);

    expect(transactionsOf(relinkCandidates(twinOnY, thursday, reimbursed().id))).toEqual([x.transaction]);
  });

  it("compares the amount with the payment's own, not with what the missing transaction last said", () => {
    const changed = read(saturday(), "monday", [{ ...transfer(), amount: centavos(800_01) }, stage(), bill()]);
    const bank = read(changed, "tuesday", [stage(), bill(), like(205), like(206, { amount: centavos(800_01) })]);

    expect(transactionsOf(relinkCandidates(linked(), bank, reimbursed().id))).toEqual([like(205).transaction]);
  });

  it("finds none for a payment that is not to re-link", () => {
    const bank = monday(sameDay(), fiveLater());
    const relinked = accepted(relinkBankEvidence(linked(), bank, evidence("second", sameDay()), first().id));

    expect(
      relinkCandidates(linked(), read(saturday(), "monday", [transfer(), stage(), bill(), sameDay()]), reimbursed().id),
    ).toEqual([]);
    expect(relinkCandidates(friday(), bank, reimbursed().id)).toEqual([]);
    expect(relinkCandidates(relinked, bank, reimbursed().id)).toEqual([]);
    expect(relinkCandidates(linked(), bank, "unknown")).toEqual([]);
    expect(relinkCandidates(linked(), bank, reimbursed().id)).toHaveLength(2);
  });
});

/** Another transaction in the weeks around the Friday, with few possible contents. */
type Other = {
  readonly movement: Movement;
  /** Whether the bank stops bringing it, together with the transfer. */
  readonly missing: boolean;
  /** Whether it is the current evidence of a payment of its own. */
  readonly supports: boolean;
  /** How many days from the transfer's day it is dated. */
  readonly apart: number;
};

/** Built inside a test, since what the transactions are like is read from the transfer. */
const someOthers = (): fc.Arbitrary<readonly Other[]> =>
  fc
    .array(
      fc.record({
        account: fc.constantFrom(transfer().account, savings),
        amount: fc.constantFrom(800_00, 800_01).map(centavos),
        direction: fc.constantFrom("in" as const, "out" as const),
        bankDescription: fc.constantFrom(transfer().bankDescription, "PIX RECEBIDO OUTRO CLIENTE INVENTADO"),
        description: fc.constantFrom(transfer().description, "Reembolso de areia e brita"),
        rail: fc.constantFrom(transfer().rail, "TED", undefined),
        classification: fc.constantFrom(transfer().classification, "internal_transfer", undefined),
        apart: fc.integer({ min: -7, max: 7 }),
        time: fc.constantFrom("00:00:00.000", "17:40:01.051", "23:59:59.999"),
        missing: fc.boolean(),
        supports: fc.boolean(),
      }),
      { maxLength: 10 },
    )
    .map((others) =>
      others.map(({ apart, time, missing, supports, ...fields }, index) => ({
        movement: like(300 + index, { ...fields, date: `2026-01-${String(9 + apart).padStart(2, "0")}T${time}Z` }),
        missing,
        supports,
        apart,
      })),
    );

/**
 * The world `others` make: the weeks read with the transfer and every other transaction, the R$ 800,00 payment linked
 * to the transfer, each transaction that supports a payment linked to a payment of its own amount, and a re-read that
 * no longer brings the transfer nor the transactions that go missing.
 */
function worldOf(others: readonly Other[]): Books {
  const before = read(emptyBank, "saturday", [transfer(), ...others.map((each) => each.movement)]);
  const ledger = others.reduce(
    (current, { movement, supports }, index) => {
      if (!supports) {
        return current;
      }
      const payment = paid(`payment-${index}`, movement.amount / 100);
      const withPayment = accepted(recordPayment(current, payment));
      return accepted(linkBankEvidence(withPayment, before, evidence(`link-${index}`, movement, payment.id)));
    },
    accepted(linkBankEvidence(friday(), before, first())),
  );
  const brought = others.filter((each) => !each.missing).map((each) => each.movement);
  return books(ledger, read(before, "monday", brought));
}

/** The candidates for the R$ 800,00 payment, by a plain filter of the transactions that could have replaced it. */
const expectedCandidates = (others: readonly Other[]) =>
  others
    .filter(
      ({ movement, missing, supports, apart }) =>
        !missing &&
        !supports &&
        movement.account === transfer().account &&
        movement.amount === reimbursed().amount &&
        movement.direction === transfer().direction &&
        movement.bankDescription === transfer().bankDescription &&
        Math.abs(apart) <= 5,
    )
    .map((each) => each.movement.transaction);

describe("accept-relink-candidates: the candidates are exactly the transactions like the missing one", () => {
  it("finds, among any transactions around the missing one, exactly those a plain filter picks, in the bank's order", () => {
    fc.assert(
      fc.property(someOthers(), (others) => {
        const { ledger, bank } = worldOf(others);

        expect(transactionsOf(relinkCandidates(ledger, bank, reimbursed().id))).toEqual(expectedCandidates(others));
      }),
    );
  });
});

describe("accept-relink-proposed-not-applied: each candidate becomes one proposal, and nothing is re-linked until confirmed", () => {
  const bank = perTest(() => monday(sameDay()));
  const proposed = perTest(() => proposeRelinks(books(linked(), bank())));

  it("proposes a candidate that differs from the missing transaction only in its rail or in what the source takes it for", () => {
    const otherRail = like(209, { rail: "TED" });
    const otherClass = like(210, { classification: "internal_transfer", rail: undefined });
    const proposals = proposeRelinks(books(linked(), monday(otherRail, otherClass))).proposals;

    expect(proposals).toEqual([relinking("first", otherRail), relinking("first", otherClass)]);
  });

  it("proposes replacing the missing evidence with the candidate, as a suggestion holding that single change", () => {
    expect(proposed().proposals).toEqual([relinking("first", sameDay())]);
    expect(proposed().proposals[0]?.id).toBe('relink:["first","saldo","00000000-0000-4000-8000-000000000201"]');
  });

  it("changes neither the ledger, the bank nor the people", () => {
    expect(proposed().ledger).toBe(linked());
    expect(proposed().bank).toBe(bank());
    expect(proposed().people).toEqual([]);
    expect(bankConfirmation(proposed().ledger, proposed().bank, reimbursed().id)).toBe("to-re-link");
  });

  it("keeps the payment, its allocations and the job's totals while the proposal waits and once it is confirmed", () => {
    const confirmed = accepted(decide(proposed(), decision(relinking("first", sameDay()), "confirm")));

    expect(bankConfirmation(confirmed.ledger, confirmed.bank, reimbursed().id)).toBe("re-linked");
    expect(confirmed.ledger.bankEvidence).toEqual([first(), evidence(relinkId("first", sameDay()), sameDay())]);
    expect(withoutEvidence(confirmed.ledger)).toEqual(withoutEvidence(friday()));
    expect(jobTotals(confirmed.ledger, "contractor", "kitchen")).toEqual(jobTotals(friday(), "contractor", "kitchen"));
    expect(jobTotals(proposed().ledger, "contractor", "kitchen")).toEqual(jobTotals(friday(), "contractor", "kitchen"));
  });

  it("keeps the proposals already there, before the new ones", () => {
    const earlier = relinking("other", stage());
    const withEarlier = proposeRelinks(books(linked(), bank(), [earlier]));

    expect(withEarlier.proposals).toEqual([earlier, relinking("first", sameDay())]);
  });

  it("proposes for every payment to re-link, each candidate in the bank's order, payments in the ledger's order", () => {
    const x = like(205);
    const twinBank = read(saturday(), "monday", [transfer(), stage(), bill(), x]);
    const ledger = accepted(linkBankEvidence(withTwin(linked()), twinBank, evidence("twin-first", x, twin().id)));
    const later = read(twinBank, "tuesday", [stage(), bill(), fiveLater(), sameDay()]);

    expect(proposeRelinks(books(ledger, later)).proposals).toEqual([
      relinking("first", fiveLater()),
      relinking("first", sameDay()),
      relinking("twin-first", fiveLater(), twin().id),
      relinking("twin-first", sameDay(), twin().id),
    ]);
  });

  it("proposes nothing, and gives back the same books, when no payment is to re-link or none has a candidate", () => {
    const none = books(linked(), saturday());
    const noCandidate = books(linked(), monday());

    expect(proposeRelinks(none)).toBe(none);
    expect(proposeRelinks(noCandidate)).toBe(noCandidate);
  });

  it("never changes the ledger, the bank or the people, and proposes one replacement for each payment to re-link and each candidate", () => {
    fc.assert(
      fc.property(someOthers(), (others) => {
        const world = worldOf(others);
        const after = proposeRelinks(world);
        const expected = toRelink(world.ledger, world.bank).flatMap(({ payment, evidence: current }) =>
          relinkCandidates(world.ledger, world.bank, payment.id).map(({ movement }) =>
            relinking(current.id, movement, payment.id),
          ),
        );

        expect(after.ledger).toBe(world.ledger);
        expect(after.bank).toBe(world.bank);
        expect(after.people).toBe(world.people);
        expect(after.proposals).toEqual(expected);
        expect(proposedFor(after.proposals, reimbursed().id)).toEqual(expectedCandidates(others));
      }),
    );
  });
});

describe("accept-relink-proposed-once: the same replacement is proposed once", () => {
  const bank = perTest(() => monday(sameDay()));
  const proposed = perTest(() => proposeRelinks(books(linked(), bank())));
  const waiting = () => (proposed().proposals as [Proposal])[0];

  it("proposes nothing more when proposing again, and gives back the same books", () => {
    expect(proposeRelinks(proposed())).toBe(proposed());
  });

  it.each<ProposalState>(["suggested", "pending", "confirmed", "corrected", "rejected"])(
    "leaves a proposal with the same identifier exactly as it is when it is %s, and adds none",
    (state) => {
      const decided = books(linked(), bank(), [{ ...waiting(), state, version: 2 }]);

      expect(proposeRelinks(decided)).toBe(decided);
    },
  );

  it("does not propose again a replacement the operator rejected, or left pending, and still proposes a new candidate", () => {
    const rejected = accepted(decide(proposed(), decision(waiting(), "reject")));
    const pending = accepted(decide(proposed(), decision(waiting(), "defer")));
    const withNew = { ...rejected, bank: read(bank(), "tuesday", [stage(), bill(), sameDay(), fiveLater()]) };

    expect(proposeRelinks(rejected)).toBe(rejected);
    expect(proposeRelinks(pending)).toBe(pending);
    expect(proposeRelinks(withNew).proposals).toEqual([...rejected.proposals, relinking("first", fiveLater())]);
  });

  it("adds nothing when proposing again after any decisions on what was proposed", () => {
    const actions = fc.constantFrom<Verdict>("confirm", "reject", "defer");

    fc.assert(
      fc.property(someOthers(), fc.array(actions, { maxLength: 10 }), (others, chosen) => {
        const once = proposeRelinks(worldOf(others));
        const decided = once.proposals.reduce((current, proposal, index) => {
          const action = chosen[index];
          const outcome = action === undefined ? undefined : decide(current, decision(proposal, action));
          return outcome?.ok === true ? outcome.value : current;
        }, once);

        expect(proposeRelinks(once)).toEqual(once);
        expect(proposeRelinks(decided).proposals).toEqual(decided.proposals);
      }),
    );
  });
});

describe("accept-relink-operator-chooses: with more than one candidate the operator decides", () => {
  const bank = perTest(() => monday(sameDay(), fiveLater()));
  const proposed = perTest(() => proposeRelinks(books(linked(), bank())));

  it("proposes each candidate on its own", () => {
    expect(proposed().proposals).toEqual([relinking("first", sameDay()), relinking("first", fiveLater())]);
  });

  it("replaces the evidence with the one confirmed, and then refuses the other and changes nothing", () => {
    const confirmed = accepted(decide(proposed(), decision(relinking("first", fiveLater()), "confirm")));

    expect(confirmed.ledger.bankEvidence).toEqual([first(), evidence(relinkId("first", fiveLater()), fiveLater())]);
    expect(bankConfirmation(confirmed.ledger, confirmed.bank, reimbursed().id)).toBe("re-linked");
    expect(decide(confirmed, decision(relinking("first", sameDay()), "confirm"))).toEqual({
      ok: false,
      refusal: {
        reason: "change-refused",
        index: 0,
        refusal: { reason: "stale-evidence", current: relinkId("first", fiveLater()) },
      },
    });
    expect(proposeRelinks(confirmed)).toBe(confirmed);
  });

  it("leaves the other proposal open until the operator rejects it", () => {
    const confirmed = accepted(decide(proposed(), decision(relinking("first", fiveLater()), "confirm")));
    const rejected = accepted(decide(confirmed, decision(relinking("first", sameDay()), "reject")));

    expect(confirmed.proposals.map((each) => each.state)).toEqual(["suggested", "confirmed"]);
    expect(rejected.proposals.map((each) => each.state)).toEqual(["rejected", "confirmed"]);
    expect(rejected.ledger).toBe(confirmed.ledger);
  });
});

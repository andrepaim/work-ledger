import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Bank, emptyBank, type Movement, type Observation, recordImport } from "../../src/core/bank.ts";
import {
  type BankConfirmation,
  type BankEvent,
  bankConfirmation,
  bankConfirmationChart,
  bankEvidenceOf,
  linkBankEvidence,
  relinkBankEvidence,
  unlinkBankEvidence,
} from "../../src/core/evidence.ts";
import {
  available,
  type BankEvidence,
  type Ledger,
  netAmount,
  recordPayment,
  recordRefund,
} from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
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
  reais,
  sandReceipt,
} from "./support.ts";

// The invented Friday: the R$ 800,00 transfer received, recorded as one payment allocated R$ 480,00 and R$ 320,00 to
// two reimbursements, and linked to the bank's observation of that transfer. Monday's re-read of the week no longer
// brings the transfer, and brings a transaction with the same content under another id. Every identifier, account,
// text and amount is invented.

const transfer = () => fridayMovements()[0];
const stage = () => fridayMovements()[1];
const bill = () => fridayMovements()[2];
const reissued = perTest((): Movement => ({ ...transfer(), transaction: "00000000-0000-4000-8000-000000000106" }));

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

const imported = (bank: Bank, id: string, movements: readonly Movement[]) =>
  accepted(recordImport(bank, reading(id, movements)));

const saturday = perTest(() => imported(emptyBank, "saturday", fridayMovements()));
const monday = perTest(() => imported(saturday(), "monday", [reissued(), stage(), bill()]));
/** Tuesday's re-read brings the transfer again, beside the transaction Monday brought under another id. */
const tuesday = perTest(() => imported(monday(), "tuesday", [transfer(), reissued(), stage(), bill()]));

const first = perTest(() => evidence("first", transfer()));
const second = perTest(() => evidence("second", reissued()));
const linked = perTest(() => accepted(linkBankEvidence(friday(), saturday(), first())));
const relinked = perTest(() => accepted(relinkBankEvidence(linked(), monday(), second(), first().id)));

const withTwin = (ledger: Ledger) => accepted(recordPayment(ledger, twin()));

/** Something only another bank source would carry. The connector knows one source, so it takes a cast to make. */
const elsewhere = "elsewhere" as string as Movement["source"];

const refusal = (reason: unknown) => ({ ok: false, refusal: reason });

/** Everything about a ledger except its bank evidence. */
const withoutEvidence = ({ bankEvidence: _, ...rest }: Ledger) => rest;

describe("accept-bank-link-needs-evidence: a payment is linked only to a kept, present transaction of its amount", () => {
  it("links the R$ 800,00 payment to the bank's observation of the transfer, as its one evidence", () => {
    expect(linked().bankEvidence).toEqual([first()]);
    expect(bankEvidenceOf(linked(), reimbursed().id)).toEqual([first()]);
    expect(bankConfirmation(linked(), saturday(), reimbursed().id)).toBe("confirmed");
  });

  it("changes nothing else in the ledger", () => {
    expect(withoutEvidence(linked())).toEqual(withoutEvidence(friday()));
    expect(friday().bankEvidence).toEqual([]);
  });

  it("keeps each payment's evidence apart, in the order linked", () => {
    const both = accepted(
      linkBankEvidence(withTwin(linked()), tuesday(), evidence("twin-first", reissued(), twin().id)),
    );

    expect(both.bankEvidence).toEqual([first(), evidence("twin-first", reissued(), twin().id)]);
    expect(bankEvidenceOf(both, reimbursed().id)).toEqual([first()]);
    expect(bankEvidenceOf(both, twin().id)).toEqual([evidence("twin-first", reissued(), twin().id)]);
    expect(bankEvidenceOf(both, "unknown")).toEqual([]);
  });

  it("compares the transaction with the payment's own amount, before its refunds", () => {
    const refunded = accepted(
      recordRefund(withTwin(friday()), { id: "returned", payment: twin().id, amount: reais(100) }),
    );

    expect(linkBankEvidence(refunded, saturday(), evidence("twin-first", transfer(), twin().id)).ok).toBe(true);
  });

  it.each<[string, () => readonly [Ledger, Bank, BankEvidence, unknown]]>([
    [
      "a link under an identifier already used",
      () => [
        withTwin(linked()),
        tuesday(),
        evidence("first", reissued(), twin().id),
        { reason: "duplicate-id", id: "first" },
      ],
    ],
    [
      "a payment that does not exist",
      () => [
        friday(),
        saturday(),
        evidence("first", transfer(), "missing"),
        { reason: "unknown-payment", id: "missing" },
      ],
    ],
    [
      "a payment that already has evidence, even evidence the bank no longer brings",
      () => [linked(), monday(), evidence("again", reissued()), { reason: "already-has-evidence", current: "first" }],
    ],
    [
      "a purchase the bank only marks as pending",
      () => [
        friday(),
        accepted(
          recordImport(
            emptyBank,
            reading("saturday", [], { pendingCards: [{ ...transfer(), direction: "out", accountKind: "card" }] }),
          ),
        ),
        first(),
        { reason: "unknown-transaction", source: "saldo", transaction: transfer().transaction },
      ],
    ],
    [
      "a transaction that is not kept",
      () => [
        friday(),
        saturday(),
        evidence("first", { ...transfer(), transaction: "unknown" }),
        { reason: "unknown-transaction", source: "saldo", transaction: "unknown" },
      ],
    ],
    [
      "a transaction kept under the same id by another source only",
      () => [
        friday(),
        saturday(),
        evidence("first", { ...transfer(), source: elsewhere }),
        { reason: "unknown-transaction", source: elsewhere, transaction: transfer().transaction },
      ],
    ],
    [
      "a transaction the bank no longer brings",
      () => [friday(), monday(), first(), { reason: "transaction-missing", since: "monday" }],
    ],
    [
      "a transaction of another amount",
      () => [friday(), saturday(), evidence("first", stage()), { reason: "other-amount", amount: stage().amount }],
    ],
    [
      "a transaction one centavo short of the payment",
      () => [
        ledgerOf([paid("reimbursed", 800.01)], []),
        saturday(),
        first(),
        { reason: "other-amount", amount: transfer().amount },
      ],
    ],
    [
      "a transaction that is the current evidence of another payment",
      () => [
        withTwin(linked()),
        saturday(),
        evidence("twin-first", transfer(), twin().id),
        { reason: "evidence-of-another-payment", payment: reimbursed().id },
      ],
    ],
  ])("refuses %s, and says why", (_what, attempt) => {
    const [ledger, bank, link, reason] = attempt();

    expect(linkBankEvidence(ledger, bank, link)).toEqual(refusal(reason));
  });

  it("links another payment to another transaction while the first keeps its own", () => {
    const linkedOnTuesday = accepted(linkBankEvidence(withTwin(friday()), tuesday(), first()));

    expect(linkBankEvidence(linkedOnTuesday, tuesday(), evidence("twin-first", reissued(), twin().id)).ok).toBe(true);
  });

  it("links a transaction that was only the earlier evidence of a payment", () => {
    const ledger = withTwin(relinked());

    expect(bankEvidenceOf(ledger, reimbursed().id)).toEqual([first(), second()]);
    expect(
      accepted(linkBankEvidence(ledger, tuesday(), evidence("twin-first", transfer(), twin().id))).bankEvidence,
    ).toEqual([first(), second(), evidence("twin-first", transfer(), twin().id)]);
  });
});

describe("accept-missing-evidence-keeps-payment: a payment whose evidence goes missing stays as it was", () => {
  it("keeps the payment, both allocations and the job's totals when Monday's re-read no longer brings the transfer", () => {
    const totals = jobTotals(linked(), "contractor", "kitchen");

    expect(bankConfirmation(linked(), monday(), reimbursed().id)).toBe("to-re-link");
    expect(netAmount(linked(), reimbursed())).toBe(reais(800));
    expect(available(linked(), reimbursed())).toBe(0);
    expect(totals).toEqual(jobTotals(friday(), "contractor", "kitchen"));
    expect(totals.received).toMatchObject({ total: reais(800), reimbursement: reais(800), toIdentify: 0, declared: 0 });
    expect(totals.advancesToRecover).toBe(0);
  });

  it("shows the bank confirmation as it was again once a re-read brings the transfer back", () => {
    expect(bankConfirmation(linked(), tuesday(), reimbursed().id)).toBe("confirmed");
  });

  it("shows no bank confirmation for a payment with no evidence, or one the ledger does not hold", () => {
    expect(bankConfirmation(friday(), saturday(), reimbursed().id)).toBe("none");
    expect(bankConfirmation(linked(), saturday(), "unknown")).toBe("none");
  });

  it("looks only at the payment's current evidence, not at another payment's or its earlier one", () => {
    const both = accepted(linkBankEvidence(withTwin(friday()), tuesday(), first()));
    const twinLinked = accepted(linkBankEvidence(both, tuesday(), evidence("twin-first", reissued(), twin().id)));
    const withoutReissued = imported(tuesday(), "wednesday", [transfer(), stage(), bill()]);

    expect(bankConfirmation(twinLinked, withoutReissued, reimbursed().id)).toBe("confirmed");
    expect(bankConfirmation(twinLinked, withoutReissued, twin().id)).toBe("to-re-link");
    expect(bankConfirmation(relinked(), monday(), reimbursed().id)).toBe("re-linked");
  });
});

describe("accept-relink-replaces-evidence: replacing a payment's evidence keeps the payment and the earlier link", () => {
  const larger = perTest(
    (): Movement => ({
      ...transfer(),
      transaction: "00000000-0000-4000-8000-000000000107",
      amount: centavos(800_01),
    }),
  );
  const outgoing = perTest(
    (): Movement => ({ ...transfer(), transaction: "00000000-0000-4000-8000-000000000108", direction: "out" }),
  );
  const candidates = perTest(() => imported(saturday(), "monday", [reissued(), larger(), outgoing(), stage(), bill()]));
  /** Wednesday's re-read brings neither the transfer nor the transaction Monday brought in its place. */
  const wednesday = perTest(() => imported(monday(), "wednesday", [stage(), bill()]));

  it("replaces the missing evidence with the transaction Monday brought under another id, keeping the first as history", () => {
    expect(relinked().bankEvidence).toEqual([first(), second()]);
    expect(bankEvidenceOf(relinked(), reimbursed().id)).toEqual([first(), second()]);
    expect(bankConfirmation(relinked(), monday(), reimbursed().id)).toBe("re-linked");
  });

  it("keeps the payment, its allocations and the job's totals as they were", () => {
    expect(withoutEvidence(relinked())).toEqual(withoutEvidence(friday()));
    expect(jobTotals(relinked(), "contractor", "kitchen")).toEqual(jobTotals(friday(), "contractor", "kitchen"));
    expect(available(relinked(), reimbursed())).toBe(0);
  });

  it("compares nothing else: another account, description, date and counterparty are the operator's to judge", () => {
    const unlike: Movement = {
      ...reissued(),
      account: "00000000-0000-4000-8000-0000000000a2",
      date: "2026-01-05T08:00:00.000Z",
      description: "Outra descrição inventada",
      bankDescription: "OUTRO TEXTO INVENTADO",
      counterparty: undefined,
    };
    const bank = imported(saturday(), "monday", [unlike, stage(), bill()]);

    expect(relinkBankEvidence(linked(), bank, evidence("second", unlike), first().id).ok).toBe(true);
  });

  it("replaces evidence again when the replacement goes missing too", () => {
    const third = { ...transfer(), transaction: "00000000-0000-4000-8000-000000000109" };
    const bank = imported(wednesday(), "thursday", [third, stage(), bill()]);
    const again = accepted(relinkBankEvidence(relinked(), bank, evidence("third", third), second().id));

    expect(again.bankEvidence).toEqual([first(), second(), evidence("third", third)]);
    expect(bankConfirmation(again, bank, reimbursed().id)).toBe("re-linked");
  });

  it.each<[string, () => readonly [Ledger, Bank, BankEvidence, string, unknown]]>([
    [
      "a link under an identifier already used",
      () => [linked(), monday(), evidence("first", reissued()), first().id, { reason: "duplicate-id", id: "first" }],
    ],
    [
      "a payment that does not exist",
      () => [
        linked(),
        monday(),
        evidence("second", reissued(), "missing"),
        first().id,
        { reason: "unknown-payment", id: "missing" },
      ],
    ],
    [
      "a payment with no evidence to replace",
      () => [friday(), monday(), second(), first().id, { reason: "stale-evidence", current: undefined }],
    ],
    [
      "a replacement prepared against a link that was already replaced",
      () => [
        relinked(),
        wednesday(),
        evidence("third", reissued()),
        first().id,
        { reason: "stale-evidence", current: "second" },
      ],
    ],
    [
      "a replacement of evidence the bank still brings",
      () => [linked(), tuesday(), second(), first().id, { reason: "evidence-still-present" }],
    ],
    [
      "a transaction that is not kept",
      () => [
        linked(),
        monday(),
        evidence("second", { ...transfer(), transaction: "unknown" }),
        first().id,
        { reason: "unknown-transaction", source: "saldo", transaction: "unknown" },
      ],
    ],
    [
      "a transaction the bank no longer brings",
      () => [linked(), wednesday(), second(), first().id, { reason: "transaction-missing", since: "wednesday" }],
    ],
    [
      "a transaction of another amount",
      () => [
        linked(),
        candidates(),
        evidence("second", larger()),
        first().id,
        { reason: "other-amount", amount: larger().amount },
      ],
    ],
    [
      "a transaction in the other direction",
      () => [
        linked(),
        candidates(),
        evidence("second", outgoing()),
        first().id,
        { reason: "other-direction", direction: "out" },
      ],
    ],
  ])("refuses %s, and says why", (_what, attempt) => {
    const [ledger, bank, link, replaces, reason] = attempt();

    expect(relinkBankEvidence(ledger, bank, link, replaces)).toEqual(refusal(reason));
  });

  it("refuses a transaction that is the current evidence of another payment", () => {
    const ledger = accepted(
      linkBankEvidence(withTwin(linked()), monday(), evidence("twin-first", reissued(), twin().id)),
    );

    expect(relinkBankEvidence(ledger, monday(), second(), first().id)).toEqual(
      refusal({ reason: "evidence-of-another-payment", payment: twin().id }),
    );
  });
});

describe("accept-undo-payment: a payment's only link to the bank is taken out, and no other", () => {
  it("takes out the first link, never replaced, leaving the payment with no evidence and no confirmation", () => {
    expect(unlinkBankEvidence(linked(), first().id)).toEqual({ ok: true, value: friday() });
    expect(bankConfirmation(friday(), saturday(), reimbursed().id)).toBe("none");
  });

  it("takes out a link whose transaction the bank no longer brings, if it was never replaced", () => {
    const unlinked = accepted(unlinkBankEvidence(linked(), first().id));

    expect(bankConfirmation(linked(), monday(), reimbursed().id)).toBe("to-re-link");
    expect(bankConfirmation(unlinked, monday(), reimbursed().id)).toBe("none");
  });

  it("takes out one payment's link and leaves another payment's, in its order", () => {
    const twinFirst = evidence("twin-first", reissued(), twin().id);
    const both = accepted(linkBankEvidence(withTwin(linked()), tuesday(), twinFirst));

    expect(accepted(unlinkBankEvidence(both, first().id)).bankEvidence).toEqual([twinFirst]);
    expect(accepted(unlinkBankEvidence(both, twinFirst.id)).bankEvidence).toEqual([first()]);
  });

  it("refuses a link once the payment's evidence was re-linked, naming the other link, the first or the replacement", () => {
    expect(unlinkBankEvidence(relinked(), first().id)).toEqual(
      refusal({ reason: "evidence-relinked", evidence: "first", other: "second" }),
    );
    expect(unlinkBankEvidence(relinked(), second().id)).toEqual(
      refusal({ reason: "evidence-relinked", evidence: "second", other: "first" }),
    );
  });

  it("refuses a link the ledger does not hold", () => {
    expect(unlinkBankEvidence(friday(), first().id)).toEqual(refusal({ reason: "unknown-evidence", id: "first" }));
  });
});

describe("accept-bank-confirmation-lifecycle: a payment's bank confirmation moves only as its chart allows", () => {
  const states = Object.keys(bankConfirmationChart) as BankConfirmation[];
  const events: readonly BankEvent[] = ["link", "goes-missing", "returns", "relink"];

  type World = { readonly ledger: Ledger; readonly bank: Bank; readonly step: number };

  /** Where the chart says the confirmation is, and where it was before its latest move. */
  type Model = { readonly state: BankConfirmation; readonly before: BankConfirmation };

  const start = perTest((): World => ({ ledger: friday(), bank: saturday(), step: 0 }));
  const startModel: Model = { state: "none", before: "none" };

  const currentOf = (world: World) => bankEvidenceOf(world.ledger, reimbursed().id).at(-1);
  const shown = (world: World) => bankConfirmation(world.ledger, world.bank, reimbursed().id);

  /** Reads the week again, bringing the kept transactions `brings` holds for, and `extra`. */
  function reread(world: World, brings: (observation: Observation) => boolean, extra: readonly Movement[] = []) {
    const movements = [...world.bank.observations.filter(brings).map((each) => each.movement), ...extra];
    return { ...world, bank: imported(world.bank, `read-${world.step}`, movements), step: world.step + 1 };
  }

  /**
   * One event, through the real functions: a link of the payment to the transfer; a re-read without the payment's
   * current evidence; a re-read with everything kept; or a re-read bringing a new transaction of the same content,
   * then a replacement of the current evidence by it. Says whether a link or a replacement was refused.
   */
  function happen(world: World, event: BankEvent): { readonly world: World; readonly refused: boolean } {
    const id = `link-${world.step}`;
    const current = currentOf(world);
    const outcome = (change: (ledger: Ledger, bank: Bank) => ReturnType<typeof linkBankEvidence>, at: World) => {
      const changed = change(at.ledger, at.bank);
      return changed.ok
        ? { world: { ...at, ledger: changed.value, step: at.step + 1 }, refused: false }
        : { world: at, refused: true };
    };
    switch (event) {
      case "link":
        return outcome((ledger, bank) => linkBankEvidence(ledger, bank, evidence(id, transfer())), world);
      case "goes-missing":
        return { world: reread(world, (each) => each.movement.transaction !== current?.transaction), refused: false };
      case "returns":
        return { world: reread(world, () => true), refused: false };
      case "relink": {
        const fresh = { ...transfer(), transaction: `reissued-${world.step}` };
        const read = reread(world, (each) => each.missingSince === undefined, [fresh]);
        return outcome(
          (ledger, bank) => relinkBankEvidence(ledger, bank, evidence(id, fresh), current?.id ?? "no-evidence"),
          read,
        );
      }
    }
  }

  /** Where the chart takes the confirmation on an event. An event it does not list leaves it where it is. */
  function move(model: Model, event: BankEvent): Model {
    const target = bankConfirmationChart[model.state][event];
    if (target === undefined) {
      return model;
    }
    return { state: target === "previous" ? model.before : target, before: model.state };
  }

  type Step = {
    readonly event: BankEvent;
    readonly refused: boolean;
    readonly world: World;
    readonly before: Model;
    readonly model: Model;
  };

  /** Each event of `path` in turn, from a payment with no evidence, with where the chart says it leads. */
  function walk(path: readonly BankEvent[]): readonly Step[] {
    let world = start();
    let model = startModel;
    const steps: Step[] = [];
    for (const event of path) {
      const happened = happen(world, event);
      const before = model;
      world = happened.world;
      model = move(model, event);
      steps.push({ event, refused: happened.refused, world, before, model });
    }
    return steps;
  }

  /** Whether the step went where the chart says, and a link or replacement was refused exactly where it says nothing. */
  function expectAsCharted(step: Step): void {
    expect(shown(step.world)).toBe(step.model.state);
    if (step.event === "link" || step.event === "relink") {
      expect(step.refused).toBe(bankConfirmationChart[step.before.state][step.event] === undefined);
    }
  }

  const fail = (): never => {
    throw new Error("the walk took no step");
  };

  /** The events that take a payment with no evidence to each state, found by walking the chart from "none". */
  function paths(): Map<BankConfirmation, readonly BankEvent[]> {
    const found = new Map<BankConfirmation, readonly BankEvent[]>([["none", []]]);
    const queue: BankConfirmation[] = ["none"];
    for (const state of queue) {
      for (const event of events) {
        const next = bankConfirmationChart[state][event];
        if (next !== undefined && next !== "previous" && !found.has(next)) {
          found.set(next, [...(found.get(state) ?? []), event]);
          queue.push(next);
        }
      }
    }
    return found;
  }

  it("is the one of the design document", () => {
    expect(bankConfirmationChart).toEqual({
      none: { link: "confirmed" },
      confirmed: { "goes-missing": "to-re-link" },
      "to-re-link": { returns: "previous", relink: "re-linked" },
      "re-linked": { "goes-missing": "to-re-link" },
    });
  });

  it("reaches every state from a payment with no evidence, through the real functions", () => {
    expect([...paths().keys()].sort()).toEqual([...states].sort());
    for (const [state, path] of paths()) {
      expect(shown(walk(path).at(-1)?.world ?? start())).toBe(state);
    }
  });

  /** A way to each state, and the second way to "to re-link", from "re-linked", which it goes back to. */
  const ways = [...paths().values(), ["link", "goes-missing", "relink", "goes-missing"] as const];

  it.each(ways.flatMap((path) => events.map((event) => [path.join(" → ") || "nothing", event, path] as const)))(
    "after %s, %s goes where the chart says, and is refused or changes nothing where it says nothing",
    (_after, event, path) => {
      const [step] = walk([...path, event]).slice(-1);

      expect(step?.event).toBe(event);
      expectAsCharted(step ?? fail());
    },
  );

  it("shows the state the chart gives after any sequence of links, re-reads and replacements", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...events), { maxLength: 12 }), (path) => {
        for (const step of walk(path)) {
          expectAsCharted(step);
        }
      }),
    );
  });

  it("accept-missing-evidence-keeps-payment: never moves the payment, its allocations or the job's totals", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...events), { maxLength: 12 }), (path) => {
        for (const step of walk(path)) {
          expect(withoutEvidence(step.world.ledger)).toEqual(withoutEvidence(friday()));
          expect(jobTotals(step.world.ledger, "contractor", "kitchen")).toEqual(
            jobTotals(friday(), "contractor", "kitchen"),
          );
        }
      }),
    );
  });
});

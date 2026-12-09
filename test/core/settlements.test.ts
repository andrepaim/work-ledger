import { describe, expect, it } from "vitest";
import { recordRefund, withdraw } from "../../src/core/ledger.ts";
import {
  close,
  divergences,
  newSettlement,
  reopen,
  type Settlement,
  type SettlementAction,
  type SettlementState,
  settlementChart,
} from "../../src/core/settlements.ts";
import { perTest } from "../per-test.ts";
import { accepted, allocation, gravelReceipt, ledgerOf, owed, paid, reais, sandReceipt } from "./support.ts";

// The invented Friday, closed as one settlement. Every name, reason and amount is invented.

const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));
const sand = perTest(() => owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } }));
const stage = perTest(() => owed("stage", 5000));
const reimbursed = perTest(() => paid("reimbursed", 800));
const instalment = perTest(() => paid("instalment", 5000));
const toGravel = perTest(() => allocation(reimbursed(), gravel(), 480));
const toSand = perTest(() => allocation(reimbursed(), sand(), 320));
const toStage = perTest(() => allocation(instalment(), stage(), 5000));

const receipts = perTest(() => [gravelReceipt(), sandReceipt()]);
const friday = perTest(() =>
  ledgerOf([reimbursed(), instalment()], [gravel(), sand(), stage()], [toGravel(), toSand(), toStage()], receipts()),
);
const everything = ["gravel", "sand", "stage"];
const lines = perTest(() => [
  { obligation: "gravel", amount: reais(480), allocations: [toGravel()] },
  { obligation: "sand", amount: reais(320), allocations: [toSand()] },
  { obligation: "stage", amount: reais(5000), allocations: [toStage()] },
]);

const opened = perTest(() => newSettlement("friday", "kitchen"));
const closed = perTest(() => accepted(close(friday(), opened(), { revision: 1, obligations: everything })));
const reopened = perTest(() => accepted(reopen(closed(), { revision: 1, reason: "a receipt was counted twice" })));

describe("closing a settlement", () => {
  it("starts open, at revision 1, with nothing closed", () => {
    expect(opened()).toEqual({
      id: "friday",
      job: "kitchen",
      state: "open",
      revision: 1,
      reason: undefined,
      closed: [],
    });
  });

  it("keeps each obligation with what was owed and what was allocated to it at that moment", () => {
    expect(closed()).toEqual({
      id: "friday",
      job: "kitchen",
      state: "closed",
      revision: 1,
      reason: undefined,
      closed: [{ number: 1, reason: undefined, lines: lines() }],
    });
  });

  it("keeps the lines in the order asked for, with only the allocations still in force", () => {
    const withdrawn = accepted(withdraw(friday(), toSand().id));

    expect(accepted(close(withdrawn, opened(), { revision: 1, obligations: ["sand", "gravel"] })).closed).toEqual([
      {
        number: 1,
        reason: undefined,
        lines: [
          { obligation: "sand", amount: reais(320), allocations: [] },
          { obligation: "gravel", amount: reais(480), allocations: [toGravel()] },
        ],
      },
    ]);
  });

  it("refuses to close with nothing in it", () => {
    expect(close(friday(), opened(), { revision: 1, obligations: [] })).toEqual({
      ok: false,
      refusal: { reason: "nothing-to-settle" },
    });
  });

  it("refuses an obligation listed twice", () => {
    expect(close(friday(), opened(), { revision: 1, obligations: ["gravel", "sand", "sand"] })).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "sand" },
    });
  });

  it("refuses an obligation the ledger does not hold, or one of another job", () => {
    const tiles = owed("tiles", 60, { job: "bathroom" });
    const refusal = (id: string) => ({ ok: false, refusal: { reason: "not-in-job", id } });

    expect(close(friday(), opened(), { revision: 1, obligations: ["gravel", "missing"] })).toEqual(refusal("missing"));
    expect(
      close(ledgerOf([], [gravel(), tiles], [], [gravelReceipt()]), opened(), {
        revision: 1,
        obligations: ["gravel", "tiles"],
      }),
    ).toEqual(refusal("tiles"));
  });
});

describe("accept-reopen-is-revision: reopening a closed settlement creates a revision", () => {
  it("opens revision 2 with the reason given", () => {
    expect(reopened().state).toBe("open");
    expect(reopened().revision).toBe(2);
    expect(reopened().reason).toBe("a receipt was counted twice");
  });

  it("keeps the closed version readable, as it was closed", () => {
    expect(reopened().closed).toEqual(closed().closed);
    expect(reopened().closed).toEqual([{ number: 1, reason: undefined, lines: lines() }]);
  });

  it("keeps every closed version, each with the reason it was opened for, when closed again", () => {
    const without = accepted(withdraw(friday(), toSand().id));
    const again = accepted(close(without, reopened(), { revision: 2, obligations: ["gravel", "stage"] }));

    expect(again.state).toBe("closed");
    expect(again.closed).toEqual([
      { number: 1, reason: undefined, lines: lines() },
      { number: 2, reason: "a receipt was counted twice", lines: [lines()[0], lines()[2]] },
    ]);
  });

  it.each(["", "   "])("refuses to reopen without a reason (%j)", (reason) => {
    expect(reopen(closed(), { revision: 1, reason })).toEqual({ ok: false, refusal: { reason: "reason-missing" } });
  });

  it("refuses a change made on an outdated revision, and says the current one", () => {
    const stale = { ok: false, refusal: { reason: "stale-revision", current: 2 } };

    expect(reopen(reopened(), { revision: 1, reason: "again" })).toEqual(stale);
    expect(close(friday(), reopened(), { revision: 1, obligations: everything })).toEqual(stale);
  });

  it("shows no divergence while the ledger still holds what the settlement closed with", () => {
    expect(divergences(friday(), closed())).toEqual([]);
  });

  it("opens a divergence when a refund takes back money a closed settlement counted", () => {
    const withdrawn = accepted(withdraw(friday(), toGravel().id));
    const refunded = accepted(recordRefund(withdrawn, { id: "returned", payment: "reimbursed", amount: reais(480) }));

    expect(divergences(refunded, closed())).toEqual([{ obligation: "gravel", withdrawn: [toGravel()] }]);
  });

  it("shows no divergence for a refund of money the settlement did not count", () => {
    const extra = paid("extra", 50);
    const ledger = ledgerOf(
      [reimbursed(), instalment(), extra],
      [gravel(), sand(), stage()],
      [toGravel(), toSand(), toStage()],
      receipts(),
    );
    const refunded = accepted(recordRefund(ledger, { id: "returned", payment: "extra", amount: reais(50) }));

    expect(divergences(refunded, closed())).toEqual([]);
  });

  it("shows no divergence once the settlement is reopened, since it is being revised", () => {
    const withdrawn = accepted(withdraw(friday(), toGravel().id));

    expect(divergences(withdrawn, reopened())).toEqual([]);
  });

  it("compares with the latest closed version only", () => {
    const without = accepted(withdraw(friday(), toSand().id));
    const again = accepted(close(without, reopened(), { revision: 2, obligations: ["gravel", "stage"] }));

    expect(divergences(without, again)).toEqual([]);
    expect(divergences(accepted(withdraw(without, toStage().id)), again)).toEqual([
      { obligation: "stage", withdrawn: [toStage()] },
    ]);
  });
});

describe("the lifecycle of a settlement", () => {
  const states = Object.keys(settlementChart) as SettlementState[];
  const actions: readonly SettlementAction[] = ["close", "reopen"];
  const reached: Readonly<Record<SettlementState, () => Settlement>> = { open: opened, closed };

  function act(settlement: Settlement, action: SettlementAction) {
    const { revision } = settlement;
    return action === "close"
      ? close(friday(), settlement, { revision, obligations: everything })
      : reopen(settlement, { revision, reason: "a correction" });
  }

  it("is the one of the design document", () => {
    expect(settlementChart).toEqual({ open: { close: "closed" }, closed: { reopen: "open" } });
  });

  it("reaches every state from a new settlement", () => {
    expect(states.sort()).toEqual(["closed", "open"]);
    expect(states.map((state) => reached[state]().state)).toEqual(["closed", "open"]);
  });

  it.each(states.flatMap((state) => actions.map((action) => [state, action] as const)))(
    "from %s, %s goes where the chart says or is refused",
    (state, action) => {
      const outcome = act(reached[state](), action);
      const target = settlementChart[state][action];

      if (target === undefined) {
        expect(outcome).toEqual({ ok: false, refusal: { reason: "not-allowed", state, action } });
      } else {
        expect(accepted(outcome).state).toBe(target);
      }
    },
  );
});

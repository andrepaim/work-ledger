import { describe, expect, it } from "vitest";
import { centavos } from "../../src/core/money.ts";
import {
  isTold,
  type ToldAsked,
  tellAgainRefusal,
  toldAllocationId,
  toldAsked,
  toldId,
  toldProposalOf,
} from "../../src/core/notices.ts";
import type { Change, Proposal } from "../../src/core/proposals.ts";
import { ledgerOf, owed, paid } from "./support.ts";

// What a stored proposal of a payment told in the chat records, told from its id and its changes. Every id and amount
// here is invented.

const notice = { day: "2026-10-25", message: "m-8" } as const;
const put = (id: string, payment = "pix-1"): Change => ({
  kind: "allocate",
  allocation: { id, payment, obligation: `owed:${id}`, amount: centavos(10_00) },
});
const assign = (payment = "pix-1"): Change => ({ kind: "assign-job", payment, job: "cozinha" });

/** A proposal of `id`, suggested, with `changes`. */
const proposal = (id: string, changes: readonly Change[], state: Proposal["state"] = "suggested"): Proposal => ({
  id,
  state,
  version: 1,
  changes,
  decisions: [],
});

describe("accept-payment-told-answered: a proposal of a payment told is told by its id and its changes", () => {
  it("names the proposal by the request, and each allocation by the request, the notice and the part's position", () => {
    expect(toldId("pedido-1")).toBe("told:pedido-1");
    expect([isTold("told:pedido-1"), isTold("settled:told:pedido-1"), isTold("Told:pedido-1")]).toEqual([
      true,
      false,
      false,
    ]);
    expect(toldAllocationId("pedido-1", notice, 2)).toBe('told:["pedido-1","2026-10-25","m-8",2]');
  });

  it("tells what it records: the job it confirms, if it does, and the allocations of one payment, in order", () => {
    const a = put("a");
    const b = put("b");
    const allocations = [a, b].map((change) => (change.kind === "allocate" ? change.allocation : undefined));

    expect(toldAsked(proposal("told:1", [assign(), a, b]))).toEqual({ payment: "pix-1", job: "cozinha", allocations });
    expect(toldAsked(proposal("told:1", [a, b]))).toEqual({ payment: "pix-1", job: undefined, allocations });
  });

  it("is none for another id, no allocation, another change, another payment, or a job of another payment", () => {
    const a = put("a");
    const nothing = [
      proposal("settled:1", [assign(), a]),
      proposal("told:1", [assign()]),
      proposal("told:1", []),
      proposal("told:1", [a, assign()]),
      proposal("told:1", [assign(), assign(), a]),
      proposal("told:1", [a, put("b", "pix-2")]),
      proposal("told:1", [assign("pix-2"), a]),
    ];

    expect(nothing.map(toldAsked)).toEqual(nothing.map(() => undefined));
  });

  it("finds the last proposal of a payment as one notice says it, by the ids of its allocations", () => {
    const ofNotice = (request: string, position: number) => put(toldAllocationId(request, notice, position));
    const first = proposal("told:r1", [ofNotice("r1", 0)], "rejected");
    const last = proposal("told:r2", [assign(), ofNotice("r2", 3)], "confirmed");
    const another = proposal("told:r3", [put(toldAllocationId("r3", { ...notice, message: "m-9" }, 0))]);
    const misnamed = proposal("told:r4", [ofNotice("r5", 0)]);

    expect(toldProposalOf([first, last, another, misnamed], "pix-1", notice, 4)).toBe(last);
    expect(toldProposalOf([first, last], "pix-1", notice, 3)).toBe(first);
    expect(toldProposalOf([first, last], "pix-2", notice, 4)).toBeUndefined();
    expect(toldProposalOf([another, misnamed], "pix-1", notice, 4)).toBeUndefined();
  });

  it("says why confirming again would be refused by the ledger, the job first, and nothing when it would be taken", () => {
    const payment = paid("pix-1", 20, { job: undefined });
    const obligation = owed("owed:a", 10, { job: "cozinha" });
    const ledger = ledgerOf([payment], [obligation]);
    const asked = (job: string | undefined, amount = 10): ToldAsked => ({
      payment: "pix-1",
      job,
      allocations: [
        { id: "a", payment: "pix-1", obligation: "owed:a", amount: centavos(amount * 100) },
        { id: "b", payment: "pix-1", obligation: "owed:a", amount: centavos(1_00) },
      ],
    });
    const once = (job: string | undefined): ToldAsked => ({ ...asked(job), allocations: [asked(job).allocations[0]] });

    expect(tellAgainRefusal(ledger, once("cozinha"))).toBeUndefined();
    expect(tellAgainRefusal(ledger, once(undefined))).toEqual({ reason: "other-job" });
    expect(tellAgainRefusal(ledger, asked("cozinha"))).toEqual({ reason: "exceeds-open-balance", open: 0 });
    expect(tellAgainRefusal(ledger, asked("cozinha", 9))).toBeUndefined();
    expect(tellAgainRefusal(ledgerOf([{ ...payment, job: "sala" }], [obligation]), once("cozinha"))).toEqual({
      reason: "job-already-confirmed",
      job: "sala",
    });
  });
});

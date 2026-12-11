import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import type { Change, Proposal } from "../../src/core/proposals.ts";
import {
  isReimbursed,
  reimburseAgainRefusal,
  reimbursedId,
  reimbursementAsked,
  reimbursementObligationId,
  reimbursementProposalOf,
} from "../../src/core/reimbursements.ts";
import { contractor, gravelItem, sandItem } from "./reimbursement-support.ts";
import { owed } from "./support.ts";

// How a proposal of a reimbursement asked in the chat is told, and what it records. Every name, id and amount here is
// invented.

/** The reimbursement of `item` owed to the contractor, under the request `request`. */
const owedFor = (item: string, request = "pedido-1") =>
  owed(reimbursementObligationId(request), 176.79, {
    debtor: ownSide,
    creditor: contractor.id,
    job: "cozinha",
    purpose: { kind: "reimbursement", item },
  });

/** A proposal of `changes` under `id`, in `state`. */
const proposal = (id: string, changes: readonly Change[], state: Proposal["state"] = "confirmed"): Proposal => ({
  id,
  state,
  version: 2,
  changes,
  decisions: [],
});

describe("accept-reimbursement-answered: a proposal of a reimbursement asked is told by its id and its changes", () => {
  it("names the proposal and the obligation after the request", () => {
    expect([reimbursedId("pedido-1"), reimbursementObligationId("pedido-1")]).toEqual([
      "reimbursed:pedido-1",
      "reimbursement:pedido-1",
    ]);
    expect([isReimbursed("reimbursed:x"), isReimbursed("x:reimbursed:"), isReimbursed("agreed:x")]).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("tells what it records: maybe a person first, then a reimbursement, and nothing else", () => {
    const obligation = owedFor(gravelItem().id);
    const recording = { kind: "record-obligation", obligation } as const;
    const person = { kind: "record-person", person: contractor } as const;

    expect(reimbursementAsked(proposal("reimbursed:a", [recording]))).toEqual({
      registers: undefined,
      obligation,
      item: gravelItem().id,
    });
    expect(reimbursementAsked(proposal("reimbursed:a", [person, recording]))).toEqual({
      registers: contractor,
      obligation,
      item: gravelItem().id,
    });
  });

  it.each([
    ["another id", "agreed:a", [{ kind: "record-obligation", obligation: owedFor("item:a") }]],
    ["no change", "reimbursed:a", []],
    ["only a person", "reimbursed:a", [{ kind: "record-person", person: contractor }]],
    ["a contract", "reimbursed:a", [{ kind: "record-obligation", obligation: owed("c", 1) }]],
    [
      "a change more",
      "reimbursed:a",
      [
        { kind: "record-obligation", obligation: owedFor("item:a") },
        { kind: "record-obligation", obligation: owedFor("item:b", "b") },
      ],
    ],
    [
      "a person after it",
      "reimbursed:a",
      [
        { kind: "record-obligation", obligation: owedFor("item:a") },
        { kind: "record-person", person: contractor },
      ],
    ],
  ] as const)("tells no reimbursement of a proposal with %s", (_what, id, changes) => {
    expect(reimbursementAsked(proposal(id, changes))).toBeUndefined();
  });

  it("finds the last proposal about an item, in whatever state", () => {
    const first = proposal("reimbursed:1", [{ kind: "record-obligation", obligation: owedFor(gravelItem().id, "1") }]);
    const last = proposal(
      "reimbursed:2",
      [{ kind: "record-obligation", obligation: owedFor(gravelItem().id, "2") }],
      "rejected",
    );
    const other = proposal("reimbursed:3", [{ kind: "record-obligation", obligation: owedFor(sandItem().id, "3") }]);

    expect(reimbursementProposalOf([first, last, other], gravelItem().id)).toBe(last);
    expect(reimbursementProposalOf([first, other], "item:none")).toBeUndefined();
  });

  it("refuses to confirm again one that records no person, with someone no longer recorded", () => {
    const recording = { kind: "record-obligation", obligation: owedFor(gravelItem().id) } as const;
    const registering = proposal("reimbursed:a", [{ kind: "record-person", person: contractor }, recording]);

    expect(reimburseAgainRefusal([contractor], proposal("reimbursed:a", [recording]))).toBeUndefined();
    expect(reimburseAgainRefusal([], proposal("reimbursed:a", [recording]))).toEqual({
      reason: "party-not-recorded",
      person: contractor.id,
    });
    expect(
      reimburseAgainRefusal([{ ...contractor, id: "person:other" }], proposal("reimbursed:a", [recording])),
    ).toEqual({ reason: "party-not-recorded", person: contractor.id });
    expect(reimburseAgainRefusal([], registering)).toBeUndefined();
    expect(reimburseAgainRefusal([], proposal("agreed:a", [recording]))).toBeUndefined();
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Change, Proposal, ProposalState } from "../../src/core/proposals.ts";
import { waitingByKind, waitingItemsFor, waitingKindOf, waitingKinds, waits } from "../../src/core/waiting.ts";
import { allocation, bought, owed, paid, reais } from "./support.ts";

// Proposals as the store keeps them, each made of invented changes: their kinds are all that is read here, so the
// changes need not hold together.

/** One invented change of each kind there is, by its kind. */
function changesByKind(): Readonly<Record<Change["kind"], Change>> {
  const evidence = { id: "evidence", payment: "transfer", source: "saldo", transaction: "t-1" } as const;
  const identifier = { kind: "name", value: "deposito exemplo" } as const;
  return {
    "record-item": { kind: "record-item", item: bought("gravel-receipt", 480) },
    "record-payment": { kind: "record-payment", payment: paid("transfer", 800) },
    "record-obligation": { kind: "record-obligation", obligation: owed("stage", 500) },
    allocate: { kind: "allocate", allocation: allocation(paid("transfer", 800), owed("stage", 500), 500) },
    "assign-job": { kind: "assign-job", payment: "transfer", job: "cozinha" },
    withdraw: { kind: "withdraw", allocation: "a" },
    refund: { kind: "refund", refund: { id: "back", payment: "transfer", amount: reais(100) } },
    "link-bank-evidence": { kind: "link-bank-evidence", evidence },
    "relink-bank-evidence": { kind: "relink-bank-evidence", evidence, replaces: "earlier" },
    "record-person": { kind: "record-person", person: { id: "depot", name: "Depósito", identifiers: [identifier] } },
    "add-identifier": { kind: "add-identifier", person: "depot", identifier },
    "remove-identifier": { kind: "remove-identifier", person: "depot", identifier },
    "rename-person": { kind: "rename-person", person: "depot", replaces: "Depósito", name: "Depósito Exemplo" },
  };
}

const peopleKinds = ["record-person", "add-identifier", "remove-identifier", "rename-person"] as const;
const otherLedgerKinds = [
  "record-payment",
  "record-obligation",
  "allocate",
  "assign-job",
  "withdraw",
  "refund",
  "link-bank-evidence",
] as const;

/** A proposal in `state` holding the changes of `kinds`, in that order. */
function proposal(kinds: readonly Change["kind"][], state: ProposalState = "suggested", id = "p"): Proposal {
  const changes = changesByKind();
  return { id, state, version: 1, changes: kinds.map((kind) => changes[kind]), decisions: [] };
}

const nothing = { total: 0, items: 0, payments: 0, asks: 0, people: 0, relinks: 0, others: 0 };

describe("accept-home-waiting: what waits for a decision, counted by kind", () => {
  it("waits only while suggested or left pending", () => {
    expect(waits(proposal(["record-item"], "suggested"))).toBe(true);
    expect(waits(proposal(["record-item"], "pending"))).toBe(true);
    for (const state of ["confirmed", "corrected", "rejected"] as const) {
      expect(waits(proposal(["record-item"], state))).toBe(false);
    }
  });

  it("accept-undo-is-a-decision: waits again, and is counted, once its last decision was undone", () => {
    const undo = (action: "confirm" | "reject" | "defer", at: string) => [
      { id: `${action}-1`, proposal: "p", expectedVersion: 1, author: "owner", at, action },
      { id: "undo-1", proposal: "p", expectedVersion: 2, author: "owner", at, action: "undo" as const },
    ];
    const undone = { ...proposal(["record-item"]), version: 3, decisions: undo("confirm", "2026-12-10T17:05:00.000Z") };

    expect(waits(undone)).toBe(true);
    expect(waitingByKind([undone, { ...undone, decisions: undo("reject", "x") }])).toEqual({
      ...nothing,
      total: 2,
      items: 2,
    });
  });

  it("takes a proposal with an item recorded among its changes for an item read from a receipt, whatever else it holds", () => {
    expect(waitingKindOf(proposal(["record-item"]))).toBe("items");
    expect(waitingKindOf(proposal(["record-obligation", "record-item"]))).toBe("items");
    expect(waitingKindOf(proposal(["record-person", "record-item"]))).toBe("items");
    expect(waitingKindOf(proposal(["relink-bank-evidence", "record-item"]))).toBe("items");
  });

  it.each(peopleKinds)("takes a proposal whose only change is %s for who is who", (kind) => {
    expect(waitingKindOf(proposal([kind]))).toBe("people");
  });

  it("takes a proposal whose changes are all changes to the people for who is who, and one with another change not", () => {
    expect(waitingKindOf(proposal(["record-person", "add-identifier", "rename-person", "remove-identifier"]))).toBe(
      "people",
    );
    expect(waitingKindOf(proposal(["add-identifier", "assign-job"]))).toBe("others");
    expect(waitingKindOf(proposal(["relink-bank-evidence", "add-identifier"]))).toBe("relinks");
  });

  it("takes a proposal that replaces a payment's bank evidence for a payment to re-link, whatever else it holds", () => {
    expect(waitingKindOf(proposal(["relink-bank-evidence"]))).toBe("relinks");
    expect(waitingKindOf(proposal(["withdraw", "relink-bank-evidence"]))).toBe("relinks");
  });

  it.each(otherLedgerKinds)("takes a proposal whose only change is %s for another", (kind) => {
    expect(waitingKindOf(proposal([kind]))).toBe("others");
  });

  it("accept-pairs-in-review: takes the proposal of a payment of a document for a payment, and one of another id or form for another", () => {
    const { "record-person": person, "record-payment": recording, "link-bank-evidence": linking } = changesByKind();
    const payment = {
      kind: "record-payment",
      payment: paid("transfer", 800, { documents: ["a".repeat(64)] }),
    } as const;
    const of = (id: string, changes: readonly Change[], state: ProposalState = "suggested") => ({
      ...proposal([], state, id),
      changes,
    });
    const paying = of("paid:pedido-1", [person, payment, linking]);

    expect(waitingKindOf(paying)).toBe("payments");
    expect(waitingKindOf(of("paid:pedido-2", [payment, linking]))).toBe("payments");
    expect(waitingKindOf(of("pedido-3", [payment, linking]))).toBe("others");
    expect(waitingKindOf(of("paid:pedido-4", [recording, linking]))).toBe("others");
    expect(waitingByKind([paying, of("paid:pedido-5", [payment, linking], "rejected")])).toEqual({
      ...nothing,
      total: 1,
      payments: 1,
    });
  });

  it("accept-reimbursement-in-review: takes the proposal of a reimbursement asked for what the chat asks, and another of its id for another", () => {
    const obligation = owed("reimbursement:pedido-1", 176.79, {
      debtor: "own-side",
      purpose: { kind: "reimbursement", item: "item:a" },
    });
    const of = (id: string, changes: readonly Change[], state: ProposalState = "suggested") => ({
      ...proposal([], state, id),
      changes,
    });
    const asking = of("reimbursed:pedido-1", [{ kind: "record-obligation", obligation }]);

    expect(waitingKindOf(asking)).toBe("asks");
    expect(waitingKindOf(of("reimbursed:pedido-2", [{ kind: "record-obligation", obligation: owed("c", 1) }]))).toBe(
      "others",
    );
    expect(waitingByKind([asking, { ...asking, id: "reimbursed:pedido-3", state: "confirmed" }])).toEqual({
      ...nothing,
      total: 1,
      asks: 1,
    });
  });

  it("takes a proposal with no change for another, not for who is who", () => {
    expect(waitingKindOf(proposal([]))).toBe("others");
  });

  it("counts the proposals that wait, in all and by kind, leaving out those decided", () => {
    const proposals = [
      proposal(["record-item"], "suggested", "a"),
      proposal(["record-item"], "pending", "b"),
      proposal(["record-item"], "confirmed", "c"),
      proposal(["add-identifier"], "suggested", "d"),
      proposal(["record-person", "add-identifier"], "rejected", "e"),
      proposal(["relink-bank-evidence"], "pending", "f"),
      proposal(["relink-bank-evidence"], "corrected", "g"),
      proposal(["assign-job"], "suggested", "h"),
      proposal(["record-item", "allocate"], "suggested", "i"),
    ];

    expect(waitingByKind(proposals)).toEqual({
      total: 6,
      items: 3,
      payments: 0,
      asks: 0,
      people: 1,
      relinks: 1,
      others: 1,
    });
    expect(waitingByKind([])).toEqual(nothing);
    expect(waitingByKind(proposals.filter((each) => !waits(each)))).toEqual(nothing);
  });

  it("puts every waiting proposal in exactly one kind, the first that fits, and counts none decided", () => {
    const kinds = Object.keys(changesByKind()) as Change["kind"][];
    const someProposal = fc
      .record({
        kinds: fc.array(fc.constantFrom(...kinds), { maxLength: 5 }),
        state: fc.constantFrom<ProposalState>("suggested", "pending", "confirmed", "corrected", "rejected"),
      })
      .map(({ kinds: held, state }) => proposal(held, state));

    fc.assert(
      fc.property(fc.array(someProposal, { maxLength: 12 }), (proposals) => {
        const waiting = proposals.filter((each) => each.state === "suggested" || each.state === "pending");
        const counted = waitingByKind(proposals);
        const fits = (each: Proposal) => {
          const held = each.changes.map((change) => change.kind);
          if (held.includes("record-item")) {
            return "items";
          }
          if (held.length > 0 && held.every((kind) => (peopleKinds as readonly string[]).includes(kind))) {
            return "people";
          }
          return held.includes("relink-bank-evidence") ? "relinks" : "others";
        };

        expect(counted.total).toBe(waiting.length);
        expect(waitingKinds.map((kind) => counted[kind]).reduce((left, right) => left + right, 0)).toBe(waiting.length);
        for (const kind of waitingKinds) {
          expect(counted[kind]).toBe(waiting.filter((each) => fits(each) === kind).length);
        }
      }),
    );
  });
});

describe("accept-job-waiting-items: how many proposals of an item of a job wait for a decision", () => {
  /** A proposal in `state` that records an item of each job of `jobs`, in that order, then the changes of `more`. */
  const itemsOf = (id: string, jobs: readonly string[], state: ProposalState = "suggested", more: Change[] = []) => ({
    ...proposal([], state, id),
    changes: [
      ...jobs.map((job, index): Change => ({ kind: "record-item", item: bought(`${id}-${index}`, 10, { job }) })),
      ...more,
    ],
  });

  it("counts each proposal that waits, suggested or left pending, with an item of the job among its changes, once", () => {
    const proposals = [
      itemsOf("a", ["kitchen"]),
      itemsOf("b", ["kitchen"], "pending"),
      itemsOf("c", ["bathroom", "kitchen", "kitchen"]),
      itemsOf("d", ["bathroom"]),
      itemsOf("e", ["kitchen"], "suggested", [changesByKind().allocate]),
      proposal(["assign-job"], "suggested", "f"),
    ];

    expect(waitingItemsFor(proposals, "kitchen")).toBe(4);
    expect(waitingItemsFor(proposals, "bathroom")).toBe(2);
    expect(waitingItemsFor(proposals, "garden")).toBe(0);
    expect(waitingItemsFor([], "kitchen")).toBe(0);
  });

  it("counts no proposal decided, confirmed, corrected or rejected", () => {
    const decided = (["confirmed", "corrected", "rejected"] as const).map((state) =>
      itemsOf(state, ["kitchen"], state),
    );

    expect(waitingItemsFor(decided, "kitchen")).toBe(0);
    expect(waitingItemsFor([...decided, itemsOf("waits", ["kitchen"])], "kitchen")).toBe(1);
  });
});

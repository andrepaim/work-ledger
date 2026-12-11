import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Agreement,
  agreeAgainRefusal,
  agreedId,
  agreedObligation,
  agreedParty,
  agreedUnder,
  agreementAsked,
  agreementOf,
  agreeWith,
  isAgreement,
  isSettling,
  maySettle,
  type Settling,
  settleAgainRefusal,
  settledId,
  settledUnder,
  settlementAsked,
  settlementOf,
  settlementProposalOf,
  settleWith,
} from "../../src/core/agreements.ts";
import { emptyBank } from "../../src/core/bank.ts";
import {
  type Allocation,
  available,
  emptyLedger,
  type Ledger,
  type Obligation,
  openBalance,
  ownSide,
  type Payment,
  recordRefund,
  removeItem,
} from "../../src/core/ledger.ts";
import type { Person } from "../../src/core/people.ts";
import { type Books, type Change, decide, type Proposal, suggest } from "../../src/core/proposals.ts";
import { paymentJob } from "../../src/core/totals.ts";
import { perTest } from "../per-test.ts";
import { hashOf } from "./conversation-support.ts";
import { accepted, allocation, bought, ledgerOf, owed, paid, reais } from "./support.ts";

// Saying what was agreed with a person, as the owner does from their page: an invented supplier and client, invented
// amounts, jobs and requests. Every id, name, amount and instant is invented.

const at = "2026-12-10T17:05:00.000Z";

const cement: Person = { id: "person:cimento", name: "Casa do Cimento", identifiers: [] };
const client: Person = { id: "person:cliente", name: "Cliente Inventado", identifiers: [] };

/** Books with the two people recorded, an obligation of another job in the ledger, and `proposals`. */
const booksWith = (proposals: readonly Proposal[] = []): Books => ({
  ledger: { ...emptyLedger, obligations: [owed("other", 10)] },
  bank: emptyBank,
  people: [cement, client],
  proposals,
});

/** An agreement with `person`, `payer` paying R$ 5.000,00 for the kitchen, under `request`. */
const agreement = (fields: Partial<Agreement> = {}): Agreement => ({
  person: client,
  payer: "person",
  amount: reais(5000),
  job: "cozinha",
  request: "pedido-1",
  author: "owner",
  at,
  ...fields,
});

/** The books after `agreement`, checked to be taken. */
function agreedIn(books: Books, asked: Agreement): Books {
  const outcome = agreeWith(books, asked);
  if (!outcome.ok) {
    throw new Error(`the agreement is refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return outcome.value;
}

describe("accept-agree-from-screen: what was agreed with a person is one proposal, confirmed at once by the owner", () => {
  it("records, when the person pays, the person owing the business's own side for the contract, under an id of the request", () => {
    const before = booksWith();
    const after = agreedIn(before, agreement());
    const obligation: Obligation = {
      id: "agreement:pedido-1",
      debtor: "person:cliente",
      creditor: ownSide,
      amount: reais(5000),
      job: "cozinha",
      purpose: { kind: "contract" },
    };

    expect(after).toEqual({
      ...before,
      ledger: { ...before.ledger, obligations: [owed("other", 10), obligation] },
      proposals: [
        {
          id: "agreed:pedido-1",
          state: "confirmed",
          version: 2,
          changes: [{ kind: "record-obligation", obligation }],
          decisions: [
            { id: "pedido-1", proposal: "agreed:pedido-1", expectedVersion: 1, author: "owner", at, action: "confirm" },
          ],
        },
      ],
    });
  });

  it("records, when the business pays, its own side owing the person for a service", () => {
    expect(
      agreedObligation(agreement({ person: cement, payer: "own-side", amount: reais(1200), job: "banheiro" })),
    ).toEqual({
      id: "agreement:pedido-1",
      debtor: ownSide,
      creditor: "person:cimento",
      amount: reais(1200),
      job: "banheiro",
      purpose: { kind: "service" },
    });
  });

  it("tells an agreement's id from any other, by the form agreedId gives, at its start only", () => {
    expect(agreedId("pedido-7")).toBe("agreed:pedido-7");
    expect(isAgreement("agreed:pedido-7")).toBe(true);
    for (const id of ["renamed:pedido-7", "x-agreed:pedido-7", "pedido-7", "agreed"]) {
      expect([id, isAgreement(id)]).toEqual([id, false]);
    }
  });

  it("takes the same request again, with the same values, as nothing new to do", () => {
    const once = agreedIn(booksWith(), agreement());

    expect(agreeWith(once, agreement())).toEqual({ ok: true, value: once });
  });

  it("refuses the same request again with other values as a duplicate, writing nothing", () => {
    const once = agreedIn(booksWith(), agreement());

    for (const fields of [{ amount: reais(5001) }, { payer: "own-side" as const }, { job: "banheiro" }]) {
      expect(agreeWith(once, agreement(fields))).toEqual({
        ok: false,
        refusal: { reason: "duplicate-id", id: "agreed:pedido-1" },
      });
    }
  });

  it("refuses the same request again once undone, its question waiting, and takes a new request", () => {
    const once = agreedIn(booksWith(), agreement());
    const undone = decide(once, {
      id: "desfazer-1",
      proposal: "agreed:pedido-1",
      expectedVersion: 2,
      author: "owner",
      at,
      action: "undo",
    });
    if (!undone.ok) {
      throw new Error("the undo is refused");
    }

    expect(undone.value.ledger).toEqual(booksWith().ledger);
    expect(agreeWith(undone.value, agreement())).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "agreed:pedido-1" },
    });
    expect(agreedIn(undone.value, agreement({ request: "pedido-2" })).ledger.obligations).toHaveLength(2);
  });

  it("refuses, writing nothing, an obligation the ledger refuses: one under the id the request gives, kept already", () => {
    const books = { ...booksWith(), ledger: { ...emptyLedger, obligations: [owed("agreement:pedido-1", 10)] } };

    expect(agreeWith(books, agreement())).toEqual({
      ok: false,
      refusal: {
        reason: "change-refused",
        index: 0,
        refusal: { reason: "duplicate-id", id: "agreement:pedido-1" },
      },
    });
  });

  it("for any person, payer, amount and job, records exactly one obligation more, between the person and the business's own side, which an undo takes out", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(cement, client),
        fc.constantFrom("person" as const, "own-side" as const),
        fc.integer({ min: 1, max: 100_000_000_00 }),
        fc.string({ minLength: 1 }),
        (person, payer, amount, job) => {
          const before = booksWith();
          const after = agreedIn(before, agreement({ person, payer, amount: reais(amount / 100), job }));
          const [added] = after.ledger.obligations.slice(1);

          expect(after.ledger.obligations).toHaveLength(2);
          expect([added?.debtor, added?.creditor].toSorted()).toEqual([person.id, ownSide].toSorted());
          expect(added && agreedParty(added)).toBe(person.id);
          expect(after.people).toBe(before.people);
          const undone = decide(after, {
            id: "desfazer",
            proposal: "agreed:pedido-1",
            expectedVersion: 2,
            author: "owner",
            at,
            action: "undo",
          });
          expect(undone.ok && undone.value.ledger).toEqual(before.ledger);
        },
      ),
    );
  });
});

describe("accept-agreements-shown: an agreement is found again by its request, by its person, and as a question", () => {
  /** A proposal under `id` of one change that records `obligation`, in `state`. */
  const proposal = (id: string, obligation: Obligation, state: Proposal["state"] = "confirmed"): Proposal => ({
    id,
    state,
    version: 2,
    changes: [{ kind: "record-obligation", obligation }],
    decisions: [],
  });
  const owing = owed("o", 10, { debtor: client.id, creditor: ownSide });
  const owed2 = owed("p", 20, { debtor: ownSide, creditor: client.id });

  it("gives the obligation of an agreement whose id is an agreement's and whose one change records one, and none else", () => {
    expect(agreementAsked(proposal("agreed:x", owing))).toBe(owing);
    expect(agreementAsked(proposal("renamed:x", owing))).toBeUndefined();
    expect(
      agreementAsked({
        ...proposal("agreed:x", owing),
        changes: [
          { kind: "record-obligation", obligation: owing },
          { kind: "record-obligation", obligation: owed2 },
        ],
      }),
    ).toBeUndefined();
    expect(
      agreementAsked({ ...proposal("agreed:x", owing), changes: [{ kind: "withdraw", allocation: "a" }] }),
    ).toBeUndefined();
    expect(agreementAsked({ ...proposal("agreed:x", owing), changes: [] })).toBeUndefined();
  });

  it("finds the obligation of a request only while its proposal is confirmed", () => {
    expect(agreedUnder([proposal("agreed:r", owing)], "r")).toBe(owing);
    for (const state of ["suggested", "pending", "rejected", "corrected"] as const) {
      expect(agreedUnder([proposal("agreed:r", owing, state)], "r")).toBeUndefined();
    }
    expect(agreedUnder([proposal("agreed:r", owing)], "s")).toBeUndefined();
  });

  it("names the person of either side, never the business's own", () => {
    expect(agreedParty(owing)).toBe(client.id);
    expect(agreedParty(owed2)).toBe(client.id);
  });

  it("finds the last confirmed agreement with the person, never one that waits or was refused, nor one with someone else", () => {
    const first = proposal("agreed:1", owing);
    const second = proposal("agreed:2", owed2);
    const waiting = proposal("agreed:3", owing, "suggested");
    const refused = proposal("agreed:4", owing, "rejected");
    const other = proposal("agreed:5", owed("q", 30, { debtor: cement.id, creditor: ownSide }));
    const notByHand = proposal("outra", owing);

    expect(agreementOf([first, second, waiting, refused, other, notByHand], client.id)).toBe(second);
    expect(agreementOf([first, waiting, refused, other], client.id)).toBe(first);
    expect(agreementOf([waiting, refused, notByHand], client.id)).toBeUndefined();
    expect(agreementOf([first, other], cement.id)).toBe(other);
  });

  it("refuses to confirm again an agreement whose person is no longer recorded, and nothing else", () => {
    const books = suggest(booksWith(), { id: "agreed:r", changes: [{ kind: "record-obligation", obligation: owing }] });
    if (!books.ok) {
      throw new Error("the suggestion is refused");
    }
    const [suggested] = books.value.proposals;
    if (suggested === undefined) {
      throw new Error("no proposal");
    }

    expect(agreeAgainRefusal([cement, client], suggested)).toBeUndefined();
    expect(agreeAgainRefusal([cement], suggested)).toEqual({ reason: "party-not-recorded", person: client.id });
    expect(agreeAgainRefusal([], proposal("outra", owing))).toBeUndefined();
  });
});

// A payment said to be of an agreement: the business owes the supplier Casa do Cimento R$ 1.200,00 for the kitchen, and
// paid them R$ 480,00 by a transfer whose receipt is the evidence of an item of the kitchen.

/** The receipt's content, the evidence of the kitchen's item and the document of the transfer. */
const receipt = hashOf(1);

/** What the business owes the supplier for the kitchen, as an agreement records it. */
const owing = perTest(() =>
  owed("agreement:a", 1200, { debtor: ownSide, creditor: cement.id, job: "cozinha", purpose: { kind: "service" } }),
);

/** The transfer to the supplier, confirmed to no job, its receipt the kitchen's item's evidence, unless `fields` say. */
const transfer = (fields: Partial<Payment> = {}) =>
  paid("pix", 480, { payer: ownSide, receiver: cement.id, job: undefined, documents: [receipt], ...fields });

/** The ledger of the kitchen's item, the payments `payments` and the obligations `obligations`. */
const settlingLedger = (
  payments: readonly Payment[] = [transfer()],
  obligations: readonly Obligation[] = [owing()],
  allocations: readonly Allocation[] = [],
): Ledger =>
  ledgerOf(payments, obligations, allocations, [bought("item", 480, { job: "cozinha", evidence: [receipt] })]);

/** Books holding `ledger`, the two people recorded and `proposals`. */
const settlingBooks = (ledger: Ledger = settlingLedger(), proposals: readonly Proposal[] = []): Books => ({
  ledger,
  bank: emptyBank,
  people: [cement, client],
  proposals,
});

/** The transfer said of the agreement under `request`, as the ledger of `books` keeps both. */
const settling = (books: Books, request = "pedido-9", fields: Partial<Settling> = {}): Settling => ({
  payment: books.ledger.payments.find(({ id }) => id === "pix") as Payment,
  obligation: books.ledger.obligations.find(({ id }) => id === "agreement:a") as Obligation,
  request,
  author: "owner",
  at,
  ...fields,
});

describe("accept-may-settle: a payment may be of an agreement of its parties, with something of it left, of the agreement's job or none", () => {
  it("lets a payment from the agreement's debtor to its creditor, with something available, be of an agreement with something open", () => {
    const ledger = settlingLedger();

    expect(maySettle(ledger, transfer(), owing())).toBe(true);
    expect(maySettle(ledger, transfer({ job: "cozinha" }), owing())).toBe(true);
    expect(maySettle(ledger, transfer({ documents: [] }), owing())).toBe(true);
  });

  it("refuses a payment between other parties, or the other way round", () => {
    const ledger = settlingLedger();

    for (const fields of [
      { payer: client.id },
      { receiver: client.id },
      { payer: cement.id, receiver: ownSide },
    ] satisfies Partial<Payment>[]) {
      expect([fields, maySettle(ledger, transfer(fields), owing())]).toEqual([fields, false]);
    }
  });

  it("refuses a payment that counts for another job, through its own job or through its document's item", () => {
    const ledger = settlingLedger();
    const elsewhere = ledgerOf(
      [transfer()],
      [owing()],
      [],
      [bought("item", 480, { job: "banheiro", evidence: [receipt] })],
    );

    expect(maySettle(ledger, transfer({ job: "banheiro" }), owing())).toBe(false);
    expect(paymentJob(elsewhere, transfer())).toBe("banheiro");
    expect(maySettle(elsewhere, transfer(), owing())).toBe(false);
    expect(maySettle(accepted(removeItem(elsewhere, "item")), transfer(), owing())).toBe(true);
  });

  it("refuses a payment with nothing left available, refunded or put elsewhere, and an agreement with nothing open", () => {
    const other = owed("other", 480, { debtor: ownSide, creditor: cement.id, job: "cozinha" });
    const assigned = transfer({ job: "cozinha" });
    const putElsewhere = settlingLedger([assigned], [owing(), other], [allocation(assigned, other, 480)]);
    const refunded = accepted(recordRefund(settlingLedger(), { id: "back", payment: "pix", amount: reais(480) }));
    const small = owed("agreement:a", 480, { ...owing(), amount: reais(480) });
    const big = transfer({ amount: reais(2000), job: "cozinha" });
    const settledLedger = settlingLedger(
      [big, transfer({ id: "second", job: "cozinha" })],
      [small],
      [allocation(big, small, 480)],
    );

    expect(maySettle(putElsewhere, assigned, owing())).toBe(false);
    expect(maySettle(refunded, transfer(), owing())).toBe(false);
    expect(available(settledLedger, big)).toBe(reais(1520));
    expect(openBalance(settledLedger, small)).toBe(0);
    expect(maySettle(settledLedger, big, small)).toBe(false);
  });
});

describe("accept-settle-from-screen: a payment said of an agreement is one proposal, confirmed at once by the owner", () => {
  it("confirms the payment's job to the agreement's when it had none, then puts all of it towards the agreement, under ids of the request", () => {
    const before = settlingBooks();
    const after = settleWith(before, settling(before));
    const changes: readonly Change[] = [
      { kind: "assign-job", payment: "pix", job: "cozinha" },
      {
        kind: "allocate",
        allocation: { id: "settlement:pedido-9", payment: "pix", obligation: "agreement:a", amount: reais(480) },
      },
    ];

    expect(after).toEqual({
      ok: true,
      value: {
        ...before,
        ledger: {
          ...before.ledger,
          payments: [transfer({ job: "cozinha" })],
          allocations: [{ id: "settlement:pedido-9", payment: "pix", obligation: "agreement:a", amount: reais(480) }],
        },
        proposals: [
          {
            id: "settled:pedido-9",
            state: "confirmed",
            version: 2,
            changes,
            decisions: [
              {
                id: "pedido-9",
                proposal: "settled:pedido-9",
                expectedVersion: 1,
                author: "owner",
                at,
                action: "confirm",
              },
            ],
          },
        ],
      },
    });
  });

  it("confirms no job of a payment confirmed to the agreement's already, and puts only what the agreement has open", () => {
    const before = settlingBooks(settlingLedger([transfer({ job: "cozinha", amount: reais(2000) })]));
    const after = accepted(settleWith(before, settling(before)));

    expect(after.proposals[0]?.changes).toEqual([
      {
        kind: "allocate",
        allocation: { id: "settlement:pedido-9", payment: "pix", obligation: "agreement:a", amount: reais(1200) },
      },
    ]);
    expect(openBalance(after.ledger, owing())).toBe(0);
    expect(available(after.ledger, transfer({ job: "cozinha", amount: reais(2000) }))).toBe(reais(800));
  });

  it("puts only what the payment has available when part of it went elsewhere", () => {
    const other = owed("other", 300, { debtor: ownSide, creditor: cement.id, job: "cozinha" });
    const assigned = transfer({ job: "cozinha" });
    const before = settlingBooks(settlingLedger([assigned], [owing(), other], [allocation(assigned, other, 300)]));

    expect(accepted(settleWith(before, settling(before))).ledger.allocations.at(-1)?.amount).toBe(reais(180));
  });

  it("tells a settlement's id from any other, by the form settledId gives, at its start only", () => {
    expect(settledId("pedido-7")).toBe("settled:pedido-7");
    expect(isSettling("settled:pedido-7")).toBe(true);
    for (const id of ["agreed:pedido-7", "x-settled:pedido-7", "pedido-7", "settled"]) {
      expect([id, isSettling(id)]).toEqual([id, false]);
    }
  });

  it("takes the same request again, for the same payment and agreement, as nothing new to do, though nothing is left of either", () => {
    const before = settlingBooks();
    const once = accepted(settleWith(before, settling(before)));

    expect(settleWith(once, settling(once))).toEqual({ ok: true, value: once });
  });

  it("refuses, writing nothing, a payment that may not be of the agreement, and the same request for another payment", () => {
    const before = settlingBooks(settlingLedger([transfer(), transfer({ id: "other" })]));
    const once = accepted(settleWith(before, settling(before)));
    const elsewhere = settlingBooks(settlingLedger([transfer({ job: "banheiro" })]));
    const otherPayment = once.ledger.payments.find(({ id }) => id === "other") as Payment;

    expect(settleWith(elsewhere, settling(elsewhere))).toEqual({ ok: false, refusal: { reason: "may-not-settle" } });
    expect(settleWith(once, settling(once, "pedido-10"))).toEqual({ ok: false, refusal: { reason: "may-not-settle" } });
    expect(settleWith(once, settling(once, "pedido-9", { payment: otherPayment }))).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "settled:pedido-9" },
    });
  });

  it("refuses the same request again once undone, its question waiting, and takes a new request", () => {
    const before = settlingBooks();
    const once = accepted(settleWith(before, settling(before)));
    const undone = accepted(
      decide(once, {
        id: "desfazer-1",
        proposal: "settled:pedido-9",
        expectedVersion: 2,
        author: "owner",
        at,
        action: "undo",
      }),
    );

    expect(undone.ledger).toEqual(before.ledger);
    expect(settleWith(undone, settling(undone))).toEqual({
      ok: false,
      refusal: { reason: "duplicate-id", id: "settled:pedido-9" },
    });
    expect(accepted(settleWith(undone, settling(undone, "pedido-10"))).ledger).toEqual({
      ...once.ledger,
      allocations: [{ id: "settlement:pedido-10", payment: "pix", obligation: "agreement:a", amount: reais(480) }],
    });
  });

  it("refuses, writing nothing, what the engine refuses: an allocation under the id the request gives, kept already", () => {
    const assigned = transfer({ job: "cozinha", amount: reais(2000) });
    const ledger = settlingLedger([assigned], [owing()], [allocation(assigned, owing(), 10, "settlement:pedido-9")]);
    const before = settlingBooks(ledger);

    expect(settleWith(before, settling(before))).toEqual({
      ok: false,
      refusal: { reason: "change-refused", index: 0, refusal: { reason: "duplicate-id", id: "settlement:pedido-9" } },
    });
  });

  it("for any payment and agreement of the same parties, puts the lesser of what is available and open, which an undo takes back", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 1, max: 5000 }),
        fc.constantFrom("cozinha", undefined),
        (paying, owed2, job) => {
          const payment = transfer({ amount: reais(paying), job });
          const agreement = owed("agreement:a", owed2, { ...owing(), amount: reais(owed2) });
          const before = settlingBooks(settlingLedger([payment], [agreement]));
          const after = accepted(settleWith(before, settling(before)));
          const kept = after.ledger.payments[0] as Payment;

          expect(after.ledger.allocations.map(({ amount }) => amount)).toEqual([reais(Math.min(paying, owed2))]);
          expect(kept.job).toBe("cozinha");
          expect(Math.min(available(after.ledger, kept), openBalance(after.ledger, agreement))).toBe(0);
          const undone = decide(after, {
            id: "desfazer",
            proposal: "settled:pedido-9",
            expectedVersion: 2,
            author: "owner",
            at,
            action: "undo",
          });
          expect(undone.ok && undone.value.ledger).toEqual(before.ledger);
        },
      ),
    );
  });
});

describe("accept-settled-shown: a payment said of an agreement is found again by its request, its person, its pair and as a question", () => {
  const allocated: Allocation = { id: "settlement:r", payment: "pix", obligation: "agreement:a", amount: reais(480) };
  /** A proposal under `id` of `changes`, in `state`. */
  const proposal = (id: string, changes: readonly Change[], state: Proposal["state"] = "confirmed"): Proposal => ({
    id,
    state,
    version: 2,
    changes,
    decisions: [],
  });
  const assign: Change = { kind: "assign-job", payment: "pix", job: "cozinha" };
  const put: Change = { kind: "allocate", allocation: allocated };

  it("gives what a settlement asks, its allocation and the job it confirms first, and nothing for any other proposal", () => {
    expect(settlementAsked(proposal("settled:r", [assign, put]))).toEqual({ allocation: allocated, job: "cozinha" });
    expect(settlementAsked(proposal("settled:r", [put]))).toEqual({ allocation: allocated, job: undefined });
    for (const changes of [
      [],
      [assign],
      [put, assign],
      [assign, put, put],
      [{ kind: "assign-job", payment: "other", job: "cozinha" }, put],
      [{ kind: "withdraw", allocation: "x" }, put],
    ] satisfies Change[][]) {
      expect([changes, settlementAsked(proposal("settled:r", changes))]).toEqual([changes, undefined]);
    }
    expect(settlementAsked(proposal("agreed:r", [put]))).toBeUndefined();
  });

  it("finds the allocation of a request only while its proposal is confirmed", () => {
    expect(settledUnder([proposal("settled:r", [assign, put])], "r")).toBe(allocated);
    for (const state of ["suggested", "pending", "rejected", "corrected"] as const) {
      expect(settledUnder([proposal("settled:r", [put], state)], "r")).toBeUndefined();
    }
    expect(settledUnder([proposal("settled:r", [put])], "s")).toBeUndefined();
  });

  it("finds the last confirmed settlement with the person, by the agreement its allocation names, never one that waits", () => {
    const ledger = settlingLedger(
      [transfer()],
      [owing(), owed("theirs", 10, { debtor: client.id, creditor: ownSide })],
    );
    const first = proposal("settled:1", [put]);
    const second = proposal("settled:2", [{ kind: "allocate", allocation: { ...allocated, id: "s2" } }]);
    const waiting = proposal("settled:3", [put], "suggested");
    const other = proposal("settled:4", [{ kind: "allocate", allocation: { ...allocated, obligation: "theirs" } }]);
    const gone = proposal("settled:5", [{ kind: "allocate", allocation: { ...allocated, obligation: "gone" } }]);

    expect(settlementOf([first, second, waiting, other, gone], ledger, cement.id)).toBe(second);
    expect(settlementOf([first, waiting], ledger, cement.id)).toBe(first);
    expect(settlementOf([waiting, gone], ledger, cement.id)).toBeUndefined();
    expect(settlementOf([first, other], ledger, client.id)).toBe(other);
  });

  it("finds the last proposal, in any state, that says a payment is of an agreement", () => {
    const first = proposal("settled:1", [put]);
    const waiting = proposal("settled:2", [assign, put], "suggested");
    const other = proposal("settled:3", [{ kind: "allocate", allocation: { ...allocated, payment: "other" } }]);
    const elsewhere = proposal("settled:4", [{ kind: "allocate", allocation: { ...allocated, obligation: "x" } }]);

    expect(settlementProposalOf([first, waiting, other, elsewhere], "pix", "agreement:a")).toBe(waiting);
    expect(settlementProposalOf([first, other], "pix", "agreement:a")).toBe(first);
    expect(settlementProposalOf([other, elsewhere, proposal("agreed:x", [put])], "pix", "agreement:a")).toBeUndefined();
  });

  it("refuses to confirm again a settlement whose payment may not be of the agreement any more, or is gone, and nothing else", () => {
    const waiting = proposal("settled:r", [assign, put], "suggested");
    const refusal = { reason: "may-not-settle", allocation: "settlement:r" };
    const elsewhere = settlingLedger([transfer({ job: "banheiro" })]);

    expect(settleAgainRefusal(settlingLedger(), waiting)).toBeUndefined();
    expect(settleAgainRefusal(elsewhere, waiting)).toEqual(refusal);
    expect(settleAgainRefusal(settlingLedger([], [owing()]), waiting)).toEqual(refusal);
    expect(settleAgainRefusal(settlingLedger([transfer()], []), waiting)).toEqual(refusal);
    expect(settleAgainRefusal(elsewhere, proposal("agreed:r", [put]))).toBeUndefined();
  });

  it("looks at the settlement's own payment and agreement, not the first the ledger keeps", () => {
    const waiting = proposal("settled:r", [assign, put], "suggested");
    const refusal = { reason: "may-not-settle", allocation: "settlement:r" };
    const other = transfer({ id: "other" });
    const big = transfer({ id: "big", job: "cozinha", amount: reais(5000) });
    const otherOwing = owed("other-owing", 100, { debtor: ownSide, creditor: cement.id, job: "cozinha" });

    expect(settleAgainRefusal(settlingLedger([other, transfer({ job: "banheiro" })]), waiting)).toEqual(refusal);
    expect(
      settleAgainRefusal(
        settlingLedger([big, transfer()], [otherOwing, owing()], [allocation(big, owing(), 1200)]),
        waiting,
      ),
    ).toEqual(refusal);
  });
});

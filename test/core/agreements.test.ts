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
} from "../../src/core/agreements.ts";
import { emptyBank } from "../../src/core/bank.ts";
import { emptyLedger, type Obligation, ownSide } from "../../src/core/ledger.ts";
import type { Person } from "../../src/core/people.ts";
import { type Books, decide, type Proposal, suggest } from "../../src/core/proposals.ts";
import { owed, reais } from "./support.ts";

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

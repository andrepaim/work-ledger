import { describe, expect, it } from "vitest";
import { agreeWith } from "../../src/core/agreements.ts";
import { emptyBank } from "../../src/core/bank.ts";
import { type Cash, cashAsked, cashOf, recordCash } from "../../src/core/cash.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import { paymentDay } from "../../src/core/document-payments.ts";
import {
  available,
  emptyLedger,
  openBalance,
  ownSide,
  type Payment,
  recordPayment,
  removePayment,
} from "../../src/core/ledger.ts";
import { type Books, decide } from "../../src/core/proposals.ts";
import { waitingByKind } from "../../src/core/waiting.ts";
import { accepted, reais } from "./support.ts";

const person = { id: "invented", name: "Loja Inventada", identifiers: [] };
const at = "2026-01-10T12:00:00.000Z";
const empty: Books = { ledger: emptyLedger, people: [person], proposals: [], bank: emptyBank };
const asked: Cash = {
  person,
  payer: "own-side",
  job: "cozinha",
  amount: reais(500),
  day: "2026-01-09",
  author: "owner",
  request: "cash-1",
  at,
  obligation: undefined,
};
const expected: Payment = {
  id: "cash-payment:cash-1",
  payer: ownSide,
  receiver: person.id,
  job: "cozinha",
  amount: reais(500),
  origin: "statement",
  statedDay: "2026-01-09",
  documents: [],
};
const undo = (books: Books) =>
  accepted(
    decide(books, { action: "undo", author: "owner", id: "undo-1", proposal: "cash:cash-1", expectedVersion: 2, at }),
  );

describe("accept-cash: recording cash immediately as a declared payment", () => {
  it("records only the payment and decision, repeats unchanged, and undoes them", () => {
    const paid = accepted(recordCash(empty, asked));
    expect(paid.ledger).toEqual({ ...emptyLedger, payments: [expected] });
    expect(paid.bank).toBe(empty.bank);
    const proposal = paid.proposals[0];
    if (!proposal) {
      throw new Error("cash proposal missing");
    }
    expect(proposal).toMatchObject({
      id: "cash:cash-1",
      state: "confirmed",
      version: 2,
      decisions: [{ id: asked.request, author: "owner", at, action: "confirm" }],
    });
    expect(cashAsked(proposal)).toEqual(expected);
    expect(cashAsked({ ...proposal, id: "another:cash-1" })).toBeUndefined();
    expect(cashAsked({ ...proposal, changes: [] })).toBeUndefined();
    expect(cashOf(paid.proposals, person.id)).toBe(proposal);
    expect(cashOf(paid.proposals, "missing")).toBeUndefined();
    expect(paymentDay(paid.ledger, paid.bank, expected.id, jobTimeZone)).toBe(asked.day);
    expect(accepted(recordCash(paid, asked))).toBe(paid);
    for (const fields of [
      { day: "2026-01-10" },
      { payer: "person" as const },
      { amount: reais(1) },
      { job: "outro" },
      { person: { ...person, id: "other" } },
    ]) {
      expect(recordCash(paid, { ...asked, ...fields }).ok).toBe(false);
    }
    const undone = undo(paid);
    expect(waitingByKind(paid.proposals).total).toBe(0);
    expect(waitingByKind(undone.proposals)).toMatchObject({ total: 1, payments: 1, others: 0 });
    expect(undone.ledger).toEqual(emptyLedger);
    expect(cashOf(undone.proposals, person.id)).toBeUndefined();
    expect(recordCash(undone, asked).ok).toBe(false);
  });
  it.each([
    [300, 200, 0],
    [700, 0, 200],
    [500, 0, 0],
  ])("receives money against an agreement of %s and leaves the excess available", (owed, remaining, open) => {
    const incoming = { ...asked, payer: "person" as const };
    const books = accepted(agreeWith(empty, { ...incoming, request: "contract", amount: reais(owed) }));
    const obligation = books.ledger.obligations[0];
    if (!obligation) {
      throw new Error("agreement missing");
    }
    const cash = { ...incoming, obligation };
    const paid = accepted(recordCash(books, cash));
    const payment = { ...expected, payer: person.id, receiver: ownSide };
    expect(paid.ledger.payments).toEqual([payment]);
    expect(paid.ledger.allocations).toEqual([
      {
        id: "cash-allocation:cash-1",
        payment: payment.id,
        obligation: obligation.id,
        amount: reais(Math.min(500, owed)),
      },
    ]);
    expect(openBalance(paid.ledger, obligation)).toBe(reais(open));
    expect(available(paid.ledger, payment)).toBe(reais(remaining));
    expect(accepted(recordCash(paid, cash))).toBe(paid);
    expect(recordCash(paid, incoming).ok).toBe(false);
    expect(recordCash(paid, { ...cash, obligation: { ...obligation, id: "other" } }).ok).toBe(false);
    expect(undo(paid).ledger).toEqual(books.ledger);
    for (const invalid of [
      { ...asked, obligation },
      { ...cash, job: "other" },
    ]) {
      expect(recordCash(books, invalid)).toEqual({ ok: false, refusal: { reason: "may-not-settle" } });
    }
  });
  it("refuses invalid dates and refuses to change the date while undoing", () => {
    expect(recordCash(empty, { ...asked, day: "2026-02-29" }).ok).toBe(false);
    for (const row of [
      { ...expected, statedDay: "" },
      { ...expected, origin: "bank" as const },
    ]) {
      expect(recordPayment(emptyLedger, row)).toEqual({
        ok: false,
        refusal: { reason: "malformed", field: "statedDay" },
      });
    }
    const paid = accepted(recordPayment(emptyLedger, expected));
    expect(removePayment(paid, { ...expected, documents: ["a".repeat(64)] })).toEqual({
      ok: false,
      refusal: { reason: "payment-changed", payment: expected.id },
    });
    expect(removePayment(paid, { ...expected, statedDay: "2026-01-01" })).toEqual({
      ok: false,
      refusal: { reason: "payment-changed", payment: expected.id },
    });
  });
});

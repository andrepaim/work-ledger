import { describe, expect, it } from "vitest";
import { linkBankEvidence } from "../../src/core/evidence.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { moneyMoved } from "../../src/core/money-moved.ts";
import { forWork } from "../../src/core/question-money.ts";
import { bankOf, invented } from "../web/money-support.ts";
import { accepted, allocation, bought, ledgerOf, nothingSaid, owed, paid, reais } from "./support.ts";

describe("accept-question-work: money in and out for one job omits pass-throughs", () => {
  it("subtracts only amounts allocated to reimbursement on the linked payment and excludes unrelated or unlinked bank movements", () => {
    const kitchen = paid("k", 500, { receiver: ownSide });
    const old = paid("o", 100, { job: "other" });
    const extra = paid("x", 100, { receiver: ownSide });
    const service = owed("contract", 400, { creditor: ownSide });
    const materials = owed("material", 200, { creditor: ownSide, purpose: { kind: "reimbursement", item: "i" } });
    const ledger = ledgerOf(
      [kitchen, old, extra],
      [service, materials],
      [allocation(kitchen, service, 400), allocation(kitchen, materials, 100), allocation(extra, materials, 100)],
      [bought("i", 200)],
    );
    const bank = bankOf([invented("k", { amount: reais(500) }), invented("o"), invented("x"), invented("other")]);
    const { rows } = moneyMoved(bank, undefined, "America/Sao_Paulo", nothingSaid);
    const linked = ["k", "o", "x"].reduce(
      (before, id) => accepted(linkBankEvidence(before, bank, { id, source: "saldo", transaction: id, payment: id })),
      ledger,
    );
    const amounts = forWork(linked, "kitchen", rows);
    expect(amounts[0]?.bankAmount).toBe(reais(500));
    expect(amounts.map(({ movement }) => [movement.transaction, movement.amount])).toEqual([["k", reais(400)]]);
    expect(forWork(linked, "other", rows).map(({ movement }) => [movement.transaction, movement.amount])).toEqual([
      ["o", reais(100)],
    ]);
    expect(rows.map(({ movement }) => movement.amount)).toEqual([reais(500), reais(100), reais(100), reais(100)]);
  });
});

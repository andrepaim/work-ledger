import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { homePage } from "../../src/web/home-page.ts";
import { periodQueryOf } from "../../src/web/period-query.ts";
import { allocation, bought, ledgerOf, owed, paid } from "../core/support.ts";
import { bankOf, cardSide, invented, recordsWith } from "./money-support.ts";
import { near, payable } from "./payment-support.ts";
import { amountOf } from "./support.ts";

const day = "2026-01-10";
const query = () => periodQueryOf("?periodo=dia", day);
describe("accept-home-movements: unexplained movements and pass-through amounts use the selected period", () => {
  it("shows unanswered counts by side, keeping proposed movements out", () => {
    const records = payable([
      near("depot", 15, { counterparty: "DEPOSITO EXEMPLO" }),
      invented("one"),
      invented("two"),
      cardSide(),
      invented("out", { direction: "out" }),
      invented("old", { date: "2026-01-08T12:00:00.000Z" }),
    ]);
    const page = homePage(records, periodQueryOf("?de=2026-01-10&ate=2026-01-15", day), day).content;
    expect(page).toContain('<span class="count">2 movimentos</span><span class="count"> · 2 sem explicação</span>');
    expect(page).toContain('<span class="count">2 movimentos</span><span class="count"> · 1 sem explicação</span>');
    expect(page).not.toContain("são repasses");
  });
  it("shows only the active reimbursement shares of bank receipts for this period", () => {
    const incoming = paid("in", 100, { receiver: ownSide });
    const expense = bought("paint", 50);
    const repaid = owed("refund", 50, { creditor: ownSide, purpose: { kind: "reimbursement", item: expense.id } });
    const price = owed("work", 50, { creditor: ownSide });
    const old = paid("old", 100, { receiver: ownSide });
    const ledger = ledgerOf(
      [incoming, old],
      [price, repaid],
      [allocation(incoming, repaid, 30), allocation(old, repaid, 20), allocation(incoming, price, 50)],
      [expense],
    );
    const records = {
      ...recordsWith(bankOf([invented("today"), invented("before", { date: "2026-01-08T12:00:00.000Z" })])),
      ledger: {
        ...ledger,
        bankEvidence: [
          { id: "a", payment: "in", transaction: "today", source: "saldo" as const },
          { id: "b", payment: "old", transaction: "before", source: "saldo" as const },
        ],
      },
    };
    const page = homePage(records, query(), day).content;
    expect(page).toContain('<p class="line">Do que entrou, ' + amountOf("R$ 30,00") + " são repasses de despesas.</p>");
    expect(page).not.toContain("sem explicação");
    for (const movement of [invented("today", { direction: "out" }), { ...cardSide(), transaction: "today" }]) {
      const outside = { ...records, bank: bankOf([movement]) };
      expect(homePage(outside, query(), day).content).not.toContain("são repasses");
    }
    const another = {
      ...records,
      ledger: { ...records.ledger, obligations: [{ ...repaid, creditor: "outside" }, price] },
    };
    expect(homePage(another, query(), day).content).not.toContain("são repasses");
    const undo = { ...records, ledger: { ...records.ledger, withdrawals: ["in-to-refund"] } };
    expect(homePage(undo, query(), day).content).not.toContain("são repasses");
  });
});

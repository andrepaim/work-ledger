import { describe, expect, it } from "vitest";
import { recordImport } from "../../src/core/bank.ts";
import { linkBankEvidence, relinkBankEvidence } from "../../src/core/evidence.ts";
import { type BankEvidence, ownSide } from "../../src/core/ledger.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { accepted, ledgerOf, paid, reading } from "../core/support.ts";
import { bankOf, cardSide, invented, lateFriday, recordsWith } from "./money-support.ts";
import { near, paidStreet, payable } from "./payment-support.ts";
import { amountOf, codeOf, contents, holding, keys, mainOf } from "./support.ts";

// An invented numbered receipt, a PIX to the depot, and income on an unrelated account.
const depot = near("depot-private", 15, { counterparty: "DEPOSITO EXEMPLO", description: "Pix do depósito" });
const receiptPair = `/conferir/par/${codeOf(JSON.stringify([contents.gravel, "saldo", "depot-private"]))}`;
const deposit = invented("private-123", { description: "Depósito de cliente" });
const proof: BankEvidence = { id: "proof", payment: "payment", source: "saldo", transaction: deposit.transaction };
const payment = paid("payment", 100, { receiver: ownSide });
const offer: Proposal = {
  id: "offer-private",
  state: "suggested",
  version: 1,
  decisions: [],
  changes: [
    { kind: "record-payment", payment },
    { kind: "link-bank-evidence", evidence: proof },
  ],
};

async function page(records: Records, filter: string, period = "periodo=total") {
  const answer = await respond(
    records,
    { business: undefined, file: holding({}), today: "2026-01-15", keys },
    { method: "GET", path: "/dinheiro", query: `?${period}&filtro=${filter}` },
  );
  expect(answer.status).toBe(200);
  return mainOf(String(answer.body));
}

describe("accept-movement-status: Dinheiro distinguishes movements needing an explanation from links awaiting review", () => {
  it("lists only the period's unique pair with its review link and keeps full figures above the filtered sum", async () => {
    const records = payable([depot, lateFriday(), deposit, cardSide()], {
      proposals: [{ ...offer, changes: [{ kind: "record-payment", payment }] }],
    });
    const period = "de=2026-01-10&ate=2026-01-15";
    const suggestions = await page(records, "sugeridos", period);
    const unexplained = await page(records, "sem-explicacao", period);
    for (const body of [suggestions, unexplained]) {
      expect(body).toContain(`<p class="figure">${amountOf("R$ 100,00")}</p>`);
      expect(body).toContain(`<p class="figure">${amountOf("R$ 480,00")}</p>`);
      expect(body).toContain("Total que conta, 1 movimento</td>");
      expect(body).not.toMatch(/private|Pix recebido à noite|Pagamento recebido/);
    }
    expect(suggestions).toContain('filtro=sugeridos" aria-current="true">Sugeridos</a>');
    expect(suggestions).toContain("Pix do depósito");
    expect(suggestions).toContain("Parece com:");
    expect(suggestions).toContain(`</svg>Sugerido</span> <a href="${receiptPair}">Conferir</a></span>`);
    expect(suggestions).toContain(`<span class="word">saiu </span>${amountOf("−R$ 480,00")}`);
    expect(suggestions).not.toContain("Depósito de cliente");
    expect(unexplained).toContain("Depósito de cliente");
    expect(unexplained).toContain('<span class="near"><span class="badge ask">Sem explicação</span></span>');
    expect(unexplained).toContain(`<span class="word">entrou </span>${amountOf("+R$ 100,00")}`);
    expect(unexplained).not.toMatch(/Pix do depósito|Parece com|Conferir</);
  });

  it("keeps a mere likeness unexplained, and excludes a confirmed payment even when unallocated", async () => {
    const ambiguous = payable([depot, near("other", 14)]);
    expect(await page(ambiguous, "sugeridos", "periodo=dia")).toContain("Nenhum movimento com este filtro.");
    expect(await page(ambiguous, "sem-explicacao", "periodo=dia")).toContain("Parece com:");
    const linked = paidStreet(depot.transaction, [], [depot]);
    for (const filter of ["sugeridos", "sem-explicacao"])
      expect(await page(linked, filter)).toContain("Nenhum movimento com este filtro.");
  });

  it("lists a bank link that can still be confirmed, keeps distinct review addresses and leaves out stale or rejected ones", async () => {
    const records = recordsWith(bankOf([deposit]));
    const second: Proposal = { ...offer, id: "another", state: "pending" };
    const asking = { ...records, proposals: [offer, second] };
    const body = await page(asking, "sugeridos");
    expect(body).toContain(`<span class="near"><span class="badge ask">`);
    expect(body).toContain(
      `<a href="/conferir/${codeOf(offer.id)}">Conferir 1</a> · <a href="/conferir/${codeOf(second.id)}">Conferir 2</a></span>`,
    );
    expect(body).not.toContain("private");
    expect(await page(asking, "sem-explicacao")).toContain("Nenhum movimento com este filtro.");
    for (const declined of [
      { ...records, proposals: [{ ...offer, state: "rejected" as const }] },
      { ...records, proposals: [offer], ledger: ledgerOf([payment], []) },
    ]) {
      expect(await page(declined, "sugeridos")).toContain("Nenhum movimento com este filtro.");
      expect(await page(declined, "sem-explicacao")).toContain("Depósito de cliente");
    }
  });

  it("uses current evidence when a missing bank movement is replaced and later returns", async () => {
    const first = bankOf([deposit]);
    const ledger = accepted(linkBankEvidence(ledgerOf([payment], []), first, proof));
    const other = invented("replacement", { description: "Outro depósito" });
    const bank = accepted(recordImport(first, reading("later", [other])));
    const evidence = { ...proof, id: "other", transaction: other.transaction };
    const change = { kind: "relink-bank-evidence" as const, evidence, replaces: proof.id };
    const asking = { ...recordsWith(bank), ledger, proposals: [{ ...offer, changes: [change] }] };
    expect(await page(asking, "sugeridos")).toContain("Outro depósito");
    const restored = {
      ...recordsWith(accepted(recordImport(bank, reading("last", [other, deposit])))),
      ledger: accepted(relinkBankEvidence(ledger, bank, evidence, proof.id)),
    };
    const unexplained = await page(restored, "sem-explicacao");
    expect(unexplained).toContain("Depósito de cliente");
    expect(unexplained).not.toContain("Outro depósito");
  });
});

import { describe, expect, it } from "vitest";
import { balanceWith } from "../../src/core/balances.ts";
import { linkBankEvidence } from "../../src/core/evidence.ts";
import {
  allocate,
  emptyLedger,
  type Ledger,
  recordItem,
  recordObligation,
  recordPayment,
} from "../../src/core/ledger.ts";
import type { Outcome } from "../../src/core/outcome.ts";
import { readLocally } from "../../src/core/questions.ts";
import { jobTotals } from "../../src/core/totals.ts";
import { demoBusiness, demoJob, friday } from "../../src/demo/friday.ts";
import { openStore } from "../../src/store/store.ts";
import { agreementList } from "../../src/web/agreement-pages.ts";
import { questionPage } from "../../src/web/question-page.ts";
import { reais } from "../core/support.ts";

describe("the invented Friday that the demonstration shows", () => {
  it("is a ledger the core accepts, entry by entry", () => {
    const steps: readonly ((ledger: Ledger) => Outcome<Ledger, unknown>)[] = [
      ...friday.ledger.items.map((item) => (ledger: Ledger) => recordItem(ledger, item)),
      ...friday.ledger.payments.map((payment) => (ledger: Ledger) => recordPayment(ledger, payment)),
      ...friday.ledger.obligations.map((obligation) => (ledger: Ledger) => recordObligation(ledger, obligation)),
      ...friday.ledger.allocations.map((allocation) => (ledger: Ledger) => allocate(ledger, allocation)),
      ...friday.ledger.bankEvidence.map((link) => (ledger: Ledger) => linkBankEvidence(ledger, friday.bank, link)),
    ];
    const replayed = steps.reduce((ledger, step) => {
      const outcome = step(ledger);
      expect(outcome).toMatchObject({ ok: true });
      return outcome.ok ? outcome.value : ledger;
    }, emptyLedger);

    expect(replayed).toEqual(friday.ledger);
  });

  it("holds the receipt each reimbursement names, of its job and of the amount it repays", () => {
    const reimbursed = friday.ledger.obligations.flatMap(({ purpose, job, amount }) =>
      purpose.kind === "reimbursement" ? [{ id: purpose.item, job, amount }] : [],
    );

    expect(friday.ledger.items.map(({ id, job, amount }) => ({ id, job, amount }))).toEqual(reimbursed);
    expect(reimbursed.map((each) => each.id)).toEqual(["nota-brita", "nota-areia", "nota-cimento"]);
  });

  it("names every party, job, item and entry", () => {
    const texts = (value: unknown): string[] =>
      typeof value === "string" ? [value] : Object.values(value ?? {}).flatMap(texts);
    const names = texts([friday, demoBusiness, demoJob]);

    expect(names.length).toBeGreaterThan(40);
    expect(names.filter((name) => name.trim() === "")).toEqual([]);
  });

  it("is a set of records the database accepts", () => {
    const store = openStore(":memory:");
    store.change(() => ({ ok: true, value: friday }));

    expect(store.read()).toEqual(friday);
    store.close();
  });

  it("adds up to the figures of the design document, plus one receipt still to be reimbursed", () => {
    const nothing = reais(0);

    expect(jobTotals(friday.ledger, demoBusiness, demoJob)).toEqual({
      received: {
        total: reais(5800),
        contract: reais(5000),
        service: nothing,
        reimbursement: reais(800),
        toIdentify: nothing,
        declared: nothing,
      },
      paid: {
        total: reais(1200),
        contract: nothing,
        service: reais(1200),
        reimbursement: nothing,
        toIdentify: nothing,
        declared: reais(1200),
      },
      advancesToRecover: reais(150),
    });
  });
});

describe("accept-summary-shows-friday: the same Friday across jobs, agreements, people and questions", () => {
  it("shows the unpaid cement in the customer's balance and the agreement list", () => {
    expect(friday.people).toEqual([
      { id: "Cliente", name: "Cliente Inventado", identifiers: [{ kind: "name", value: "cliente inventado" }] },
      { id: "Eletricista", name: "Eletricista Inventado", identifiers: [] },
    ]);
    expect(balanceWith(friday.ledger, "Cliente")).toEqual({
      agreements: 4,
      toReceive: reais(150),
      receiving: 1,
      toPay: reais(0),
      paying: 0,
    });
    expect(balanceWith(friday.ledger, "Eletricista")).toEqual({
      agreements: 1,
      toReceive: reais(0),
      receiving: 0,
      toPay: reais(0),
      paying: 0,
    });
    const agreements = agreementList(friday, "", "2026-01-09").content;
    expect(agreements).toContain("Cimento 50 kg");
    expect(agreements).toContain("Cliente Inventado");
    expect(agreements).toContain("150,00");
    expect(agreementList(friday, "?lado=pagar", "2026-01-09").content).toContain("Eletricista Inventado");
    const ask = (text: string) => questionPage(friday, text, "2026-01-09", readLocally(text), false, undefined).content;
    expect(ask("Quem me deve?")).toContain("150,00");
    expect(ask("Quanto entrou no total?")).toContain("5.800,00");
    expect(ask("Quanto recebi de Cliente Inventado?")).toContain("5.800,00");
  });
  it("links each Pix to a distinct posting and leaves the cash statement unlinked", () => {
    const { ledger, bank } = friday;
    expect(bank.imports).toEqual([
      {
        id: "sexta",
        source: "saldo",
        from: "2026-01-09",
        to: "2026-01-09",
        accounts: [],
        at: "2026-01-09T18:00:00.000Z",
        availableUpTo: "2026-01-09T17:59:00.000Z",
        rows: 2,
        leftOut: { forecast: 0, pending: 0, otherCurrency: 0 },
        result: { added: 2, changed: 0, missing: 0, returned: 0 },
      },
    ]);
    expect(bank.pendingCards).toEqual([]);
    expect(bank.observations).toEqual(
      [
        ["brita-areia", "14:40", "Reembolso de brita e areia", reais(800)],
        ["etapa", "14:52", "Etapa 1 da cozinha", reais(5000)],
      ].map(([transaction, time, description, amount]) => ({
        movement: {
          source: "saldo",
          transaction,
          account: "conta-demo",
          date: `2026-01-09T${time}:00.000Z`,
          amount,
          direction: "in",
          description,
          bankDescription: "PIX RECEBIDO CLIENTE INVENTADO",
          counterparty: "Cliente Inventado",
          accountKind: "bank",
          rail: "PIX",
          classification: "income",
        },
        firstImport: "sexta",
        previous: [],
        missingSince: undefined,
      })),
    );
    expect(ledger.bankEvidence).toEqual([
      { id: "comprovante-materiais", source: "saldo", transaction: "brita-areia", payment: "pix-reembolso" },
      { id: "comprovante-etapa", source: "saldo", transaction: "etapa", payment: "pix-etapa-1" },
    ]);
  });
});

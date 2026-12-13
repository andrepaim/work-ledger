import { describe, expect, it } from "vitest";
import { linkBankEvidence } from "../../src/core/evidence.ts";
import { type Obligation, ownSide } from "../../src/core/ledger.ts";
import { defaults, type Shape } from "../../src/core/profile.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { agreementList, agreementPage } from "../../src/web/agreement-pages.ts";
import { accepted, allocation, ledgerOf, owed, paid, reais } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { amountOf, codeOf, keys } from "./support.ts";

const today = "2026-04-10";
const people = [
  { id: "first", name: "Marina & Cia", identifiers: [] },
  { id: "second", name: "Dora <Lima>", identifiers: [] },
];
const base: Records = {
  ...emptyRecords,
  people,
  profile: {
    ...emptyRecords.profile,
    settings: { ...defaults, shapes: ["single", "staged", "recurring", "tab", "pool"] },
  },
};
const charge = (id: string, shape: Shape, due: string, part = 1, fields: Partial<Obligation> = {}) =>
  owed(id, 100, {
    debtor: "first",
    creditor: ownSide,
    plan: { group: "private-group", shape, due, part, count: shape === "tab" ? 1 : 5 },
    ...fields,
  });
const detail = (records: Records, id: string) => agreementPage(records, codeOf(id), today, keys)?.content ?? "";
const cash = (id: string, value: number, day: string) =>
  paid(id, value, { payer: "first", receiver: ownSide, origin: "statement", statedDay: day });

function scheduled(shape: Shape) {
  const january = charge("one", shape, "2026-01-10");
  const february = charge("two", shape, "2026-02-10", 2);
  const march = charge("three", shape, "2026-03-10", 3);
  const april = charge("four", shape, today, 4);
  const may = charge("five", shape, "2026-05-10", 5);
  const first = cash("payment", 120, "2026-01-10");
  const second = cash("deposit", 20, "2026-01-03");
  const ledger = ledgerOf(
    [first, second],
    [may, february, january, april, march],
    [allocation(first, january, 80), allocation(second, january, 20), allocation(first, february, 40)],
  );
  return { ...base, ledger };
}

describe("accept-schedule: every planned charge opens the full schedule with current balances and routes back to each part", () => {
  it("shows a monthly row in calendar order, with paid date, partial balance, overdue, today and future months", () => {
    const page = detail(scheduled("recurring"), "two");
    expect(page).toContain(
      '<h2>Mensalidades</h2><p class="schedule-sums">Total ' +
        amountOf("R$ 500,00") +
        " · Recebido " +
        amountOf("R$ 140,00") +
        " · Em aberto " +
        amountOf("R$ 360,00") +
        "</p>",
    );
    expect(page).toContain("<th>Pessoa</th><th>01/2026</th><th>02/2026</th>");
    expect(page).toContain("Parcial</a><div>Vencido em 10/02/2026</div><div>");
    expect(page).toContain(
      "Pago em 10/01/2026</a><div>" + amountOf("R$ 0,00") + ' em aberto</div></td><td data-month="02/2026">',
    );
    expect(page).toContain("Vence hoje</a><div>" + amountOf("R$ 100,00") + " em aberto</div>");
    expect(page).toContain('</a></span></td><td data-month="01/2026"><a href="/combinados/');
    expect(page).toMatch(/01\/2026.*02\/2026.*03\/2026.*04\/2026.*05\/2026/);
    expect(page).toContain("Marina &amp; Cia");
    expect(page).toContain(`href="/combinados/${codeOf("one")}">Pago em 10/01/2026</a>`);
    expect(page).toContain(`href="/combinados/${codeOf("two")}" aria-current="true">Parcial</a>`);
    expect(page).toContain(amountOf("R$ 60,00"));
    expect(page).toContain("Vencido em 10/03/2026");
    expect(page).toContain("Vence hoje");
    expect(page).toContain("A vencer em 10/05/2026");
    for (const value of ["500,00", "140,00", "360,00"]) expect(page).toContain(amountOf("R$ " + value));
    expect(page).not.toMatch(/private-group|undefined|>Dora/);
  });
  it("stages link to the underlying charges and show individual progress, including a reopened payment", () => {
    const records = scheduled("staged");
    const page = detail(records, "one");
    expect(page).toContain("<h2>Etapas</h2>");
    expect(page).toContain("<th>Recebido</th>");
    expect(page).toContain('<td data-direction="Recebido">');
    expect(page).toContain("Etapa 1</a></td><td>10/01/2026</td>");
    expect(page).toContain("Pago em 10/01/2026</td></tr><tr><td>");
    expect(page).toContain("Parcial · Vencido em 10/02/2026</td>");
    expect(page).toContain("<td>Vence hoje</td></tr>");
    expect(page).toMatch(/Etapa 1.*Etapa 2.*Etapa 3.*Etapa 4.*Etapa 5/);
    expect(page).toContain('<progress aria-hidden="true" max="10000" value="4000"></progress>');
    expect(page).toContain("Pago em 10/01/2026");
    expect(page).toContain("Parcial");
    expect(page).toContain("Vencido em 10/02/2026");
    const after = detail({ ...records, ledger: { ...records.ledger, withdrawals: ["payment-to-one"] } }, "three");
    expect(after).not.toContain("Pago em 10/01/2026");
    expect(after).toContain(amountOf("R$ 440,00"));
  });
  it("splits a pool by person, with the right side and amount, excluding unrelated groups, jobs and directions", () => {
    const first = charge("one", "pool", today, 1, { creditor: "first", debtor: ownSide });
    const second = charge("two", "pool", today, 2, { creditor: "second", debtor: ownSide });
    const others = [
      charge("out", "pool", today, 3),
      charge("else", "pool", today, 4, { creditor: "second", debtor: ownSide, job: "different" }),
      charge("other", "pool", today, 5, {
        creditor: "second",
        debtor: ownSide,
        plan: { shape: "pool", due: today, count: 2, part: 1, group: "other" },
      }),
      charge("shape", "staged", today, 4, { creditor: "first", debtor: ownSide }),
    ];
    const page = detail({ ...base, ledger: ledgerOf([], [second, ...others, first]) }, "one");
    expect(page).toContain("<h2>Rateio</h2>");
    expect(page).toContain("<th>Pago</th>");
    expect(page).toContain('<td data-direction="Pago">');
    expect(page).toMatch(/Cota 1.*Marina &amp; Cia.*Cota 2.*Dora &lt;Lima&gt;/);
    expect(page).toContain(amountOf("R$ 200,00"));
    for (const other of others) expect(page).not.toContain(codeOf(other.id));
  });
  it("includes incoming pool shares from different people without bringing in the opposite side", () => {
    const a = charge("a", "pool", today);
    const b = charge("b", "pool", today, 2, { debtor: "second" });
    const c = charge("c", "pool", today, 3, { debtor: ownSide, creditor: "second" });
    const page = detail({ ...base, ledger: ledgerOf([], [a, b, c]) }, "a");
    expect(page).toContain(codeOf("b"));
    expect(page).not.toContain(codeOf("c"));
  });
  it.each(["single", "pack"] as const)("keeps a %s out of the schedule", (shape) => {
    const page = detail({ ...base, ledger: ledgerOf([], [charge("single", shape, today)]) }, "single");
    expect(page).toContain('</progress></p><section class="sheet deal-payments">');
  });
  it("matches both parties for a payable and displays the day of a unique cash payment", () => {
    const one = charge("payable", "staged", today, 1, { creditor: "first", debtor: ownSide });
    const other = charge("other", "staged", today, 2, { creditor: "second", debtor: ownSide });
    const payment = paid("p", 100, { payer: ownSide, receiver: "first", origin: "statement", statedDay: "2026-04-01" });
    const page = detail(
      { ...base, ledger: ledgerOf([payment], [one, other], [allocation(payment, one, 100)]) },
      "payable",
    );
    expect(page).toContain("Pago em 01/04/2026");
    expect(page).not.toContain("Etapa 2");
  });
  it("marks a settled charge without a recorded payment date and keeps other people out of a staged plan", () => {
    const part = charge("one", "staged", today);
    const other = charge("two", "staged", today, 2, { debtor: "second" });
    const p = paid("p", 100, { payer: "first", receiver: ownSide });
    const page = detail({ ...base, ledger: ledgerOf([p], [part, other], [allocation(p, part, 100)]) }, "one");
    expect(page).toContain("Pago · data desconhecida");
    expect(page).not.toContain("Etapa 2");
    expect(detail({ ...base, ledger: ledgerOf([], [charge("single", "single", today)]) }, "single")).not.toContain(
      "Cronograma",
    );
  });
});

describe("accept-running-account: a tab adds charges at maturity and subtracts only their allocations, in date order", () => {
  it("orders charges before payments on the same day, even when cash preceded maturity or no payment day is available", () => {
    const a = charge("a", "tab", "2026-01-09");
    const b = charge("b", "tab", "2026-01-08");
    const p = cash("p", 95, "2026-01-08");
    const u = paid("u", 50, { payer: "first", receiver: ownSide });
    const page = detail(
      { ...base, ledger: ledgerOf([p, u], [a, b], [allocation(p, a, 95), allocation(u, b, 50)]) },
      "a",
    );
    expect(page).toMatch(/08\/01\/2026.*Vencimento.*08\/01\/2026.*Pagamento.*09\/01\/2026.*Vencimento.*Sem data/);
    expect(page).toContain(amountOf("R$ 5,00"));
    expect(page).toContain(amountOf("R$ 55,00"));
  });
  it("groups separate requests by job and parties, orders charges before payments on a day, and leaves undated shares last", () => {
    const a = charge("a", "tab", "2026-01-06");
    const b = charge("b", "tab", "2026-01-08", 1, {
      plan: { shape: "tab", due: "2026-01-08", part: 1, count: 1, group: "second" },
    });
    const others = [
      charge("c", "tab", today, 1, { debtor: "second" }),
      charge("d", "tab", today, 1, { creditor: "first", debtor: ownSide }),
      charge("e", "tab", today, 1, { job: "other" }),
      charge("f", "single", today),
    ];
    const part = paid("bank", 100, { payer: "first", receiver: ownSide });
    const second = cash("cash", 15, "2026-01-08");
    const last = paid("missing", 5, { payer: "first", receiver: ownSide });
    const ledger = ledgerOf(
      [last, second, part],
      [b, ...others, a],
      [allocation(last, b, 5), allocation(second, b, 15), allocation(part, a, 75)],
    );
    const bank = bankOf([invented("bank", { amount: reais(100), date: "2026-01-08T01:00:00.000Z" })]);
    const linked = accepted(
      linkBankEvidence(ledger, bank, { id: "proof", transaction: "bank", source: "saldo", payment: "bank" }),
    );
    const page = detail({ ...base, ledger: linked, bank }, "b");
    expect(page).toContain('<section class="sheet schedule tab"><h2>Conta</h2>');
    expect(page).toContain("</a><details><summary>Ver origem</summary>");
    expect(page).toContain("<th>Saldo</th>");
    expect(page).toMatch(
      /06\/01\/2026.*Vencimento.*07\/01\/2026.*Pagamento.*08\/01\/2026.*Vencimento.*08\/01\/2026.*Pagamento.*Sem data.*Pagamento/,
    );
    for (const value of ["100,00", "25,00", "125,00", "110,00", "105,00"])
      expect(page).toContain(amountOf("R$ " + value));
    expect(page).toContain(amountOf("−R$ 75,00"));
    expect(page).toContain("em dinheiro");
    expect(page).toContain(amountOf("+R$ 100,00"));
    expect(page).toContain("</td></tr><tr><td>Sem data</td><td>");
    expect(page).toContain("Vencimento da cobrança");
    expect(page).toContain("de um pagamento de R$ 100,00");
    for (const other of others) expect(page).not.toContain(codeOf(other.id));
    expect(page).not.toContain("private-group");
  });
});

describe("accept-filter-shape: the profile controls the filters of Combinados", () => {
  it("keeps the selected shape while switching sides and counts only those matching, without hiding historical agreements from all", () => {
    const records = scheduled("staged");
    const parts = [
      ...records.ledger.obligations,
      charge("monthly", "recurring", today),
      charge("pay", "recurring", today, 1, { creditor: "first", debtor: ownSide }),
      charge("old", "pack", today),
      owed("plain", 5, { creditor: ownSide }),
    ];
    const current = { ...records, ledger: { ...records.ledger, obligations: parts } };
    const list = (q: string) => agreementList(current, q, today).content;
    const page = list("?forma=recurring");
    expect(page).toContain('href="/combinados?lado=pagar&amp;forma=recurring">A pagar<span class="n">1</span>');
    expect(page).toContain('href="/combinados?forma=recurring" aria-current="true">Mensal</a>');
    expect(page).toContain('href="/combinados">Todas</a>');
    expect(page).toContain(codeOf("monthly"));
    expect(page).toContain(
      '<div class="chips" role="group" aria-label="Filtrar por forma"><a href="/combinados">Todas</a><a href="/combinados?forma=single">Único</a>',
    );
    expect(page).not.toContain(codeOf("plain"));
    expect(page).toContain('Único</a><a href="/combinados?forma=staged">Em etapas</a>');
    expect(page).toContain('href="/combinados?forma=recurring" aria-current="true">A receber<span class="n">1</span>');
    expect(page).not.toContain(codeOf("one"));
    const pay = list("?lado=pagar&forma=recurring");
    expect(pay).toContain('href="/combinados?lado=pagar&amp;forma=staged">Em etapas</a>');
    expect(pay).toContain(codeOf("pay"));
    expect(list("?forma=single")).toContain(codeOf("plain"));
    expect(list("?forma=pack")).toBe(list(""));
    expect(list("?forma=other")).toBe(list(""));
    expect(list("")).toContain(codeOf("old"));
    expect(list("")).not.toContain("forma=pack");
  });
});

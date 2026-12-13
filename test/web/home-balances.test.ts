import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { suggest } from "../../src/core/proposals.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { noticeBooks } from "../core/notice-support.ts";
import { contractor } from "../core/reimbursement-support.ts";
import { accepted, allocation, ledgerOf, owed, paid } from "../core/support.ts";
import { week } from "./money-support.ts";
import { amountOf, codeOf, holding, keys, mainOf } from "./support.ts";

const due = { debtor: contractor.id, creditor: ownSide, job: "Muro <i>" };
const owe = { ...due, debtor: ownSide, creditor: contractor.id };
const plan = (day: number) =>
  ({ shape: "single", due: `2026-01-${String(day).padStart(2, "0")}`, group: "privado", count: 1, part: 1 }) as const;
const late = owed("atrasada", 200, { ...due, plan: { ...plan(7), shape: "staged", count: 2 } });
const legacy = owed("antiga", 50, due);
const tomorrow = owed("amanhã", 40, { ...owe, plan: plan(11) });
const later = owed("depois", 10, { ...owe, plan: plan(25) });
const payment = paid("segredo", 200, { job: late.job, payer: contractor.id, receiver: ownSide });
const base = () => ({
  ...emptyRecords,
  bank: week(),
  people: [{ ...contractor, name: "João & <b>" }],
  ledger: ledgerOf(
    [payment],
    [later, tomorrow, late, legacy, owed("outra", 20, { ...due, debtor: "unknown", plan: plan(24) })],
  ),
});
function proposed(n: number) {
  const changes = [{ kind: "allocate", allocation: allocation(payment, late, n) }] as const;
  const records = base();
  return { ...records, ...accepted(suggest(records, { id: "sugestão", changes })) };
}
async function get(books: Records = proposed(80), query = "?de=2025-12-01&ate=2025-12-07") {
  const reply = await respond(
    books,
    { business: undefined, file: holding({}), keys, today: "2026-01-10" },
    { method: "GET", path: "/", query },
  );
  expect(reply.status).toBe(200);
  return mainOf(String(reply.body));
}
const value = (n: number) => amountOf(`R$ ${n},00`);
const panel = (page: string) => page.split('aria-labelledby="vencimentos">')[1]?.split("</section>")[0];

describe("accept-home-balance-figures: Hoje links the current open amounts to Dinheiro", () => {
  it("shows one card in each direction beside the period figures, with each person counted once", async () => {
    const page = await get();
    expect(page).toContain(
      '<div class="figures four"><a class="sheet figure-link" href="/dinheiro?de=2025-12-01&amp;ate=2025-12-07&amp;filtro=entradas">',
    );
    const card = (side: string, total: number, detail: string) =>
      `<a class="sheet figure-link ${side}" href="/dinheiro?periodo=total&amp;lado=${side}"><span class="label">A ${side} · saldo atual</span>` +
      `<span class="figure">${value(total)}</span><span class="count">${detail}</span><span class="sr-only">: ver em Dinheiro</span></a>`;
    expect(page).toContain(
      card("receber", 270, "de 2 pessoas · R$ 120,00 vencido · R$ 80,00 a conferir · R$ 50,00 sem data") +
        card("pagar", 50, "a 1 pessoa · R$ 40,00 em até 7 dias") +
        "</div>",
    );
    expect(page).not.toContain("Combinados em aberto");
    expect(page.match(/class="sheet figure-link/g)).toHaveLength(4);
    expect(page).toContain("Só o que foi combinado e registrado aqui. Não é o saldo do banco.");
    expect(page).toContain('href="/pessoas?mostrar=saldo">Pessoas com saldo</a>');
  });
  it("keeps current balances without bank data or selected dates, without counting people for an empty side", async () => {
    const ledger = ledgerOf([], [late]);
    for (const books of [
      { ...base(), ledger },
      { ...base(), ledger, bank: emptyRecords.bank },
    ]) {
      const page = await get(books, "?periodo=outro");
      expect(page).toContain('</div><div class="cols">');
      expect(page).toContain('<div class="figures two"><a class="sheet figure-link receber"');
      expect(page).toContain("de 1 pessoa · R$ 200,00 vencido");
      expect(page).toContain(
        'A pagar · saldo atual</span><span class="figure">Nada em aberto</span><span class="sr-only">: ver em Dinheiro</span></a>',
      );
      expect(page).not.toContain("0 pessoas");
    }
  });
  it("leaves an undated book with its people sheet, even after the dated charge closes", async () => {
    const page = await get({
      ...base(),
      ledger: ledgerOf([payment], [late, legacy], [allocation(payment, late, 200)]),
    });
    expect(page).toContain("Combinados em aberto");
    expect(page).toContain(value(50));
    expect(page).not.toMatch(/vencimentos|figures four|lado=receber/);
  });
  it("keeps unnamed days separate even with an outstanding chat payment", async () => {
    const books = noticeBooks();
    const page = await get({
      ...emptyRecords,
      ...books,
      ledger: { ...books.ledger, obligations: [...books.ledger.obligations, late] },
    });
    expect(page).toContain("R$ 336,29 a conferir");
  });
});

describe("accept-home-maturities: Hoje orders overdue and upcoming charges together", () => {
  it("uses today through day 14 inclusive and links the person, open part, and proposed payment", async () => {
    const page = await get();
    expect(page).toMatch(
      /aria-labelledby="a-conferir">.*?<\/section><section class="sheet panel" aria-labelledby="vencimentos">/,
    );
    const list = panel(page);
    expect(list).toContain('<h2 id="vencimentos">Próximos vencimentos</h2>');
    expect(list).toContain(
      `<ul class="maturities"><li><div><time datetime="2026-01-07">07/01/2026</time><span>vencido há 3 dias</span></div>` +
        `<div><a href="/pessoas/${codeOf(`p:${contractor.id}`)}">João &amp; &lt;b&gt;</a><a href="/combinados/${codeOf(late.id)}">Muro &lt;i&gt; · parte 1 de 2</a></div>` +
        `<div class="receber"><span>A receber</span>${value(120)}<a href="/conferir">${value(80)} a conferir</a></div></li><li>`,
    );
    expect(list).toMatch(/07\/01\/2026.*11\/01\/2026.*24\/01\/2026/);
    expect(list).toContain(`<div class="pagar"><span>A pagar</span>${value(40)}</div></li>`);
    expect(list).toContain("24/01/2026</time></div><div>Pessoa não registrada");
    expect(list).not.toMatch(/25\/01\/2026|unknown|privado|segredo|<b>|<i>/);
    expect(list).not.toContain(codeOf(legacy.id));
    expect(list).not.toContain(codeOf(later.id));
  });
  it("distinguishes yesterday from today and keeps settled balances out", async () => {
    const yesterday = owed("ontem", 60, { ...owe, plan: plan(9) });
    const today = owed("hoje", 120, { ...due, plan: plan(10) });
    const ledger = ledgerOf([payment], [today, yesterday, late], [allocation(payment, late, 200)]);
    const page = await get({ ...base(), ledger });
    expect(page).toContain("a 1 pessoa · R$ 60,00 vencido");
    expect(page).toContain("de 1 pessoa · R$ 120,00 em até 7 dias");
    expect(panel(page)).toContain("09/01/2026</time><span>vencido há 1 dia</span>");
    expect(panel(page)).toContain("10/01/2026</time><span>vence hoje</span>");
    expect(panel(page)).not.toContain("07/01/2026");
  });
  it("keeps proposed money out of overdue amounts and restores the charge on rejection", async () => {
    const records = proposed(200);
    const page = await get(records);
    expect(page).not.toContain("vencido");
    expect(panel(page)).toContain("07/01/2026</time></div>");
    expect(page).toContain("de 2 pessoas · R$ 200,00 a conferir · R$ 50,00 sem data");
    expect(panel(page)).toContain(
      `<div class="receber"><span>A receber</span><a href="/conferir">${value(200)} a conferir</a></div>`,
    );
    const rejected = await get({
      ...records,
      proposals: records.proposals.map((each) => ({ ...each, state: "rejected" })),
    });
    expect(rejected).toContain("R$ 200,00 vencido");
    expect(panel(rejected)).toContain("vencido há 3 dias");
    expect(panel(rejected)).not.toContain("a conferir");
  });
  it("keeps a package on one line and splits this week from later charges at day seven", async () => {
    const pack = owed("turma", 100, { ...owe, plan: { ...plan(17), shape: "pack", count: 4 } });
    const later = owed("mês", 300, { ...owe, plan: plan(18) });
    const page = await get({ ...base(), ledger: ledgerOf([], [later, pack]) });
    expect(page).toContain("a 1 pessoa · R$ 100,00 em até 7 dias</span>");
    expect(panel(page)).toContain(`/combinados/${codeOf(pack.id)}">Muro &lt;i&gt; · Pacote · 4 unidades</a>`);
    expect(panel(page)).toMatch(/17\/01\/2026.*18\/01\/2026/);
  });
  it("explains an empty fortnight even with something open later", async () => {
    const page = await get({ ...base(), ledger: ledgerOf([], [later]) });
    expect(panel(page)).toContain("Nenhum vencimento em atraso ou nos próximos 14 dias.");
    expect(panel(page)).not.toContain("<li>");
    expect(page).toContain("a 1 pessoa</span>");
  });
});

it("fits four, two and one cards per row, preserving the two tones and a separate date row on a phone", async () => {
  const reply = await respond(
    emptyRecords,
    { business: undefined, file: holding({}), keys, today: "2026-01-10" },
    { method: "GET", path: "/estilo.css", query: "" },
  );
  expect(reply.body).toContain(".figures.four { grid-template-columns: repeat(4, minmax(0, 1fr));");
  expect(reply.body).toContain(".figures.four { grid-template-columns: repeat(2, minmax(0, 1fr));");
  expect(reply.body).toContain(".figures.four { grid-template-columns: minmax(0, 1fr);");
  expect(reply.body).toContain(".maturities div:first-child { grid-column: 1 / -1;");
  expect(reply.body).toContain(".figure-link.receber .amt, .maturities .receber > .amt { color: var(--receive); }");
  expect(reply.body).toContain(".figure-link.pagar .amt, .maturities .pagar > .amt { color: var(--pay); }");
});

import { describe, expect, it } from "vitest";
import { type Obligation, ownSide } from "../../src/core/ledger.ts";
import { suggest } from "../../src/core/proposals.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { noticeBooks } from "../core/notice-support.ts";
import { contractor } from "../core/reimbursement-support.ts";
import { accepted, allocation, ledgerOf, owed, paid } from "../core/support.ts";
import { codeOf, holding, keys, mainOf } from "./support.ts";

const due = { debtor: contractor.id, creditor: ownSide, job: "Muro <i>" };
const debt = {
  ...owed("primeira dívida", 200, due),
  plan: { shape: "single", due: "2026-12-10", group: "secret", part: 1, count: 1 },
} as Obligation;
const legacy = owed("antiga", 75, due);
const payment = paid("segredo", 200, { job: debt.job, payer: contractor.id, receiver: ownSide });
const other = owed("outra", 25, { ...due, debtor: "unknown" });
const payable = owed("fornecedor", 40, { ...due, debtor: ownSide, creditor: contractor.id });
const base = {
  ...emptyRecords,
  people: [{ ...contractor, name: "João & <b>" }],
  ledger: ledgerOf([payment], [debt, legacy, other, payable]),
};
const change = { kind: "allocate", allocation: allocation(payment, debt, 100) } as const;
const records = { ...base, ...accepted(suggest(base, { id: "waiting", changes: [change] })) };
const labels = ["Chegou, a conferir", "Vencido", "Próximos 7 dias", "Depois", "Sem data", "Total"];
const receive = "?periodo=total&lado=receber";
const pay = "?periodo=total&lado=pagar";
const value = (n: number) => `<span class="amt"><span class="cur">R$ </span>${n},00</span>`;
async function get(query: string, books: Records = records) {
  const reply = await respond(
    books,
    { business: undefined, file: holding({}), keys, today: "2026-12-11" },
    { method: "GET", path: "/dinheiro", query },
  );
  expect(reply.status).toBe(200);
  expect(reply.body).toContain("<title>Dinheiro · Work Ledger</title>");
  expect(reply.body).toContain("<h1>Dinheiro</h1>");
  expect(reply.body).toContain('<a href="/dinheiro" aria-current="page">');
  return mainOf(String(reply.body));
}
describe("accept-money-aging: Dinheiro displays current balances by person and maturity", () => {
  it("carries the period across tabs and calculates aging at its end, including a custom range", async () => {
    const page = await get("?de=2026-12-01&ate=2026-12-07&lado=receber");
    expect(page).toContain('<input type="hidden" name="lado" value="receber">');
    expect(page).toContain('href="/dinheiro?periodo=semana&amp;lado=receber"');
    expect(page).toContain(
      '<nav class="money-tabs" aria-label="Visões de Dinheiro"><a href="/dinheiro?de=2026-12-01&amp;ate=2026-12-07">Movimentos</a><a href="/dinheiro?de=2026-12-01&amp;ate=2026-12-07&amp;lado=receber" aria-current="true">A receber</a><a href="/dinheiro?de=2026-12-01&amp;ate=2026-12-07&amp;lado=pagar">A pagar</a></nav>',
    );
    expect(page).toContain("Saldos atuais. A data de 07/12/2026 serve apenas para classificar os vencimentos.");
    expect(page).toContain("10/12/2026 · Próximos 7 dias");
    expect(page).not.toContain("10/12/2026 · Vencido");
    expect(await get("?periodo=outro&lado=receber")).not.toContain("<table");
    expect(await get("?lado=nada")).toBe(await get(""));
    expect(await get(`${receive}&lado=pagar`)).toBe(await get(receive));
  });
  it("keeps unconfirmed payments separate, with current totals, evidence links and explicit missing dates", async () => {
    const page = await get(receive);
    expect(page).toContain("A data de 11/12/2026");
    expect(page).toContain(
      `<th scope="col">Pessoa</th>${labels.map((each) => `<th scope="col" class="num">${each}</th>`).join("")}</tr></thead><tbody><tr><th scope="row">`,
    );
    expect(page).toContain("</td></tr><tr><th");
    expect(page).toContain("</li><li>");
    expect(page).toContain("</li></ul></details></th>");
    expect(page).toContain('<p class="note">Os valores a conferir continuam no total em aberto até a confirmação.</p>');
    expect(page).toContain(`<span>10/12/2026 · Vencido</span>${value(100)}`);
    expect(page).toContain(`<span>Sem data</span>${value(75)}</li>`);
    expect(page).toContain('<table class="aging receber"');
    expect(page).toContain(`<a href="/pessoas/${codeOf(`p:${contractor.id}`)}">João &amp; &lt;b&gt;</a>`);
    expect(page).toContain(
      `<details><summary>2 combinados</summary><ul><li><a href="/combinados/${codeOf(debt.id)}">Muro &lt;i&gt;</a>`,
    );
    expect(page).toContain("10/12/2026 · Vencido");
    expect(page).toContain(`<a href="/conferir">${value(100)} a conferir</a>`);
    expect(page).toContain('<th scope="row">Pessoa não registrada<details><summary>1 combinado</summary>');
    expect(page).toContain(
      `<th scope="row"><a href="/pessoas/${codeOf(`p:${contractor.id}`)}">João &amp; &lt;b&gt;</a><details><summary>2 combinados</summary>`,
    );
    expect(page).toContain("Sem data");
    expect(page).not.toMatch(/<i>|<b>|unknown|segredo|primeira dívida|fornecedor/);
    expect(page).toContain(
      `<tfoot><tr><th scope="row">Total</th>${[100, 100, 0, 0, 100, 300].map((n, i) => `<td class="num" data-label="${labels[i]}">${value(n)}</td>`).join("")}</tr></tfoot>`,
    );
  });
  it("shows a mirrored table with no receivables on the other side and explains each empty side", async () => {
    const page = await get(pay);
    expect(page).toContain('<table class="aging pagar"');
    expect(page).toContain(`href="/combinados/${codeOf(payable.id)}"`);
    expect(page).not.toContain(codeOf(debt.id));
    expect(page).toContain("<summary>1 combinado</summary>");
    expect(page).toContain(value(40));
    expect(await get(pay, emptyRecords)).toContain("Nenhum combinado a pagar em aberto.");
    expect(await get(receive, emptyRecords)).toContain("Nenhum combinado a receber em aberto.");
  });
  it("removes premature status for a fully covered amount and removes coverage when the proposal is rejected", async () => {
    const changes = [{ kind: "allocate", allocation: allocation(payment, debt, 200) }] as const;
    const waiting = await get(receive, { ...base, ...accepted(suggest(base, { id: "full", changes })) });
    expect(waiting).toContain('10/12/2026 · A conferir</span><a href="/conferir">');
    expect(waiting).not.toContain("10/12/2026 · Vencido");
    const rejected = await get(receive, {
      ...records,
      proposals: records.proposals.map((each) => ({ ...each, state: "rejected" })),
    });
    expect(rejected).not.toContain("a conferir</a>");
    expect(rejected).toContain(`<td class="num" data-label="Vencido">${value(200)}</td>`);
  });
  it("counts a schedule once and links to its individual open parts in order", async () => {
    const obligations = [1, 2].map(
      (part) =>
        ({
          ...owed(`private:${part}`, 100, due),
          plan: { shape: "staged", group: "hidden", part, count: 2, due: "2027-02-13" },
        }) as Obligation,
    );
    const page = await get(receive, { ...base, ledger: ledgerOf([], obligations) });
    expect(page).toContain("<summary>1 combinado</summary>");
    expect(page).toContain(
      `href="/combinados/${codeOf("private:1")}">Muro &lt;i&gt; · parte 1 de 2</a><span>13/02/2027 · Depois</span>`,
    );
    expect(page).toContain(`href="/combinados/${codeOf("private:2")}">Muro &lt;i&gt; · parte 2 de 2</a>`);
    expect(page).not.toContain("private:");
  });
  it("keeps amounts labelled on narrow screens and distinguishes payables", async () => {
    const answer = await respond(
      records,
      { business: undefined, file: holding({}), keys, today: "2026-12-11" },
      { method: "GET", path: "/estilo.css", query: "" },
    );
    expect(answer.body).toContain(".aging td::before { content: attr(data-label);");
    expect(answer.body).toContain(".aging.pagar td:last-child { color: var(--pay); }");
  });
  it("also shows coverage from a still unanswered chat payment", async () => {
    const page = await get(pay, { ...emptyRecords, ...noticeBooks() });
    expect(page).toContain("176,79");
    expect(page).toContain("a conferir</a>");
  });
});

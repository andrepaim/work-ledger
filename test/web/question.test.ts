import { describe, expect, it, onTestFinished } from "vitest";
import { linkBankEvidence } from "../../src/core/evidence.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { type Question, readLocally } from "../../src/core/questions.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { chosen, questionPage } from "../../src/web/question-page.ts";
import { serve } from "../../src/web/server.ts";
import { accepted, ledgerOf, owed, paid, reais } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { amountOf, codeOf, gravel, kept, late, recordsOf } from "./support.ts";

const today = "2026-01-10";
function example(): Records {
  const bank = bankOf([
    invented("k", { counterparty: "Marina", description: "Parcela" }),
    invented("o", {
      counterparty: "Marina",
      description: "Ontem",
      date: "2026-01-09T12:00:00.000Z",
      amount: reais(35),
    }),
    invented("l", { counterparty: "Lia", description: "Pix recebido", amount: reais(20) }),
    invented("m", { counterparty: "Lia", description: "Pix enviado", direction: "out", amount: reais(13) }),
  ]);
  const ledger = ledgerOf(
    [paid("k", 100, { receiver: ownSide })],
    [
      owed("contract", 80, { creditor: ownSide }),
      owed("other", 5, { creditor: ownSide, job: "Banho & suíte" }),
      owed("lia", 20, { debtor: "lia", creditor: ownSide }),
      owed("due", 40, { debtor: ownSide, creditor: "client" }),
    ],
  );
  return {
    ...emptyRecords,
    bank,
    ledger: accepted(linkBankEvidence(ledger, bank, { id: "link", source: "saldo", transaction: "k", payment: "k" })),
    people: [
      { id: "client", name: "Marina & Cia", identifiers: [{ kind: "name", value: "marina" }] },
      { id: "lia", name: "Lia", identifiers: [{ kind: "name", value: "lia" }] },
    ],
  };
}

function answer(text: string, records = example(), edits?: Partial<Question>, byCode?: boolean) {
  const q = readLocally(text);
  const filters = q === undefined ? undefined : { ...q, ...edits };
  return questionPage(records, text, today, filters, byCode, undefined).content;
}

describe("accept-answer-money: computed answers use the same bank movements and balances as the screens", () => {
  it("limits received money by name and day, keeping the question editable, showing the evidence and a link to the entry", () => {
    const page = answer("Quanto a Marina pagou hoje?");
    expect(page).toContain("<h1>“Quanto a Marina pagou hoje?”</h1>");
    expect(page).toContain("Entendi assim");
    expect(page).toContain(`<option value="${codeOf("p:client")}" selected>Marina &amp; Cia</option>`);
    expect(page).toContain('<option value="dia" selected>Hoje</option>');
    expect(page).toContain("Recebido · Marina &amp; Cia · 10/01/2026");
    expect(page).toContain(`<h3>Entrou</h3><p class="figure">${amountOf("R$ 100,00")}</p>`);
    expect(page).toContain("Parcela");
    expect(page).toContain("Pagamento registrado.");
    expect(page).toContain("<tfoot");
    expect(page).toContain("No banco");
    expect(page).toContain('10/01/2026</h2><div class="figures two">');
    expect(page).toContain('</section></div><div class="sheet table">');
    expect(page).toContain(`href="/pessoas/${codeOf("p:client")}">Abrir Marina &amp; Cia</a>`);
    expect(page).not.toMatch(/Ontem|Pix recebido|Pix enviado|<h3>Saiu/);
  });
  it("lists only what was paid and opens Dinheiro with the period, warns how far imports go", () => {
    const page = answer("Quanto paguei em janeiro?");
    expect(page).toContain("Pago · 01/01 a 31/01/2026");
    expect(page).toContain(`<h3>Saiu</h3><p class="figure">${amountOf("R$ 13,00")}</p>`);
    expect(page).toContain("Pix enviado");
    expect(page).not.toMatch(/Pix recebido|<h3>Entrou/);
    expect(page).toContain("Banco importado até 11/01/2026.");
    expect(page).toContain('href="/dinheiro?de=2026-01-01&amp;ate=2026-01-31&amp;filtro=saidas">Abrir em Dinheiro</a>');
  });
  it("shows both figures separately across all days, distinguishes an empty period from missing imports", () => {
    const page = answer("Movimentos");
    expect(page).toContain(`<h3>Entrou</h3><p class="figure">${amountOf("R$ 155,00")}</p>`);
    expect(page).toContain(`<h3>Saiu</h3><p class="figure">${amountOf("R$ 13,00")}</p>`);
    expect(page).toContain('href="/dinheiro?periodo=total"');
    expect(page).not.toContain("Banco importado");
    expect(answer("Movimentos em março?")).toContain("Nenhum movimento neste período.");
    expect(answer("Movimentos", emptyRecords)).toContain("Nenhum extrato importado ainda.");
  });
  it("narrows work by folded name or by the chosen code and describes which amounts count", () => {
    const page = answer("Quanto recebi?", example(), { job: "ITCH" });
    expect(page).toContain("Recebido · Obra kitchen · Total");
    expect(page).toContain("Pagamentos ligados ao banco, sem repasses.");
    expect(page).toContain(`No banco, ${amountOf("R$ 100,00")}`);
    expect(page).not.toMatch(/Pix recebido|Ontem/);
    expect(answer("Quanto recebi?", example(), { job: codeOf("kitchen") }, true)).toBe(page);
    expect(answer("Quanto recebi?", example(), { job: "ausente" })).toContain(
      "Nenhuma correspondência para “ausente”.",
    );
  });
  it("shows only open amounts on the requested side, scoped to the work and person if present", () => {
    const page = answer("Quem me deve?");
    expect(page).toContain(`<h2>A receber · Total</h2><p class="figure">${amountOf("R$ 105,00")}</p>`);
    expect(page).toContain(`href="/pessoas/${codeOf("p:client")}">Marina &amp; Cia`);
    expect(page).toContain(amountOf("R$ 85,00"));
    expect(page).toContain('</p></section><ul class="sheet rows">');
    expect(page).toContain('</a></li><li><a href="/pessoas/');
    expect(page).toContain(amountOf("R$ 20,00"));
    expect(page).not.toContain(amountOf("R$ 40,00"));
    expect(page).toContain('href="/pessoas?mostrar=saldo"');
    const due = answer("Quanto devo a Marina?");
    expect(due).toContain("A pagar · Marina &amp; Cia · Total");
    expect(due).toContain(amountOf("R$ 40,00"));
    expect(due).not.toContain(amountOf("R$ 85,00"));
    const narrow = answer("Quem me deve?", example(), { who: "Marina", job: "kitchen" });
    expect(narrow).toContain(amountOf("R$ 80,00"));
    expect(narrow).not.toContain(amountOf("R$ 20,00"));
    expect(answer("Quem me deve?", example(), { job: "suite" })).toContain("Obra Banho &amp; suíte");
    expect(answer("Quanto devo a Lia?")).toContain("Nada em aberto.");
  });
  it("answers by the agreed day, including both boundary days, and labels the missing dates", () => {
    const recorded = example();
    const dates = ["2026-01-01", "2026-01-31", "2026-02-01", "2025-12-31"];
    const obligations = recorded.ledger.obligations.map((o, i) => ({
      ...o,
      plan: { shape: "single" as const, due: String(dates[i]), group: o.id, part: 1, count: 1 },
    }));
    const dated = { ...recorded, ledger: { ...recorded.ledger, obligations } };
    const q = "Quem não pagou janeiro?";
    const page = answer(q, dated);
    expect(page).toContain(amountOf("R$ 85,00"));
    expect(page).not.toContain(amountOf("R$ 20,00"));
    expect(page).toContain("Saldos atuais com vencimento no período.");
    expect(answer(q, dated, { what: "pagar" })).toContain("Nada em aberto.");
    expect(answer(q, dated, { job: "kitchen" })).toContain(amountOf("R$ 80,00"));
    const mixed = answer(q, {
      ...dated,
      ledger: { ...dated.ledger, obligations: [...obligations, owed("undated", 55, { creditor: ownSide })] },
    });
    expect(mixed).toContain("Os combinados sem data ficam de fora.");
    expect(mixed).toContain(amountOf("R$ 85,00"));
  });
  it("never uses transaction dates in place of missing due dates", () => {
    const page = answer("Quem não pagou janeiro?");
    expect(page).toContain("Sem datas de vencimento nos registros. Escolha Total para ver o que está em aberto.");
    expect(page).not.toContain('class="figure"');
  });
  it("withholds figures until the person is resolved, allowing a choice among candidates only", () => {
    const records = example();
    const both = { ...records, people: [...records.people, { id: "extra", name: "Marina L.", identifiers: [] }] };
    const text = "Quanto a Marina pagou?";
    expect(answer(text, records)).toContain(`<option value="${codeOf("p:lia")}">Lia</option>`);
    const page = answer(text, both);
    expect(page).toContain('<option value="" selected disabled>Qual Marina?</option>');
    expect(page).toContain("Marina L.");
    expect(page).not.toMatch(/>Lia<|class="figure"/);
    expect(answer(text, both, { who: codeOf("p:client") }, true)).toContain(amountOf("R$ 135,00"));
    expect(answer(text, both, { who: "missing" }, true)).not.toContain('class="figure"');
    expect(answer("Quanto a <Vera> pagou?")).toContain("Nenhuma correspondência para “&lt;vera&gt;”.");
  });
});

describe("accept-answer-chat: conversation answers quote whole current messages", () => {
  it("matches captions and text in São Paulo days, grouped by conversation without chat ids, never a guessed job", () => {
    const records = recordsOf({
      observations: [
        kept({ ...late, text: "O frete está aqui <&>" }),
        kept({ ...gravel, text: "1º FRÉTE" }),
        kept({ ...gravel, conversation: "other-private", message: "2", text: "frete grátis" }),
        kept({ ...gravel, text: "Oculto frete" }, "next"),
        kept({ ...gravel, text: "outra palavra" }),
        kept({ ...gravel, text: "amanhã frete", at: "2026-01-10T03:00:00Z" }),
        kept({ ...gravel, text: undefined, attachment: undefined }),
      ],
    });
    const query = "O que foi dito sobre o frete?";
    const page = answer(query, records);
    expect(page).toContain("4 mensagens sobre “frete”");
    expect(page).toContain("</ul></section><section><h3>Conversa 2</h3>");
    expect(page).toContain(
      '4 mensagens sobre “frete” <span class="tag">Declarado</span></p><section><h3>Conversa 1</h3><ul class="messages"><li><h4>09/01/2026</h4></li><li>',
    );
    expect(page).toContain('<p class="words">1º FRÉTE</p></li><li><p class="who">');
    expect(page).toContain('<p class="words">frete grátis</p></li></ul></section><p class="note">');
    expect(page).toMatch(
      /Conversa 1.*09\/01\/2026.*1º FRÉTE.*O frete está aqui &lt;&amp;&gt;.*10\/01\/2026.*amanhã frete.*Conversa 2.*frete grátis/,
    );
    expect(page).not.toMatch(/Oculto|outra palavra|other-private|@g.us|class="figure"/);
    const day = answer(query, records, { when: "dia" });
    expect(day).toContain("1 mensagem sobre “frete”");
    expect(day).not.toContain("frete grátis");
    expect(answer(query, records, { job: "obra" })).toContain("Nenhuma correspondência");
    expect(answer(query, example(), { job: "kitchen" })).toContain(
      "Não há relação entre conversas e obras nos registros.",
    );
    expect(answer(query, records, { about: "<x>" })).toContain(
      "Nenhuma mensagem sobre “&lt;x&gt;” nas conversas importadas.",
    );
  });
});

describe("accept-ask-here: only an explicit authenticated reading can leave this machine", () => {
  async function application(reader?: (text: string) => Promise<Question | undefined>) {
    const running = await serve(
      {
        read: example,
        change: () => {
          throw new Error("wrote");
        },
        close: () => undefined,
      },
      {
        port: 0,
        now: () => new Date("2026-01-10T12:00:00Z"),
        secret: "run-secret",
        ...(reader === undefined ? {} : { questionReader: reader }),
      },
    );
    onTestFinished(() => running.close());
    const url = new URL("pergunta", running.url);
    const post = async (fields: Record<string, string>, path = "pergunta", origin = url.origin) =>
      fetch(new URL(path, running.url), {
        method: "POST",
        headers: { Origin: origin },
        body: new URLSearchParams(fields),
      });
    return { url, post };
  }
  it("offers four working examples and safe failure, without a reader", async () => {
    const { url, post } = await application();
    const page = await (await fetch(url)).text();
    expect(page).toContain("<h1>Perguntar</h1><p>Posso responder");
    expect(page).toContain("neste computador.</p></div></main>");
    expect(page.match(/<\/button><button name="termo"/gu)).toHaveLength(3);
    expect(page).toContain(
      "Posso responder quanto entrou ou saiu, quem deve, o que você deve e o que foi dito numa conversa.",
    );
    expect(page).toContain('<h2>Experimente perguntar</h2><form class="examples" method="post" action="/pergunta">');
    expect(page).not.toMatch(/Não consegui ler|Ler com ChatGPT/);
    const buttons = [...page.matchAll(/<button name="termo" value="([^"]+)">/g)];
    expect(buttons).toHaveLength(4);
    for (const [, term] of buttons)
      expect(await (await post({ termo: String(term) })).text()).toContain("Entendi assim");
    const named = await (await post({ termo: "Quanto a Marina pagou hoje?" })).text();
    expect(named).toContain("Recebido · Marina &amp; Cia · 10/01/2026");
    expect(named).toContain(amountOf("R$ 100,00"));
    expect(named).not.toContain("Ler com ChatGPT");
    const failed = await (await post({ termo: " <dúvida> " })).text();
    expect(failed).toContain("<h1>“&lt;dúvida&gt;”</h1>");
    expect(failed).toContain("Não consegui ler essa pergunta.");
    expect(failed).not.toContain('class="figure"');
    expect((await post({ termo: "?", modo: "ler", chave: "run-secret" })).status).toBe(400);
    expect((await post({})).status).toBe(400);
  });
  it("reads locally first even on search with a question mark, corrects by POST, protects explicit reading and sends only the typed text", async () => {
    const calls: string[] = [];
    const { url, post } = await application(async (text) => {
      calls.push(text);
      return readLocally("Quanto devo?");
    });
    const termo = "Quanto entrou hoje?";
    const local = await (await post({ termo: termo + " " }, "buscar")).text();
    expect(local).toContain("<title>Pergunta · Work Ledger</title>");
    expect(local).toContain('name="termo" value="Quanto entrou hoje?"');
    expect(local).toContain(
      '<form method="post" action="/pergunta"><input type="hidden" name="termo" value="Quanto entrou hoje?"><input type="hidden" name="chave" value="run-secret">',
    );
    expect(local).toContain(
      '<p class="note">Ao escolher esta opção, só o texto da pergunta é enviado para leitura.</p><button class="btn" name="modo" value="ler">Ler com ChatGPT</button>',
    );
    expect(local).toContain("Calculado dos seus registros neste computador.");
    expect(await (await post({ termo: "" })).text()).not.toContain("Ler com ChatGPT");
    expect(local).toContain(amountOf("R$ 120,00"));
    const edit = { termo, modo: "filtrar", what: "pago", when: "mes", who: codeOf("p:lia"), job: "" };
    const result = await post(edit);
    expect(result.url).toBe(url.href);
    const corrected = await result.text();
    expect(corrected).toContain("Pago · Lia · 01/01 a 10/01/2026");
    expect(corrected).toContain(amountOf("R$ 13,00"));
    for (const match of corrected.matchAll(/ (?:formaction|action|href|src)="([^"]+)"/g))
      expect(match[1]).not.toMatch(/Lia|termo|entrou|Marina/);
    for (const invalid of [{ what: "other" }, { when: "other" }])
      expect((await post({ ...edit, ...invalid })).status).toBe(400);
    expect((await post({ termo, modo: "filtrar", what: "pagar", when: "dia", who: "" })).status).toBe(400);
    expect((await post({ termo, modo: "filtrar", what: "pagar", when: "dia", job: "" })).status).toBe(400);
    expect(chosen(new URLSearchParams(edit))).toEqual({ what: "pago", when: "mes", who: edit.who, job: "", about: "" });
    const chat = await (await post({ ...edit, what: "conversa", who: "", about: "  <tema> " })).text();
    expect(chat).toContain("Nenhuma mensagem sobre “&lt;tema&gt;” nas conversas importadas.");
    const read = { ...edit, modo: "ler", chave: "run-secret" };
    expect((await post({ ...read, termo: "" })).status).toBe(400);
    expect(await (await post(read, "buscar")).text()).toContain("Recebido · 10/01/2026");
    expect((await post({ ...read, chave: "bad" })).status).toBe(403);
    expect((await post(read, "pergunta", "https://example.org")).status).toBe(403);
    expect(calls).toEqual([]);
    const external = await (await post(read)).text();
    expect(calls).toEqual([termo]);
    expect(external).toContain("A pagar · Total");
  });
});

describe("accept-answer-money: each reading can be checked and corrected before following a link", () => {
  it("offers each dimension, zero or one selected alternative, a business-specific work label and no owner in the choices", () => {
    const records = example();
    const page = answer("Movimentos", {
      ...records,
      profile: { work: { singular: "serviço", plural: "serviços", gender: "m" } },
      people: [...records.people, { id: ownSide, name: "Eu", identifiers: [] }],
    });
    const options = (values: string[]) =>
      values
        .map((item) => item.split("/"))
        .map(
          ([value, label]) =>
            `<option value="${value}"${value === "movimentos" || value === "total" ? " selected" : ""}>${label}</option>`,
        )
        .join("");
    const what = options([
      "recebido/Recebido",
      "pago/Pago",
      "movimentos/Movimentos",
      "receber/A receber",
      "pagar/A pagar",
      "conversa/Conversa",
    ]);
    const when = options([
      "total/Total",
      "dia/Hoje",
      "semana/Esta semana",
      "15dias/Últimos 15 dias",
      "mes/Este mês",
      "janeiro/Janeiro",
      "fevereiro/Fevereiro",
      "marco/Março",
      "abril/Abril",
      "maio/Maio",
      "junho/Junho",
      "julho/Julho",
      "agosto/Agosto",
      "setembro/Setembro",
      "outubro/Outubro",
      "novembro/Novembro",
      "dezembro/Dezembro",
    ]);
    expect(page).toContain(
      `<h2>Entendi assim</h2><form class="filters" method="post" action="/pergunta"><input type="hidden" name="termo" value="Movimentos"><label>O quê<select name="what">${what}</select></label>`,
    );
    expect(page).toContain('<label>Quem<select name="who"><option value="" selected>Todos</option>');
    expect(page).toContain('<label>Serviço<select name="job"><option value="" selected>Todos</option>');
    expect(page).toContain(`<option value="${codeOf("Banho & suíte")}">Banho &amp; suíte</option>`);
    expect(page).toContain(
      `<label>Quando<select name="when">${when}</select></label><button class="btn primary" name="modo" value="filtrar">Atualizar</button></form>`,
    );
    expect(page).not.toMatch(/>Eu<|Sobre<input|sem repasses|undefined/);
    const unknown = answer("Quanto devo a Rosa?");
    expect(unknown).toContain('<option value="" selected disabled>Escolha</option>');
  });
  it("leaves out blank names, lets an unregistered bank entry be selected without giving it unrelated obligations", () => {
    const records = example();
    const other = {
      ...records,
      bank: bankOf([invented("t", { counterparty: "Telma" })]),
      conversations: recordsOf({ observations: [kept({ ...gravel, senderName: undefined })] }).conversations,
    };
    const page = answer("Quanto devo a Telma?", other);
    expect(page).toContain("A pagar · Telma · Total");
    expect(page).toContain('<p class="sheet empty">Nada em aberto.</p>');
    expect(page).not.toMatch(/undefined|@s.whatsapp.net|Ver saldos em Pessoas/);
  });
  it("warns only after the bank's last day, shows every side and links to balances when no person was chosen", () => {
    const records = example();
    const atEnd = {
      ...records,
      bank: { ...records.bank, imports: records.bank.imports.map((each) => ({ ...each, to: today })) },
    };
    const page = answer("Quanto recebi hoje?", atEnd);
    expect(page).not.toContain("Banco importado");
    expect(page).toContain("Abrir em Dinheiro");
    const due = answer("Quanto devo?");
    expect(due).toContain(">Ver saldos em Pessoas</a>");
    expect(due).not.toContain(">Lia<span");
  });
});
describe("accept-answer-chat: text and conversation filters work together", () => {
  it("matches the sender's conversations and gives the matching captions even with no text", () => {
    const records = example();
    const recordsWithChats = {
      ...records,
      people: records.people.map((person) =>
        person.id === "client"
          ? {
              ...person,
              identifiers: [
                ...person.identifiers,
                { kind: "chat-sender" as const, source: "wacli" as const, value: "private-sender" },
              ],
            }
          : person,
      ),
      conversations: recordsOf({
        observations: [
          kept({ ...gravel, sender: "private-sender", text: undefined }),
          kept({ ...gravel, message: "a", text: "Também a brita" }),
          kept({ ...gravel, message: "b", text: "Outro mês brita", at: "2026-02-01T03:00:00Z" }),
          kept({ ...gravel, message: "c", conversation: "private-2", text: "Brita em outro grupo" }),
          kept({ ...gravel, message: "d", text: "Não entra" }),
        ],
      }).conversations,
    };
    const page = answer("O que foi dito sobre a brita?", recordsWithChats, { who: "Marina", when: "janeiro" });
    expect(page).toContain("Conversa · Marina &amp; Cia · 01/01 a 31/01/2026");
    expect(page).toContain('<label>Sobre<input name="about" maxlength="200" value="brita"></label>');
    expect(page).toContain("2 mensagens sobre “brita”");
    expect(page).toContain("Nota da brita");
    expect(page).toContain("Também a brita");
    expect(page).toContain("Abrir Marina &amp; Cia");
    expect(page.match(/<h4>/g)).toHaveLength(1);
    expect(page).not.toMatch(/outro grupo|Não entra|Outro mês|private-/);
    const all = answer("Movimentos", recordsWithChats, { what: "conversa", who: "Marina" });
    expect(all).toContain('4 mensagens <span class="tag">Declarado</span>');
    expect(all).not.toContain(" sobre ");
  });
});

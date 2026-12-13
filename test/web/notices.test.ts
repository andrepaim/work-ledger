import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { AskedBooks } from "../../src/core/reimbursement-asks.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { icon } from "../../src/web/markup.ts";
import { waitingOf } from "../../src/web/pairs.ts";
import { registeringOf } from "../../src/web/registration.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { settled } from "../../src/web/settling.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { tellingAnswer, tellingAt, tellingOf, told } from "../../src/web/telling.ts";
import {
  linkOf,
  notice,
  noticeBooks,
  noticeMessages,
  owner,
  part,
  payment,
  proofFile,
  reimbursements,
  transfer,
} from "../core/notice-support.ts";
import {
  cementItem,
  contractor,
  contractorId,
  files,
  gravelAsk,
  gravelItem,
  messages,
  photo,
  readOn,
  said,
  sandAsk,
  sandItem,
} from "../core/reimbursement-support.ts";
import { accepted, owed, paid } from "../core/support.ts";
import { codeOf, holding, keys, mainOf, withoutIcons } from "./support.ts";

// The owner saying in the contractor's conversation what one transfer paid back, asked in A conferir under Pedidos,
// answered there and then shown on the contractor's page. Every name, number, id, text, amount and request here is
// invented.

const at = "2026-12-11T13:00:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-10-26", keys });

/** `books` as the records the pages are drawn from. */
const recordsOf = (books: AskedBooks): Records => ({ ...emptyRecords, ...books });

/** The conversation's records: the transfer of the 25th told to cover the gravel, the sand, the cement and the freight. */
const telling = (options: Parameters<typeof noticeBooks>[0] = {}) => recordsOf(noticeBooks(options));

/** The code of the transfer's question, and its address. */
const toldCode = codeOf(JSON.stringify(["bank-payment:told", "2026-10-25", "m-8"]));
const toldAt = `/conferir/aviso/${toldCode}`;

/** The contractor's page. */
const contractorAt = `/pessoas/${codeOf(`p:${contractor.id}`)}`;

/** The answer to a GET of `address` of `records`. */
const get = (address: string, records: Records) => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(records, view(), { method: "GET", path, query });
};

/** The `main` of the page at `address` of `records`, without icons, checked to answer `status`. */
async function mainAt(address: string, records: Records, status = 200): Promise<string> {
  const answer = await get(address, records);
  expect([address, answer.status]).toEqual([address, status]);
  return withoutIcons(mainOf(String(answer.body)));
}

/** The rows of the list of a page, each as its link's address and its two lines. */
const rowsOf = (page: string) =>
  [
    ...page.matchAll(
      /<a class="q-item" href="([^"]*)"[^>]*>.*?<span class="qq">(.*?)<\/span><span class="qm">(.*?)<\/span>/g,
    ),
  ].map(([, address, question, muted]) => [address, question, muted]);

/** The body of a form answering a question, by `acao`, `fields` instead of its own. */
const formBody = (acao: string, fields: Readonly<Record<string, string>> = {}) =>
  new TextEncoder().encode(new URLSearchParams({ pedido: "pedido-1", chave: keys.secret, acao, ...fields }).toString());

/** The records after answering the question `code` by `acao`, and the answer, the form checked to be taken. */
function answer(records: Records, acao: string, code = toldCode, fields: Readonly<Record<string, string>> = {}) {
  const asked = tellingOf({ code, body: formBody(acao, fields) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the form is refused");
  }
  const outcome = told(records, asked.value);
  return {
    outcome,
    after: outcome.ok ? outcome.value : records,
    response: tellingAnswer(outcome, asked.value, view()),
  };
}

/** The code of the proposal the answer under `pedido-1` made, and where the answer goes back to. */
const answeredCode = codeOf("told:pedido-1");
const backHere = `/conferir?tipo=pedidos&feito=${answeredCode}`;

/** `records` after the owner's `acao`, in A conferir, of the proposal `id`, against `version`. */
function decide(records: Records, id: string, version: number, acao = "desfazer"): Records {
  const body = new TextEncoder().encode(
    new URLSearchParams({ acao, versao: String(version), pedido: `${acao}-1`, chave: keys.secret }).toString(),
  );
  const asked = askedOf({ code: codeOf(id), query: "", body }, keys.secret, at);
  const outcome = asked.ok ? decided(records, asked.value) : undefined;
  if (!outcome?.ok) {
    throw new Error(`the ${acao} is refused`);
  }
  return outcome.value;
}

/**
 * The records of the transfer told on the 25th, the cement's reimbursement not recorded but the gravel's and the
 * sand's, and on the 26th the sand's receipt sent again by the contractor and asked to be paid back: a reimbursement
 * asked newer than the payment told, and the sand's reimbursement not recorded instead when `sandOwed` says so.
 */
function withAsked(): Records {
  const sent = photo("m-12", "2026-10-26T12:00:00Z", "Nota da areia de novo");
  const asking = said("m-13", "2026-10-26T12:01:00Z", "Me devolve a areia");
  const [gravel, , cement] = [gravelItem(), sandItem(), cementItem()];
  const books = noticeBooks({
    kept: [...Object.values(messages()), ...Object.values(noticeMessages()), sent, asking],
    obligations: [
      owed("reimbursement:gravel", 176.79, {
        debtor: ownSide,
        creditor: contractor.id,
        job: "cozinha",
        purpose: { kind: "reimbursement", item: gravel.id },
      }),
      owed("reimbursement:cement", 64.5, {
        debtor: ownSide,
        creditor: contractor.id,
        job: "cozinha",
        purpose: { kind: "reimbursement", item: cement.id },
      }),
    ],
    proofs: { "m-7": proofFile, "m-12": files.sand },
  });
  return recordsOf({ ...books, days: [...books.days, readOn(books, "2026-10-26", [sandAsk()])] });
}

/** A proposal that waits, of another kind: an agreement by hand undone. */
const agreementWaiting = () => ({
  id: "agreed:pedido-0",
  state: "suggested" as const,
  version: 3,
  changes: [
    {
      kind: "record-obligation" as const,
      obligation: owed("agreement:pedido-0", 50, { debtor: contractor.id, creditor: ownSide, job: "cozinha" }),
    },
  ],
  decisions: [],
});

describe("accept-payment-told-in-review: a payment told is asked in A conferir, under Pedidos", () => {
  it("counts the payments told among Pedidos, in Tudo, the title, the navigation and Hoje", async () => {
    const records = { ...withAsked(), proposals: [agreementWaiting()] };
    const page = await mainAt("/conferir", records);
    const whole = String((await get("/conferir", records)).body);

    expect(page).toContain(
      '<h1 class="review-title">A conferir<span class="n">3</span></h1><div class="chips" role="group" ' +
        'aria-label="Filtrar decisões"><a href="/conferir" aria-current="true">Tudo<span class="n">3</span></a>' +
        '<a href="/conferir?tipo=pedidos">Pedidos<span class="n">2</span></a>' +
        '<a href="/conferir?tipo=outras">Outras<span class="n">1</span></a></div>',
    );
    expect(whole).toContain('<span class="count"><span class="sr-only">, </span>3</span>');
    expect(waitingOf(records)).toEqual({ total: 3, items: 0, payments: 0, asks: 2, people: 0, relinks: 0, others: 1 });
    expect(await mainAt("/", records)).toContain(
      '<li><a href="/conferir?tipo=pedidos"><span>Pedidos da conversa</span><span class="n">2</span></a></li>',
    );
  });

  it("lists with the reimbursements asked, the newest day first, and in Tudo after the proposals, with the chat's icon", async () => {
    const records = { ...withAsked(), proposals: [agreementWaiting()] };
    const sandAt = `/conferir/pedido/${codeOf(sandItem().id)}`;

    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", records))).toEqual([
      [`${sandAt}?tipo=pedidos`, "Reembolsar R$ 95,00 a Joana Empreiteira?", "26/10/2026 · Areia média"],
      [
        `${toldAt}?tipo=pedidos`,
        "Este pagamento de R$ 400,00 cobriu estes 2 itens?",
        "Joana Empreiteira · 25/10/2026 · 2 sem registro",
      ],
    ]);
    expect(rowsOf(await mainAt("/conferir", records)).map(([address]) => address)).toEqual([
      `/conferir/${codeOf("agreed:pedido-0")}`,
      sandAt,
      toldAt,
    ]);
    expect(String((await get("/conferir?tipo=pedidos", records)).body)).toContain(
      `<a class="q-item" href="${toldAt}?tipo=pedidos"><span class="kind-ic">${icon("chat")}</span>`,
    );
  });

  it("lists a reimbursement asked before a payment told of the same day, and an older one after it", async () => {
    const sent = photo("m-10", "2026-10-25T14:20:00Z", "Nota da areia");
    const books = noticeBooks({
      kept: [...Object.values(messages()), ...Object.values(noticeMessages()), sent],
      obligations: [
        owed("reimbursement:cement", 64.5, {
          debtor: ownSide,
          creditor: contractor.id,
          job: "cozinha",
          purpose: { kind: "reimbursement", item: cementItem().id },
        }),
      ],
      proofs: { "m-7": proofFile, "m-10": files.sand },
      asks: [notice(), sandAsk({ saidIn: [3], about: [3] })],
    });
    const asking = recordsOf({ ...books, days: [...books.days, readOn(books, "2026-10-19", [gravelAsk()])] });

    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", asking)).map(([address]) => address)).toEqual([
      `/conferir/pedido/${codeOf(sandItem().id)}?tipo=pedidos`,
      `${toldAt}?tipo=pedidos`,
      `/conferir/pedido/${codeOf(gravelItem().id)}?tipo=pedidos`,
    ]);
  });

  it("shows the question, why, the messages with the parts marked, the payment, what it covers and the bar, in order", async () => {
    const page = await mainAt(`${toldAt}?tipo=pedidos`, telling());
    const proof = `/documentos/${proofFile}`;
    const amountOf = (value: string) => `<span class="amt"><span class="cur">R$ </span>${value}</span>`;
    const line = (said: string, value: string, what: string) =>
      `<li><span class="told-main">“${said}”</span><span class="told-amount">${amountOf(value)}</span>${what}</li>`;
    const covered = (what: string) => `<span class="told-what">${what} <span class="told-job">· cozinha</span></span>`;

    expect(page).toContain(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Este pagamento de ' +
        'R$ 400,00 cobriu estes 3 itens?</h2><div class="pair-why"><p>Em 25/10/2026, na conversa, você disse o ' +
        'que este pagamento pagou.</p></div><section class="q-section"><h3 class="label">Na conversa</h3>' +
        '<ul class="messages"><li><p class="who"><strong>Você</strong>, 25/10/2026 às 11:00</p>' +
        `<p class="words">Comprovante</p><p class="attached"><a href="${proof}">Comprovante de pagamento</a></p></li>` +
        '<li><p class="who"><strong>Você</strong>, 25/10/2026 às 11:01</p><p class="words">Te mandei 400,00 hoje: ' +
        "<mark>brita 176,79</mark>, <mark>areia 95,00</mark>, <mark>cimento 64,50</mark> e <mark>frete 30,00</mark>" +
        '</p></li></ul></section><section class="q-section"><h3 class="label">O pagamento</h3>' +
        `<ul class="facts pair-facts"><li><strong>Valor</strong><span>${amountOf("400,00")}</span></li>` +
        "<li><strong>Dia</strong><span>25/10/2026</span></li><li><strong>Documentos</strong><span>" +
        `<a href="${proof}#no-banco">Comprovante de pagamento de 14/01/2026</a></span></li></ul>` +
        '<div class="sheet table pair-move"><table class="money" role="table">',
    );
    expect(page).toContain(
      '<td class="who" role="cell">Joana Empreiteira</td><td class="desc" role="cell">Pix enviado<span ' +
        'class="bank-text">PIX ENVIADO JOANA</span></td><td class="num" role="cell"></td>',
    );
    expect(page).toContain(
      '</table></div></section><section class="q-section"><h3 class="label">O que ele cobre</h3><ul class="told-list">' +
        line("brita 176,79", "176,79", covered("Reembolso de Brita 2 m³")) +
        line("areia 95,00", "95,00", covered("Reembolso de Areia média")) +
        line("cimento 64,50", "64,50", covered("Reembolso de Cimento CP II")) +
        line("frete 30,00", "30,00", '<span class="told-what none">Sem reembolso registrado deste valor.</span>') +
        '</ul><p class="told-total">Total R$ 336,29 de R$ 400,00; sobram R$ 63,71 sem destino.</p>' +
        `</section><form class="q-actions" method="post" action="${toldAt}"><input type="hidden" name="pedido" ` +
        `value="${keys.decisionId}"><input type="hidden" name="chave" value="${keys.secret}">` +
        '<button class="btn primary" name="acao" value="confirmar">Sim, ligar aos 3</button>' +
        '<button class="btn" name="acao" value="recusar">Não foi isso</button></form></section>',
    );
    expect(page).not.toContain("Decidir depois");
  });

  it("says when the other side said it, a payment of no day nor movement all put, and one of no document", async () => {
    const extra = noticeMessages();
    const kept = [
      ...Object.values(messages()),
      extra.cement,
      { ...extra.proof, fromOwner: false, sender: contractorId, senderName: "Joana" },
      said("m-8", extra.notice.at, "176,79 da brita, te mandei"),
      { ...extra.thanks, ...owner },
    ];
    const theirs = paid("pix-theirs", 176.79, {
      payer: contractor.id,
      receiver: ownSide,
      job: undefined,
      documents: [proofFile],
    });
    const records = telling({
      kept,
      payments: [theirs],
      links: [],
      obligations: [owed("contract:gravel", 176.79, { debtor: contractor.id, creditor: ownSide, job: "cozinha" })],
      asks: [notice({ amount: { state: "absent" }, parts: [part(176_79, "176,79 da brita")] })],
    });
    const page = await mainAt(
      `/conferir/aviso/${codeOf(JSON.stringify(["pix-theirs", "2026-10-25", "m-8"]))}`,
      records,
    );
    const unproved = await mainAt(toldAt, telling({ payments: [payment({ documents: [] })] }));

    expect(page).toContain("<p>Em 25/10/2026, na conversa, Joana Empreiteira disse o que este pagamento pagou.</p>");
    expect(page).toContain("<li><strong>Dia</strong><span>Não informado</span></li>");
    expect(page).toContain(
      '</a></span></li></ul></section><section class="q-section"><h3 class="label">O que ele cobre</h3>',
    );
    expect(page).toContain(
      '<span class="told-what">Combinado <span class="told-job">· cozinha</span></span></li></ul>' +
        '<p class="told-total">Total R$\u00a0176,79 de R$\u00a0176,79.</p>',
    );
    expect(page).toContain('<p class="words"><mark>176,79 da brita</mark>, te mandei</p>');
    expect(unproved).toContain("<li><strong>Documentos</strong><span>Nenhum</span></li>");
    expect(unproved).toContain("pair-move");
  });

  it("marks a part only where its message writes it as it is, each after the one before", async () => {
    const extra = noticeMessages();
    const kept = [
      ...Object.values(messages()),
      extra.cement,
      { ...extra.proof, text: "Comprovante da brita 176,79" },
      { ...extra.notice, text: "Te mandei 400,00: 95,00 da areia, brita 176,79, e 95,00 de novo" },
      extra.thanks,
    ];
    const page = await mainAt(
      toldAt,
      telling({
        kept,
        asks: [
          notice({
            parts: [part(176_79, "brita 176,79"), part(95_00, "95,00 de novo"), part(95_00, "95,00 da areia")],
          }),
        ],
      }),
    );

    expect(page).toContain(
      '<p class="words">Te mandei 400,00: 95,00 da areia, <mark>brita 176,79</mark>, e <mark>95,00 de novo</mark></p>',
    );
    expect(page).toContain('<p class="words">Comprovante da brita 176,79</p>');
  });

  it("shows the one asked for, not the first of the list, and marks its row alone as current, with no tag", async () => {
    const later = [
      ...Object.values(messages()),
      ...Object.values(noticeMessages()),
      { ...said("n-1", "2026-10-26T14:00:00Z", "Mais 12,34 do extra"), ...owner },
      said("n-2", "2026-10-26T15:00:00Z", "Ok"),
    ];
    const second = payment({ id: "bank-payment:second", amount: centavos(12_34), documents: [] });
    const base = noticeBooks({
      kept: later,
      payments: [payment(), second],
      links: [linkOf("bank-payment:told", "pix-told"), linkOf(second.id, "pix-second")],
      movements: [
        transfer(),
        transfer({ transaction: "pix-second", amount: centavos(12_34), date: "2026-10-26T15:00:00.000Z" }),
      ],
      obligations: [
        ...reimbursements(),
        owed("contract:extra", 12.34, { debtor: ownSide, creditor: contractor.id, job: "cozinha" }),
      ],
    });
    const secondNotice = notice({
      saidIn: [1],
      about: [],
      amount: { state: "read", value: centavos(12_34), message: 1, excerpt: "12,34" },
      parts: [{ ...part(12_34, "12,34 do extra"), message: 1 }],
    });
    const records = recordsOf({ ...base, days: [...base.days, readOn(base, "2026-10-26", [secondNotice])] });
    const page = await mainAt(`${toldAt}?tipo=pedidos`, records);

    expect(rowsOf(page).map(([address]) => address)).toEqual([
      `/conferir/aviso/${codeOf(JSON.stringify(["bank-payment:second", "2026-10-26", "n-1"]))}?tipo=pedidos`,
      `${toldAt}?tipo=pedidos`,
    ]);
    expect(page).toContain(
      '<h2 class="question" id="pergunta">Este pagamento de R$\u00a0400,00 cobriu estes 3 itens?</h2>',
    );
    expect(page).toContain(
      `<a class="q-item" href="${toldAt}?tipo=pedidos" aria-current="true"><span class="kind-ic"></span>` +
        '<span class="q-text"><span class="qq">Este pagamento de R$\u00a0400,00 cobriu estes 3 itens?</span>' +
        '<span class="qm">Joana Empreiteira · 25/10/2026 · 1 sem registro</span></span></a></li>',
    );
    expect(page.match(/aria-current="true"><span class="kind-ic">/g)).toHaveLength(1);
  });

  it("answers the address of one that is no more, or of nothing, with the page not found", async () => {
    const records = telling();
    const { after } = answer(records, "confirmar");

    expect((await get(toldAt, records)).status).toBe(200);
    expect((await get(toldAt, after)).status).toBe(404);
    expect((await get(`/conferir/aviso/${codeOf("ninguém")}`, records)).status).toBe(404);
    expect((await get(`/conferir/aviso/${encodeURIComponent("bank-payment:told")}`, records)).status).toBe(404);
  });

  it("draws what it covers as a ruled list, the matched in the ink, the rest and the total in the secondary look", () => {
    const sheet = stylesheet();

    expect(sheet).toContain(
      "\n.told-list {\n  margin: 0; padding: 0; list-style: none; background: var(--sheet); border: 1px solid var(--rule);\n  border-radius: var(--r-ctl);\n}",
    );
    expect(sheet).toContain("\n.told-list > li + li { border-top: 1px solid var(--rule); }");
    expect(sheet).toContain("\n.told-what.none, .told-job { color: var(--ink-2); }");
    expect(sheet).toContain("\n.told-total { margin: 0; font-size: 14px; color: var(--ink-2); }");
  });
});

describe("accept-payment-told-answered: yes puts the payment towards each, no records that it was not that", () => {
  it("records yes, goes back to Pedidos saying so, with its undo, and lists it among Decididas with the list", async () => {
    const records = telling();
    const { after, response } = answer(records, "confirmar");
    const page = await mainAt(String(response.location), after);
    const heading = "Pagamento ligado a 3 itens: R$ 400,00 de 25/10/2026, com Joana Empreiteira.";

    expect([response.status, response.location]).toEqual([303, backHere]);
    expect(after.ledger.allocations.map(({ obligation, amount }) => [obligation, amount])).toEqual([
      ["reimbursement:gravel", 176_79],
      ["reimbursement:sand", 95_00],
      ["reimbursement:cement", 64_50],
    ]);
    expect(after.ledger.payments.map(({ job }) => job)).toEqual(["cozinha"]);
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Pagamento ligado a 3 itens.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pedidos">${heading}</a>` +
        `<form class="undo" method="post" action="/conferir/${answeredCode}?tipo=pedidos">`,
    );
    expect(rowsOf(page)).toEqual([]);
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", after))).toEqual([
      [`/conferir/${answeredCode}?tipo=decididas`, heading, "confirmada em 11/12/2026 às 10:00"],
    ]);
    expect(await mainAt(`/conferir/${answeredCode}`, after)).toContain(
      '<p class="decided-line">Já decidida: confirmada em 11/12/2026 às 10:00</p><ul class="told-list"><li>' +
        '<span class="told-main">Reembolso de Brita 2 m³ <span class="told-job">· cozinha</span></span>' +
        '<span class="told-amount"><span class="amt"><span class="cur">R$ </span>176,79</span></span></li><li>' +
        '<span class="told-main">Reembolso de Areia média',
    );
  });

  it("records no, saying so, and changes nothing but the proposal", async () => {
    const records = telling();
    const { after, response } = answer(records, "recusar");
    const page = await mainAt(String(response.location), after);

    expect([response.status, response.location]).toEqual([303, backHere]);
    expect([after.ledger, after.people]).toEqual([records.ledger, records.people]);
    expect(after.proposals.map(({ id, state }) => [id, state])).toEqual([["told:pedido-1", "rejected"]]);
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Anotado: não foi isso.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pedidos">Este pagamento de R$ 400,00 cobriu estes 3 itens?</a>`,
    );
  });

  it("says yes of one item in the singular, and takes the same form twice as one answer", async () => {
    const records = telling({ asks: [notice({ parts: [part(176_79, "brita 176,79")] })] });
    const once = answer(records, "confirmar");
    const twice = answer(once.after, "confirmar");
    const no = answer(answer(records, "recusar").after, "recusar");
    const amongOthers = answer({ ...records, proposals: [agreementWaiting()] }, "confirmar");
    const amongOthersTwice = answer(amongOthers.after, "confirmar");

    expect([amongOthersTwice.after, amongOthersTwice.response.status]).toEqual([amongOthers.after, 303]);
    expect(await mainAt(toldAt, records)).toContain("cobriu este item?</h2>");
    expect(await mainAt(toldAt, records)).toContain('value="confirmar">Sim, ligar</button>');
    expect(await mainAt(String(once.response.location), once.after)).toContain(
      "<span>Pagamento ligado a 1 item.</span>",
    );
    expect(twice.after).toBe(once.after);
    expect([twice.response.status, twice.response.location]).toEqual([303, backHere]);
    expect(no.after.proposals).toHaveLength(1);
    expect(no.response.location).toBe(backHere);
  });

  it("undone, waits among Pedidos worded as before, and is answered again from its bar", async () => {
    const records = telling();
    const undone = decide(answer(records, "confirmar").after, "told:pedido-1", 2);
    const page = await mainAt(`/conferir/${answeredCode}?tipo=pedidos`, undone);
    const declined = decide(answer(records, "recusar").after, "told:pedido-1", 2);

    expect(undone.ledger).toEqual(records.ledger);
    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", undone))).toEqual([
      [
        `/conferir/${answeredCode}?tipo=pedidos`,
        "Este pagamento de R$ 400,00 cobriu estes 3 itens?",
        "Joana Empreiteira · 25/10/2026",
      ],
    ]);
    expect(page).toContain(
      '<h3 class="label">Por que estou perguntando</h3><p>Você disse que este pagamento cobriu estes itens e depois ' +
        "desfez. Confirme para ligar de novo, ou recuse.</p>",
    );
    expect(page).toContain(
      '<h3 class="label">A proposta</h3><div class="to-line"><span>Pagamento ligado a 3 itens: R$ 400,00 de ' +
        '25/10/2026, com Joana Empreiteira.</span></div><ul class="told-list">',
    );
    expect(page).toContain('value="confirmar">Sim, ligar aos 3</button>');
    expect(page).toContain('value="recusar">Não foi isso</button>');
    expect(page).toContain('value="depois">Decidir depois</button>');
    expect(await mainAt(`/conferir/${answeredCode}`, declined)).toContain(
      "<p>Você disse que não foi isso e depois desfez. Confirme para ligar o pagamento, ou recuse de novo.</p>",
    );
    const again = decide(undone, "told:pedido-1", 3, "confirmar");
    expect(again.ledger.allocations).toHaveLength(3);
    expect(await mainAt(`/conferir?tipo=pedidos&feito=${answeredCode}`, again)).toContain(
      '<span>Pagamento ligado a 3 itens.</span> <a href="/conferir/',
    );
  });

  it("undone and changed since, says what changed and offers only to dismiss it, refusing a forged confirmation", async () => {
    const records = telling();
    const undone = decide(answer(records, "confirmar").after, "told:pedido-1", 2);
    const other = paid("pix-other", 95, { payer: ownSide, receiver: contractor.id, job: "cozinha", documents: [] });
    const paidOtherwise = {
      ...undone,
      ledger: {
        ...undone.ledger,
        payments: [...undone.ledger.payments, other],
        allocations: [{ id: "other", payment: "pix-other", obligation: "reimbursement:sand", amount: centavos(95_00) }],
      },
    };
    const ofKitchen = telling({ payments: [payment({ job: "cozinha" })] });
    const undoneOfKitchen = decide(answer(ofKitchen, "confirmar").after, "told:pedido-1", 2);
    const usedUp = {
      ...undoneOfKitchen,
      ledger: {
        ...undoneOfKitchen.ledger,
        obligations: [
          ...undoneOfKitchen.ledger.obligations,
          owed("agreement:x", 300, { debtor: ownSide, creditor: contractor.id, job: "cozinha" }),
        ],
        allocations: [{ id: "x", payment: "bank-payment:told", obligation: "agreement:x", amount: centavos(300_00) }],
      },
    };
    const gone = { ...undone, ledger: { ...undone.ledger, obligations: undone.ledger.obligations.slice(1) } };
    const body = new TextEncoder().encode(
      new URLSearchParams({ acao: "confirmar", versao: "3", pedido: "outra", chave: keys.secret }).toString(),
    );
    const asked = accepted(askedOf({ code: answeredCode, query: "", body }, keys.secret, at));
    const outcome = decided(paidOtherwise, asked);
    const page = await mainAt(`/conferir/${answeredCode}`, paidOtherwise);

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused" } });
    expect(decisionAnswer(outcome, asked, view()).status).toBe(409);
    expect(page).toContain("<p>Desde então, um destes itens foi pago por outro pagamento. Dispense a pergunta.</p>");
    expect(page).toContain('value="recusar">Dispensar</button>');
    expect(page).not.toContain('value="confirmar"');
    expect(await mainAt(`/conferir/${answeredCode}`, usedUp)).toContain(
      "<p>Desde então, parte deste pagamento foi ligada a outra coisa. Dispense a pergunta.</p>",
    );
    const goneAt = await mainAt(`/conferir/${answeredCode}`, gone);
    expect(goneAt).toContain("<p>Desde então, o pagamento ou um destes itens mudou. Dispense a pergunta.</p>");
    expect(goneAt).toContain(
      '<li><span class="told-main">Algo que não está mais registrado</span><span class="told-amount">',
    );
  });

  it("words a stored one whose payment is no longer kept, or whose other side is no person, by what is known", async () => {
    const records = telling();
    const declined = answer(records, "recusar").after;
    const unpaid = { ...declined, ledger: { ...declined.ledger, payments: [], bankEvidence: [] } };

    expect(rowsOf(await mainAt("/conferir?tipo=decididas", unpaid))[0]?.[1]).toBe(
      "Este pagamento cobriu estes 3 itens?",
    );
    const undone = decide(declined, "told:pedido-1", 2);
    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", { ...undone, people: [] }))[0]?.[2]).toBe("25/10/2026");
    expect(
      rowsOf(
        await mainAt("/conferir?tipo=pedidos", { ...undone, ledger: { ...undone.ledger, bankEvidence: [] } }),
      )[0]?.[2],
    ).toBe("Joana Empreiteira");
    const yes = answer(records, "confirmar").after;
    const first = paid("pix-first", 1, { payer: ownSide, receiver: "person:first", job: undefined, documents: [] });
    const notFirst = {
      ...yes,
      ledger: { ...yes.ledger, payments: [first, ...yes.ledger.payments] },
      people: [{ id: "person:first", name: "Primeira Pessoa", identifiers: [] }, ...yes.people],
    };
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", notFirst))[0]?.[1]).toBe(
      "Pagamento ligado a 3 itens: R$\u00a0400,00 de 25/10/2026, com Joana Empreiteira.",
    );
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", { ...yes, people: [] }))[0]?.[1]).toBe(
      "Pagamento ligado a 3 itens: R$ 400,00 de 25/10/2026.",
    );
    expect(
      rowsOf(await mainAt("/conferir?tipo=decididas", { ...yes, ledger: { ...yes.ledger, bankEvidence: [] } }))[0]?.[1],
    ).toBe("Pagamento ligado a 3 itens: R$ 400,00, com Joana Empreiteira.");
    const undoneYes = decide(yes, "told:pedido-1", 2);
    expect(
      await mainAt(`/conferir/${answeredCode}`, {
        ...undoneYes,
        ledger: { ...undoneYes.ledger, payments: [], bankEvidence: [] },
      }),
    ).toContain('<div class="to-line"><span>Pagamento ligado a 3 itens.</span></div>');
  });

  it("takes a yes sent under the request of a no as no longer asked, and the other way", () => {
    const records = telling();
    const yesAfterNo = answer(answer(records, "recusar").after, "confirmar");
    const noAfterYes = answer(answer(records, "confirmar").after, "recusar");

    expect([yesAfterNo.outcome.ok, yesAfterNo.response.status]).toEqual([false, 409]);
    expect([noAfterYes.outcome.ok, noAfterYes.response.status]).toEqual([false, 409]);
  });

  it("answers one no longer asked with 409 and the page saying it changed, writing nothing", () => {
    const records = telling();
    const answered = answer(records, "confirmar").after;
    const stale = answer(answered, "recusar", toldCode, { pedido: "pedido-2" });
    const unknown = answer(records, "confirmar", codeOf("ninguém"));

    expect(stale.outcome).toMatchObject({ ok: false, refusal: { reason: "changed" } });
    expect(stale.response.status).toBe(409);
    expect(withoutIcons(mainOf(String(stale.response.body)))).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
    expect(unknown.outcome).toMatchObject({ ok: false, refusal: { reason: "changed" } });
    expect([unknown.after, unknown.response.status]).toEqual([records, 409]);
  });

  it("answers a request whose id is taken by another proposal with 409 and the question in the pane", () => {
    const records = {
      ...telling(),
      proposals: [{ ...agreementWaiting(), id: "told:pedido-1", state: "confirmed" as const }],
    };
    const taken = answer(records, "confirmar");

    expect(taken.outcome).toMatchObject({ ok: false, refusal: { reason: "refused" } });
    expect(taken.response.status).toBe(409);
    expect(String(taken.response.body)).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p><h2 class="question" id="pergunta">Este pagamento de R$ 400,00',
    );
  });

  it("refuses a form not from this page before anything, and one of no answer or no request as malformed", () => {
    const wrong = tellingOf({ code: toldCode, body: formBody("confirmar", { chave: "outra" }) }, keys.secret, at);
    const noAnswer = tellingOf({ code: toldCode, body: formBody("depois") }, keys.secret, at);
    const noRequest = tellingOf({ code: toldCode, body: formBody("confirmar", { pedido: "" }) }, keys.secret, at);

    expect(wrong).toMatchObject({ ok: false, refusal: { status: 403 } });
    expect(noAnswer).toMatchObject({ ok: false, refusal: { status: 400 } });
    expect(noRequest).toMatchObject({ ok: false, refusal: { status: 400 } });
    expect(tellingOf({ code: toldCode, body: formBody("recusar") }, keys.secret, at)).toEqual({
      ok: true,
      value: { code: toldCode, id: "pedido-1", at, answer: "reject" },
    });
    expect(tellingAt(`/conferir/aviso/${toldCode}`)).toBe(toldCode);
    expect(tellingAt(`/conferir/${toldCode}`)).toBeUndefined();
  });
});

describe("accept-payment-told-answered: after yes, the person's Combinados show each obligation paid by it", () => {
  it("lists the payment under each obligation it was put towards, Quitado, and offers it no more", async () => {
    const extra = owed("contract:extra", 20, { debtor: ownSide, creditor: contractor.id, job: "cozinha" });
    const records = telling({ obligations: [...noticeBooks().ledger.obligations, extra] });
    const before = await mainAt(contractorAt, records);
    const after = answer(records, "confirmar").after;
    const person = await mainAt(contractorAt, after);
    const put = (value: string) =>
      `<ul class="settled-lines"><li>25/10/2026 · R$ ${value} de um pagamento de R$ 400,00 · ` +
      `<a href="/documentos/${proofFile}#no-banco">Comprovante de pagamento de 14/01/2026</a></li></ul>`;

    expect(before).toContain("1 pagamento pode ser deste combinado");
    for (const value of ["176,79", "95,00", "64,50"]) {
      expect(person).toContain(`Pago R$ ${value} · Quitado</span>${put(value)}`);
    }
    expect(person.match(/pode ser deste combinado/g)).toHaveLength(1);
    const body = new URLSearchParams({
      pedido: "quitar-1",
      chave: keys.secret,
      acao: "quitar",
      combinado: codeOf("contract:extra"),
      pagamento: codeOf("bank-payment:told"),
    });
    const asked = registeringOf(
      { code: codeOf(`p:${contractor.id}`), body: new TextEncoder().encode(String(body)) },
      keys.secret,
      at,
    );
    if (!asked.ok || asked.value.action !== "settle") {
      throw new Error("the settling form is refused");
    }
    const settling = settled(after, asked.value);
    expect(settling.ok).toBe(true);
    expect(await mainAt(contractorAt, accepted(settling))).toContain("Pago R$ 20,00 · Quitado");
  });
});

describe("accept-addresses-hold-no-names: a payment told is named in an address by a code", () => {
  it("writes the question's address, its form's action and the answer's redirect as codes, holding no id", async () => {
    const records = telling();
    const pages = [
      String((await get("/conferir?tipo=pedidos", records)).body),
      String((await get(toldAt, records)).body),
    ];
    const { after, response } = answer(records, "confirmar");
    pages.push(String((await get(String(response.location), after)).body));
    const addresses = pages.flatMap((page) =>
      [...page.matchAll(/(?:href|action)="([^"]*)"/g)].map(([, each]) => String(each)),
    );

    expect(addresses).toContain(toldAt);
    expect(addresses).toContain(`${toldAt}?tipo=pedidos`);
    expect(String(response.location)).toMatch(/^\/conferir\?tipo=pedidos&feito=[0-9a-f]{32}$/);
    for (const address of [...addresses, String(response.location)]) {
      expect(address).not.toMatch(/bank-payment|m-8|told:|person:|reimbursement:/);
    }
    expect(
      addresses
        .filter((address) => address.startsWith("/conferir/aviso/"))
        .every((address) => /^\/conferir\/aviso\/[0-9a-f]{32}(?:\?tipo=pedidos)?$/.test(address)),
    ).toBe(true);
    expect(payment().id).toBe("bank-payment:told");
  });
});

it("accept-conversation-links: a notices question on the timeline follows the decision and its undo", async () => {
  const records = telling();
  const page = (books: Records) => mainAt(contractorAt, books);
  expect(await page(records)).toContain(
    `avisou um pagamento · <a href="${toldAt}?tipo=pedidos">Responder em Pedidos</a>`,
  );
  const yes = answer(records, "confirmar").after;
  expect(await page(yes)).toContain(
    `avisou um pagamento · <a href="/conferir/${answeredCode}?tipo=decididas">Pagamento ligado a 3 itens.</a>`,
  );
  expect(await page(answer(records, "recusar").after)).toContain(
    `avisou um pagamento · <a href="/conferir/${answeredCode}?tipo=decididas">Anotado: não foi isso.</a>`,
  );
  expect(await page(decide(yes, "told:pedido-1", 2))).toContain(
    `avisou um pagamento · <a href="/conferir/${answeredCode}?tipo=pedidos">Responder em Pedidos</a>`,
  );
});

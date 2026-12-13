import { describe, expect, it } from "vitest";
import { jobTimeZone } from "../../src/core/days.ts";
import { ownSide, recordPayment } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import type { AskedBooks } from "../../src/core/reimbursement-asks.ts";
import { dayReader } from "../../src/intake/day-readings.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { openStore } from "../../src/store/store.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { icon } from "../../src/web/markup.ts";
import { waitingOf } from "../../src/web/pairs.ts";
import { registeringOf } from "../../src/web/registration.ts";
import { reimbursementsOf } from "../../src/web/reimbursements.ts";
import { reimbursed, reimbursingAnswer, reimbursingAt, reimbursingOf } from "../../src/web/reimbursing.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { settled, settlementAnswer } from "../../src/web/settling.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import {
  booksOf,
  contractor,
  contractorId,
  conversation,
  files,
  gravelAsk,
  gravelItem,
  messages,
  ownerId,
  photo,
  sandAsk,
  sandItem,
} from "../core/reimbursement-support.ts";
import { accepted, paid as payment } from "../core/support.ts";
import { scriptedConversationReader } from "../extraction/scripted-conversation-reader.ts";
import { codeOf, holding, itemProposal, keys, mainOf, withoutIcons } from "./support.ts";

// A contractor's receipts sent in a direct conversation and asked to be paid back, asked in A conferir under Pedidos,
// answered there and then shown on the contractor's page, the job's and the documents'. Every name, number, id, text,
// amount and request here is invented.

const at = "2026-12-11T13:00:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-10-21", keys });

/** `books` as the records the pages are drawn from. */
const recordsOf = (books: AskedBooks): Records => ({ ...emptyRecords, ...books });

/** The conversation's records: the gravel's receipt asked on the 19th, the sand's on the 20th, both registered. */
const asking = (options: Parameters<typeof booksOf>[0] = {}) => recordsOf(booksOf(options));

/** The codes of the gravel's and the sand's questions, and their addresses. */
const gravelCode = codeOf(gravelItem().id);
const sandCode = codeOf(sandItem().id);
const gravelAt = `/conferir/pedido/${gravelCode}`;
const sandAt = `/conferir/pedido/${sandCode}`;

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
function answer(records: Records, acao: string, code = gravelCode, fields: Readonly<Record<string, string>> = {}) {
  const asked = reimbursingOf({ code, body: formBody(acao, fields) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the form is refused");
  }
  const outcome = reimbursed(records, asked.value);
  return {
    outcome,
    after: outcome.ok ? outcome.value : records,
    response: reimbursingAnswer(outcome, asked.value, view()),
  };
}

/** The code of the proposal the answer under `pedido-1` made, and where the answer goes back to. */
const answeredCode = codeOf("reimbursed:pedido-1");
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

/** A question of a payment of the cement's receipt that waits, and an item proposed from it. */
const others = (): readonly Proposal[] => [
  itemProposal(gravelItem({ id: "item:cement", evidence: [files.cement] })),
  {
    id: "paid:pedido-0",
    state: "suggested",
    version: 3,
    changes: [
      {
        kind: "record-payment",
        payment: payment("bank-payment:old", 50, {
          payer: ownSide,
          receiver: contractor.id,
          documents: [files.cement],
        }),
      },
      {
        kind: "link-bank-evidence",
        evidence: { id: "bank-evidence:old", payment: "bank-payment:old", source: "saldo", transaction: "old" },
      },
    ],
    decisions: [],
  },
];

describe("accept-reimbursement-in-review: a reimbursement asked is asked in A conferir, under Pedidos", () => {
  it("counts the reimbursements asked among Pedidos, after Pagamentos, in Tudo, the title, the navigation and Hoje", async () => {
    const records = asking({ fields: { proposals: others() } });
    const page = await mainAt("/conferir", records);
    const whole = String((await get("/conferir", records)).body);

    expect(page).toContain(
      '<h1 class="review-title">A conferir<span class="n">4</span></h1><div class="chips" role="group" ' +
        'aria-label="Filtrar decisões"><a href="/conferir" aria-current="true">Tudo<span class="n">4</span></a>' +
        '<a href="/conferir?tipo=itens">Itens de recibos<span class="n">1</span></a>' +
        '<a href="/conferir?tipo=pagamentos">Pagamentos<span class="n">1</span></a>' +
        '<a href="/conferir?tipo=pedidos">Pedidos<span class="n">2</span></a></div>',
    );
    expect(whole).toContain('<span class="count"><span class="sr-only">, </span>4</span>');
    expect(waitingOf(records)).toEqual({ total: 4, items: 1, payments: 1, asks: 2, people: 0, relinks: 0, others: 0 });
    expect(await mainAt("/", records)).toContain(
      '<li><a href="/conferir?tipo=pedidos"><span>Pedidos da conversa</span><span class="n">2</span></a></li>',
    );
  });

  it("lists under Pedidos the reimbursements asked, the newest first, and in Tudo after the proposals, with the chat's icon", async () => {
    const records = asking({ fields: { proposals: others() } });
    const asked = [
      [`${sandAt}?tipo=pedidos`, "Reembolsar R$\u00a095,00 a Joana Empreiteira?", "20/10/2026 · Areia média"],
      [`${gravelAt}?tipo=pedidos`, "Reembolsar R$\u00a0176,79 a Joana Empreiteira?", "19/10/2026 · Brita 2 m³"],
    ];

    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", records))).toEqual(asked);
    expect(rowsOf(await mainAt("/conferir", records)).map(([address]) => address)).toEqual([
      `/conferir/${codeOf(`item-proposal:${files.cement}`)}`,
      `/conferir/${codeOf("paid:pedido-0")}`,
      sandAt,
      gravelAt,
    ]);
    expect(String((await get("/conferir?tipo=pedidos", records)).body)).toContain(
      `<a class="q-item" href="${gravelAt}?tipo=pedidos"><span class="kind-ic">${icon("chat")}</span>`,
    );
  });

  it("asks a reimbursement the business paid up front as one to charge", async () => {
    const all = messages();
    const owner = { fromOwner: true, sender: ownerId, senderName: undefined };
    const kept = [
      { ...all.gravel, ...owner },
      { ...all.ask, ...owner },
      { ...all.answer, fromOwner: false, sender: contractorId, senderName: "Joana" },
    ];
    const records = asking({ kept, asks: { "2026-10-19": [gravelAsk()] } });
    const page = await mainAt(gravelAt, records);

    expect(rowsOf(page)).toEqual([
      [gravelAt, "Cobrar R$\u00a0176,79 de Joana Empreiteira?", "19/10/2026 · Brita 2 m³"],
    ]);
    expect(page).toContain(
      '<div class="pair-why"><p>Em 19/10/2026, na conversa, você mandou este recibo e pediu reembolso a Joana Empreiteira.</p></div>',
    );
  });

  it("shows the question, why, the messages, the receipt as registered and the bar, in order", async () => {
    const page = await mainAt(`${gravelAt}?tipo=pedidos`, asking());
    const sender = `<a class="sender" href="${contractorAt}">Joana</a>`;
    const receipt = `/documentos/${files.gravel}`;

    expect(page).toContain(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Reembolsar R$\u00a0176,79 ' +
        'a Joana Empreiteira?</h2><div class="pair-why"><p>Em 19/10/2026, na conversa, Joana Empreiteira mandou este ' +
        'recibo e pediu reembolso.</p></div><section class="q-section"><h3 class="label">Na conversa</h3>' +
        `<ul class="messages"><li><p class="who"><strong>${sender}</strong>, 19/10/2026 às 10:00</p>` +
        `<p class="words">Nota da brita</p><p class="attached"><a href="${receipt}">Recibo</a></p></li>` +
        `<li><p class="who"><strong>${sender}</strong>, 19/10/2026 às 10:01</p>` +
        '<p class="words">Me reembolsa os 180,00 <mark>da brita</mark> por favor</p></li></ul></section>' +
        '<section class="q-section"><h3 class="label">O recibo</h3><ul class="facts pair-facts"><li><strong>Descrição' +
        '</strong><span>Brita 2 m³</span></li><li><strong>Valor</strong><span><span class="amt"><span class="cur">R$ ' +
        "</span>176,79</span></span></li><li><strong>Dia da compra</strong><span>18/10/2026</span></li><li><strong>" +
        `Obra</strong><span><a href="/obras/${codeOf("cozinha")}">cozinha</a></span></li></ul><p class="said-line">` +
        "Na conversa o valor dito foi R$\u00a0180,00; o registrado é R$\u00a0176,79.</p>" +
        `<p class="open"><a href="${receipt}">Abrir o documento</a></p></section>` +
        `<form class="q-actions" method="post" action="${gravelAt}"><input type="hidden" name="pedido" ` +
        `value="${keys.decisionId}"><input type="hidden" name="chave" value="${keys.secret}">` +
        '<button class="btn primary" name="acao" value="confirmar">Sim, registrar o reembolso</button>' +
        '<button class="btn" name="acao" value="recusar">Não é reembolso</button></form></section>',
    );
    expect(page).not.toContain("Decidir depois");
  });

  it("says no other amount, marks nothing it cannot find as written, and says yes registers the other side", async () => {
    const records = asking({
      people: [],
      items: [gravelItem({ amount: centavos(180_00), day: undefined })],
      asks: { "2026-10-19": [gravelAsk({ what: { state: "read", message: 2, excerpt: "da   brita" } })] },
    });
    const page = await mainAt(gravelAt, records);

    expect(page).not.toContain('class="said-line"');
    expect(page).not.toContain("<mark>");
    expect(page).toContain("<li><strong>Dia da compra</strong><span>Não informado</span></li>");
    expect(page).toContain(
      `<p class="pair-also">Registra também Joana em Pessoas.</p><form class="q-actions" method="post" action="${gravelAt}">`,
    );
    expect(page).toContain("Em 19/10/2026, na conversa, Joana mandou este recibo e pediu reembolso.");
  });

  it("says who asked when the receipt came from the other side than the one who asked", async () => {
    const all = messages();
    const owner = { fromOwner: true, sender: ownerId, senderName: undefined };
    const theirs = asking({
      kept: [{ ...all.gravel, ...owner }, all.ask, all.answer],
      asks: { "2026-10-19": [gravelAsk({ saidIn: [2] })] },
    });
    const ours = asking({
      kept: [all.gravel, { ...all.ask, ...owner }, all.answer],
      asks: { "2026-10-19": [gravelAsk({ saidIn: [2], amount: { state: "absent" }, what: { state: "absent" } })] },
    });

    expect(await mainAt(gravelAt, theirs)).toContain(
      "<p>Em 19/10/2026, na conversa, Joana Empreiteira pediu reembolso deste recibo.</p>",
    );
    expect(await mainAt(gravelAt, ours)).toContain(
      "<p>Em 19/10/2026, na conversa, você pediu a Joana Empreiteira reembolso deste recibo.</p>",
    );
  });

  it("names a document of another kind by its kind", async () => {
    const records = asking();
    const proof = records.readings.map((record) =>
      record.state === "read" && record.hash === files.gravel
        ? { ...record, reading: { ...record.reading, kind: { state: "read", value: "payment-proof", excerpt: "PIX" } } }
        : record,
    ) as Records["readings"];
    const page = await mainAt(gravelAt, asking({ fields: { readings: proof } }));

    expect(page).toContain("mandou este comprovante e pediu reembolso.");
    expect(page).toContain('<h3 class="label">O comprovante</h3>');
    expect(page).toContain(`<a href="/documentos/${files.gravel}">Comprovante de pagamento</a>`);
  });

  it("answers the address of one that is no more, or of no item, with the page not found", async () => {
    const records = asking();
    const { after } = answer(records, "confirmar");

    expect((await get(gravelAt, records)).status).toBe(200);
    expect((await get(gravelAt, after)).status).toBe(404);
    expect((await get(`/conferir/pedido/${codeOf("ninguém")}`, records)).status).toBe(404);
    expect((await get(`/conferir/pedido/${encodeURIComponent(gravelItem().id)}`, records)).status).toBe(404);
  });

  it("draws the line of an amount said and the messages' marks in the pane's secondary look", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("\n.said-line { margin: 0; font-size: 14px; color: var(--ink-2); }");
    expect(sheet).toContain("\n.messages .attached { margin-top: 4px; font-size: 13px; font-weight: 500; }");
    expect(sheet).toContain(
      "\n.messages mark { padding: 0 2px; border-radius: 2px; background: var(--accent-soft); color: inherit; }",
    );
  });
});

describe("accept-reimbursement-answered: yes records the reimbursement owed, no records that it is none", () => {
  it("records yes, goes back to Pedidos saying so, with its undo, and lists it among Decididas", async () => {
    const records = asking();
    const { after, response } = answer(records, "confirmar");
    const page = await mainAt(String(response.location), after);

    expect([response.status, response.location]).toEqual([303, backHere]);
    expect(after.ledger.obligations).toEqual([
      {
        id: "reimbursement:pedido-1",
        debtor: ownSide,
        creditor: contractor.id,
        amount: centavos(176_79),
        job: "cozinha",
        purpose: { kind: "reimbursement", item: gravelItem().id },
      },
    ]);
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Reembolso registrado.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pedidos">Reembolso de R$\u00a0176,79 a Joana Empreiteira, em cozinha.</a>` +
        `<form class="undo" method="post" action="/conferir/${answeredCode}?tipo=pedidos">`,
    );
    expect(rowsOf(page).map(([address]) => address)).toEqual([`${sandAt}?tipo=pedidos`]);
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", after))).toEqual([
      [
        `/conferir/${answeredCode}?tipo=decididas`,
        "Reembolso de R$\u00a0176,79 a Joana Empreiteira, em cozinha.",
        "confirmada em 11/12/2026 às 10:00",
      ],
    ]);
  });

  it("records no, saying so, and changes nothing but the proposal", async () => {
    const records = asking();
    const { after, response } = answer(records, "recusar");
    const page = await mainAt(String(response.location), after);

    expect([response.status, response.location]).toEqual([303, backHere]);
    expect([after.ledger, after.people]).toEqual([records.ledger, records.people]);
    expect(after.proposals.map(({ id, state }) => [id, state])).toEqual([["reimbursed:pedido-1", "rejected"]]);
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Anotado: não é reembolso.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pedidos">Reembolsar R$\u00a0176,79 a Joana Empreiteira?</a>`,
    );
  });

  it("registers the other side with yes when it does, and the same form twice is one answer", () => {
    const records = asking({ people: [] });
    const once = answer(records, "confirmar");
    const twice = answer(once.after, "confirmar");
    const no = answer(answer(records, "recusar").after, "recusar");

    expect(once.after.people.map(({ name }) => name)).toEqual(["Joana"]);
    expect(twice.after).toBe(once.after);
    expect([twice.response.status, twice.response.location]).toEqual([303, backHere]);
    expect(no.after.proposals).toHaveLength(1);
    expect(no.response.location).toBe(backHere);
  });

  it("undone, waits among Pedidos worded as before, and is answered again from its bar", async () => {
    const records = asking({ people: [] });
    const undone = decide(answer(records, "confirmar").after, "reimbursed:pedido-1", 2);
    const page = await mainAt(`/conferir/${answeredCode}?tipo=pedidos`, undone);
    const declined = decide(answer(records, "recusar").after, "reimbursed:pedido-1", 2);

    expect([undone.ledger.obligations, undone.people]).toEqual([[], []]);
    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", undone))).toEqual([
      [`${sandAt}?tipo=pedidos`, "Reembolsar R$\u00a095,00 a Joana?", "20/10/2026 · Areia média"],
      [`/conferir/${answeredCode}?tipo=pedidos`, "Reembolsar R$\u00a0176,79 a Joana?", "Brita 2 m³"],
    ]);
    expect(page).toContain(
      "<p>Você registrou este reembolso pedido na conversa e depois desfez. Confirme para registrar de novo, ou recuse.</p>",
    );
    expect(page).toContain(
      '<div class="to-line"><span>Reembolso de R$\u00a0176,79 a Joana, em cozinha.</span><span class="m">Brita 2 m³</span>' +
        '<span class="m">Registra também Joana em Pessoas.</span></div>',
    );
    expect(page).toContain('value="confirmar">Sim, registrar o reembolso</button>');
    expect(page).toContain('value="recusar">Não é reembolso</button>');
    expect(await mainAt(`/conferir/${answeredCode}`, declined)).toContain(
      "<p>Você disse que isto não é um reembolso e depois desfez. Confirme para registrar o reembolso, ou recuse de novo.</p>",
    );
    const again = decide(undone, "reimbursed:pedido-1", 3, "confirmar");
    expect(again.ledger.obligations.map(({ id }) => id)).toEqual(["reimbursement:pedido-1"]);
    expect(await mainAt(`/conferir?tipo=pedidos&feito=${answeredCode}`, again)).toContain(
      '<span>Reembolso registrado.</span> <a href="/conferir/',
    );
  });

  it("refuses to confirm again one whose other side is no longer recorded, offering only to dismiss it", async () => {
    const records = asking();
    const undone = decide(answer(records, "confirmar").after, "reimbursed:pedido-1", 2);
    const gone = { ...undone, people: [] };
    const body = new TextEncoder().encode(
      new URLSearchParams({ acao: "confirmar", versao: "3", pedido: "outra", chave: keys.secret }).toString(),
    );
    const asked = accepted(askedOf({ code: answeredCode, query: "", body }, keys.secret, at));
    const outcome = decided(gone, asked);
    const page = await mainAt(`/conferir/${answeredCode}`, gone);

    const refusedPage = decisionAnswer(outcome, asked, view());

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "reimbursed-again" } });
    expect(refusedPage.status).toBe(409);
    expect(withoutIcons(mainOf(String(refusedPage.body)))).toContain(
      '<p class="alert" role="alert">Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela ' +
        'não vale mais, recuse.</p><h2 class="question" id="pergunta">Reembolsar R$\u00a0176,79 a uma pessoa que não ' +
        "está mais registrada?</h2>",
    );
    expect(page).toContain("Reembolsar R$\u00a0176,79 a uma pessoa que não está mais registrada?");
    expect(page).toContain("Este reembolso era com uma pessoa que foi retirada.");
    expect(page).toContain('value="recusar">Dispensar</button>');
    expect(page).not.toContain('value="confirmar"');
  });

  it("takes a yes sent under the request of a no as no longer asked, and the other way", () => {
    const records = asking();
    const yesAfterNo = answer(answer(records, "recusar").after, "confirmar");
    const noAfterYes = answer(answer(records, "confirmar").after, "recusar");

    expect([yesAfterNo.outcome.ok, yesAfterNo.response.status]).toEqual([false, 409]);
    expect([noAfterYes.outcome.ok, noAfterYes.response.status]).toEqual([false, 409]);
  });

  it("words one the business paid up front, once recorded and once undone, and one whose item is gone", async () => {
    const all = messages();
    const owner = { fromOwner: true, sender: ownerId, senderName: undefined };
    const kept = [
      { ...all.gravel, ...owner },
      { ...all.ask, ...owner },
      { ...all.answer, fromOwner: false, sender: contractorId, senderName: "Joana" },
    ];
    const records = asking({ kept, asks: { "2026-10-19": [gravelAsk()] } });
    const yes = answer(records, "confirmar").after;
    const undone = decide(yes, "reimbursed:pedido-1", 2);
    const gone = { ...undone, ledger: { ...undone.ledger, items: [] } };

    expect(rowsOf(await mainAt("/conferir?tipo=decididas", yes))[0]?.[1]).toBe(
      "Reembolso de R$\u00a0176,79 a receber de Joana Empreiteira, em cozinha.",
    );
    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", undone))).toEqual([
      [`/conferir/${answeredCode}?tipo=pedidos`, "Cobrar R$\u00a0176,79 de Joana Empreiteira?", "Brita 2 m³"],
    ]);
    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", gone))[0]?.[2]).toBe("Item que não está mais registrado");
  });

  it("answers one no longer asked with 409 and the page saying it changed, writing nothing", async () => {
    const records = asking();
    const answered = answer(records, "confirmar").after;
    const stale = answer(answered, "recusar", gravelCode, { pedido: "pedido-2" });
    const unknown = answer(records, "confirmar", codeOf("ninguém"));

    expect(stale.outcome).toMatchObject({ ok: false, refusal: { reason: "changed" } });
    expect(stale.response.status).toBe(409);
    expect(withoutIcons(mainOf(String(stale.response.body)))).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
    expect(unknown.outcome).toMatchObject({ ok: false, refusal: { reason: "unknown" } });
    expect(unknown.response.status).toBe(404);
  });

  it("answers a request whose id is taken for another question with 409 and the question in the pane", () => {
    const records = answer(asking(), "confirmar").after;
    const taken = answer(records, "confirmar", sandCode);

    expect(taken.outcome).toMatchObject({ ok: false, refusal: { reason: "refused" } });
    expect(taken.response.status).toBe(409);
    expect(String(taken.response.body)).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p><h2 class="question" id="pergunta">Reembolsar R$\u00a095,00',
    );
  });

  it("refuses a form not from this page before anything, and one of no answer or no request as malformed", () => {
    const wrong = reimbursingOf({ code: gravelCode, body: formBody("confirmar", { chave: "outra" }) }, keys.secret, at);
    const noAnswer = reimbursingOf({ code: gravelCode, body: formBody("depois") }, keys.secret, at);
    const noRequest = reimbursingOf({ code: gravelCode, body: formBody("confirmar", { pedido: "" }) }, keys.secret, at);

    expect(wrong).toMatchObject({ ok: false, refusal: { status: 403 } });
    expect(noAnswer).toMatchObject({ ok: false, refusal: { status: 400 } });
    expect(noRequest).toMatchObject({ ok: false, refusal: { status: 400 } });
    expect(reimbursingAt(`/conferir/pedido/${gravelCode}`)).toBe(gravelCode);
    expect(reimbursingAt(`/conferir/${gravelCode}`)).toBeUndefined();
  });
});

describe("accept-reimbursement-shown: a reimbursement recorded is among Combinados, and what the chat asked is said", () => {
  it("lists it among the contractor's and the job's Combinados, with the item, and lets a payment to them be of it", async () => {
    const records = answer(asking(), "confirmar").after;
    const pix = payment("pix-1", 176.79, {
      payer: ownSide,
      receiver: contractor.id,
      job: undefined,
      origin: "statement",
    });
    const paying = { ...records, ledger: accepted(recordPayment(records.ledger, pix)) };
    const person = await mainAt(contractorAt, paying);

    expect(person).toContain(
      '<li class="agreement"><span class="tag owe">A pagar</span><span class="agreed"><span class="amt"><span ' +
        `class="cur">R$ </span>176,79</span></span><a class="agreed-job" href="/obras/${codeOf("cozinha")}">cozinha</a>` +
        '<span class="agreed-what">reembolso de Brita 2 m³</span><span class="progress">Pago R$\u00a00,00 · falta R$\u00a0176,79</span>',
    );
    expect(await mainAt(`/obras/${codeOf("cozinha")}`, paying)).toContain(
      `<span class="agreed-with">com <a href="${contractorAt}">Joana Empreiteira</a></span>` +
        '<span class="agreed-what">reembolso de Brita 2 m³</span>',
    );
    const body = new URLSearchParams({
      pedido: "quitar-1",
      chave: keys.secret,
      acao: "quitar",
      combinado: codeOf("reimbursement:pedido-1"),
      pagamento: codeOf("pix-1"),
    });
    const asked = registeringOf(
      { code: codeOf(`p:${contractor.id}`), body: new TextEncoder().encode(String(body)) },
      keys.secret,
      at,
    );
    if (!asked.ok || asked.value.action !== "settle") {
      throw new Error("the settling form is refused");
    }
    const outcome = settled(paying, asked.value);
    expect(settlementAnswer(outcome, asked.value, view(), "").status).toBe(303);
    expect(await mainAt(contractorAt, accepted(outcome))).toContain("Pago R$\u00a0176,79 · Quitado");
  });

  it("says on the item's question that the chat asked a reimbursement of its receipt, and where it will be asked", async () => {
    const records = asking({ items: [sandItem()], fields: { proposals: [itemProposal(gravelItem())] } });
    const page = await mainAt(`/conferir/${codeOf(`item-proposal:${files.gravel}`)}`, records);
    const line =
      '<p class="asked-line"><span>Na conversa: Joana pediu reembolso deste recibo em 19/10/2026. Depois de ' +
      "registrar, a pergunta do reembolso aparece em Pedidos.</span></p>";

    expect(page).toContain(
      `<h2 class="question" id="pergunta">Registrar este recibo de R$\u00a0176,79 em cozinha?</h2>${line}`,
    );
    expect(
      await mainAt(
        `/conferir/${codeOf(`item-proposal:${files.cement}`)}`,
        asking({ fields: { proposals: [itemProposal(sandItem({ evidence: [files.cement] }))] } }),
      ),
    ).not.toContain("asked-line");
  });

  it("says on the document's page what the chat asked: a link to the question, then how it was answered", async () => {
    const records = asking();
    const yes = answer(records, "confirmar").after;
    const no = answer(records, "recusar").after;
    const undone = decide(yes, "reimbursed:pedido-1", 2);
    const at = `/documentos/${files.gravel}`;
    const words = "Na conversa: Joana pediu reembolso deste recibo em 19/10/2026.";
    const decision = `/conferir/${answeredCode}`;

    expect(await mainAt(at, records)).toContain(
      `</ul><p class="asked-line"><span><a href="${gravelAt}">${words}</a></span></p></section>`,
    );
    expect(await mainAt(at, yes)).toContain(
      `<p class="asked-line"><span>${words} Reembolso registrado. <a href="${decision}">Ver a decisão</a></span></p>`,
    );
    expect(await mainAt(at, no)).toContain(
      `<p class="asked-line"><span>${words} Você disse que não é reembolso. <a href="${decision}">Ver a decisão</a></span></p>`,
    );
    expect(await mainAt(at, undone)).toContain(
      `<p class="asked-line"><span><a href="${decision}">${words}</a></span></p>`,
    );
    expect(await mainAt(at, asking({ items: [] }))).toContain(`<p class="asked-line"><span>${words}</span></p>`);
    expect(
      await mainAt(
        `/documentos/${files.cement}`,
        asking({ kept: [...Object.values(messages()), photo("m-6", "2026-10-20T15:00:00Z", "Nota do cimento")] }),
      ),
    ).not.toContain("asked-line");
  });

  it("says who asked by the words that fit: the owner, or more than one", async () => {
    const all = messages();
    const owner = { fromOwner: true, sender: ownerId, senderName: undefined };
    const mine = asking({
      kept: [all.gravel, { ...all.ask, ...owner }, all.answer],
      asks: { "2026-10-19": [gravelAsk({ saidIn: [2], amount: { state: "absent" }, what: { state: "absent" } })] },
      people: [],
    });
    const mixed = asking({
      kept: [all.gravel, { ...all.ask, ...owner }, all.answer],
      asks: { "2026-10-19": [gravelAsk({ amount: { state: "absent" }, what: { state: "absent" } })] },
    });

    expect(await mainAt(`/documentos/${files.gravel}`, mine)).toContain(
      "Na conversa: você pediu reembolso deste recibo em 19/10/2026.",
    );
    expect(await mainAt(`/documentos/${files.gravel}`, mixed)).toContain(
      "Na conversa: pediram reembolso deste recibo em 19/10/2026.",
    );
  });

  it("draws the line of what the chat asked in the secondary look, with the chat's icon", async () => {
    const sheet = stylesheet();

    expect(String((await get(`/documentos/${files.gravel}`, asking())).body)).toContain(
      `<p class="asked-line">${icon("chat")}<span>`,
    );
    expect(sheet).toContain(
      "\n.asked-line { display: flex; gap: 8px; align-items: flex-start; margin: 0; font-size: 14px; line-height: 1.45; color: var(--ink-2); }",
    );
    expect(sheet).toContain(
      "\n.agreed-what { min-width: 0; font-size: 13px; color: var(--ink-2); overflow-wrap: anywhere; }",
    );
  });
});

describe("accept-reimbursement-in-review: the pane and the rows say exactly what they say", () => {
  it("marks the row shown as current, with no tag, and marks an excerpt at the start of its message", async () => {
    const records = asking({
      asks: { "2026-10-19": [gravelAsk({ what: { state: "read", message: 2, excerpt: "Me reembolsa" } })] },
    });
    const page = await mainAt(`${gravelAt}?tipo=pedidos`, records);

    expect(page).toContain(
      `<a class="q-item" href="${gravelAt}?tipo=pedidos" aria-current="true"><span class="kind-ic"></span>` +
        '<span class="q-text"><span class="qq">Reembolsar R$\u00a0176,79 a Joana Empreiteira?</span><span class="qm">' +
        "19/10/2026 · Brita 2 m³</span></span></a></li>",
    );
    expect(page).toContain('<p class="words"><mark>Me reembolsa</mark> os 180,00 da brita por favor</p>');
  });

  it("says nothing between the facts and the link to the document when the amount said is the item's", async () => {
    const records = asking({ items: [gravelItem({ amount: centavos(180_00) })] });

    expect(await mainAt(gravelAt, records)).toContain('</ul><p class="open">');
  });

  it("takes the same form twice as one answer among other proposals", () => {
    const records = asking({ fields: { proposals: others() } });
    const once = answer(records, "confirmar");
    const twice = answer(once.after, "confirmar");

    expect([twice.after === once.after, twice.response.status]).toEqual([true, 303]);
  });

  it("words a stored one in its sections, with no line of a person when it records none, by its own item", async () => {
    const records = asking();
    const undone = decide(answer(records, "confirmar", sandCode).after, "reimbursed:pedido-1", 2);
    const page = await mainAt(`/conferir/${answeredCode}`, undone);

    expect(page).toContain(
      '<section class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Você registrou este reembolso',
    );
    expect(page).toContain(
      '<section class="q-section"><h3 class="label">A proposta</h3><div class="to-line"><span>Reembolso de ' +
        'R$\u00a095,00 a Joana Empreiteira, em cozinha.</span><span class="m">Areia média</span></div>',
    );
  });

  it("names among Decididas a person no longer recorded as such", async () => {
    const yes = answer(asking(), "confirmar").after;
    const gone = { ...yes, people: [] };

    expect(rowsOf(await mainAt("/conferir?tipo=decididas", gone))[0]?.[1]).toBe(
      "Reembolso de R$\u00a0176,79 a uma pessoa que não está mais registrada, em cozinha.",
    );
  });

  it("names, among Combinados, the item the reimbursement points at, not another of the ledger", async () => {
    const records = answer(asking(), "confirmar", sandCode).after;

    expect(await mainAt(contractorAt, records)).toContain('<span class="agreed-what">reembolso de Areia média</span>');
  });
});

describe("accept-reimbursement-asked: a day the run of readings keeps is current for the pages' list", () => {
  it("asks, from the days the intake's reader read and kept, the reimbursements they say", async () => {
    const store = openStore(":memory:");
    store.change(() => ({ ok: true, value: asking({ asks: {} }) }));
    const reader = scriptedConversationReader(
      { ok: true, value: { asks: [gravelAsk()] } },
      { ok: true, value: { asks: [sandAsk()] } },
    );
    const read = await dayReader(
      store,
      reader,
      "invented-model-a",
      jobTimeZone,
    )({
      conversation,
      from: "2026-10-19T03:00:00Z",
      to: "2026-10-21T03:00:00Z",
      at,
    });

    expect(read).toMatchObject({ ok: true, value: { read: 2 } });
    expect(reimbursementsOf(store.read()).map(({ item }) => item.id)).toEqual([sandItem().id, gravelItem().id]);
    store.close();
  });
});

it("accept-conversation-links: a reimbursements question on the timeline follows the decision and its undo", async () => {
  const records = asking();
  const page = (books: Records) => mainAt(contractorAt, books);
  expect(await page(records)).toContain(
    `pediu reembolso · <a href="${gravelAt}?tipo=pedidos">Responder em Pedidos</a>`,
  );
  const yes = answer(records, "confirmar").after;
  expect(await page(yes)).toContain(
    `pediu reembolso · <a href="/conferir/${answeredCode}?tipo=decididas">Reembolso registrado.</a>`,
  );
  expect(await page(answer(records, "recusar").after)).toContain(
    `pediu reembolso · <a href="/conferir/${answeredCode}?tipo=decididas">Anotado: não é reembolso.</a>`,
  );
  expect(await page(decide(yes, "reimbursed:pedido-1", 2))).toContain(
    `pediu reembolso · <a href="/conferir/${answeredCode}?tipo=pedidos">Responder em Pedidos</a>`,
  );
});

it("accept-conversation-links: one message may say two things before either has a question", async () => {
  const page = await mainAt(
    contractorAt,
    asking({ items: [], asks: { "2026-10-19": [gravelAsk({ kind: "payment-request", saidIn: [2] }), gravelAsk()] } }),
  );
  expect(page).toContain(
    '<p class="asked-line"><span>pediu um pagamento</span></p><p class="asked-line"><span>pediu reembolso</span></p>',
  );
});

import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { AskedBooks } from "../../src/core/reimbursement-asks.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { agreedTold, agreeingToldAnswer, agreeingToldAt, agreeingToldOf } from "../../src/web/agreeing-told.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { icon } from "../../src/web/markup.ts";
import { waitingOf } from "../../src/web/pairs.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { stageAsk, stageBooks, stageMessages } from "../core/agreement-support.ts";
import { notice, noticeBooks, noticeMessages } from "../core/notice-support.ts";
import {
  contractor,
  gravelAsk,
  gravelItem,
  messages,
  photo,
  readOn,
  said,
  sandAsk,
  sandItem,
} from "../core/reimbursement-support.ts";
import { accepted, owed } from "../core/support.ts";
import { codeOf, holding, keys, mainOf, withoutIcons } from "./support.ts";

// The contractor and the owner settling an amount for a stage of the work in their conversation, asked in A conferir
// under Pedidos, answered there with who pays and for which job, and then shown on the contractor's and the job's
// pages. Every name, number, id, text, amount and request here is invented.

const at = "2026-12-11T13:00:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-10-26", keys });

/** `books` as the records the pages are drawn from. */
const recordsOf = (books: AskedBooks): Records => ({ ...emptyRecords, ...books });

/** The conversation's records: the stage settled on the 22nd, unless `options` say otherwise. */
const settling = (options: Parameters<typeof stageBooks>[0] = {}) => recordsOf(stageBooks(options));

/** The code of the stage's question, and its address. */
const stageCode = codeOf(JSON.stringify(["2026-10-22", "m-20"]));
const stageAt = `/conferir/acordo/${stageCode}`;

/** The contractor's page, and the kitchen's. */
const contractorAt = `/pessoas/${codeOf(`p:${contractor.id}`)}`;
const kitchenAt = `/obras/${codeOf("cozinha")}`;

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

/** What the yes's form sends by default: the business pays the contractor R$ 6.000,00 for the kitchen. */
const servicing = { quem: "voce", valor: "6.000,00", obra: "cozinha" } as const;

/** The body of a form answering the question, by `acao`, with `fields`. */
const formBody = (acao: string, fields: Readonly<Record<string, string>> = {}) =>
  new TextEncoder().encode(new URLSearchParams({ pedido: "pedido-1", chave: keys.secret, acao, ...fields }).toString());

/** The records after answering the question `code` by `acao`, and the answer, the form checked to be taken. */
function answer(
  records: Records,
  acao: string,
  fields: Readonly<Record<string, string>> = acao === "confirmar" ? servicing : {},
  code = stageCode,
) {
  const asked = agreeingToldOf({ code, body: formBody(acao, fields) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the form is refused");
  }
  const outcome = agreedTold(records, asked.value);
  return {
    outcome,
    after: outcome.ok ? outcome.value : records,
    response: agreeingToldAnswer(outcome, asked.value, view()),
  };
}

/** The code of the proposal the answer under `pedido-1` made, and where the answer goes back to. */
const answeredCode = codeOf("settled-amount:pedido-1");
const backHere = `/conferir?tipo=pedidos&feito=${answeredCode}`;

/** `records` after the owner's `acao`, in A conferir, of the proposal `id`, against `version`, or why not. */
function deciding(records: Records, id: string, version: number, acao = "desfazer") {
  const body = new TextEncoder().encode(
    new URLSearchParams({ acao, versao: String(version), pedido: `${acao}-1`, chave: keys.secret }).toString(),
  );
  const asked = accepted(askedOf({ code: codeOf(id), query: "", body }, keys.secret, at));
  const outcome = decided(records, asked);
  return { outcome, response: decisionAnswer(outcome, asked, view()) };
}

/** `records` after the owner's `acao` of the proposal `id`, checked to be taken. */
function decide(records: Records, id: string, version: number, acao = "desfazer"): Records {
  const { outcome } = deciding(records, id, version, acao);
  if (!outcome.ok) {
    throw new Error(`the ${acao} is refused`);
  }
  return outcome.value;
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

describe("accept-agreement-told-in-review: an agreement told is asked in A conferir, under Pedidos", () => {
  it("counts the agreements told among Pedidos, in Tudo, the title, the navigation and Hoje", async () => {
    const records = { ...settling(), proposals: [agreementWaiting()] };
    const page = await mainAt("/conferir", records);
    const whole = String((await get("/conferir", records)).body);

    expect(page).toContain(
      '<h1 class="review-title">A conferir<span class="n">2</span></h1><div class="chips" role="group" ' +
        'aria-label="Filtrar decisões"><a href="/conferir" aria-current="true">Tudo<span class="n">2</span></a>' +
        '<a href="/conferir?tipo=pedidos">Pedidos<span class="n">1</span></a>' +
        '<a href="/conferir?tipo=outras">Outras<span class="n">1</span></a></div>',
    );
    expect(whole).toContain('<span class="count"><span class="sr-only">, </span>2</span>');
    expect(waitingOf(records)).toEqual({ total: 2, items: 0, payments: 0, asks: 1, people: 0, relinks: 0, others: 1 });
    expect(await mainAt("/", records)).toContain(
      '<li><a href="/conferir?tipo=pedidos"><span>Pedidos da conversa</span><span class="n">1</span></a></li>',
    );
  });

  it("lists it with the chat's icon, its question and its day with what it is for, after the proposals in Tudo", async () => {
    const records = { ...settling(), proposals: [agreementWaiting()] };
    const untold = settling({ asks: [stageAsk({ what: { state: "absent" } })] });

    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", records))).toEqual([
      [`${stageAt}?tipo=pedidos`, "Combinado de R$ 6.000,00 com Joana Empreiteira?", "22/10/2026 · etapa do reboco"],
    ]);
    expect(rowsOf(await mainAt("/conferir", records)).map(([address]) => address)).toEqual([
      `/conferir/${codeOf("agreed:pedido-0")}`,
      stageAt,
    ]);
    expect(String((await get("/conferir?tipo=pedidos", records)).body)).toContain(
      `<a class="q-item" href="${stageAt}?tipo=pedidos" aria-current="true"><span class="kind-ic">${icon("chat")}</span>`,
    );
    expect(rowsOf(await mainAt("/conferir", untold))[0]?.[2]).toBe("22/10/2026");
    expect(await mainAt("/conferir?tipo=pedidos", records)).toContain(
      '<span class="qm">22/10/2026 · etapa do reboco</span></span></a></li></ol></nav>',
    );
  });

  it("merges it with the other asks by day, the newest first, after a reimbursement asked of the same day", async () => {
    const { stage, closed } = stageMessages();
    const [gravel, ask, answered] = Object.values(messages());
    const sand = photo("m-4", "2026-10-22T13:00:00Z", "Nota da areia");
    const sandAsking = said("m-5", "2026-10-22T13:01:00Z", "Paguei a areia, me devolve");
    const records = settling({
      kept: [gravel, ask, answered, stage, closed, sand, sandAsking].flatMap((each) =>
        each === undefined ? [] : [each],
      ),
      items: [gravelItem(), sandItem()],
      asks: [stageAsk(), sandAsk({ saidIn: [3, 4], about: [3] })],
      more: { "2026-10-19": [gravelAsk()] },
    });

    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", records)).map(([address]) => address)).toEqual([
      `/conferir/pedido/${codeOf(sandItem().id)}?tipo=pedidos`,
      `${stageAt}?tipo=pedidos`,
      `/conferir/pedido/${codeOf(gravelItem().id)}?tipo=pedidos`,
    ]);
  });

  it("lists it after a payment told of the same day", async () => {
    const extra = noticeMessages();
    const closing = said("m-10", "2026-10-25T16:00:00Z", "E a próxima etapa fica 900,00");
    const books = noticeBooks({ kept: [...Object.values(messages()), ...Object.values(extra), closing] });
    const agreed = stageAsk({
      saidIn: [4],
      amount: { state: "read", value: centavos(900_00), message: 4, excerpt: "900,00" },
      what: { state: "read", message: 4, excerpt: "próxima etapa" },
    });
    const records = recordsOf({ ...books, days: [readOn(books, "2026-10-25", [agreed, notice()])] });

    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", records)).map(([, question]) => question)).toEqual([
      "Este pagamento de R$ 400,00 cobriu estes 3 itens?",
      "Combinado de R$ 900,00 com Joana Empreiteira?",
    ]);
  });

  it("shows the question, why, the messages with the amount and what it is for marked, then the form and the bar", async () => {
    const page = await mainAt(`${stageAt}?tipo=pedidos`, settling());
    const hidden =
      `<input type="hidden" name="pedido" value="${keys.decisionId}">` +
      `<input type="hidden" name="chave" value="${keys.secret}">`;

    expect(page).toContain(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Combinado de ' +
        'R$ 6.000,00 com Joana Empreiteira?</h2><div class="pair-why"><p>Em 22/10/2026, na conversa, vocês ' +
        'fecharam um valor.</p></div><section class="q-section"><h3 class="label">Na conversa</h3>' +
        '<ul class="messages"><li><p class="who"><strong><a class="sender" href="/pessoas/' +
        `${codeOf(`p:${contractor.id}`)}">Joana</a></strong>, 22/10/2026 às 09:00</p><p class="words">A ` +
        '<mark>etapa do reboco</mark> fica em <mark>6.000,00</mark></p></li><li><p class="who"><strong>Você' +
        '</strong>, 22/10/2026 às 09:05</p><p class="words">Fechado, pode começar segunda</p></li></ul></section>' +
        '<section class="q-section"><h3 class="label">O combinado</h3><form class="disclosed agree-form" ' +
        `id="combinado" method="post" action="${stageAt}">${hidden}<fieldset class="choices" role="radiogroup">` +
        '<legend>Quem paga</legend><label class="choice"><input type="radio" name="quem" value="pessoa" required>' +
        'Joana Empreiteira paga a você</label><label class="choice"><input type="radio" name="quem" value="voce" ' +
        'required>Você paga a Joana Empreiteira</label></fieldset><div class="pair"><div class="field"><label ' +
        'for="valor">Valor (R$)</label><input class="input" type="text" inputmode="decimal" required id="valor" ' +
        'name="valor" value="6.000,00"></div><div class="field"><label for="obra">Obra</label><input class="input ' +
        'text" type="text" list="obras" required id="obra" name="obra" value=""><datalist id="obras"></datalist>' +
        '</div></div></form></section><div class="q-actions"><button class="btn primary" form="combinado" ' +
        'name="acao" value="confirmar">Registrar o combinado</button>' +
        `<form method="post" action="${stageAt}">${hidden}<button class="btn" name="acao" value="recusar">` +
        "Não é um combinado</button></form></div></section>",
    );
    expect(page).not.toContain("Decidir depois");
    expect(page).not.toContain("<details");
    expect(stylesheet()).toContain("\n.q-actions > form { display: contents; }\n");
  });

  it("offers the jobs known, and marks each excerpt where it is written, side by side or in two messages", async () => {
    const { stage, closed } = stageMessages();
    const kept = [...Object.values(messages()), { ...stage, text: "6.000,00pela etapa do reboco, 6.000,00" }, closed];
    const page = await mainAt(
      stageAt,
      settling({
        kept,
        items: [gravelItem(), sandItem({ job: "banheiro" })],
        asks: [stageAsk({ what: { state: "read", message: 1, excerpt: "pela etapa" } })],
      }),
    );
    const split = await mainAt(
      stageAt,
      settling({ asks: [stageAsk({ what: { state: "read", message: 2, excerpt: "pode começar" } })] }),
    );
    const overlapping = await mainAt(
      stageAt,
      settling({ asks: [stageAsk({ what: { state: "read", message: 1, excerpt: "fica em 6.000,00" } })] }),
    );
    const echoed = await mainAt(
      stageAt,
      settling({ kept: [...Object.values(messages()), stage, { ...closed, text: "Fechado em 6.000,00" }] }),
    );
    const unwritten = await mainAt(
      stageAt,
      settling({
        kept: [...Object.values(messages()), { ...stage, text: "A etapa do  reboco fica em 6.000,00" }, closed],
      }),
    );

    expect(page).toContain('<p class="words"><mark>6.000,00</mark><mark>pela etapa</mark> do reboco, 6.000,00</p>');
    expect(page).toContain('<datalist id="obras"><option value="banheiro"><option value="cozinha"></datalist>');
    expect(split).toContain('<p class="words">A etapa do reboco fica em <mark>6.000,00</mark></p>');
    expect(split).toContain('<p class="words">Fechado, <mark>pode começar</mark> segunda</p>');
    expect(overlapping).toContain('<p class="words">A etapa do reboco <mark>fica em 6.000,00</mark></p>');
    expect(echoed).toContain('<p class="words">Fechado em 6.000,00</p>');
    expect(unwritten).toContain('<p class="words">A etapa do  reboco fica em <mark>6.000,00</mark></p>');
  });

  it("shows the one asked for, marking its row alone as current, and answers one no more with the page not found", async () => {
    const { stage, closed } = stageMessages();
    const later = said("m-23", "2026-10-23T12:00:00Z", "E a pintura sai por 2.500,00");
    const records = settling({
      kept: [...Object.values(messages()), stage, closed, later],
      more: {
        "2026-10-23": [
          stageAsk({
            saidIn: [1],
            amount: { state: "read", value: centavos(2_500_00), message: 1, excerpt: "2.500,00" },
            what: { state: "absent" },
          }),
        ],
      },
    });
    const page = await mainAt(stageAt, records);
    const { after } = answer(settling(), "confirmar");

    expect(rowsOf(page).map(([address]) => address)).toEqual([
      `/conferir/acordo/${codeOf(JSON.stringify(["2026-10-23", "m-23"]))}`,
      stageAt,
    ]);
    expect(page).toContain('<h2 class="question" id="pergunta">Combinado de R$ 6.000,00');
    expect(page.match(/aria-current="true"><span class="kind-ic">/g)).toHaveLength(1);
    expect(page).toContain(`<a class="q-item" href="${stageAt}" aria-current="true">`);
    expect((await get(stageAt, after)).status).toBe(404);
    expect((await get(`/conferir/acordo/${codeOf("ninguém")}`, records)).status).toBe(404);
    expect((await get(`/conferir/acordo/${encodeURIComponent("2026-10-22")}`, records)).status).toBe(404);
  });
});

describe("accept-agreement-told-answered: yes records the agreement as said, no records that it is none", () => {
  it("records yes as said, goes back to Pedidos saying so, with its undo, and lists it among Decididas", async () => {
    const records = settling();
    const { after, response } = answer(records, "confirmar");
    const page = await mainAt(String(response.location), after);
    const heading = "Combinado registrado: você paga a Joana Empreiteira R$ 6.000,00, em cozinha.";

    expect([response.status, response.location]).toEqual([303, backHere]);
    expect(after.ledger.obligations).toEqual([
      owed('agreement:["pedido-1","2026-10-22","m-20"]', 6_000, {
        debtor: ownSide,
        creditor: contractor.id,
        job: "cozinha",
        purpose: { kind: "service" },
      }),
    ]);
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Combinado registrado.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pedidos">${heading}</a>` +
        `<form class="undo" method="post" action="/conferir/${answeredCode}?tipo=pedidos">`,
    );
    expect(rowsOf(page)).toEqual([]);
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", after))).toEqual([
      [`/conferir/${answeredCode}?tipo=decididas`, heading, "confirmada em 11/12/2026 às 10:00"],
    ]);
  });

  it("records the person paying, the amount typed and the job as the jobs known spell it", () => {
    const records = settling({ items: [gravelItem({ job: "Cozinha Nova" })] });
    const { after } = answer(records, "confirmar", { quem: "pessoa", valor: "R$ 5.500", obra: "  cozinha   nova " });

    expect(after.ledger.obligations).toEqual([
      owed('agreement:["pedido-1","2026-10-22","m-20"]', 5_500, {
        debtor: contractor.id,
        creditor: ownSide,
        job: "Cozinha Nova",
        purpose: { kind: "contract" },
      }),
    ]);
  });

  it("records no, saying so, changing nothing but the proposal, and lists it among Decididas in its own words", async () => {
    const records = settling();
    const { after, response } = answer(records, "recusar");
    const page = await mainAt(String(response.location), after);

    expect([response.status, response.location]).toEqual([303, backHere]);
    expect([after.ledger, after.people]).toEqual([records.ledger, records.people]);
    expect(after.proposals.map(({ id, state }) => [id, state])).toEqual([["settled-amount:pedido-1", "rejected"]]);
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Anotado: não é um combinado.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pedidos">Combinado de R$ 6.000,00 com Joana Empreiteira?</a>` +
        `<form class="undo" method="post"`,
    );
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", after))).toEqual([
      [
        `/conferir/${answeredCode}?tipo=decididas`,
        "Não é um combinado: R$ 6.000,00 com Joana Empreiteira.",
        "recusada em 11/12/2026 às 10:00",
      ],
    ]);
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", { ...after, people: [] }))[0]?.[1]).toBe(
      "Não é um combinado: R$ 6.000,00 com uma pessoa que não está mais registrada.",
    );
  });

  it.each<[string, { readonly quem?: string; readonly valor: string; readonly obra: string }, readonly string[]]>([
    ["no side chosen", { valor: "6.000,00", obra: "cozinha" }, ["quem"]],
    ["an amount that does not read", { quem: "voce", valor: "seis mil", obra: "cozinha" }, ["valor"]],
    ["an amount of zero", { quem: "voce", valor: "0,00", obra: "cozinha" }, ["valor"]],
    ["a blank job", { quem: "pessoa", valor: "6.000,00", obra: "   " }, ["obra"]],
    ["nothing that can be taken", { valor: "", obra: "" }, ["quem", "valor", "obra"]],
  ])("answers %s with 422 and the pane holding what was typed, writing nothing", (_what, fields, faults) => {
    const records = settling();
    const { outcome, response } = answer(records, "confirmar", fields);
    const page = withoutIcons(mainOf(String(response.body)));

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "unreadable" } });
    expect(response.status).toBe(422);
    expect(page).not.toContain('class="alert"');
    expect(page).toContain('<section class="q-detail" aria-labelledby="pergunta"><h2 class="question"');
    expect(page).toContain(`name="valor" value="${fields.valor}"`);
    expect(page).toContain(`name="obra" value="${fields.obra}"`);
    expect([...page.matchAll(/id="(\w+)-erro"/g)].map(([, field]) => field)).toEqual(faults);
    expect(page.includes('name="quem" value="voce" required checked>')).toBe(fields.quem === "voce");
    expect(page.includes('name="quem" value="pessoa" required checked>')).toBe(fields.quem === "pessoa");
    expect(page).toContain('<a class="q-item" href="/conferir/acordo/');
  });

  it("says why under each field at fault, in the words of Novo combinado", () => {
    const { response } = answer(settling(), "confirmar", { valor: "x", obra: "" });
    const page = String(response.body);

    expect(page).toContain(
      '<fieldset class="choices" role="radiogroup" aria-invalid="true" aria-describedby="quem-erro">',
    );
    expect(page).toContain('<p class="field-error" id="quem-erro">Escolha quem paga.</p>');
    expect(page).toContain('<p class="field-error" id="valor-erro">Escreva o valor como 1.234,56.</p>');
    expect(page).toContain('<p class="field-error" id="obra-erro">Diga a obra.</p>');
  });

  it("takes the same form twice as one answer, whatever its fields the second time", () => {
    const records = settling();
    const once = answer(records, "confirmar");
    const twice = answer(once.after, "confirmar", { quem: "pessoa", valor: "1,00", obra: "outra" });
    const no = answer(answer(records, "recusar").after, "recusar");
    const amongOthers = answer({ ...records, proposals: [agreementWaiting()] }, "confirmar");

    expect(twice.after).toBe(once.after);
    expect([twice.response.status, twice.response.location]).toEqual([303, backHere]);
    expect(no.after.proposals).toHaveLength(1);
    expect(no.response.location).toBe(backHere);
    expect(answer(amongOthers.after, "confirmar").after).toBe(amongOthers.after);
  });

  it("takes a yes sent under the request of a no as no longer asked, and the other way", () => {
    const records = settling();
    const yesAfterNo = answer(answer(records, "recusar").after, "confirmar");
    const noAfterYes = answer(answer(records, "confirmar").after, "recusar");

    expect([yesAfterNo.outcome.ok, yesAfterNo.response.status]).toEqual([false, 409]);
    expect([noAfterYes.outcome.ok, noAfterYes.response.status]).toEqual([false, 409]);
  });

  it("answers one no longer asked with 409 and the page saying it changed, before reading its fields", () => {
    const records = settling();
    const answered = answer(records, "confirmar").after;
    const stale = answer(answered, "confirmar", { valor: "x", obra: "", pedido: "pedido-2" });
    const unknown = answer(records, "recusar", {}, codeOf("ninguém"));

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
      ...settling(),
      proposals: [{ ...agreementWaiting(), id: "settled-amount:pedido-1", state: "confirmed" as const, changes: [] }],
    };
    const taken = answer(records, "confirmar");

    expect(taken.outcome).toMatchObject({ ok: false, refusal: { reason: "refused" } });
    expect(taken.response.status).toBe(409);
    expect(String(taken.response.body)).toContain(
      '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p><h2 class="question" id="pergunta">Combinado de',
    );
  });

  it("refuses a form not from this page before anything, and one of no answer, no request or no field as malformed", () => {
    const asked = (acao: string, fields: Readonly<Record<string, string>>) =>
      agreeingToldOf({ code: stageCode, body: formBody(acao, fields) }, keys.secret, at);

    expect(asked("confirmar", { ...servicing, chave: "outra" })).toMatchObject({ ok: false, refusal: { status: 403 } });
    for (const [acao, fields] of [
      ["depois", servicing],
      ["confirmar", { ...servicing, pedido: "" }],
      ["confirmar", { quem: "voce", obra: "cozinha" }],
      ["confirmar", { quem: "voce", valor: "1,00" }],
      ["confirmar", { ...servicing, quem: "ninguem" }],
    ] as const) {
      expect(asked(acao, fields)).toMatchObject({ ok: false, refusal: { status: 400 } });
    }
    expect(asked("recusar", {})).toEqual({
      ok: true,
      value: { code: stageCode, id: "pedido-1", at, answer: "reject" },
    });
    expect(asked("confirmar", { valor: "1", obra: "x" })).toEqual({
      ok: true,
      value: {
        code: stageCode,
        id: "pedido-1",
        at,
        answer: "confirm",
        typed: { payer: undefined, amount: "1", job: "x" },
      },
    });
    expect(agreeingToldAt(stageAt)).toBe(stageCode);
    expect(agreeingToldAt(`/conferir/${stageCode}`)).toBeUndefined();
  });
});

describe("accept-agreement-told-answered: undone, it waits among Pedidos as an agreement undone waits", () => {
  it("after yes, asks as an agreement by hand undone, and is confirmed again from its bar", async () => {
    const records = settling();
    const undone = decide(answer(records, "confirmar").after, "settled-amount:pedido-1", 2);
    const page = await mainAt(`/conferir/${answeredCode}?tipo=pedidos`, undone);

    expect(undone.ledger).toEqual(records.ledger);
    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", undone))).toEqual([
      [
        `/conferir/${answeredCode}?tipo=pedidos`,
        "Registrar este combinado? Você paga a Joana Empreiteira R$ 6.000,00, em cozinha.",
        "combinado da conversa",
      ],
    ]);
    expect(page).toContain(
      '<h3 class="label">Por que estou perguntando</h3><p>Você registrou este combinado e depois desfez. Confirme para registrar de novo, ou recuse.</p>',
    );
    expect(page).toContain(
      '<h3 class="label">A proposta</h3><div class="to-line"><span>Você paga a Joana Empreiteira R$ 6.000,00, ' +
        'em cozinha.</span><span class="m">A pagar na obra cozinha</span></div>',
    );
    expect(page).toContain('value="confirmar">Sim, registrar</button>');
    expect(page).toContain('value="recusar">Não registrar</button>');
    expect(page).toContain('value="depois">Decidir depois</button>');
    const again = decide(undone, "settled-amount:pedido-1", 3, "confirmar");
    expect(again.ledger.obligations).toHaveLength(1);
    expect(await mainAt(`/conferir?tipo=pedidos&feito=${answeredCode}`, again)).toContain(
      "<span>Combinado registrado.</span>",
    );
  });

  it("after no, asks its question with nothing to confirm, refusing a forged confirmation", async () => {
    const records = settling();
    const undone = decide(answer(records, "recusar").after, "settled-amount:pedido-1", 2);
    const page = await mainAt(`/conferir/${answeredCode}`, undone);
    const forged = deciding(undone, "settled-amount:pedido-1", 3, "confirmar");

    expect(rowsOf(page)[0]?.slice(1)).toEqual([
      "Combinado de R$ 6.000,00 com Joana Empreiteira?",
      "combinado da conversa",
    ]);
    expect(page).toContain(
      "<p>Você disse que isto não é um combinado e depois desfez. Sem dizer quem paga e a obra, ele não pode ser " +
        "registrado daqui: recuse de novo, ou registre o combinado na página da pessoa.</p>",
    );
    expect(page).toContain(
      '<div class="to-line"><span>R$ 6.000,00, sem quem paga nem obra.</span><span class="m">Para registrar, use ' +
        `Novo combinado na <a href="${contractorAt}">página de Joana Empreiteira</a>.</span></div>`,
    );
    expect(page).toContain('value="recusar">Não é um combinado</button>');
    expect(page).not.toContain('value="confirmar"');
    expect(forged.outcome).toMatchObject({ ok: false, refusal: { reason: "settled-amount-again" } });
    expect(forged.response.status).toBe(409);
    expect(String(forged.response.body)).toContain(
      "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.",
    );
    const again = decide(undone, "settled-amount:pedido-1", 3, "recusar");
    expect(await mainAt(`/conferir?tipo=pedidos&feito=${answeredCode}`, again)).toContain(
      "<span>Anotado: não é um combinado.</span>",
    );
    expect(rowsOf(await mainAt("/conferir?tipo=pedidos", { ...undone, people: [] }))[0]?.[1]).toBe(
      "Combinado de R$\u00a06.000,00 com uma pessoa que não está mais registrada?",
    );
    expect(await mainAt(`/conferir/${answeredCode}`, { ...undone, people: [] })).toContain(
      '<div class="to-line"><span>R$ 6.000,00, sem quem paga nem obra.</span></div>',
    );
  });

  it("once its person is no longer recorded, names them so and offers only to dismiss it", async () => {
    const undone = { ...decide(answer(settling(), "confirmar").after, "settled-amount:pedido-1", 2), people: [] };
    const page = await mainAt(`/conferir/${answeredCode}`, undone);
    const forged = deciding(undone, "settled-amount:pedido-1", 3, "confirmar");

    expect(page).toContain("Registrar este combinado? Você paga a uma pessoa que não está mais registrada");
    expect(page).toContain("<p>Este combinado era com uma pessoa que foi retirada.");
    expect(page).toContain('value="recusar">Dispensar</button>');
    expect(page).not.toContain('value="confirmar"');
    expect(forged.response.status).toBe(409);
  });
});

describe("accept-agreement-told-answered: after yes, the person's and the job's Combinados show it", () => {
  it("lists it on the contractor's page and on the kitchen's, as any agreement", async () => {
    const records = settling();
    const before = await mainAt(contractorAt, records);
    const { after } = answer(records, "confirmar");
    const person = await mainAt(contractorAt, after);
    const job = await mainAt(kitchenAt, after);

    expect(before).toContain("Nenhum combinado com esta pessoa.");
    expect(person).toContain(
      '<li class="agreement"><span class="tag owe">A pagar</span><span class="agreed"><span class="amt"><span ' +
        `class="cur">R$ </span>6.000,00</span></span><a class="agreed-job" href="${kitchenAt}">cozinha</a>` +
        '<span class="progress">Pago R$ 0,00 · falta R$ 6.000,00</span></li>',
    );
    expect(job).toContain(`<span class="agreed-with">com <a href="${contractorAt}">Joana Empreiteira</a></span>`);
  });
});

describe("accept-review-filters: Tudo and Pedidos count the agreements told, which accept-home-waiting counts too", () => {
  it("counts one agreement told in Tudo, in Pedidos and in Hoje's row of what the chat asks, with nothing else", async () => {
    const records = settling();

    expect(await mainAt("/conferir?tipo=pedidos", records)).toContain(
      '<a href="/conferir">Tudo<span class="n">1</span></a><a href="/conferir?tipo=pedidos" aria-current="true">' +
        'Pedidos<span class="n">1</span></a>',
    );
    expect(await mainAt("/", records)).toContain("1 decisão espera por você.");
  });
});

describe("accept-addresses-hold-no-names: an agreement told is named in an address by a code", () => {
  it("writes the question's address, its forms' actions and the answer's redirect as codes, holding no id", async () => {
    const records = settling();
    const pages = [
      String((await get("/conferir?tipo=pedidos", records)).body),
      String((await get(stageAt, records)).body),
    ];
    const { after, response } = answer(records, "confirmar");
    pages.push(String((await get(String(response.location), after)).body));
    const addresses = pages.flatMap((page) =>
      [...page.matchAll(/(?:href|action)="([^"]*)"/g)].map(([, each]) => String(each)),
    );

    expect(addresses).toContain(stageAt);
    expect(addresses).toContain(`${stageAt}?tipo=pedidos`);
    expect(String(response.location)).toMatch(/^\/conferir\?tipo=pedidos&feito=[0-9a-f]{32}$/);
    for (const address of [...addresses, String(response.location)]) {
      expect(address).not.toMatch(/m-20|2026-10-22|settled-amount|agreement:|person:/);
    }
    expect(
      addresses
        .filter((address) => address.startsWith("/conferir/acordo/"))
        .every((address) => /^\/conferir\/acordo\/[0-9a-f]{32}(?:\?tipo=pedidos)?$/.test(address)),
    ).toBe(true);
  });
});

it("accept-conversation-links: a agreements-told question on the timeline follows the decision and its undo", async () => {
  const records = settling();
  const page = (books: Records) => mainAt(contractorAt, books);
  expect(await page(records)).toContain(`valor combinado · <a href="${stageAt}?tipo=pedidos">Responder em Pedidos</a>`);
  const yes = answer(records, "confirmar").after;
  expect(await page(yes)).toContain(
    `valor combinado · <a href="/conferir/${answeredCode}?tipo=decididas">Combinado registrado.</a>`,
  );
  expect(await page(answer(records, "recusar").after)).toContain(
    `valor combinado · <a href="/conferir/${answeredCode}?tipo=decididas">Anotado: não é um combinado.</a>`,
  );
  expect(await page(decide(yes, "settled-amount:pedido-1", 2))).toContain(
    `valor combinado · <a href="/conferir/${answeredCode}?tipo=pedidos">Responder em Pedidos</a>`,
  );
});

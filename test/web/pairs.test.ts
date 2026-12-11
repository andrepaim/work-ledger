import { describe, expect, it } from "vitest";
import { bankEvidenceId, bankPaymentId } from "../../src/core/document-payments.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { askedOf, decided } from "../../src/web/decision.ts";
import { icon } from "../../src/web/markup.ts";
import { pairCode, pairsOf, waitingOf } from "../../src/web/pairs.ts";
import { paid, payingOf, paymentAnswer } from "../../src/web/payment.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { fetchedFile } from "../core/conversation-support.ts";
import { readFile } from "../core/reading-support.ts";
import { paid as payment } from "../core/support.ts";
import { movementOf, near, payable, receiptAt } from "./payment-support.ts";
import { depotTax, fulana, personIdOf, streetKeys } from "./registration-support.ts";
import {
  amountOf,
  codeOf,
  contents,
  holding,
  itemProposal,
  kept,
  keys,
  mainOf,
  proposedItem,
  readingOf,
  readKind,
  sand,
  withoutIcons,
} from "./support.ts";

// The payments that can be told at a glance, asked in A conferir: the invented depot's receipt for the gravel, of
// R$ 480,00 on 14 January 2026, on the invented street, beside one invented movement of its amount the day after. Every
// name, number, id, amount and request here is invented.

const at = "2026-12-10T17:05:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-10", keys });

/** The street with one movement near the receipt: the PIX to the depot the day after it, unless `movements` say. */
const onePair = (movements = [near("pix-depot", 15, { counterparty: "DEPOSITO EXEMPLO" })], fields = {}) =>
  payable(movements, fields);

/** `records` with the sand's receipt read too, a receipt of the same total on the same day as the gravel's. */
const withSand = (records: Records): Records => ({
  ...records,
  conversations: {
    ...records.conversations,
    observations: [...records.conversations.observations, kept(sand)],
    attachments: [...records.conversations.attachments, fetchedFile(sand, contents.sand)],
  },
  readings: [...records.readings, readFile(contents.sand, readingOf())],
});

/** `records` with the sand's receipt read too, of R$ 200,00 on the gravel's day, with a movement of its own near it. */
const withSandPaired = (): Records => {
  const records = withSand(
    onePair([
      near("pix-depot", 15, { counterparty: "DEPOSITO EXEMPLO" }),
      near("pix-sand", 14, { amount: centavos(200_00) }),
    ]),
  );
  return { ...records, readings: [...records.readings.slice(0, -1), readFile(contents.sand, sandRead)] };
};
const sandRead = readingOf({ total: { state: "read", value: centavos(200_00), excerpt: "TOTAL R$ 200,00" } });

/** The code of the pair of the receipt and the movement `transaction`, as the application must work it out. */
const pairCodeOf = (transaction = "pix-depot", hash: string = contents.gravel) =>
  codeOf(JSON.stringify([hash, "saldo", transaction]));
const pairAt = `/conferir/par/${pairCodeOf()}`;
const answeredCode = codeOf("paid:pedido-1");
const backHere = `/conferir?tipo=pagamentos&feito=${answeredCode}`;

/** The answer to a GET of `address` of `records`. */
async function get(address: string, records: Records) {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(records, view(), { method: "GET", path, query });
}

/** The `main` of the page at `address` of `records`, without icons, checked to answer `status`. */
async function mainAt(address: string, records: Records, status = 200): Promise<string> {
  const answer = await get(address, records);
  expect([address, answer.status]).toEqual([address, status]);
  return withoutIcons(mainOf(String(answer.body)));
}

/** The form a pair's bar sends, by its button `acao`, `fields` instead of its own. */
const pairForm = (acao: string, fields: Readonly<Record<string, string>> = {}) =>
  new TextEncoder().encode(
    new URLSearchParams({
      movimento: movementOf("pix-depot"),
      volta: "conferir",
      pedido: "pedido-1",
      chave: keys.secret,
      acao,
      ...fields,
    }).toString(),
  );

/** The records after answering the pair by `acao`, on `records`, and the answer, the form checked to be taken. */
async function answerPair(records: Records, acao: string, fields: Readonly<Record<string, string>> = {}) {
  const asked = payingOf({ hash: contents.gravel, body: pairForm(acao, fields) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the form is refused");
  }
  const outcome = paid(records, asked.value);
  return {
    outcome,
    after: outcome.ok ? outcome.value : records,
    answer: await paymentAnswer(outcome, asked.value, view()),
  };
}

/** `records` after the owner's undo, in A conferir, of the proposal `id`, against `version`. */
function undo(records: Records, id: string, version: number): Records {
  const body = new TextEncoder().encode(
    new URLSearchParams({
      acao: "desfazer",
      versao: String(version),
      pedido: "desfazer-1",
      chave: keys.secret,
    }).toString(),
  );
  const asked = askedOf({ code: codeOf(id), query: "", body }, keys.secret, at);
  const outcome = asked.ok ? decided(records, asked.value) : undefined;
  if (!outcome?.ok) {
    throw new Error("the undo is refused");
  }
  return outcome.value;
}

/** A stored question that waits: a payment of the sand's receipt by an invented movement, undone. */
const storedQuestion: Proposal = {
  id: "paid:pedido-0",
  state: "suggested",
  version: 3,
  changes: [
    {
      kind: "record-payment",
      payment: payment(bankPaymentId({ source: "saldo", transaction: "old" }), 480, {
        payer: ownSide,
        receiver: fulana.id,
        documents: [contents.sand],
      }),
    },
    {
      kind: "link-bank-evidence",
      evidence: {
        id: bankEvidenceId({ source: "saldo", transaction: "old" }),
        payment: bankPaymentId({ source: "saldo", transaction: "old" }),
        source: "saldo",
        transaction: "old",
      },
    },
  ],
  decisions: [],
};

/** The rows of the list of a page, each as its link's address and its two lines. */
const rowsOf = (page: string) =>
  [
    ...page.matchAll(
      /<a class="q-item" href="([^"]*)"[^>]*>.*?<span class="qq">(.*?)<\/span><span class="qm">(.*?)<\/span>/g,
    ),
  ].map(([, address, question, muted]) => [address, question, muted]);

const pairRow = ["Este movimento pagou este recibo?", "DEPOSITO EXEMPLO · R$ 480,00 · 15/01/2026"];

describe("accept-pairs-in-review: a pair is asked in A conferir, under Pagamentos", () => {
  it("counts the pair among the payments, after the items, in Tudo, the title, the navigation and Hoje", async () => {
    const records = onePair(undefined, {
      proposals: [...payable().proposals, itemProposal(proposedItem(contents.gravel))],
    });
    const page = await mainAt("/conferir", records);
    const whole = String((await get("/conferir", records)).body);

    expect(page).toContain(
      '<h1 class="review-title">A conferir<span class="n">3</span></h1><div class="chips" role="group" ' +
        'aria-label="Filtrar decisões"><a href="/conferir" aria-current="true">Tudo<span class="n">3</span></a>' +
        '<a href="/conferir?tipo=itens">Itens de recibos<span class="n">1</span></a>' +
        '<a href="/conferir?tipo=pagamentos">Pagamentos<span class="n">1</span></a>' +
        '<a href="/conferir?tipo=pessoas">Quem é quem<span class="n">1</span></a></div>',
    );
    expect(whole).toContain('<span class="count"><span class="sr-only">, </span>3</span>');
    expect(waitingOf(records)).toEqual({ total: 3, items: 1, payments: 1, asks: 0, people: 1, relinks: 0, others: 0 });
    expect(await mainAt("/", records)).toContain(
      '<li><a href="/conferir?tipo=pagamentos"><span>Pagamentos</span><span class="n">1</span></a></li>',
    );
  });

  it("lists in Tudo the proposals in the order kept, then the pairs; under Pagamentos the pairs, then the payment questions that wait, which Outras no longer lists", async () => {
    const records = onePair(undefined, { proposals: [...payable().proposals, storedQuestion] });

    expect(rowsOf(await mainAt("/conferir", records)).map(([, question]) => question)).toEqual([
      "Registrar Vizinho como uma pessoa?",
      "Este movimento pagou este documento?",
      pairRow[0],
    ]);
    expect(rowsOf(await mainAt("/conferir?tipo=pagamentos", records))).toEqual([
      [`${pairAt}?tipo=pagamentos`, ...pairRow],
      [
        `/conferir/${codeOf(storedQuestion.id)}?tipo=pagamentos`,
        "Este movimento pagou este documento?",
        "Fulana Exemplo · R$\u00a0480,00",
      ],
    ]);
    expect(await mainAt("/conferir?tipo=outras", records)).toContain("Nada deste tipo a conferir.");
  });

  it("marks as current in the list only the pair or the proposal the detail shows", async () => {
    const records = withSandPaired();
    const sandAt = `/conferir/par/${pairCodeOf("pix-sand", contents.sand)}?tipo=pagamentos`;
    const current = (page: string) =>
      [...page.matchAll(/<a class="q-item" href="([^"]*)" aria-current="true">/g)].map(([, address]) => address);

    expect(pairsOf(records).map(({ record }) => record.hash)).toEqual([contents.gravel, contents.sand]);
    expect(current(await mainAt(sandAt, records))).toEqual([sandAt]);
    expect(current(await mainAt("/conferir?tipo=pagamentos", records))).toEqual([`${pairAt}?tipo=pagamentos`]);
    expect(current(await mainAt("/conferir", records))).toEqual([expect.not.stringContaining("/par/")]);
  });

  it("draws the pair's row as the stored payment question's, with its icon, the other side, the amount and the day muted under it", async () => {
    const records = onePair(undefined, { proposals: [...payable().proposals, storedQuestion] });
    const body = String((await get("/conferir?tipo=pagamentos", records)).body);
    const bank = `<span class="kind-ic">${icon("bank")}</span>`;

    expect(body).toContain(
      `<li><a class="q-item" href="${pairAt}?tipo=pagamentos" aria-current="true">${bank}<span class="q-text">` +
        `<span class="qq">${pairRow[0]}</span><span class="qm">${pairRow[1]}</span></span></a></li>`,
    );
    expect(body.split(bank)).toHaveLength(3);
  });

  it("shows the pair in the pane: the question, why it is asked, the document as read, the movement with no button, who yes registers, and the bar", async () => {
    const page = await mainAt(pairAt, onePair());
    const form =
      `<form class="q-actions" method="post" action="${receiptAt}">` +
      `<input type="hidden" name="movimento" value="${movementOf("pix-depot")}">` +
      '<input type="hidden" name="volta" value="conferir">' +
      `<input type="hidden" name="pedido" value="${keys.decisionId}"><input type="hidden" name="chave" value="${keys.secret}">` +
      '<button class="btn primary" name="acao" value="confirmar">É este o pagamento</button>' +
      '<button class="btn" name="acao" value="recusar">Não é</button></form>';

    expect(page).toMatch(
      new RegExp(
        '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Este movimento pagou ' +
          `este recibo\\?</h2><div class="pair-why"><p>É o único movimento de ${escaped(amountOf("R$ 480,00"))} entre ` +
          "11/01/2026 e 17/01/2026, e nenhum outro documento parece com ele\\.</p></div>" +
          '<section class="q-section"><h3 class="label">O documento</h3><ul class="facts pair-facts">' +
          "<li><strong>Tipo</strong><span>Recibo</span></li>" +
          `<li><strong>Total</strong><span>${escaped(amountOf("R$ 480,00"))}</span></li>` +
          "<li><strong>Data</strong><span>14/01/2026</span></li>" +
          "<li><strong>Recebedor</strong><span>Depósito Exemplo Ltda</span></li></ul>" +
          `<p class="open"><a href="${receiptAt}">Abrir o documento</a></p></section>` +
          '<section class="q-section"><h3 class="label">O movimento</h3><div class="sheet table pair-move"><table class="money" ' +
          'role="table">.*<td class="desc" role="cell">Pagamento<span class="bank-text">PAGAMENTO PIX</span>' +
          '<span class="near">1 dia depois <span class="tag">mesmo nome</span></span></td>.*</table></div></section>' +
          `<p class="pair-also">Registra também DEPOSITO EXEMPLO em Pessoas\\.</p>${escaped(form)}</section>`,
      ),
    );
    expect(page.match(/<tr role="row">/g)).toHaveLength(2);
    expect(page.match(/<form/g)).toHaveLength(1);
    expect(page).not.toContain("Decidir depois");
  });

  it("says the payer of money that came in, the words of a field not read, and nothing of Pessoas when the other side is recorded", async () => {
    const depot = { id: "person:deposito", name: "Depósito Exemplo", identifiers: [depotTax] };
    const records = onePair([near("in", 14, { direction: "in", counterparty: "Mercado Central" })], {
      people: [fulana, depot],
    });
    const page = await mainAt(`/conferir/par/${pairCodeOf("in")}`, records);

    expect(page).toContain("<li><strong>Pagador</strong><span>Não consta</span></li></ul>");
    expect(page).toContain('<span class="near">no mesmo dia</span>');
    expect(page).toContain("Registra também Mercado Central em Pessoas.");
    const recorded = await mainAt(pairAt, onePair(undefined, { people: [fulana, depot] }));

    expect(recorded).not.toContain("pair-also");
    expect(recorded).toContain('</table></div></section><form class="q-actions"');
  });

  it("asks of a proof of payment whether the movement paid this comprovante", async () => {
    const records = onePair(undefined, {
      readings: [readFile(contents.gravel, readingOf({ kind: readKind("payment-proof") }))],
    });

    expect(await mainAt(pairAt, records)).toContain(
      '<h2 class="question" id="pergunta">Este movimento pagou este comprovante?</h2>',
    );
  });

  it("says, under why it is asked, the line of the document's page when it is looked for by what was registered", async () => {
    const item = proposedItem(contents.gravel, { amount: centavos(490_00) });
    const records = onePair([near("pix-depot", 15, { amount: centavos(490_00), counterparty: "DEPOSITO EXEMPLO" })], {
      ledger: { ...payable().ledger, items: [item] },
    });

    expect(await mainAt(pairAt, records)).toContain(
      `<div class="pair-why"><p>É o único movimento de ${amountOf("R$ 490,00")} entre 11/01/2026 e 17/01/2026, e nenhum ` +
        `outro documento parece com ele.</p><p class="note unlike">Pelo valor registrado, ${amountOf("R$ 490,00")}; o lido ` +
        `foi ${amountOf("R$ 480,00")}.</p></div>`,
    );
  });

  it("is at /conferir/par/ and a code that holds no name, kept in the list's addresses with the kind, and not found once it is no pair", async () => {
    const records = onePair();
    const [pair] = pairsOf(records);

    expect(pair === undefined ? undefined : pairCode(pair)).toBe(pairCodeOf());
    expect(rowsOf(await mainAt(`${pairAt}?tipo=itens`, records))).toEqual([]);
    expect(await mainAt(`${pairAt}?tipo=pagamentos`, records)).toContain(
      `href="${pairAt}?tipo=pagamentos" aria-current="true"`,
    );
    for (const address of [
      `/conferir/par/${pairCodeOf("other")}`,
      `/conferir/par/${codeOf(contents.gravel)}`,
      `/conferir/par/${encodeURIComponent(JSON.stringify([contents.gravel, "saldo", "pix-depot"]))}`,
      `/conferir/${pairCodeOf()}`,
      "/conferir/par/",
    ]) {
      await mainAt(address, records, 404);
    }
    await mainAt(pairAt, withSand(records), 404);
  });

  it("draws the reasons and the facts of a pair in the pane's secondary look", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("\n.pair-why { display: grid; gap: 4px; margin: -16px 0 0; }");
    expect(sheet).toContain("\n.pair-why p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--ink-2); }");
    expect(sheet).toContain("\n.pair-facts { grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); }");
    expect(sheet).toContain("\n.pair-also { margin: -16px 0 0; font-size: 14px; color: var(--ink-2); }");
    expect(sheet).toContain("\n.pair-move table.money, .pair-move table.money tbody { display: block; min-width: 0; }");
    expect(sheet).toContain('  grid-template-areas: "desc desc amount" "date who who" "what what src";\n}\n.pair-move');
  });
});

describe("accept-pair-answered: the owner answers a pair, yes or no, in A conferir", () => {
  it("pays the receipt as its page would on yes, and goes back to Pagamentos saying so, with its undo", async () => {
    const { outcome, after, answer } = await answerPair(onePair(), "confirmar");
    const page = await mainAt(backHere, after);

    expect(outcome.ok).toBe(true);
    expect(answer).toEqual({ status: 303, type: "text/plain; charset=utf-8", body: "", location: backHere });
    expect(after.ledger.payments).toEqual([
      {
        id: 'bank-payment:["saldo","pix-depot"]',
        payer: ownSide,
        receiver: personIdOf(streetKeys.depot),
        amount: 48_000,
        job: undefined,
        origin: "bank",
        documents: [contents.gravel],
      },
    ]);
    expect(after.proposals.at(-1)?.decisions).toEqual([
      { id: "pedido-1", proposal: "paid:pedido-1", expectedVersion: 1, author: "owner", at, action: "confirm" },
    ]);
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Pagamento registrado.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pagamentos">Pagamento de R$ 480,00 a DEPOSITO EXEMPLO, em 15/01/2026.</a>` +
        `<form class="undo" method="post" action="/conferir/${answeredCode}?tipo=pagamentos">`,
    );
    expect(page).not.toContain("Este movimento pagou este recibo?");
    await mainAt(pairAt, after, 404);
  });

  it("records the owner's no as the same proposal rejected, changing nothing else, and goes back saying so, with its undo", async () => {
    const before = onePair();
    const { after, answer } = await answerPair(before, "recusar");
    const page = await mainAt(backHere, after);

    expect(answer).toMatchObject({ status: 303, location: backHere });
    expect({ ...after, proposals: before.proposals }).toEqual(before);
    expect(after.proposals.at(-1)).toMatchObject({
      id: "paid:pedido-1",
      state: "rejected",
      decisions: [{ id: "pedido-1", author: "owner", at, action: "reject" }],
    });
    expect(page).toContain(
      '<div class="done-line" role="status"><span>Anotado: não é o pagamento.</span> ' +
        `<a href="/conferir/${answeredCode}?tipo=pagamentos">Este movimento pagou este recibo?</a>` +
        `<form class="undo" method="post" action="/conferir/${answeredCode}?tipo=pagamentos">`,
    );
    expect(pairsOf(after)).toEqual([]);
    await mainAt(pairAt, after, 404);
  });

  it("lists both answers under Decididas, and once the no is undone asks it as the stored question, never as a pair again", async () => {
    const yes = (await answerPair(onePair(), "confirmar")).after;
    const no = (await answerPair(onePair(), "recusar")).after;
    const undone = undo(no, "paid:pedido-1", 2);

    expect(rowsOf(await mainAt("/conferir?tipo=decididas", yes))[0]?.slice(1)).toEqual([
      "Pagamento de R$ 480,00 a DEPOSITO EXEMPLO, em 15/01/2026.",
      "confirmada em 10/12/2026 às 14:05",
    ]);
    expect(rowsOf(await mainAt("/conferir?tipo=decididas", no))[0]?.slice(1)).toEqual([
      "Este movimento pagou este recibo?",
      "recusada em 10/12/2026 às 14:05",
    ]);
    expect(pairsOf(undone)).toEqual([]);
    expect(await mainAt(`/conferir/${answeredCode}`, undone)).toContain(
      '<h3 class="label">Por que estou perguntando</h3><p>Você disse que este movimento do banco não pagou este ' +
        "documento e depois desfez. Confirme para registrar o pagamento, ou recuse de novo.</p>",
    );
    // The question kept reads as the pair read: the same words, the same line under it, and the same heading.
    expect(rowsOf(await mainAt("/conferir?tipo=pagamentos", undone))).toEqual([
      [`/conferir/${answeredCode}?tipo=pagamentos`, ...pairRow],
    ]);
    expect(await mainAt(`/conferir/${answeredCode}`, undone)).toContain(
      `<h2 class="question" id="pergunta">${pairRow[0]}</h2>`,
    );
  });

  it("takes the same form sent twice as one answer", async () => {
    for (const acao of ["confirmar", "recusar"]) {
      const { after, answer: first } = await answerPair(onePair(), acao);
      const { outcome, answer } = await answerPair(after, acao);

      expect(outcome).toEqual({ ok: true, value: after });
      expect(answer).toEqual(first);
    }
  });

  it("answers with 409 and A conferir saying it changed, writing nothing, when the pair is no pair any more", async () => {
    const records = onePair();
    const alert = '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>';
    const paidElsewhere = onePair(undefined, {
      ledger: { ...payable().ledger, payments: [payment("p", 480, { documents: [contents.gravel] })] },
    });
    const answered = (await answerPair(records, "recusar")).after;
    const otherMovement = onePair([near("pix-depot", 15, { amount: centavos(1_00) }), near("other", 15)]);

    for (const [stale, acao] of [
      [withSand(records), "recusar"],
      [paidElsewhere, "confirmar"],
      [answered, "confirmar"],
      [otherMovement, "recusar"],
      [onePair([near("pix-depot", 15, { classification: "internal_transfer" })]), "confirmar"],
    ] as const) {
      const { outcome, answer } = await answerPair(stale, acao, { pedido: "pedido-2" });
      const page = withoutIcons(mainOf(String(answer.body)));

      expect(outcome).toEqual({ ok: false, refusal: { records: stale, reason: "not-a-pair" } });
      expect(answer.status).toBe(409);
      expect(page).toMatch(new RegExp(`</div>${escaped(alert)}<div class="(queue|sheet panel)">`));
    }
  });

  it("answers with 409, writing nothing, a movement of a pair sent for another document, or a no sent again once undone", async () => {
    const records = withSand(onePair());
    const sandsRecords = {
      ...records,
      readings: [...records.readings.slice(0, -1), readFile(contents.sand, sandRead)],
    };
    const asked = payingOf({ hash: contents.sand, body: pairForm("confirmar") }, keys.secret, at);
    const undone = undo((await answerPair(onePair(), "recusar")).after, "paid:pedido-1", 2);

    expect(pairsOf(sandsRecords)).toHaveLength(1);
    expect(asked.ok && paid(sandsRecords, asked.value)).toEqual({
      ok: false,
      refusal: { records: sandsRecords, reason: "not-a-pair" },
    });
    expect((await answerPair(undone, "recusar")).outcome).toEqual({
      ok: false,
      refusal: { records: undone, reason: "not-a-pair" },
    });
  });

  it("answers with 409 and the pair in the pane with the alert when the engine refuses it while it is still a pair", async () => {
    const taken = { ...onePair(), proposals: [...payable().proposals, { ...storedQuestion, id: "paid:pedido-1" }] };
    const { outcome, answer } = await answerPair(taken, "confirmar");
    const page = withoutIcons(mainOf(String(answer.body)));

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused", refusal: { reason: "duplicate-id" } } });
    expect(answer.status).toBe(409);
    expect(page).toContain(
      '<section class="q-detail" aria-labelledby="pergunta"><p class="alert" role="alert">Isto mudou enquanto você ' +
        'olhava. Confira de novo.</p><h2 class="question" id="pergunta">Este movimento pagou este recibo?</h2>',
    );
  });

  it("answers a document not kept with the page not found", async () => {
    const asked = payingOf({ hash: "f".repeat(64), body: pairForm("confirmar") }, keys.secret, at);
    if (!asked.ok) {
      throw new Error("the form is refused");
    }
    const outcome = paid(onePair(), asked.value);

    expect(outcome).toEqual({ ok: false, refusal: { records: onePair(), reason: "unknown" } });
    expect((await paymentAnswer(outcome, asked.value, view())).status).toBe(404);
  });

  it("reads where to go back and the answer from fixed words only, refusing any other with 400 before reading the store", () => {
    const malformed = {
      ok: false,
      refusal: { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." },
    };
    const read = (fields: Readonly<Record<string, string>>) =>
      payingOf(
        {
          hash: "h",
          body: new TextEncoder().encode(
            new URLSearchParams({ chave: keys.secret, pedido: "p", movimento: "m", ...fields }).toString(),
          ),
        },
        keys.secret,
        at,
      );

    for (const fields of [
      { volta: "/conferir" },
      { volta: "" },
      { volta: "conferir", acao: "desfazer" },
      { acao: "" },
      { acao: "recusar" },
    ]) {
      expect(read(fields)).toEqual(malformed);
    }
    expect(read({ acao: "confirmar" })).toMatchObject({ ok: true, value: { answer: "confirm", back: "document" } });
    expect(read({ volta: "conferir", acao: "recusar" })).toMatchObject({
      ok: true,
      value: { answer: "reject", back: "review" },
    });
    expect(read({ volta: "conferir" })).toMatchObject({ ok: true, value: { answer: "confirm", back: "review" } });
    expect(read({ volta: "conferir", acao: "recusar" }).ok && read({ acao: "x", volta: "conferir" }).ok).toBe(false);
  });
});

describe("accept-document-declined-movement: the document's page says what the owner answered of a movement", () => {
  /** The part of the bank of the receipt's page of `records`. */
  async function bankPartOf(records: Records): Promise<string> {
    const page = await mainAt(receiptAt, records);
    const start = page.lastIndexOf("<", page.indexOf('id="no-banco"'));
    return page.slice(start, page.indexOf("</section>", start) + "</section>".length);
  }
  const line = (words: string) =>
    `<span class="near">1 dia depois <span class="tag">mesmo nome</span></span><span class="pay-note">${words}</span></td>`;

  it("says, after the owner's no, that they said it is not the payment, linking to the decision, with no button", async () => {
    const part = await bankPartOf((await answerPair(onePair(), "recusar")).after);

    expect(part).toContain(
      line(`Você disse que não é o pagamento. <a href="/conferir/${answeredCode}">Ver a decisão</a>`),
    );
    expect(part).not.toContain("<form");
  });

  it("says, once that answer is undone, that its question waits in A conferir, with no button; and offers the button with no answer", async () => {
    const undone = undo((await answerPair(onePair(), "recusar")).after, "paid:pedido-1", 2);

    expect(await bankPartOf(undone)).toContain(
      line(`A pergunta sobre este movimento espera em <a href="/conferir/${answeredCode}">A conferir</a>.`),
    );
    expect(await bankPartOf(undone)).not.toContain("<form");
    expect(await bankPartOf(onePair())).toContain('<button class="btn small">É este o pagamento</button>');
  });

  it("says what the owner last answered of that movement for that document, and nothing of it for another movement", async () => {
    const rejected = (await answerPair(onePair(), "recusar")).after.proposals.at(-1) as Proposal;
    const waiting: Proposal = { ...rejected, id: "paid:pedido-2", state: "suggested", decisions: [] };
    const two = onePair([near("pix-depot", 15, { counterparty: "DEPOSITO EXEMPLO" }), near("unnamed", 16)]);
    const kept = (proposals: readonly Proposal[]) => ({ ...two, proposals: [...two.proposals, ...proposals] });
    const later = await bankPartOf(kept([rejected, waiting]));

    expect(later).toContain(
      line(`A pergunta sobre este movimento espera em <a href="/conferir/${codeOf(waiting.id)}">A conferir</a>.`),
    );
    expect(later).toContain(`<input type="hidden" name="movimento" value="${movementOf("unnamed")}">`);
    expect(later.match(/<form/g)).toHaveLength(1);
    expect(await bankPartOf(kept([waiting, rejected]))).toContain(
      line(`Você disse que não é o pagamento. <a href="/conferir/${answeredCode}">Ver a decisão</a>`),
    );
  });
});

/** `text` with the characters a regular expression gives a meaning to escaped. */
function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

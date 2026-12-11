import { describe, expect, it } from "vitest";
import type { Movement } from "../../src/core/bank.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Records } from "../../src/store/rows.ts";
import { typedFrom } from "../../src/web/correction-fields.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { type PayingAsked, paid, payingOf, paymentAnswer, paymentAt } from "../../src/web/payment.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { fetchedFile } from "../core/conversation-support.ts";
import { absent, readFile } from "../core/reading-support.ts";
import { paid as payment } from "../core/support.ts";
import { depotQuestion, movementOf, near, nearBank, payable, receiptAt } from "./payment-support.ts";
import { depotTax, entryAt, fulana, keyOfNobody, personIdOf, streetKeys, twoDepots } from "./registration-support.ts";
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
  sand,
  withoutIcons,
} from "./support.ts";

// Paying the invented depot's receipt from its page, worked out without a socket. Every name, number, id, amount and
// request is invented.

const at = "2026-12-10T17:05:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-10", keys });

/** The `main` of the page at `address` of `records`, without icons, checked to answer `status`. */
async function mainAt(address: string, records: Records, status = 200): Promise<string> {
  const [path = "", query = ""] = address.split(/(?=[?#])/);
  const answer = await respond(records, view(), { method: "GET", path, query: query.startsWith("?") ? query : "" });
  expect([address, answer.status]).toEqual([address, status]);
  return withoutIcons(mainOf(String(answer.body)));
}

/** The part of the bank of the receipt's page of `records`, at `address`, from its place to the end of its section. */
async function bankPartOf(records: Records, address = receiptAt): Promise<string> {
  const page = await mainAt(address, records);
  const start = page.lastIndexOf("<", page.indexOf('id="no-banco"'));
  return page.slice(start, page.indexOf("</section>", start) + "</section>".length);
}

/** The form a browser sends from the receipt's page: `fields` instead of its own. */
const formOf = (fields: Readonly<Record<string, string>>) =>
  new TextEncoder().encode(
    new URLSearchParams({
      pedido: "pedido-1",
      chave: keys.secret,
      movimento: movementOf("pix-depot"),
      ...fields,
    }).toString(),
  );

/** What the form posted to the document `hash` asks, checked to be taken. */
const asking = (fields: Readonly<Record<string, string>> = {}, hash = contents.gravel): PayingAsked => {
  const outcome = payingOf({ hash, body: formOf(fields) }, keys.secret, at);
  if (!outcome.ok) {
    throw new Error("the form is refused");
  }
  return outcome.value;
};

/** The records after paying the receipt by the movement `transaction`, on `records`, and the answer. */
async function pay(transaction: string, records: Records = payable(), fields: Readonly<Record<string, string>> = {}) {
  const asked = asking({ movimento: movementOf(transaction), ...fields });
  const outcome = paid(records, asked);
  return { outcome, after: outcome.ok ? outcome.value : records, answer: await paymentAnswer(outcome, asked, view()) };
}

/** The decision of A conferir on the proposal `id`, against `version`, by its button `acao`, under `pedido`. */
function decision(id: string, version: number, acao: string, pedido: string) {
  const body = new TextEncoder().encode(
    new URLSearchParams({ acao, versao: String(version), pedido, chave: keys.secret }).toString(),
  );
  const asked = askedOf({ code: codeOf(id), query: "", body }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the decision's form is refused");
  }
  return asked.value;
}

/** `records` after the decision on the proposal `id` asked, checked to be taken. */
function decide(records: Records, id: string, version: number, acao: string, pedido = `${acao}-1`): Records {
  const outcome = decided(records, decision(id, version, acao, pedido));
  if (!outcome.ok) {
    throw new Error(`refused: ${outcome.refusal.reason}`);
  }
  return outcome.value;
}

/** The hidden fields every form of these pages carries. */
const requestFields =
  `<input type="hidden" name="pedido" value="${keys.decisionId}">` +
  `<input type="hidden" name="chave" value="${keys.secret}">`;

/** The form under the movement `transaction` that says it paid the receipt. */
const payForm = (transaction: string) =>
  `<form class="pay" method="post" action="${receiptAt}#no-banco">${requestFields}` +
  `<input type="hidden" name="movimento" value="${movementOf(transaction)}">` +
  '<button class="btn small">É este o pagamento</button></form>';

/** The muted line under a movement of the receipt's bank. */
const note = (words: string) => `<span class="pay-note">${words}</span>`;

/** The id of the depot as paying the receipt registers it: under the first identifier of its entry, the bank's name. */
const depotId = personIdOf(streetKeys.depot);
const depotPage = `/pessoas/${codeOf(`p:${depotId}`)}`;
const marketId = `person:${JSON.stringify({ kind: "name", value: "mercado central" })}`;
const decisionPage = `/conferir/${codeOf("paid:pedido-1")}`;

describe("accept-pay-from-screen: each movement near an unpaid document has a button that says it paid it, when it can", () => {
  it("puts under each movement, in its own form to the document's address, the button, saying when it records the other side in Pessoas too", async () => {
    const part = await bankPartOf(payable());

    expect(part).toContain(
      `<span class="near">1 dia depois <span class="tag">mesmo nome</span></span>${note("Registra também DEPOSITO EXEMPLO em Pessoas.")}${payForm("pix-depot")}</td>`,
    );
    expect(part).toContain(
      `<span class="near">no mesmo dia</span>${note("Registra também Mercado Central em Pessoas.")}${payForm("from-market")}</td>`,
    );
    expect(part).toContain(
      `<span class="near">2 dias depois</span>${note("Registra também DEPOSITO EXEMPLO em Pessoas.")}${payForm("unnamed")}</td>`,
    );
    for (const transaction of ["pix-depot", "from-market", "unnamed"]) {
      expect(part).not.toContain(transaction);
    }
  });

  it("says nothing of Pessoas when the other side is a person recorded", async () => {
    const depot = { id: "person:deposito", name: "Depósito Exemplo", identifiers: [depotTax] };
    const part = await bankPartOf(payable(nearBank(), { people: [fulana, depot] }));

    expect(part).toContain(
      `<span class="near">1 dia depois <span class="tag">mesmo nome</span></span>${payForm("pix-depot")}`,
    );
    expect(part).not.toContain("Registra também DEPOSITO");
  });

  it("draws no button under a movement that cannot be chosen, only one muted line that says why, linking where something can be said", async () => {
    const linked = payable(nearBank(), {
      ledger: {
        ...payable().ledger,
        payments: [payment("earlier", 480)],
        bankEvidence: [{ id: "e", payment: "earlier", source: "saldo", transaction: "pix-depot" }],
      },
    });
    const unnamedIn = payable([near("in", 14, { direction: "in" })]);
    const asked = payable(nearBank(), { proposals: [depotQuestion] });
    const ambiguous = { ...twoDepots(), bank: payable().bank };
    const nameless = payable([near("pix", 15)], {
      readings: [
        readFile(
          contents.gravel,
          readingOf({ receiver: { name: absent, taxNumber: { state: "read", value: depotTax.value, excerpt: "x" } } }),
        ),
      ],
    });
    const askedNameless = { ...nameless, proposals: [depotQuestion] };
    const review = `<a href="/conferir/${codeOf(depotQuestion.id)}">A conferir</a>`;

    expect(await bankPartOf(linked)).toContain(
      `1 dia depois <span class="tag">mesmo nome</span></span>${note("Este movimento já está registrado como um pagamento.")}</td>`,
    );
    expect(await bankPartOf(unnamedIn)).toContain(`${note("Nem o documento nem o banco dizem quem pagou.")}</td>`);
    expect(await bankPartOf(asked)).toContain(`${note(`Diga antes quem é DEPOSITO EXEMPLO em ${review}.`)}</td>`);
    expect(await bankPartOf(askedNameless)).toContain(`${note(`Diga antes em ${review} quem recebeu.`)}</td>`);
    expect(await bankPartOf(ambiguous)).toContain(
      note(
        "Não dá para saber quem recebeu: pode ser mais de uma pessoa. " +
          `<a href="${entryAt(streetKeys.ambiguous)}">Ver em Pessoas</a>`,
      ),
    );
    expect(await bankPartOf(nameless)).toContain(
      note(
        `Não se sabe o nome de quem recebeu: <a href="${entryAt(keyOfNobody(depotTax))}">registre em Pessoas</a> antes.`,
      ),
    );
    for (const records of [unnamedIn, askedNameless, nameless]) {
      expect(await bankPartOf(records)).not.toContain("<form");
    }
    expect(await bankPartOf(asked)).toContain(payForm("from-market"));
  });

  it("draws the button small, under its muted lines, each line on its own", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("\n.btn.small { min-height: 32px; padding: 0 12px; font-size: 13px; }");
    expect(sheet).toContain("\n.pay-note { display: block;");
    expect(sheet).toContain("\nform.pay { margin-top: 8px; }");
    expect(sheet).toContain("\n.q-detail .to-document-line { margin: -16px 0 0; font-size: 14px; font-weight: 500; }");
    expect(sheet).toContain("\n.sheet.table > .paid-line { padding: 4px 24px 16px; margin: 0; font-size: 14px; }");
  });

  it("draws no button under a movement between the owner's own accounts, saying it pays nobody else", async () => {
    const part = await bankPartOf(
      payable([near("transfer", 15, { classification: "internal_transfer" }), near("pix", 15)]),
    );

    expect(part).toContain(
      `<span class="near">1 dia depois</span>${note("Entre suas contas: não é um pagamento a outra pessoa.")}</td>`,
    );
    expect(part).not.toContain(payForm("transfer"));
    expect(part).toContain(payForm("pix"));
  });

  it("names the other side as missing by who paid when money came in, and by who received when it went out", async () => {
    expect(
      await bankPartOf(
        payable([near("out", 14)], {
          readings: [readFile(contents.gravel, readingOf({ receiver: { name: absent, taxNumber: absent } }))],
        }),
      ),
    ).toContain(note("Nem o documento nem o banco dizem quem recebeu."));
  });
});

describe("accept-pay-from-screen: the post's answers", () => {
  it("pays the receipt and sends the browser on, with 303, to its part of the bank saying it was paid", async () => {
    const { outcome, after, answer } = await pay("pix-depot");

    expect(outcome.ok).toBe(true);
    expect(answer).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: `/documentos/${contents.gravel}?feito=pago#no-banco`,
    });
    expect(after.ledger.payments).toEqual([
      {
        id: 'bank-payment:["saldo","pix-depot"]',
        payer: ownSide,
        receiver: depotId,
        amount: 48_000,
        job: undefined,
        origin: "bank",
        documents: [contents.gravel],
      },
    ]);
    expect(after.people.map(({ id }) => id)).toEqual([fulana.id, depotId]);
    expect(after.proposals.at(-1)?.decisions).toEqual([
      { id: "pedido-1", proposal: "paid:pedido-1", expectedVersion: 1, author: "owner", at, action: "confirm" },
    ]);
  });

  it("answers the same request again as done while its payment is recorded, writing nothing more, whatever movement it names", async () => {
    const { after, answer: first } = await pay("pix-depot");
    const { outcome, answer } = await pay("unnamed", after);

    expect(outcome).toEqual({ ok: true, value: after });
    expect(answer).toEqual(first);
  });

  it("takes the same request again once undone as any other, refused with 409 since its id is taken", async () => {
    const { after } = await pay("pix-depot");
    const undone = decide(after, "paid:pedido-1", 2, "desfazer");
    const another = { ...undone, ledger: { ...undone.ledger, payments: [payment("another", 1)] } };

    for (const records of [undone, another]) {
      const { outcome, answer } = await pay("pix-depot", records);

      expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused", refusal: { reason: "duplicate-id" } } });
      expect(answer.status).toBe(409);
    }
  });

  it("never says, on the page of a payment refused, that the document was just paid, though a payment names it", async () => {
    const { after } = await pay("pix-depot");
    const { answer } = await pay("unnamed", after, { pedido: "pedido-2" });
    const page = withoutIcons(mainOf(String(answer.body)));

    expect(answer.status).toBe(409);
    expect(page).toContain('<div class="near-part" id="no-banco"><p class="alert" role="alert">');
    expect(page).not.toContain("Pagamento registrado.");
  });

  it("answers a movement whose code is no candidate's, and a payment the core refuses, with 409, the page as it is and an alert, writing nothing", async () => {
    const far = payable([...nearBank(), near("far", 25)]);
    const ambiguous = { ...twoDepots(), bank: payable().bank };
    const alert = '<p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>';

    const own = payable([...nearBank(), near("transfer", 15, { classification: "internal_transfer" })]);

    for (const [records, transaction, reason] of [
      [far, "far", "not-a-candidate"],
      [far, "nothing", "not-a-candidate"],
      [ambiguous, "pix-depot", "ambiguous"],
      [own, "transfer", "own-accounts"],
    ] as const) {
      const { outcome, answer } = await pay(transaction, records);
      const page = withoutIcons(mainOf(String(answer.body)));

      expect(outcome).toMatchObject({ ok: false, refusal: { records, reason: "refused", refusal: { reason } } });
      expect(answer).toMatchObject({ status: 409, type: "text/html; charset=utf-8" });
      expect(page).toContain(`<div class="near-part" id="no-banco">${alert}<section class="sheet table near"><h2>`);
    }
  });

  it("answers an address that is no document's with the page not found, writing nothing", async () => {
    const asked = asking({}, "f".repeat(64));
    const outcome = paid(payable(), asked);

    expect(outcome).toEqual({ ok: false, refusal: { records: payable(), reason: "unknown" } });
    expect((await paymentAnswer(outcome, asked, view())).status).toBe(404);
  });

  it("answers a taking that holds no payment under its request with the page not found", async () => {
    expect((await paymentAnswer({ ok: true, value: payable() }, asking(), view())).status).toBe(404);
  });
});

describe("accept-pay-only-from-own-page: a payment is a small form from the application's own page", () => {
  it("takes a POST to a document's address as a payment, and nothing else", () => {
    expect(paymentAt(receiptAt)).toBe(contents.gravel);
    for (const path of ["/documentos", "/", "/conferir/x", "/documentosx/a", "/x/documentos/a"]) {
      expect(paymentAt(path)).toBeUndefined();
    }
  });

  it("refuses a form whose chave, by its first value, is not the secret of this run, before reading any other field", () => {
    const posted = (body: string) => payingOf({ hash: "h", body: new TextEncoder().encode(body) }, keys.secret, at);

    for (const body of ["pedido=p&movimento=m", `chave=outra&chave=${keys.secret}&pedido=p&movimento=m`]) {
      expect(posted(body)).toEqual({
        ok: false,
        refusal: { status: 403, type: "text/plain; charset=utf-8", body: "Pedido recusado: não veio desta tela." },
      });
    }
    expect(posted(`chave=${keys.secret}&pedido=p&pedido=q&movimento=m&movimento=n`)).toEqual({
      ok: true,
      value: { hash: "h", id: "p", movement: "m", at, answer: "confirm", back: "document" },
    });
  });

  it("refuses with 400 a form with no movimento, or a pedido empty or longer than 100 characters", () => {
    const malformed = { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." };
    const posted = (fields: Readonly<Record<string, string>>) =>
      payingOf(
        {
          hash: "h",
          body: new TextEncoder().encode(new URLSearchParams({ chave: keys.secret, ...fields }).toString()),
        },
        keys.secret,
        at,
      );

    for (const fields of [
      { pedido: "p" },
      { movimento: "m" },
      { pedido: "", movimento: "m" },
      { pedido: "p".repeat(101), movimento: "m" },
    ]) {
      expect(posted(fields)).toEqual({ ok: false, refusal: malformed });
    }
    expect(posted({ pedido: "p", movimento: "" })).toEqual({
      ok: true,
      value: { hash: "h", id: "p", movement: "", at, answer: "confirm", back: "document" },
    });
  });
});

describe("accept-pay-from-screen: a paid document's part of the bank shows its payment", () => {
  it("says, read as a status, that the payment was just recorded, then that it was paid, on which day, to whom, the movement and the decision", async () => {
    const { after } = await pay("pix-depot");
    const part = await bankPartOf(after, `${receiptAt}?feito=pago`);

    expect(part).toMatch(
      new RegExp(
        '^<div class="near-part" id="no-banco"><div class="done-line" role="status"><span>Pagamento registrado\\.</span>' +
          '</div><section class="sheet table near"><h2>Pagamento</h2><p class="paid-line">Pago em 15/01/2026, a ' +
          `<a href="${depotPage}">DEPOSITO EXEMPLO</a>\\.</p><table class="money" role="table">.*</table>` +
          `<p class="note"><a href="${decisionPage}">Ver a decisão</a></p></section>$`,
      ),
    );
    expect(part.match(/<tr role="row">/g)).toHaveLength(2);
    expect(part).toContain('<td class="who" role="cell">DEPOSITO EXEMPLO</td>');
    expect(part).toContain('<td class="desc" role="cell">Pagamento<span class="bank-text">PAGAMENTO PIX</span></td>');
    expect(part).not.toMatch(/<form|Movimentos parecidos|É este o pagamento/);
  });

  it("keeps the place on the section, with no status, when the address does not say it was just paid, and says nothing of it for a document not paid", async () => {
    const { after } = await pay("pix-depot");

    expect(await bankPartOf(after)).toMatch(/^<section class="sheet table near" id="no-banco"><h2>Pagamento<\/h2>/);
    expect(await bankPartOf(payable(), `${receiptAt}?feito=pago`)).toMatch(
      /^<section class="sheet table near" id="no-banco"><h2>Movimentos parecidos no banco<\/h2>/,
    );
    expect(await bankPartOf(after, `${receiptAt}?feito=outro`)).not.toContain("Pagamento registrado");
  });

  it("says money that came in was received, from whom", async () => {
    const { after } = await pay("from-market");

    expect(await bankPartOf(after)).toContain(
      `<p class="paid-line">Recebido em 14/01/2026, de <a href="/pessoas/${codeOf(`p:${marketId}`)}">Mercado Central</a>.</p>`,
    );
  });

  it("leaves out the day and the table when no movement is its evidence or the bank lost it, the name when nobody is recorded, and the decision when none stands", async () => {
    const manual = payable(nearBank(), {
      ledger: {
        ...payable().ledger,
        payments: [payment("p", 480, { payer: ownSide, receiver: fulana.id, documents: [contents.gravel] })],
      },
    });
    const otherSource = payable(nearBank(), {
      ledger: {
        ...payable().ledger,
        payments: [payment("p", 480, { payer: ownSide, receiver: fulana.id, documents: [contents.gravel] })],
        bankEvidence: [{ id: "e", payment: "p", source: "outro" as "saldo", transaction: "pix-depot" }],
      },
    });
    const lost = payable([], {
      people: [],
      ledger: {
        ...payable().ledger,
        payments: [payment("p", 480, { payer: ownSide, receiver: "someone", documents: [contents.gravel] })],
        bankEvidence: [{ id: "e", payment: "p", source: "saldo", transaction: "gone" }],
      },
    });

    expect(await bankPartOf(manual)).toBe(
      '<section class="sheet table near" id="no-banco"><h2>Pagamento</h2><p class="paid-line">Pago, a ' +
        `<a href="/pessoas/${codeOf(`p:${fulana.id}`)}">Fulana Exemplo</a>.</p></section>`,
    );
    expect(await bankPartOf(otherSource)).toBe(
      '<section class="sheet table near" id="no-banco"><h2>Pagamento</h2><p class="paid-line">Pago, a ' +
        `<a href="/pessoas/${codeOf(`p:${fulana.id}`)}">Fulana Exemplo</a>.</p></section>`,
    );
    expect(await bankPartOf(lost)).toBe(
      '<section class="sheet table near" id="no-banco"><h2>Pagamento</h2><p class="paid-line">Pago.</p></section>',
    );
  });
});

describe("accept-pay-from-screen: in A conferir, a payment of a document is a decision, and once undone a question", () => {
  it("says what it paid in the decided list, on its page with a link to the document, and offers to undo it", async () => {
    const { after } = await pay("pix-depot");
    const words = "Pagamento de R$\u00a0480,00 a DEPOSITO EXEMPLO, em 15/01/2026.";
    const page = await mainAt(decisionPage, after);
    const list = await mainAt("/conferir?tipo=decididas", after);

    expect(page).toContain(`<h2 class="question" id="pergunta">${words}</h2>`);
    expect(page).toContain(`<p class="to-document-line"><a href="${receiptAt}#no-banco">Ver o documento</a></p>`);
    expect(page).toContain('value="desfazer">Desfazer</button>');
    expect(list).toContain(`<span class="qq">${words}</span><span class="qm">confirmada em 10/12/2026 às 14:05</span>`);
  });

  it("says money that came in was received, from whom", async () => {
    const { after } = await pay("from-market");

    expect(await mainAt(decisionPage, after)).toContain(
      '<h2 class="question" id="pergunta">Recebimento de R$\u00a0480,00 de Mercado Central, em 14/01/2026.</h2>',
    );
  });

  it("undoes it, giving back the ledger and the people, the document showing its movements again and the payment waiting as a question that confirms it again", async () => {
    const { after } = await pay("pix-depot");
    const undone = decide(after, "paid:pedido-1", 2, "desfazer");
    const question = await mainAt(decisionPage, undone);

    expect(undone.ledger).toEqual(payable().ledger);
    expect(undone.people).toEqual(payable().people);
    expect(await bankPartOf(undone)).toContain(
      `1 dia depois <span class="tag">mesmo nome</span></span>${note(`A pergunta sobre este movimento espera em <a href="${decisionPage}">A conferir</a>.`)}</td>`,
    );
    expect(await bankPartOf(undone)).not.toContain(payForm("pix-depot"));
    expect(await bankPartOf(undone)).toContain(payForm("unnamed"));
    expect(question).toContain('<h2 class="question" id="pergunta">Este movimento pagou este recibo?</h2>');
    expect(question).toContain(
      "<p>Você disse que este movimento do banco pagou este documento e depois desfez. Confirme para registrar o " +
        "pagamento de novo, ou recuse.</p>",
    );
    expect(question).toContain(
      '<span>Pagamento de R$\u00a0480,00 a DEPOSITO EXEMPLO, em 15/01/2026.</span><span class="m">Registra também ' +
        "DEPOSITO EXEMPLO em Pessoas.</span>",
    );
    expect(question).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, registrar o pagamento</button>' +
        '<button class="btn" name="acao" value="recusar">Não</button>',
    );

    expect(await mainAt("/conferir", undone)).toContain(
      '<span class="qq">Este movimento pagou este recibo?</span><span class="qm">DEPOSITO EXEMPLO · R$\u00a0480,00 · 15/01/2026</span>',
    );

    const again = decide(undone, "paid:pedido-1", 3, "confirmar");
    expect(again.ledger).toEqual(after.ledger);
    expect(again.people).toEqual(after.people);
  });

  it("shows, of the documents kept, the one it paid, after the first, what it proposes and its evidence, and leaves out the day when the bank no longer brings its movement", async () => {
    const records = payable();
    const two: Records = {
      ...records,
      conversations: {
        ...records.conversations,
        observations: [...records.conversations.observations, kept(sand)],
        attachments: [...records.conversations.attachments, fetchedFile(sand, contents.sand)],
      },
      readings: [...records.readings, readFile(contents.sand, readingOf())],
    };
    const asked = asking({ movimento: movementOf("pix-depot") }, contents.sand);
    const outcome = paid(two, asked);
    const after = outcome.ok ? outcome.value : two;
    const undone = decide(after, "paid:pedido-1", 2, "desfazer");
    const question = await mainAt(decisionPage, undone);
    const lost = { ...after, bank: payable([]).bank };

    expect(outcome.ok).toBe(true);
    expect(question).toContain(`href="/documentos/${contents.sand}`);
    expect(question).not.toContain(`href="/documentos/${contents.gravel}`);
    expect(question).toContain('<h3 class="label">Por que estou perguntando</h3>');
    expect(question).toContain('<h3 class="label">A proposta</h3>');
    expect(question).toContain('<h3 class="label">As evidências</h3>');
    expect(await mainAt(decisionPage, lost)).toContain(
      '<h2 class="question" id="pergunta">Pagamento de R$\u00a0480,00 a DEPOSITO EXEMPLO.</h2>',
    );
  });

  it("refuses to confirm it again once another payment names the document, or its other side, which it does not record, is no person recorded", async () => {
    const depot = { id: "person:deposito", name: "Depósito", identifiers: [depotTax] };
    const { after } = await pay("pix-depot", payable(nearBank(), { people: [fulana, depot] }));
    const undone = decide(after, "paid:pedido-1", 2, "desfazer");
    const named = {
      ...undone,
      ledger: { ...undone.ledger, payments: [payment("other", 1, { documents: [contents.gravel] })] },
    };
    const gone = { ...undone, people: [fulana] };

    for (const records of [named, gone]) {
      const asked = decision("paid:pedido-1", 3, "confirmar", "confirmar-1");
      const outcome = decided(records, asked);
      const answer = decisionAnswer(outcome, asked, view());
      expect(outcome).toMatchObject({ ok: false, refusal: { records, reason: "paid-again" } });
      expect(answer.status).toBe(409);
      expect(answer.body).toContain(
        "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.",
      );
    }
    expect(decided(named, decision("paid:pedido-1", 3, "confirmar", "confirmar-1"))).toMatchObject({
      ok: false,
      refusal: { refusal: { reason: "document-paid", payment: "other" } },
    });
    expect(await mainAt("/conferir", gone)).toContain(
      '<span class="qq">Este movimento pagou este recibo?</span><span class="qm">R$\u00a0480,00 · 15/01/2026</span>',
    );
    expect(await mainAt(decisionPage, gone)).toContain(
      "<span>Pagamento de R$\u00a0480,00, em 15/01/2026.</span></div>",
    );
    expect(decided(undone, decision("paid:pedido-1", 3, "confirmar", "confirmar-1")).ok).toBe(true);
    expect(decided(named, decision("paid:pedido-1", 3, "recusar", "recusar-1")).ok).toBe(true);
  });

  it("never lets a payment of the document be confirmed again while the movement pays another", async () => {
    const { after } = await pay("pix-depot");
    const undone = decide(after, "paid:pedido-1", 2, "desfazer");
    const other: Movement = near("pix-depot", 15);
    const relinked = {
      ...undone,
      ledger: {
        ...undone.ledger,
        payments: [payment("p", 480)],
        bankEvidence: [{ id: "e", payment: "p", source: other.source, transaction: other.transaction }],
      },
    };

    expect(decided(relinked, decision("paid:pedido-1", 3, "confirmar", "confirmar-1"))).toMatchObject({
      ok: false,
      refusal: { reason: "refused" },
    });
  });
});

describe("accept-payment-job: a payment said from a receipt's page counts for the job of its item, whichever came first", () => {
  /** The street, its bank near the receipt, and the gravel's item proposed for the kitchen, waiting. */
  const proposed = (): Records => ({
    ...payable(),
    proposals: [...payable().proposals, itemProposal(proposedItem(contents.gravel))],
  });
  const itemId = itemProposal(proposedItem(contents.gravel)).id;
  const kitchenAt = `/obras/${codeOf("cozinha")}`;

  /** The proposed street after paying the receipt from its page and confirming its item in A conferir, in that order. */
  const paidFirst = async () => decide((await pay("pix-depot", proposed())).after, itemId, 1, "confirmar");
  /** The same, the item confirmed first. */
  const confirmedFirst = async () => (await pay("pix-depot", decide(proposed(), itemId, 1, "confirmar"))).after;

  it("shows the payment in Pago a fornecedores e equipe and under the receipt, the same page in either order", async () => {
    const pages = [await mainAt(kitchenAt, await paidFirst()), await mainAt(kitchenAt, await confirmedFirst())];

    for (const page of pages) {
      expect(page).toContain(
        `<h2>Pago a fornecedores e equipe</h2><p class="figure">${amountOf("R$ 480,00")}</p><dl class="parts">` +
          `<div><dt>A identificar</dt><dd>${amountOf("R$ 480,00")}</dd></div></dl>`,
      );
      expect(page).toContain(
        `Brita 2 m³<span class="paid"><a href="${receiptAt}#no-banco">Pago por você em 15/01/2026</a></span>`,
      );
    }
    expect(pages[1]).toBe(pages[0]);
  });

  it("counts the payment for no job once the item's decision is undone, the payment and its receipt's page staying paid", async () => {
    for (const records of [await paidFirst(), await confirmedFirst()]) {
      const undone = decide(records, itemId, 2, "desfazer", "desfazer-item");

      await mainAt(kitchenAt, undone, 404);
      expect(await mainAt("/obras", undone)).toContain("Nenhuma obra ainda.");
      expect(undone.ledger.payments).toHaveLength(1);
      expect(await bankPartOf(undone)).toMatch(/^<section class="sheet table near" id="no-banco"><h2>Pagamento<\/h2>/);
    }
  });
});

describe("accept-near-by-registered: a receipt whose item was corrected is looked for at the bank by what was registered", () => {
  /**
   * The street, the bank near the receipt with, besides, a movement of R$ 490,00 to the depot the day after it, and the
   * gravel's item proposed for the kitchen, waiting.
   */
  const proposed = (): Records => {
    const corrected = near("corrected", 15, {
      amount: centavos(490_00),
      counterparty: "DEPOSITO EXEMPLO",
      description: "Pagamento corrigido",
    });
    const records = payable([...nearBank(), corrected]);
    return { ...records, proposals: [...records.proposals, itemProposal(proposedItem(contents.gravel))] };
  };
  const itemId = itemProposal(proposedItem(contents.gravel)).id;

  /** `records` after the owner corrects the gravel's item in A conferir, its fields as the page fills them but `typed`. */
  function correct(records: Records, typed: Readonly<Record<string, string>>): Records {
    const filled = typedFrom(proposedItem(contents.gravel));
    const fields = {
      obra: filled.job,
      valor: filled.amount,
      data: filled.day,
      descricao: filled.description,
      ...typed,
    };
    const body = new TextEncoder().encode(
      new URLSearchParams({
        acao: "corrigir",
        versao: "1",
        pedido: "corrigir-1",
        chave: keys.secret,
        ...fields,
      }).toString(),
    );
    const asked = askedOf({ code: codeOf(itemId), query: "", body }, keys.secret, at);
    const outcome = asked.ok ? decided(records, asked.value) : undefined;
    if (!outcome?.ok) {
      throw new Error("the correction is refused");
    }
    return outcome.value;
  }

  /** The first line of the receipt's part of the bank, then the line of what it looked for, of R$ `reais`. */
  const lookedFor = (reais: string, from: string, to: string) =>
    `<p class="note">Movimentos de ${amountOf(`R$ ${reais}`)} entre ${from} e ${to}. Nenhum foi confirmado como o ` +
    "pagamento deste documento.</p>";

  it("looks for the total read while the item waits", async () => {
    const part = await bankPartOf(proposed());

    expect(part).toContain(`<h2>Movimentos parecidos no banco</h2>${lookedFor("480,00", "11/01/2026", "17/01/2026")}`);
    expect(part).toContain(payForm("pix-depot"));
    expect(part).not.toContain(payForm("corrected"));
  });

  it("offers, once the amount is corrected to another movement's, that movement and not the old ones, saying what it looked for, and takes its payment", async () => {
    const after = correct(proposed(), { valor: "490,00" });
    const part = await bankPartOf(after);

    expect(part).toContain(
      `<h2>Movimentos parecidos no banco</h2><p class="note unlike">Pelo valor registrado, ${amountOf("R$ 490,00")}; o lido ` +
        `foi ${amountOf("R$ 480,00")}.</p>${lookedFor("490,00", "11/01/2026", "17/01/2026")}`,
    );
    expect(part).toContain(payForm("corrected"));
    for (const transaction of ["pix-depot", "unnamed", "from-market"]) {
      expect(part).not.toContain(payForm(transaction));
    }

    const { outcome, answer } = await pay("corrected", after);
    expect(answer.status).toBe(303);
    expect(outcome.ok && outcome.value.ledger.payments).toEqual([
      {
        id: 'bank-payment:["saldo","corrected"]',
        payer: ownSide,
        receiver: depotId,
        amount: 49_000,
        job: undefined,
        origin: "bank",
        documents: [contents.gravel],
      },
    ]);
  });

  it("answers a forged payment naming a movement of the total read as any that is not among the receipt's, writing nothing", async () => {
    const after = correct(proposed(), { valor: "490,00" });
    const { outcome, answer } = await pay("pix-depot", after);

    expect(outcome).toEqual({
      ok: false,
      refusal: { records: after, reason: "refused", refusal: { reason: "not-a-candidate" } },
    });
    expect(answer.status).toBe(409);
    expect(withoutIcons(mainOf(String(answer.body)))).toContain(
      '<div class="near-part" id="no-banco"><p class="alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
  });

  it("looks for the total read again once the correction is undone", async () => {
    const undone = decide(correct(proposed(), { valor: "490,00" }), itemId, 2, "desfazer");

    expect(await bankPartOf(undone)).toBe(await bankPartOf(proposed()));
  });

  it("looks by the day corrected, saying it, and has no part of the bank once the day is emptied", async () => {
    const part = await bankPartOf(correct(proposed(), { data: "2026-01-19" }));

    expect(part).toContain(
      '<h2>Movimentos parecidos no banco</h2><p class="note unlike">Pela data registrada, 19/01/2026; a lida foi 14/01/2026.' +
        `</p>${lookedFor("480,00", "16/01/2026", "22/01/2026")}`,
    );
    expect(part).toContain(payForm("unnamed"));
    expect(part).not.toContain(payForm("pix-depot"));
    expect(await mainAt(receiptAt, correct(proposed(), { data: "" }))).not.toContain("Movimentos parecidos no banco");
  });

  it("makes the money page's likeness follow: the movement of the amount registered looks like the receipt, those of the total read no longer", async () => {
    const likeness = async (records: Records) => {
      const page = await mainAt("/dinheiro?de=2026-01-01&ate=2026-01-31", records);
      return page.split("<tr").filter((row) => row.includes("Parece com:"));
    };
    const like = `Parece com: <a href="${receiptAt}#no-banco">Recibo de 14/01/2026</a>`;

    expect(await likeness(proposed())).toHaveLength(3);
    const rows = await likeness(correct(proposed(), { valor: "490,00" }));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("Pagamento corrigido");
    expect(rows[0]).toContain(like);
  });

  it("names the receipt by the day registered, in the money page's likeness and, once paid, in what the movement pays", async () => {
    const corrected = correct(proposed(), { data: "2026-01-15" });
    const money = "/dinheiro?de=2026-01-01&ate=2026-01-31";
    const named = `<a href="${receiptAt}#no-banco">Recibo de 15/01/2026</a>`;

    expect(await mainAt(money, corrected)).toContain(`Parece com: ${named}`);
    const page = await mainAt(money, (await pay("pix-depot", corrected)).after);
    expect(page).toContain(`Pago: ${named}`);
    expect(page).not.toContain("Recibo de 14/01/2026");
  });

  it("counts, in the question's line of the bank, the movements of the total read while the item waits, and of an item the ledger holds of its document", async () => {
    const line = (words: string) =>
      `<p class="near-line">No banco: <a href="${receiptAt}#no-banco">${words} do mesmo valor perto da data.</a></p>`;
    const question = `/conferir/${codeOf(itemId)}`;
    const another = proposedItem(contents.gravel, { id: "item:another", amount: centavos(490_00) });
    const holding = { ...proposed(), ledger: { ...proposed().ledger, items: [another] } };

    expect(await mainAt(question, proposed())).toContain(line("3 movimentos"));
    expect(await mainAt(question, decide(correct(proposed(), { valor: "490,00" }), itemId, 2, "desfazer"))).toContain(
      line("3 movimentos"),
    );
    expect(await mainAt(question, holding)).toContain(line("1 movimento"));
  });
});

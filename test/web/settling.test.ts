import { describe, expect, it } from "vitest";
import { ownSide, recordPayment } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Records } from "../../src/store/rows.ts";
import { agreed, agreementAnswer } from "../../src/web/agreeing.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { registeringOf } from "../../src/web/registration.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { undoRefusalWords } from "../../src/web/review-page.ts";
import { settledWords } from "../../src/web/review-questions.ts";
import { settled, settlementAnswer } from "../../src/web/settling.ts";
import { accepted, paid as payment } from "../core/support.ts";
import { paidStreet } from "./payment-support.ts";
import { entryAt, streetKeys } from "./registration-support.ts";
import { codeOf, contents, holding, keys, mainOf, walkTimeout, withoutIcons } from "./support.ts";

// Saying, from a person's page of Pessoas, that a payment recorded with them is of one of their agreements, worked out
// without a socket, on the invented street: the depot's receipt for the gravel of the kitchen, paid by a PIX on 15
// January 2026 as the owner said from the receipt's page, which recorded the depot as a person. Every name, number, id,
// amount and request is invented.

const at = "2026-12-11T13:00:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-20", keys });

/** The depot as the payment of its receipt recorded it, its page's key, and the PIX that paid the receipt. */
const depot = `person:${JSON.stringify({ kind: "name", value: "deposito exemplo" })}`;
const depotKey = `p:${depot}`;
const pix = `bank-payment:${JSON.stringify(["saldo", "pix-depot"])}`;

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

/** What a form posted to the depot's page sends with `fields`, as the server reads it. */
function formOf(fields: Readonly<Record<string, string>>, key = depotKey) {
  const body = new URLSearchParams({ chave: keys.secret, ...fields });
  return registeringOf({ code: codeOf(key), body: new TextEncoder().encode(String(body)) }, keys.secret, at);
}

/** The records after the agreement `fields` say with the depot, under `request`. */
function agreedIn(records: Records, request: string, fields: Readonly<Record<string, string>>): Records {
  const asked = formOf({ pedido: request, acao: "combinar", ...fields });
  if (!asked.ok || asked.value.action !== "agree") {
    throw new Error("the agreement's form is refused");
  }
  const outcome = agreed(records, asked.value);
  expect(agreementAnswer(outcome, asked.value, view(), "").status).toBe(303);
  return outcome.ok ? outcome.value : records;
}

/** The records after the depot's page says the payment `paymentId` is of the agreement under `request`. */
function settle(
  records: Records,
  agreement: string,
  paymentId = pix,
  request = "ligar-1",
  fields: Readonly<Record<string, string>> = {},
  key = depotKey,
) {
  const asked = formOf(
    {
      pedido: request,
      acao: "quitar",
      combinado: codeOf(`agreement:${agreement}`),
      pagamento: codeOf(paymentId),
      ...fields,
    },
    key,
  );
  if (!asked.ok || asked.value.action !== "settle") {
    throw new Error("the settlement's form is refused");
  }
  const outcome = settled(records, asked.value);
  return {
    outcome,
    after: outcome.ok ? outcome.value : records,
    answer: settlementAnswer(outcome, asked.value, view(), ""),
  };
}

/** A decision of A conferir on the proposal `id` at `version` by the button `acao`, and its answer. */
function decide(records: Records, id: string, version: number, acao: string, request = `${acao}-1`) {
  const body = new URLSearchParams({ acao, versao: String(version), pedido: request, chave: keys.secret });
  const asked = askedOf({ code: codeOf(id), query: "", body: new TextEncoder().encode(String(body)) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the decision's form is refused");
  }
  const outcome = decided(records, asked.value);
  return { outcome, after: outcome.ok ? outcome.value : records, answer: decisionAnswer(outcome, asked.value, view()) };
}

/** What the business owes the depot: R$ 1.200,00 for the kitchen. */
const owes = { quem: "voce", valor: "1.200,00", obra: "cozinha" } as const;

/** The paid street with the business owing the depot R$ 1.200,00 for the kitchen, under `combinado-1`. */
const owing = () => agreedIn(paidStreet(), "combinado-1", owes);

/** The hidden fields of every form of the pages in these tests. */
const hidden =
  '<input type="hidden" name="pedido" value="invented-decision-1">' +
  '<input type="hidden" name="chave" value="invented-secret-of-this-run">';

/** How the receipt the PIX paid is named under an agreement, as the money table names it. */
const receiptLink = `<a href="/documentos/${contents.gravel}#no-banco">Recibo de 14/01/2026</a>`;

/** The row of the agreement under `request` on the depot's page of `records`. */
async function rowOf(records: Records, address = entryAt(depotKey)): Promise<string> {
  const page = await mainAt(address, records);
  return String(
    /<li class="agreement">.*?<\/li>(?=<li class="agreement">|<\/ul><details class="disclosure agree")/.exec(page)?.[0],
  );
}

describe("accept-settled-shown: under an agreement, the payments put towards it and those that may be of it", () => {
  it("offers, in a closed disclosure, a payment that may be of the agreement, with its day, its amount, its receipt and the button", async () => {
    const row = await rowOf(owing());

    expect(row).toBe(
      '<li class="agreement"><span class="tag owe">A pagar</span><span class="agreed"><span class="amt"><span ' +
        `class="cur">R$ </span>1.200,00</span></span><a class="agreed-job" href="/obras/${codeOf("cozinha")}">cozinha` +
        '</a><span class="progress">Pago R$ 0,00 · falta R$ 1.200,00</span><details class="disclosure ' +
        'offered"><summary>1 pagamento pode ser deste combinado</summary><ul class="offered-lines"><li><span ' +
        `class="offered-what">15/01/2026 · R$ 480,00 · ${receiptLink}</span><form class="settle" method="post" ` +
        `action="${entryAt(depotKey)}">${hidden}<input type="hidden" name="combinado" ` +
        `value="${codeOf("agreement:combinado-1")}"><input type="hidden" name="pagamento" value="${codeOf(pix)}">` +
        '<button class="btn small" name="acao" value="quitar">É deste combinado</button></form></li></ul></details></li>',
    );
  });

  it("says how many payments may be of it, and offers a payment under each agreement it may be of", async () => {
    const two = agreedIn(owing(), "combinado-2", { ...owes, valor: "300,00" });
    const statement = payment("dinheiro", 200, {
      payer: ownSide,
      receiver: depot,
      job: undefined,
      origin: "statement",
    });
    const more = { ...two, ledger: accepted(recordPayment(two.ledger, statement)) };
    const page = await mainAt(entryAt(depotKey), more);

    expect(page.match(/<summary>2 pagamentos podem ser deste combinado<\/summary>/g)).toHaveLength(2);
    expect(page).toContain(
      `<li><span class="offered-what">R$ 200,00</span><form class="settle" method="post" ` +
        `action="${entryAt(depotKey)}">${hidden}<input type="hidden" name="combinado" ` +
        `value="${codeOf("agreement:combinado-1")}">`,
    );
  });

  it("offers nothing of another side, of another job, or for an agreement with nothing open, and nothing on a job's page", async () => {
    const receiving = agreedIn(paidStreet(), "combinado-1", { ...owes, quem: "pessoa" });
    const elsewhere = agreedIn(paidStreet(), "combinado-1", { ...owes, obra: "banheiro" });
    const small = agreedIn(paidStreet(), "combinado-1", { ...owes, valor: "100,00" });
    const done = settle(small, "combinado-1").after;

    for (const records of [receiving, elsewhere, done]) {
      expect(await mainAt(entryAt(depotKey), records)).not.toContain("pode ser deste combinado");
    }
    expect(await mainAt(`/obras/${codeOf("cozinha")}`, owing())).not.toMatch(/offered|settled-lines|quitar/);
  });

  it("lists under it, once put towards it, the payment, its day, the amount put and its receipt, the progress moving, and nothing offered", async () => {
    const cash = payment("dinheiro", 50, { payer: ownSide, receiver: depot, job: "banheiro", origin: "statement" });
    const records = owing();
    const { after } = settle({ ...records, ledger: accepted(recordPayment(records.ledger, cash)) }, "combinado-1");
    const row = await rowOf(after);

    expect(row).toContain(
      '<span class="progress">Pago R$ 480,00 · falta R$ 720,00</span><ul class="settled-lines"><li>' +
        `15/01/2026 · R$ 480,00 · ${receiptLink}</li></ul></li>`,
    );
    expect(row).not.toContain("offered");
  });

  it("lists each payment put on its own line, under its own agreement only, and offers each payment on its own line", async () => {
    const cash = payment("dinheiro", 200, { payer: ownSide, receiver: depot, job: undefined, origin: "statement" });
    const two = agreedIn(owing(), "combinado-2", owes);
    const records = { ...two, ledger: accepted(recordPayment(two.ledger, cash)) };
    const offered = await mainAt(entryAt(depotKey), records);
    const once = settle(records, "combinado-1").after;
    const both = settle(once, "combinado-1", "dinheiro", "ligar-2").after;
    const rows = [
      ...(await mainAt(entryAt(depotKey), both)).matchAll(/<li class="agreement">.*?<\/span>(?=<ul|<\/li>)/g),
    ];
    const page = await mainAt(entryAt(depotKey), both);

    expect(offered).toContain(
      `R$ 480,00 · ${receiptLink}</span><form class="settle" method="post" action="${entryAt(depotKey)}">`,
    );
    expect(offered).toMatch(/<\/form><\/li><li><span class="offered-what">R\$ 200,00<\/span>/);
    expect(rows).toHaveLength(2);
    expect(page.match(/<ul class="settled-lines">/g)).toHaveLength(1);
    expect(page).toContain(
      `<ul class="settled-lines"><li>15/01/2026 · R$ 480,00 · ${receiptLink}</li><li>R$ 200,00</li></ul>`,
    );
    expect(page).toContain('<span class="progress">Pago R$ 0,00 · falta R$ 1.200,00</span></li><li class="agreement">');
  });

  it("says, when less was put than the payment, of how much a payment it was, and Quitado once nothing is left", async () => {
    const small = agreedIn(paidStreet(), "combinado-1", { ...owes, valor: "300,00" });
    const { after } = settle(small, "combinado-1");

    expect(await rowOf(after)).toContain(
      '<span class="progress">Pago R$ 300,00 · Quitado</span><ul class="settled-lines"><li>15/01/2026 · ' +
        `R$ 300,00 de um pagamento de R$ 480,00 · ${receiptLink}</li></ul></li>`,
    );
  });

  it("offers what is left of a payment put in part towards another agreement, saying of how much a payment it is", async () => {
    const small = agreedIn(paidStreet(), "combinado-1", { ...owes, valor: "300,00" });
    const two = agreedIn(settle(small, "combinado-1").after, "combinado-2", { ...owes, valor: "500,00" });
    const page = await mainAt(entryAt(depotKey), two);

    expect(page).toContain(
      `<span class="offered-what">15/01/2026 · R$ 180,00 de um pagamento de R$ 480,00 · ${receiptLink}</span>`,
    );
  });
});

describe("accept-settle-from-screen: the button puts the payment towards the agreement, as one decision", () => {
  it("confirms the payment's job to the agreement's, puts all of it towards the agreement, and answers 303 to the person's page saying so", () => {
    const records = owing();
    const { outcome, after, answer } = settle(records, "combinado-1");

    expect(outcome.ok).toBe(true);
    expect(answer).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: `${entryAt(depotKey)}?feito=ligado`,
    });
    expect(after.ledger.payments.find(({ id }) => id === pix)?.job).toBe("cozinha");
    expect(after.ledger.allocations).toEqual([
      { id: "settlement:ligar-1", payment: pix, obligation: "agreement:combinado-1", amount: 480_00 },
    ]);
    expect(after.proposals.at(-1)).toMatchObject({
      id: "settled:ligar-1",
      state: "confirmed",
      changes: [
        { kind: "assign-job", payment: pix, job: "cozinha" },
        { kind: "allocate", allocation: { id: "settlement:ligar-1" } },
      ],
      decisions: [{ id: "ligar-1", author: "owner", at, action: "confirm" }],
    });
    expect({ ...after, ledger: records.ledger, proposals: records.proposals }).toEqual(records);
  });

  it("answers the same form sent twice as done, writing once", () => {
    const { after: once, answer: first } = settle(owing(), "combinado-1");
    const again = settle(once, "combinado-1");

    expect(again.outcome).toEqual({ ok: true, value: once });
    expect(again.answer).toEqual(first);
  });

  it("answers 409, writing nothing, a payment put elsewhere meanwhile, an agreement settled meanwhile, or of another job since", async () => {
    const two = agreedIn(owing(), "combinado-2", owes);
    const elsewhere = settle(two, "combinado-2").after;
    const small = agreedIn(paidStreet(), "combinado-1", { ...owes, valor: "100,00" });
    const done = settle(small, "combinado-1").after;
    const statement = payment("dinheiro", 50, { payer: ownSide, receiver: depot, job: undefined, origin: "statement" });
    const withCash = { ...done, ledger: accepted(recordPayment(done.ledger, statement)) };
    const otherJob = {
      ...owing(),
      ledger: { ...owing().ledger, items: [{ ...owing().ledger.items[0], job: "banheiro" }] },
    };

    for (const [records, agreement, paying] of [
      [elsewhere, "combinado-1", pix],
      [withCash, "combinado-1", "dinheiro"],
      [otherJob, "combinado-1", pix],
    ] as const) {
      const { outcome, after, answer } = settle(records as Records, agreement, paying, "ligar-9");

      expect(outcome).toMatchObject({
        ok: false,
        refusal: { reason: "refused", refusal: { reason: "may-not-settle" } },
      });
      expect(after).toBe(records);
      expect(answer.status).toBe(409);
      expect(String(answer.body)).toContain(
        '<p class="alert person-alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
      );
    }
  });

  it("answers 409 a code that is no agreement of the person's or no payment, as an agreement or a payment undone meanwhile, and 404 an unknown person", () => {
    const records = owing();
    for (const fields of [
      { combinado: codeOf("agreement:combinado-9") },
      { combinado: codeOf("agreement:combinado-1").replace(/^./, "f") },
      { pagamento: codeOf(pix).slice(1) },
      { combinado: "agreement:combinado-1" },
      { pagamento: pix },
    ]) {
      const { outcome, answer } = settle(records, "combinado-1", pix, "ligar-9", fields);

      expect([fields, outcome.ok, answer.status]).toEqual([fields, false, 409]);
    }
    const unknown = settle(records, "combinado-1", pix, "ligar-9", {}, "p:person:ninguem");
    expect(unknown.outcome).toEqual({ ok: false, refusal: { records, reason: "unknown" } });
    expect(unknown.answer.status).toBe(404);
  });

  it("answers 409 an agreement of someone else, and the post to an entry that is no person recorded", () => {
    const records = agreedIn(owing(), "combinado-2", owes);
    const fulana = settle(records, "combinado-1", pix, "ligar-9", {}, "p:person:fulana");
    const nobody = settle(records, "combinado-1", pix, "ligar-9", {}, streetKeys.market);

    expect(fulana.outcome).toMatchObject({ ok: false, refusal: { refusal: { reason: "may-not-settle" } } });
    expect(fulana.answer.status).toBe(409);
    expect(nobody.outcome).toMatchObject({ ok: false, refusal: { refusal: { reason: "not-a-person" } } });
    expect(nobody.answer.status).toBe(409);
  });

  it("refuses with 400 a form with no combinado or no pagamento, and with 403 one whose chave is not this run's", () => {
    const malformed = {
      ok: false,
      refusal: { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." },
    };
    const full = { pedido: "p", acao: "quitar", combinado: "c", pagamento: "d" };
    const without = (name: string) => {
      const fields = new URLSearchParams({ chave: keys.secret, ...full });
      fields.delete(name);
      return registeringOf({ code: "c", body: new TextEncoder().encode(String(fields)) }, keys.secret, at);
    };

    expect(without("combinado")).toEqual(malformed);
    expect(without("pagamento")).toEqual(malformed);
    expect(formOf(full)).toEqual({
      ok: true,
      value: { action: "settle", code: codeOf(depotKey), id: "p", agreement: "c", payment: "d", at },
    });
    expect(formOf({ ...full, chave: "outra" })).toMatchObject({ ok: false, refusal: { status: 403 } });
  });

  it("puts towards an agreement the person pays a payment from them confirmed to no job, of no document, saying no day", async () => {
    const statement = payment("sinal", 2000, { payer: depot, receiver: ownSide, job: undefined, origin: "statement" });
    const receiving = agreedIn(paidStreet(), "combinado-1", { quem: "pessoa", valor: "5.000,00", obra: "cozinha" });
    const records = { ...receiving, ledger: accepted(recordPayment(receiving.ledger, statement)) };
    const { after } = settle(records, "combinado-1", "sinal");

    expect(after.ledger.payments.find(({ id }) => id === "sinal")?.job).toBe("cozinha");
    expect(await rowOf(after)).toContain(
      '<span class="progress">Recebido R$ 2.000,00 · falta R$ 3.000,00</span><ul class="settled-lines">' +
        "<li>R$ 2.000,00</li></ul></li>",
    );
  });
});

describe("accept-settled-shown: what was done, under Decididas, once undone, the undos refused, and the job's page", () => {
  it("says on the person's page Pagamento ligado ao combinado. with a link to the decision and the form that undoes it", async () => {
    const { after } = settle(owing(), "combinado-1");
    const decision = `/conferir/${codeOf("settled:ligar-1")}`;

    expect(await mainAt(`${entryAt(depotKey)}?feito=ligado`, after)).toContain(
      '<a class="back" href="/pessoas">Pessoas</a><div class="done-line" role="status"><span>Pagamento ligado ao ' +
        `combinado.</span> <a href="${decision}">Ver a decisão</a><form class="undo" method="post" ` +
        `action="${decision}"><input type="hidden" name="versao" value="2">${hidden}<button class="btn" ` +
        'name="acao" value="desfazer">Desfazer</button></form></div><div class="person-head">',
    );
    expect(await mainAt(`${entryAt(depotKey)}?feito=ligado`, owing())).toContain(
      '<a class="back" href="/pessoas">Pessoas</a><div class="person-head">',
    );
  });

  it("lists it under Decididas saying what it did, with Desfazer on its page", async () => {
    const { after } = settle(owing(), "combinado-1");
    const words = "Pagamento ligado: R$ 480,00 de 15/01/2026, no combinado com DEPOSITO EXEMPLO, em cozinha.";

    expect(await mainAt("/conferir?tipo=decididas", after)).toContain(
      `<span class="qq">${words}</span><span class="qm">confirmada em 11/12/2026 às 10:00</span>`,
    );
    expect(await mainAt(`/conferir/${codeOf("settled:ligar-1")}`, after)).toContain(
      `<h2 class="question" id="pergunta">${words}</h2><p class="decided-line">Já decidida: confirmada em ` +
        '11/12/2026 às 10:00</p><form class="undo"',
    );
  });

  it("undone, gives back the ledger, offers the payment again with the note that its question waits, and asks it among Pagamentos", async () => {
    const records = owing();
    const once = settle(records, "combinado-1").after;
    const { outcome, after: undone } = decide(once, "settled:ligar-1", 2, "desfazer");
    const question = `/conferir/${codeOf("settled:ligar-1")}`;
    const words = "R$ 480,00 de 15/01/2026, no combinado com DEPOSITO EXEMPLO, em cozinha.";

    expect(outcome.ok).toBe(true);
    expect(undone.ledger).toEqual(records.ledger);
    expect(await rowOf(undone)).toContain(
      `<li><span class="offered-what">15/01/2026 · R$ 480,00 · ${receiptLink}</span><span class="pay-note">A ` +
        `pergunta sobre este pagamento espera em <a href="${question}">A conferir</a>.</span></li>`,
    );
    expect(await mainAt("/conferir?tipo=pagamentos", undone)).toContain(
      `<span class="qq">Este pagamento é deste combinado? ${words}</span><span class="qm">pagamento de um ` +
        "combinado</span>",
    );
    const page = await mainAt(question, undone);
    expect(page).toContain(
      `<h2 class="question" id="pergunta">Este pagamento é deste combinado? ${words}</h2><section ` +
        'class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Você disse que este pagamento é deste ' +
        "combinado e depois desfez. Confirme para ligar de novo, ou recuse se não é.</p></section><section " +
        `class="q-section"><h3 class="label">A proposta</h3><div class="to-line"><span>${words}</span></div></section>`,
    );
    expect(page).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, é deste combinado</button>' +
        '<button class="btn" name="acao" value="recusar">Não é</button>' +
        '<button class="btn quiet" name="acao" value="depois">Decidir depois</button>',
    );
  });

  it("confirmed again there, puts it back; refused there, the person's page says so in place of the button", async () => {
    const once = settle(owing(), "combinado-1").after;
    const undone = decide(once, "settled:ligar-1", 2, "desfazer").after;
    const confirmed = decide(undone, "settled:ligar-1", 3, "confirmar");
    const rejected = decide(undone, "settled:ligar-1", 3, "recusar");
    const question = `/conferir/${codeOf("settled:ligar-1")}`;

    expect(confirmed.after.ledger).toEqual(once.ledger);
    expect(await mainAt(`/conferir?feito=${codeOf("settled:ligar-1")}`, confirmed.after)).toContain(
      `<span>Pagamento ligado ao combinado.</span> <a href="${question}">Pagamento ligado: R$ 480,00 de ` +
        '15/01/2026, no combinado com DEPOSITO EXEMPLO, em cozinha.</a><form class="undo"',
    );
    expect(rejected.after.ledger).toEqual(undone.ledger);
    expect(await mainAt(`/conferir?feito=${codeOf("settled:ligar-1")}`, rejected.after)).toContain(
      "<span>Anotado: não é deste combinado.</span>",
    );
    expect(await rowOf(rejected.after)).toContain(
      '<span class="pay-note">Você disse que não é deste combinado. ' +
        `<a href="${question}">Ver a decisão</a></span></li>`,
    );
  });

  it("refuses to confirm it again there, with 409, once the payment may not be of the agreement any more", () => {
    const once = settle(owing(), "combinado-1").after;
    const undone = decide(once, "settled:ligar-1", 2, "desfazer").after;
    const elsewhere = settle(agreedIn(undone, "combinado-2", owes), "combinado-2", pix, "ligar-2").after;
    const moved = {
      ...undone,
      ledger: {
        ...undone.ledger,
        items: [{ ...(undone.ledger.items[0] as Records["ledger"]["items"][0]), job: "banheiro" }],
      },
    };

    for (const records of [elsewhere, moved]) {
      const { outcome, answer } = decide(records, "settled:ligar-1", 3, "confirmar");

      expect(outcome.ok).toBe(false);
      expect(answer.status).toBe(409);
      expect(String(answer.body)).toContain(
        "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.",
      );
    }
    expect(decide(moved, "settled:ligar-1", 3, "confirmar").outcome).toMatchObject({
      ok: false,
      refusal: { reason: "settled-again", refusal: { reason: "may-not-settle", allocation: "settlement:ligar-1" } },
    });
  });

  it("refuses to undo the agreement, or the payment, while the payment is put towards it, saying to undo that first", async () => {
    const once = settle(owing(), "combinado-1").after;
    const agreement = decide(once, "agreed:combinado-1", 2, "desfazer");
    const paying = decide(once, "paid:pedido-1", 2, "desfazer");

    expect(agreement.answer.status).toBe(409);
    expect(String(agreement.answer.body)).toContain(
      '<p class="alert" role="alert">Não dá para desfazer: há um pagamento ligado a este combinado. Desfaça primeiro a ' +
        "ligação do pagamento.</p>",
    );
    expect(await mainAt(`/conferir/${codeOf("agreed:combinado-1")}`, once)).toContain(
      '<p class="undo-none">Não dá para desfazer: há um pagamento ligado a este combinado. Desfaça primeiro a ligação ' +
        "do pagamento.</p>",
    );
    expect(paying.answer.status).toBe(409);
    expect(String(paying.answer.body)).toContain(
      '<p class="alert" role="alert">Não dá para desfazer: este pagamento está ligado a um combinado. Desfaça primeiro ' +
        "a ligação do pagamento.</p>",
    );
    const unsettled = decide(once, "settled:ligar-1", 2, "desfazer").after;
    const unagreed = decide(unsettled, "agreed:combinado-1", 2, "desfazer", "desfazer-2");
    expect(unagreed.outcome.ok).toBe(true);
    expect(decide(unagreed.after, "paid:pedido-1", 2, "desfazer", "desfazer-3").outcome.ok).toBe(true);
  });

  it(
    "shows on the job's page the new progress, the payment counted for the job as the totals say",
    async () => {
      const receiving = agreedIn(owing(), "combinado-2", { quem: "pessoa", valor: "5.000,00", obra: "cozinha" });
      const statement = payment("sinal", 2000, {
        payer: depot,
        receiver: ownSide,
        job: undefined,
        origin: "statement",
      });
      const records = { ...receiving, ledger: accepted(recordPayment(receiving.ledger, statement)) };
      const before = await mainAt(`/obras/${codeOf("cozinha")}`, records);
      const after = settle(settle(records, "combinado-1").after, "combinado-2", "sinal", "ligar-2").after;
      const job = await mainAt(`/obras/${codeOf("cozinha")}`, after);
      const figure = (title: string, page: string) =>
        new RegExp(`<h2>${title}</h2><p class="figure">(.*?)</p><dl class="parts">(.*?)</dl>`).exec(page)?.slice(1);

      expect(figure("Recebido", before)).toEqual(['<span class="amt"><span class="cur">R$ </span>0,00</span>', ""]);
      expect(figure("Pago a fornecedores e equipe", before)).toEqual([
        '<span class="amt"><span class="cur">R$ </span>480,00</span>',
        '<div><dt>A identificar</dt><dd><span class="amt"><span class="cur">R$ </span>480,00</span></dd></div>',
      ]);
      expect(figure("Recebido", job)).toEqual([
        '<span class="amt"><span class="cur">R$ </span>2.000,00</span>',
        '<div><dt>Empreitada</dt><dd><span class="amt"><span class="cur">R$ </span>2.000,00</span></dd></div>',
      ]);
      expect(job).toContain(
        'Dos quais <span class="amt"><span class="cur">R$ </span>2.000,00</span> informados por você',
      );
      expect(figure("Pago a fornecedores e equipe", job)).toEqual([
        '<span class="amt"><span class="cur">R$ </span>480,00</span>',
        '<div><dt>Serviços</dt><dd><span class="amt"><span class="cur">R$ </span>480,00</span></dd></div>',
      ]);
      expect([...job.matchAll(/<span class="progress">([^<]*)<\/span>/g)].map(([, said]) => said)).toEqual([
        "Recebido R$ 2.000,00 · falta R$ 3.000,00",
        "Pago R$ 480,00 · falta R$ 720,00",
      ]);
    },
    walkTimeout,
  );
});

describe("accept-no-raw-ids-on-screen: no page of a payment said of an agreement shows an id", () => {
  it(
    "shows none on the person's page, offered or put, the decision's, the list of what was decided, and once undone the question",
    async () => {
      const records = owing();
      const after = settle(records, "combinado-1").after;
      const undone = decide(after, "settled:ligar-1", 2, "desfazer").after;
      const decision = `/conferir/${codeOf("settled:ligar-1")}`;
      const pages = [
        await get(entryAt(depotKey), records),
        await get(`${entryAt(depotKey)}?feito=ligado`, after),
        await get(decision, after),
        await get("/conferir?tipo=decididas", after),
        await get(decision, undone),
        await get(entryAt(depotKey), undone),
      ];

      expect(pages.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200, 200]);
      for (const { body } of pages) {
        expect(String(body).replace(/<[^>]*>/g, " ")).not.toMatch(
          /person:|agreed:|agreement:|settled:|settlement:|bank-payment|ligar-|own-side|[pna]:\{/,
        );
        expect(String(body)).not.toMatch(/value="(agreement|bank-payment|settle)/);
      }
    },
    walkTimeout,
  );
});

describe("accept-settled-shown: the words of a payment said of an agreement, whatever the records keep of it", () => {
  const question = {
    kind: "payments",
    as: "settlement",
    allocation: { id: "settlement:p", payment: pix, obligation: "agreement:combinado-1", amount: centavos(350_00) },
    job: undefined,
  } as const;

  it("names the agreement the allocation names, of two kept", () => {
    const two = agreedIn(owing(), "combinado-2", { ...owes, obra: "banheiro" });
    const other = { ...question, allocation: { ...question.allocation, obligation: "agreement:combinado-2" } };

    expect(settledWords(other, two)).toBe(
      "R$\u00a0350,00 de 15/01/2026, no combinado com DEPOSITO EXEMPLO, em banheiro.",
    );
  });

  it("names the day of the payment's movement when kept, the person as recorded now, or that they are not, and the agreement once gone", () => {
    const records = owing();
    const statement = { ...records.ledger, bankEvidence: [] };
    const gone = { ...records, people: records.people.filter(({ id }) => id !== depot) };
    const renamed = {
      ...records,
      people: records.people.map((each) => (each.id === depot ? { ...each, name: 'Depósito "<b>&' } : each)),
    };

    expect(settledWords(question, records)).toBe(
      "R$\u00a0350,00 de 15/01/2026, no combinado com DEPOSITO EXEMPLO, em cozinha.",
    );
    expect(settledWords(question, { ...records, ledger: statement })).toBe(
      "R$\u00a0350,00, no combinado com DEPOSITO EXEMPLO, em cozinha.",
    );
    expect(settledWords(question, gone)).toBe(
      "R$\u00a0350,00 de 15/01/2026, no combinado com uma pessoa que não está mais registrada, em cozinha.",
    );
    expect(settledWords(question, renamed)).toContain("no combinado com Depósito &quot;&lt;b&gt;&amp;, em cozinha.");
    expect(settledWords(question, { ...records, ledger: { ...records.ledger, obligations: [] } })).toBe(
      "R$\u00a0350,00 de 15/01/2026, num combinado que não está mais registrado.",
    );
  });

  it("says once its agreement is undone too that the question is of an agreement no longer recorded", async () => {
    const once = settle(owing(), "combinado-1").after;
    const undone = decide(once, "settled:ligar-1", 2, "desfazer").after;
    const gone = decide(undone, "agreed:combinado-1", 2, "desfazer", "desfazer-2").after;

    expect(await mainAt(`/conferir/${codeOf("settled:ligar-1")}`, gone)).toContain(
      '<h2 class="question" id="pergunta">Este pagamento é deste combinado? R$\u00a0480,00 de 15/01/2026, num ' +
        "combinado que não está mais registrado.</h2>",
    );
  });

  it("says only that another record depends on it of a payment a refund or a bank evidence rests on, and of an allocation changed", () => {
    for (const refusal of [
      { reason: "payment-rested-on", payment: pix, record: "refund", id: "r" },
      { reason: "payment-rested-on", payment: pix, record: "bank-evidence", id: "e" },
      { reason: "allocation-changed", allocation: "a" },
      { reason: "job-changed", payment: pix, job: "banheiro" },
    ] as const) {
      expect(undoRefusalWords({ reason: "reverse-refused", index: 0, refusal })).toBe(
        "Não dá para desfazer: outro registro já depende deste.",
      );
    }
  });

  it("is refused for the same request for another agreement, though the payment may not be of it", () => {
    const two = agreedIn(owing(), "combinado-2", owes);
    const once = settle(two, "combinado-1").after;
    const again = settle(once, "combinado-2");

    expect(again.outcome).toMatchObject({ ok: false, refusal: { refusal: { reason: "may-not-settle" } } });
    expect(again.answer.status).toBe(409);
  });
});

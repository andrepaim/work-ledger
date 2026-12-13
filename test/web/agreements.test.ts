import { describe, expect, it } from "vitest";
import { allocate, ownSide, recordPayment, withdraw } from "../../src/core/ledger.ts";
import type { Records } from "../../src/store/rows.ts";
import { agreed, agreementAnswer } from "../../src/web/agreeing.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { registered, registeringOf, registrationAnswer } from "../../src/web/registration.ts";
import { renamed } from "../../src/web/renaming.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { accepted, owed, paid as payment, reais } from "../core/support.ts";
import { entryAt, personIdOf, street, streetKeys, twoDepots } from "./registration-support.ts";
import { codeOf, holding, keys, mainOf, walkTimeout, withoutIcons } from "./support.ts";

// Saying what was agreed with a person from their page of Pessoas, worked out without a socket, on the invented street:
// the petrol station registered by hand as Casa do Cimento, and Fulana, recorded, with whom nothing was agreed. Every
// name, number, id, amount and request is invented.

const at = "2026-12-10T17:05:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-10", keys });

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

/** The key of the petrol station's entry once registered by hand, as Casa do Cimento. */
const cimento = `p:${personIdOf(streetKeys.post)}`;

/** The street with the petrol station registered by hand as `Casa do Cimento`, under `registro-1`. */
function withCimento(records: Records = street()): Records {
  const body = new URLSearchParams({ pedido: "registro-1", chave: keys.secret, nome: "Casa do Cimento" });
  const asked = registeringOf(
    { code: codeOf(streetKeys.post), body: new TextEncoder().encode(String(body)) },
    keys.secret,
    at,
  );
  if (!asked.ok || asked.value.action !== "register") {
    throw new Error("the registration's form is refused");
  }
  const outcome = registered(records, asked.value);
  expect(registrationAnswer(outcome, asked.value, view(), "").status).toBe(303);
  return outcome.ok ? outcome.value : records;
}

/** What the form under `Novo combinado` of the entry whose key is `key` sends, with `fields`, as the server reads it. */
function formOf(key: string, fields: Readonly<Record<string, string>>) {
  const body = new URLSearchParams({ pedido: "pedido-1", chave: keys.secret, acao: "combinar" });
  for (const [name, value] of Object.entries(fields)) {
    body.set(name, value);
  }
  return registeringOf({ code: codeOf(key), body: new TextEncoder().encode(String(body)) }, keys.secret, at);
}

/** The records after the agreement the form of the entry whose key is `key` sends with `fields`, and the answer. */
function agree(key: string, records: Records, fields: Readonly<Record<string, string>>, query = "") {
  const asked = formOf(key, fields);
  if (!asked.ok || asked.value.action !== "agree") {
    throw new Error("the form is refused");
  }
  const outcome = agreed(records, asked.value);
  return {
    outcome,
    after: outcome.ok ? outcome.value : records,
    answer: agreementAnswer(outcome, asked.value, view(), query),
  };
}

/** What the person pays: R$ 5.000,00 for the kitchen. */
const owing = { quem: "pessoa", valor: "5.000,00", obra: "cozinha" } as const;

/** What the business pays: R$ 1.200,00 for the bathroom, a job nothing else names. */
const owes = { quem: "voce", valor: "1.200,00", obra: "banheiro" } as const;

/** The records after each agreement of `asked` with the entry whose key is `key`, under `pedido-1`, `pedido-2`, … */
function agreedIn(key: string, records: Records, ...asked: readonly Readonly<Record<string, string>>[]): Records {
  return asked.reduce((current, fields, index) => {
    const { outcome, after } = agree(key, current, { ...fields, pedido: `pedido-${index + 1}` });
    expect(outcome.ok).toBe(true);
    return after;
  }, records);
}

/** A decision of A conferir on the proposal `id` at `version` by the button `acao`, as the server reads it. */
function asking(id: string, version: number, acao: string, request = `${acao}-1`) {
  const body = new URLSearchParams({ acao, versao: String(version), pedido: request, chave: keys.secret });
  const asked = askedOf({ code: codeOf(id), query: "", body: new TextEncoder().encode(String(body)) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the decision's form is refused");
  }
  return asked.value;
}

/** The records after the decision `acao` on the proposal `id` at `version`, and the answer. */
function decide(records: Records, id: string, version: number, acao: string, request = `${acao}-1`) {
  const asked = asking(id, version, acao, request);
  const outcome = decided(records, asked);
  return { outcome, after: outcome.ok ? outcome.value : records, answer: decisionAnswer(outcome, asked, view()) };
}

/** The hidden fields of every form of the pages in these tests. */
const hidden =
  '<input type="hidden" name="pedido" value="invented-decision-1">' +
  '<input type="hidden" name="chave" value="invented-secret-of-this-run">';

/**
 * The disclosure `Novo combinado` of the entry whose key is `key`, closed, as a person's page draws it, offering
 * `known` as the jobs.
 */
const disclosure = (key: string, known: readonly string[]) =>
  '<details class="disclosure agree"><summary>Novo combinado</summary>' +
  `<form class="disclosed agree-form" method="post" action="${entryAt(key)}">${hidden}` +
  '<fieldset class="choices" role="radiogroup"><legend>Quem paga</legend>' +
  '<label class="choice"><input type="radio" name="quem" value="pessoa" required>Esta pessoa paga a você</label>' +
  '<label class="choice"><input type="radio" name="quem" value="voce" required>Você paga a esta pessoa</label>' +
  '</fieldset><div class="pair"><div class="field"><label for="valor">Valor (R$)</label><input class="input" ' +
  'type="text" inputmode="decimal" required id="valor" name="valor" value=""></div><div class="field"><label ' +
  'for="obra">Obra</label><input class="input text" type="text" list="obras" required id="obra" name="obra" value="">' +
  `<datalist id="obras">${known.map((job) => `<option value="${job}">`).join("")}</datalist></div></div>` +
  '<button class="btn primary" name="acao" value="combinar">Registrar o combinado</button></form></details>';

/** The section of a person's page that says what was agreed, from its heading to the disclosure. */
const sectionOf = (page: string) =>
  /<section class="person-part"><h2 class="section-title">Combinados<\/h2>.*?<\/details><\/section>/.exec(page)?.[0];

describe("accept-agreements-shown: a recorded person's page says what was agreed with them, between where they appear and their money", () => {
  it("draws Combinados after Como aparece and before Dinheiro, saying there is none, then the closed disclosure", async () => {
    const records = withCimento();
    const page = await mainAt(entryAt(cimento), records);

    expect(page).toMatch(
      new RegExp(
        '<h2 class="section-title">Como aparece</h2>.*?</section><section class="person-part"><h2 ' +
          'class="section-title">Combinados</h2><p class="sheet empty">Nenhum combinado com esta pessoa\\.</p>' +
          `${disclosure(cimento, []).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</section>` +
          '<section class="person-part"><h2 class="section-title">Em dinheiro</h2>.*?</section>' +
          '<div class="entry-period">.*?<section class="person-part"><h2 class="section-title">Dinheiro</h2>',
      ),
    );
  });

  it("draws none on the page of an entry nobody recorded, nor of an appearance of more than one person", async () => {
    for (const [key, records] of [
      [streetKeys.post, street()],
      [streetKeys.ambiguous, twoDepots()],
    ] as const) {
      expect(await mainAt(entryAt(key), records)).not.toMatch(/Combinados|combinar|Novo combinado/);
    }
  });

  it("lists each agreement, the newest first, its tag, its amount, its job linking to the job's page, and what was paid of it", async () => {
    const after = agreedIn(cimento, withCimento(), owing, owes);
    const section = sectionOf(await mainAt(entryAt(cimento), after));

    expect(section).toContain(
      '<ul class="sheet agreements"><li class="agreement"><span class="tag owe">A pagar</span><span ' +
        'class="agreed"><span class="amt"><span class="cur">R$ </span>1.200,00</span></span><a ' +
        `class="agreed-job" href="/obras/${codeOf("banheiro")}">banheiro</a><span class="progress">Pago R$\u00a00,00 · ` +
        'falta R$\u00a01.200,00</span></li><li class="agreement"><span class="tag due">A receber</span><span ' +
        'class="agreed"><span class="amt"><span class="cur">R$ </span>5.000,00</span></span><a ' +
        `class="agreed-job" href="/obras/${codeOf("cozinha")}">cozinha</a><span class="progress">Recebido ` +
        "R$\u00a00,00 · falta R$\u00a05.000,00</span></li></ul>",
    );
    expect(section).toContain('<datalist id="obras"><option value="banheiro"><option value="cozinha"></datalist>');
  });

  it("says what the ledger allocated to it in force, what is left, and Quitado once nothing is", async () => {
    const after = agreedIn(cimento, withCimento(), owing);
    const person = personIdOf(streetKeys.post);
    const pay = (id: string, amount: number) =>
      payment(id, amount, { payer: person, receiver: ownSide, job: "cozinha" });
    const ledger = [
      (current: Records["ledger"]) => recordPayment(current, pay("sinal", 2000)),
      (current: Records["ledger"]) => recordPayment(current, pay("resto", 3000)),
      (current: Records["ledger"]) =>
        allocate(current, { id: "a-1", payment: "sinal", obligation: "agreement:pedido-1", amount: reais(2000) }),
    ].reduce((current, step) => accepted(step(current)), after.ledger);
    const partly = { ...after, ledger };
    const settled = {
      ...after,
      ledger: accepted(
        allocate(ledger, { id: "a-2", payment: "resto", obligation: "agreement:pedido-1", amount: reais(3000) }),
      ),
    };
    const withdrawn = { ...after, ledger: accepted(withdraw(settled.ledger, "a-2")) };
    const progress = async (records: Records) =>
      /<span class="progress">([^<]*)<\/span>/.exec(String(sectionOf(await mainAt(entryAt(cimento), records))))?.[1];

    expect(await progress(partly)).toBe("Recebido R$\u00a02.000,00 · falta R$\u00a03.000,00");
    expect(await progress(settled)).toBe("Recebido R$\u00a05.000,00 · Quitado");
    expect(await progress(withdrawn)).toBe("Recebido R$\u00a02.000,00 · falta R$\u00a03.000,00");
  });

  it("lists only what is agreed between the person and the business, never an obligation of theirs with someone else", async () => {
    const records = withCimento();
    const person = personIdOf(streetKeys.post);
    const others = [
      owed("x", 10, { debtor: person, creditor: "alguem" }),
      owed("y", 10, { debtor: "alguem", creditor: person }),
      owed("z", 10, { debtor: ownSide, creditor: "alguem" }),
      owed("w", 10, { debtor: "alguem", creditor: ownSide }),
    ];

    expect(
      await mainAt(entryAt(cimento), { ...records, ledger: { ...records.ledger, obligations: others } }),
    ).toContain('<p class="sheet empty">Nenhum combinado com esta pessoa.</p>');
  });

  it("writes a job and a name from the records as text, never as markup", async () => {
    const after = agreedIn(cimento, withCimento(), { ...owing, obra: 'Obra "<b>&' });
    const section = String(sectionOf(await mainAt(entryAt(cimento), after)));

    expect(section).toContain(">Obra &quot;&lt;b&gt;&amp;</a>");
    expect(section).toContain('<option value="Obra &quot;&lt;b&gt;&amp;">');
    expect(section).not.toContain("<b>");
  });
});

describe("accept-agree-from-screen: the post records what was agreed, under the request's id, as one decision", () => {
  it("records, when the person pays, the person owing the business for the contract, and answers 303 to their page saying so", () => {
    const records = withCimento();
    const { outcome, after, answer } = agree(cimento, records, owing);
    const obligation = {
      id: "agreement:pedido-1",
      debtor: personIdOf(streetKeys.post),
      creditor: ownSide,
      amount: 5000_00,
      job: "cozinha",
      purpose: { kind: "contract" },
    };

    expect(outcome.ok).toBe(true);
    expect(answer).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: `${entryAt(cimento)}?feito=combinado`,
    });
    expect(after.ledger.obligations).toEqual([obligation]);
    expect(after.proposals.at(-1)).toEqual({
      id: "agreed:pedido-1",
      state: "confirmed",
      version: 2,
      changes: [{ kind: "record-obligation", obligation }],
      decisions: [
        { id: "pedido-1", proposal: "agreed:pedido-1", expectedVersion: 1, author: "owner", at, action: "confirm" },
      ],
    });
    expect({ ...after, ledger: records.ledger, proposals: records.proposals }).toEqual(records);
  });

  it("records, when the business pays, its own side owing the person for a service", () => {
    const { after } = agree(cimento, withCimento(), owes);

    expect(after.ledger.obligations).toEqual([
      {
        id: "agreement:pedido-1",
        debtor: ownSide,
        creditor: personIdOf(streetKeys.post),
        amount: 1200_00,
        job: "banheiro",
        purpose: { kind: "service" },
      },
    ]);
  });

  it("reads the amount as the correction of an item reads it, and the job as it reads and spells one known", () => {
    const known = agreedIn(cimento, withCimento(), owing);
    for (const [valor, obra, amount, job] of [
      ["R$ 1.234,56", "  COZINHA ", 1234_56, "cozinha"],
      [" 1234 ", "Cozínha", 1234_00, "cozinha"],
      ["1.234", "  banheiro   de  cima ", 1234_00, "banheiro de cima"],
    ] as const) {
      const { after } = agree(cimento, known, { quem: "pessoa", valor, obra, pedido: "pedido-2" });

      expect(after.ledger.obligations.map((each) => [each.amount, each.job])).toEqual([
        [5000_00, "cozinha"],
        [amount, job],
      ]);
    }
  });

  it("answers the same form sent twice as done, writing once, and refuses the same request with other values with 409", () => {
    const { after: once, answer: first } = agree(cimento, withCimento(), owing);
    const again = agree(cimento, once, owing);
    const other = agree(cimento, once, { ...owing, valor: "5.000,01" });

    expect(again.outcome).toEqual({ ok: true, value: once });
    expect(again.answer).toEqual(first);
    expect(other.outcome).toMatchObject({
      ok: false,
      refusal: { reason: "refused", refusal: { reason: "duplicate-id" } },
    });
    expect(other.answer.status).toBe(409);
    expect(String(other.answer.body)).toContain(
      '<p class="alert person-alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
  });

  it("is undone from A conferir as one decision, giving back the ledger, and the same request is then refused with 409", () => {
    const records = withCimento();
    const once = agreedIn(cimento, records, owing);
    const { outcome, after } = decide(once, "agreed:pedido-1", 2, "desfazer");
    const again = agree(cimento, after, owing);

    expect(outcome.ok).toBe(true);
    expect(after.ledger).toEqual(records.ledger);
    expect(again.answer.status).toBe(409);
    expect(again.after).toBe(after);
  });
});

describe("accept-agree-refused: values that cannot be taken, an entry that is no person recorded, and forged forms", () => {
  it("answers no side chosen, an amount that does not read and a blank job with 422, the disclosure open, holding what was chosen and typed, a line under each field at fault", async () => {
    const records = withCimento();
    const { outcome, answer } = agree(cimento, records, { valor: "quatro", obra: "  " });
    const page = withoutIcons(mainOf(String(answer.body)));

    expect(outcome).toMatchObject({
      ok: false,
      refusal: { records, reason: "unreadable", agreeing: { faults: ["payer", "amount", "job"] } },
    });
    expect(answer.status).toBe(422);
    expect(page).toContain(
      '<details class="disclosure agree" open><summary>Novo combinado</summary>' +
        `<form class="disclosed agree-form" method="post" action="${entryAt(cimento)}">${hidden}` +
        '<fieldset class="choices" role="radiogroup" aria-invalid="true" aria-describedby="quem-erro"><legend>Quem ' +
        'paga</legend><label class="choice"><input type="radio" name="quem" value="pessoa" required>Esta pessoa paga ' +
        'a você</label><label class="choice"><input type="radio" name="quem" value="voce" required>Você paga a esta ' +
        'pessoa</label><p class="field-error" id="quem-erro">Escolha quem paga.</p></fieldset><div class="pair"><div ' +
        'class="field"><label for="valor">Valor (R$)</label><input class="input" type="text" inputmode="decimal" ' +
        'required id="valor" name="valor" value="quatro" aria-invalid="true" aria-describedby="valor-erro"><p ' +
        'class="field-error" id="valor-erro">Escreva o valor como 1.234,56.</p></div><div class="field"><label ' +
        'for="obra">Obra</label><input class="input text" type="text" list="obras" required id="obra" name="obra" ' +
        'value="  " aria-invalid="true" aria-describedby="obra-erro"><datalist id="obras"></datalist>' +
        '<p class="field-error" id="obra-erro">Diga a obra.</p></div></div>',
    );
    expect(page).not.toContain('role="alert"');
    expect(page).not.toContain("done-line");
  });

  it("keeps the side chosen and marks only the field at fault", async () => {
    for (const [fields, faults] of [
      [{ quem: "voce", valor: "0", obra: "cozinha" }, ["amount"]],
      [{ quem: "pessoa", valor: "1.000.000.000,01", obra: "cozinha" }, ["amount"]],
      [{ quem: "pessoa", valor: "10", obra: "" }, ["job"]],
      [{ valor: "10", obra: "cozinha" }, ["payer"]],
    ] as const) {
      const { outcome, answer } = agree(cimento, withCimento(), fields);
      const page = withoutIcons(mainOf(String(answer.body)));

      expect(outcome).toMatchObject({ ok: false, refusal: { reason: "unreadable", agreeing: { faults } } });
      expect(answer.status).toBe(422);
      expect(page.match(/class="field-error"/g)).toHaveLength(1);
      if ("quem" in fields) {
        expect(page).toContain(`value="${fields.quem}" required checked>`);
      }
    }
  });

  it("answers the post for a person no longer recorded, their registration undone meanwhile, with the page not found", () => {
    const records = withCimento();
    const { after } = decide(records, "registered:registro-1", 2, "desfazer");
    const asked = formOf(cimento, owing);
    if (!asked.ok || asked.value.action !== "agree") {
      throw new Error("the form is refused");
    }
    const outcome = agreed(after, asked.value);

    expect(outcome).toEqual({ ok: false, refusal: { records: after, reason: "unknown" } });
    expect(agreementAnswer(outcome, asked.value, view(), "").status).toBe(404);
  });

  it("answers the post to an entry that is no person recorded with 409, its page as kept and the alert, also when its fields cannot be taken", () => {
    for (const fields of [owing, { valor: "", obra: "" }]) {
      const { outcome, answer } = agree(streetKeys.post, street(), fields);

      expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused", refusal: { reason: "not-a-person" } } });
      expect(answer.status).toBe(409);
      expect(String(answer.body)).toContain("Isto mudou enquanto você olhava. Confira de novo.");
      expect(String(answer.body)).toContain("Registrar como pessoa");
    }
  });

  it("refuses with 400 a form whose quem is none of the two choices, or without valor or obra, and reads one with no quem", () => {
    const malformed = {
      ok: false,
      refusal: { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." },
    };
    const without = (name: string) => {
      const body = new URLSearchParams({ pedido: "p", chave: keys.secret, acao: "combinar", ...owing });
      body.delete(name);
      return registeringOf({ code: "c", body: new TextEncoder().encode(String(body)) }, keys.secret, at);
    };

    for (const quem of ["", "Pessoa", "você", "ambos"]) {
      expect(formOf(cimento, { ...owing, quem })).toEqual(malformed);
    }
    expect(without("valor")).toEqual(malformed);
    expect(without("obra")).toEqual(malformed);
    expect(without("quem")).toEqual({
      ok: true,
      value: {
        action: "agree",
        code: "c",
        id: "p",
        at,
        typed: { payer: undefined, amount: "5.000,00", job: "cozinha" },
      },
    });
    expect(formOf(cimento, owes)).toMatchObject({
      ok: true,
      value: { action: "agree", typed: { payer: "own-side", amount: "1.200,00", job: "banheiro" } },
    });
  });

  it("refuses with 403 a form whose chave is not this run's, before reading anything else", () => {
    const body = new URLSearchParams({ pedido: "p", chave: "outra", acao: "combinar", ...owing });

    expect(registeringOf({ code: "c", body: new TextEncoder().encode(String(body)) }, keys.secret, at)).toMatchObject({
      ok: false,
      refusal: { status: 403 },
    });
  });
});

describe("accept-agreements-shown: what was done, under Decididas, once undone, and on the job's page", () => {
  it("says on the person's page Combinado registrado. with a link to the decision and the form that undoes it", async () => {
    const after = agreedIn(cimento, withCimento(), owing);
    const page = await mainAt(`${entryAt(cimento)}?feito=combinado`, after);
    const decision = `/conferir/${codeOf("agreed:pedido-1")}`;

    expect(page).toContain(
      '<a class="back" href="/pessoas">Pessoas</a><div class="done-line" role="status"><span>Combinado registrado.' +
        `</span> <a href="${decision}">Ver a decisão</a><form class="undo" method="post" action="${decision}"><input ` +
        `type="hidden" name="versao" value="2">${hidden}<button class="btn" name="acao" value="desfazer">Desfazer` +
        '</button></form></div><div class="person-head">',
    );
  });

  it("says, of two agreements, the last; nothing without feito, for a person with no agreement by hand, or once undone; and no Desfazer once it cannot be undone", async () => {
    const twice = agreedIn(cimento, withCimento(), owing, owes);
    const { after: undone } = decide(agreedIn(cimento, withCimento(), owing), "agreed:pedido-1", 2, "desfazer");
    const allocated = {
      ...twice,
      ledger: accepted(
        allocate(
          accepted(
            recordPayment(
              twice.ledger,
              payment("sinal", 10, { payer: personIdOf(streetKeys.post), receiver: ownSide, job: "cozinha" }),
            ),
          ),
          { id: "a-1", payment: "sinal", obligation: "agreement:pedido-1", amount: reais(10) },
        ),
      ),
    };

    expect(await mainAt(`${entryAt(cimento)}?feito=combinado`, twice)).toContain(
      `<a href="/conferir/${codeOf("agreed:pedido-2")}">Ver a decisão</a>`,
    );
    for (const [address, records] of [
      [entryAt(cimento), twice],
      [`${entryAt(cimento)}?feito=combinado`, withCimento()],
      [`${entryAt(streetKeys.fulana)}?feito=combinado`, twice],
      [`${entryAt(cimento)}?feito=combinado`, undone],
    ] as const) {
      expect(await mainAt(address, records)).toContain(
        '<a class="back" href="/pessoas">Pessoas</a><div class="person-head">',
      );
    }
    const once = agreedIn(cimento, withCimento(), owing);
    const restedOn = { ...once, ledger: allocated.ledger };
    expect(await mainAt(`${entryAt(cimento)}?feito=combinado`, restedOn)).toContain(
      `<span>Combinado registrado.</span> <a href="/conferir/${codeOf("agreed:pedido-1")}">Ver a decisão</a></div>`,
    );
  });

  it("lists it under Decididas saying what it did, of either side, with Desfazer on its page", async () => {
    const after = agreedIn(cimento, withCimento(), owing, owes);
    const decided = await mainAt("/conferir?tipo=decididas", after);
    const page = await mainAt(`/conferir/${codeOf("agreed:pedido-1")}`, after);

    expect(decided).toContain(
      '<span class="qq">Combinado registrado: Casa do Cimento paga a você R$\u00a05.000,00, em cozinha.</span><span ' +
        'class="qm">confirmada em 10/12/2026 às 14:05</span>',
    );
    expect(decided).toContain(
      '<span class="qq">Combinado registrado: você paga a Casa do Cimento R$\u00a01.200,00, em banheiro.</span>',
    );
    expect(page).toContain(
      '<h2 class="question" id="pergunta">Combinado registrado: Casa do Cimento paga a você R$\u00a05.000,00, em ' +
        'cozinha.</h2><p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p><form class="undo"',
    );
  });

  it("waits under Outras once undone, as Registrar este combinado?, to be confirmed or refused there", async () => {
    const once = agreedIn(cimento, withCimento(), owes);
    const { outcome, after: undone, answer } = decide(once, "agreed:pedido-1", 2, "desfazer");
    const question = `/conferir/${codeOf("agreed:pedido-1")}`;

    expect(outcome.ok).toBe(true);
    expect(answer.location).toBe(`${question}?feito=${codeOf("agreed:pedido-1")}`);
    expect(await mainAt("/conferir?tipo=outras", undone)).toContain(
      '<span class="qq">Registrar este combinado? Você paga a Casa do Cimento R$\u00a01.200,00, em banheiro.</span>' +
        '<span class="qm">combinado</span>',
    );
    const page = await mainAt(question, undone);
    expect(page).toContain(
      '<h2 class="question" id="pergunta">Registrar este combinado? Você paga a Casa do Cimento R$\u00a01.200,00, em ' +
        'banheiro.</h2><section class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Você registrou ' +
        "este combinado e depois desfez. Confirme para registrar de novo, ou recuse.</p></section><section " +
        'class="q-section"><h3 class="label">A proposta</h3><div class="to-line"><span>Você paga a Casa do Cimento ' +
        'R$\u00a01.200,00, em banheiro.</span><span class="m">A pagar na obra banheiro</span></div></section>',
    );
    expect(page).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, registrar</button>' +
        '<button class="btn" name="acao" value="recusar">Não registrar</button>' +
        '<button class="btn quiet" name="acao" value="depois">Decidir depois</button>',
    );

    const confirmed = decide(undone, "agreed:pedido-1", 3, "confirmar");
    expect(confirmed.after.ledger).toEqual(once.ledger);
    expect(await mainAt(`/conferir?feito=${codeOf("agreed:pedido-1")}`, confirmed.after)).toContain(
      `<span>Decidido: Sim, registrar.</span> <a href="${question}">Combinado registrado: você paga a Casa do ` +
        'Cimento R$\u00a01.200,00, em banheiro.</a><form class="undo"',
    );
    const rejected = decide(undone, "agreed:pedido-1", 3, "recusar");
    expect(rejected.after.ledger).toEqual(undone.ledger);
    expect(await mainAt("/conferir?tipo=decididas", rejected.after)).toContain(
      '<span class="qq">Registrar este combinado? Você paga a Casa do Cimento R$\u00a01.200,00, em banheiro.</span>' +
        '<span class="qm">recusada em 10/12/2026 às 14:05</span>',
    );
  });

  it("asks only to dismiss it once the person is no longer recorded, refusing a forged confirmation, writing nothing", async () => {
    const once = agreedIn(cimento, withCimento(), owing);
    const undone = decide(once, "agreed:pedido-1", 2, "desfazer").after;
    const gone = decide(undone, "registered:registro-1", 2, "desfazer", "desfazer-2").after;
    const page = await mainAt(`/conferir/${codeOf("agreed:pedido-1")}`, gone);
    const forged = decide(gone, "agreed:pedido-1", 3, "confirmar");

    expect(gone.people.map(({ id }) => id)).not.toContain(personIdOf(streetKeys.post));
    expect(page).toContain(
      '<h2 class="question" id="pergunta">Registrar este combinado? Uma pessoa que não está mais registrada paga a ' +
        'você R$\u00a05.000,00, em cozinha.</h2><section class="q-section"><h3 class="label">Por que estou ' +
        "perguntando</h3><p>Este combinado era com uma pessoa que foi retirada. Dispense a pergunta; se a pessoa " +
        "voltar a ser registrada, ela pode ser respondida.</p></section>",
    );
    expect(page).toContain('<button class="btn" name="acao" value="recusar">Dispensar</button>');
    expect(page).not.toContain('value="confirmar"');
    expect(forged.outcome).toMatchObject({
      ok: false,
      refusal: { records: gone, reason: "agreed-again", refusal: { reason: "party-not-recorded" } },
    });
    expect(forged.answer.status).toBe(409);
    expect(String(forged.answer.body)).toContain(
      "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.",
    );
    expect(decide(gone, "agreed:pedido-1", 3, "recusar").outcome.ok).toBe(true);
  });

  it("names a person no longer recorded within the sentence when the business pays", async () => {
    const once = agreedIn(cimento, withCimento(), owes);
    const undone = decide(once, "agreed:pedido-1", 2, "desfazer").after;
    const gone = decide(undone, "registered:registro-1", 2, "desfazer", "desfazer-2").after;

    expect(await mainAt(`/conferir/${codeOf("agreed:pedido-1")}`, gone)).toContain(
      '<h2 class="question" id="pergunta">Registrar este combinado? Você paga a uma pessoa que não está mais ' +
        "registrada R$\u00a01.200,00, em banheiro.</h2>",
    );
  });

  it("refuses to undo the person's registration while an agreement is with them, saying to undo it first, and undoes both in the other order", async () => {
    const after = agreedIn(cimento, withCimento(), owing);
    const registration = decide(after, "registered:registro-1", 2, "desfazer");
    const words = "Não dá para desfazer: há um combinado com esta pessoa. Desfaça primeiro o combinado.";

    expect(registration.outcome).toMatchObject({
      ok: false,
      refusal: {
        refusal: {
          reason: "reverse-refused",
          refusal: { reason: "person-rested-on", record: "obligation", id: "agreement:pedido-1" },
        },
      },
    });
    expect(registration.answer.status).toBe(409);
    expect(String(registration.answer.body)).toContain(`<p class="alert" role="alert">${words}</p>`);
    expect(await mainAt(`/conferir/${codeOf("registered:registro-1")}`, after)).toContain(
      `<p class="undo-none">${words}</p>`,
    );

    const agreementUndone = decide(after, "agreed:pedido-1", 2, "desfazer");
    const both = decide(agreementUndone.after, "registered:registro-1", 2, "desfazer", "desfazer-2");
    expect(both.outcome.ok).toBe(true);
    expect(both.after.people.map(({ id }) => id)).not.toContain(personIdOf(streetKeys.post));
  });

  it("says of a registration a payment rests on, and no agreement, only that another record depends on it", () => {
    const records = withCimento();
    const person = personIdOf(streetKeys.post);
    const ledger = accepted(recordPayment(records.ledger, payment("sinal", 10, { payer: person, receiver: ownSide })));
    const registration = decide({ ...records, ledger }, "registered:registro-1", 2, "desfazer");

    expect(registration.outcome).toMatchObject({
      ok: false,
      refusal: { refusal: { refusal: { reason: "person-rested-on", record: "payment" } } },
    });
    expect(String(registration.answer.body)).toContain(
      '<p class="alert" role="alert">Não dá para desfazer: outro registro já depende deste.</p>',
    );
  });

  it("makes a job known only by an agreement, its page showing zeros for what was received and paid, what was agreed, and no receipt", async () => {
    const after = agreedIn(cimento, withCimento(), owes);
    const job = await mainAt(`/obras/${codeOf("banheiro")}`, after);

    expect(await mainAt("/obras", after)).toContain(
      `<a href="/obras/${codeOf("banheiro")}"><span class="job">banheiro`,
    );
    expect(job).toBe(
      '<main id="conteudo"><a class="back" href="/obras">Obras</a><h1>banheiro</h1><div class="figures"><section ' +
        'class="sheet"><h2>Recebido</h2><p class="figure"><span class="amt"><span class="cur">R$ </span>0,00' +
        '</span></p><dl class="parts"></dl></section><section class="sheet"><h2>Pago a fornecedores e equipe</h2><p ' +
        'class="figure"><span class="amt"><span class="cur">R$ </span>0,00</span></p><dl class="parts"></dl><p ' +
        'class="note">Cobertura dos custos ainda não informada.</p></section><section class="sheet"><h2>Adiantamentos ' +
        'a recuperar</h2><p class="figure"><span class="amt"><span class="cur">R$ </span>0,00</span></p><p ' +
        'class="note">Material que você pagou e ainda não foi reembolsado.</p></section></div><p class="after">' +
        "Recebido e pago aparecem lado a lado e não são somados em um resultado.</p><section " +
        'class="job-agreements"><h2 class="section-title">Combinados</h2><ul class="sheet agreements"><li ' +
        'class="agreement"><span class="tag owe">A pagar</span><span class="agreed"><span class="amt"><span ' +
        `class="cur">R$ </span>1.200,00</span></span><span class="agreed-with">com <a href="${entryAt(cimento)}">` +
        'Casa do Cimento</a></span><span class="progress">Pago R$\u00a00,00 · falta R$\u00a01.200,00</span></li></ul>' +
        '</section><section class="job-items"><h2 class="section-title">Recibos registrados</h2><p class="sheet ' +
        'empty">Nenhum recibo registrado nesta obra ainda.</p></section></main>',
    );
  });

  it("lists on a job's page what was agreed for it, the newest first, each with whom, and nothing of another job", async () => {
    const once = agreedIn(cimento, withCimento(), owing, owes);
    const { after } = agree(streetKeys.fulana, once, {
      quem: "voce",
      valor: "300,00",
      obra: "cozinha",
      pedido: "outro",
    });
    const rows = [...(await mainAt(`/obras/${codeOf("cozinha")}`, after)).matchAll(/<li class="agreement">.*?<\/li>/g)];

    expect(
      rows.map(([each]) =>
        /<span class="tag (\w+)">.*?<span class="agreed-with">(.*?)<\/span><span/.exec(each)?.slice(1),
      ),
    ).toEqual([
      ["owe", `com <a href="${entryAt(streetKeys.fulana)}">Fulana Exemplo</a>`],
      ["due", `com <a href="${entryAt(cimento)}">Casa do Cimento</a>`],
    ]);
    expect(rows.map(([each]) => each)).not.toContainEqual(expect.stringContaining("agreed-job"));
    expect(await mainAt(`/obras/${codeOf("cozinha")}`, after)).toMatch(
      /<ul class="sheet agreements"><li class="agreement">.*?<\/li><li class="agreement">.*?<\/li><\/ul><\/section>/,
    );
  });

  it("draws no Combinados on a job's page with nothing agreed between the business and someone, and says with whom in words when nobody recorded is that side", async () => {
    const records = withCimento();
    const others = [owed("x", 10, { debtor: "alguem", creditor: "outro", job: "cozinha" })];
    const stranger = [owed("y", 10, { debtor: "alguem", creditor: ownSide, job: "cozinha" })];
    const strangerTo = [owed("z", 10, { debtor: ownSide, creditor: "alguem", job: "cozinha" })];
    const jobWith = (obligations: Records["ledger"]["obligations"]) =>
      mainAt(`/obras/${codeOf("cozinha")}`, { ...records, ledger: { ...records.ledger, obligations } });

    expect(await jobWith(others)).not.toContain("Combinados");
    expect(await jobWith(stranger)).toContain(
      '<span class="tag due">A receber</span><span class="agreed"><span class="amt"><span class="cur">R$ </span>10,00' +
        '</span></span><span class="agreed-with">com alguém que não está registrado</span>',
    );
    expect(await jobWith(strangerTo)).toContain('<span class="agreed-with">com alguém que não está registrado</span>');
    expect(await jobWith(strangerTo)).not.toContain("alguem");
  });

  it(
    "says the person's new name in the lines of their agreements once renamed",
    async () => {
      const after = agreedIn(cimento, withCimento(), owing);
      const body = new URLSearchParams({
        pedido: "nome-1",
        chave: keys.secret,
        acao: "renomear",
        nome: "Cimento & Cia",
      });
      const asked = registeringOf(
        { code: codeOf(cimento), body: new TextEncoder().encode(String(body)) },
        keys.secret,
        at,
      );
      if (!asked.ok || asked.value.action !== "rename") {
        throw new Error("the rename's form is refused");
      }
      const outcome = renamed(after, asked.value);
      const renamedRecords = outcome.ok ? outcome.value : after;

      expect(await mainAt("/conferir?tipo=decididas", renamedRecords)).toContain(
        '<span class="qq">Combinado registrado: Cimento &amp; Cia paga a você R$\u00a05.000,00, em cozinha.</span>',
      );
      const undone = decide(renamedRecords, "agreed:pedido-1", 2, "desfazer").after;
      expect(await mainAt("/conferir?tipo=outras", undone)).toContain(
        "Registrar este combinado? Cimento &amp; Cia paga a você R$\u00a05.000,00, em cozinha.",
      );
    },
    walkTimeout,
  );
});

describe("accept-no-raw-ids-on-screen: no page of an agreement shows its proposal's id, its obligation's or the person's", () => {
  it(
    "shows none on the person's page, the decision's, the list of what was decided, the job's, and once undone the question",
    async () => {
      const after = agreedIn(cimento, withCimento(), owing, owes);
      const { after: undone } = decide(after, "agreed:pedido-1", 2, "desfazer");
      const decision = `/conferir/${codeOf("agreed:pedido-1")}`;
      const pages = [
        await get(`${entryAt(cimento)}?feito=combinado`, after),
        await get(decision, after),
        await get("/conferir?tipo=decididas", after),
        await get(`/obras/${codeOf("banheiro")}`, after),
        await get(decision, undone),
      ];

      expect(pages.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
      for (const { body } of pages) {
        expect(String(body).replace(/<[^>]*>/g, " ")).not.toMatch(
          /person:|agreed:|agreement:|pedido-|own-side|[pna]:\{/,
        );
      }
    },
    walkTimeout,
  );
});

describe("accept-cash-shown: declared cash on the page of a recorded person", () => {
  const fields = { acao: "dinheiro", pedido: "cash-1", ...owing, data: "09/01/2026", combinado: "" };
  function cash(records: Records, changes: Record<string, string> = {}, key: string = cimento) {
    const form = formOf(key, { ...fields, ...changes });
    if (!form.ok || form.value.action !== "cash") {
      throw new Error("cash fields refused");
    }
    const outcome = agreed(records, form.value);
    return { after: outcome.ok ? outcome.value : records, answer: agreementAnswer(outcome, form.value, view(), "") };
  }
  it("records cash without bank evidence, exposes decision and undo, then allows confirmation again", async () => {
    const records = withCimento();
    const html = await mainAt(entryAt(cimento), records);
    expect(html).toContain("Registrar em dinheiro");
    expect(html).toContain(
      '<section class="person-part"><h2 class="section-title">Em dinheiro</h2><details class="disclosure agree"><summary>Registrar em dinheiro</summary>' +
        `<form class="disclosed agree-form" method="post" action="${entryAt(cimento)}">${hidden}` +
        '<p class="note">Use para dinheiro em espécie. O valor entra na conta do trabalho sem confirmação do banco.</p>' +
        '<fieldset class="choices" role="radiogroup"><legend>Quem pagou</legend>',
    );
    expect(html).toContain("required>Recebi desta pessoa</label>");
    expect(html).toContain("required>Paguei a esta pessoa</label>");
    expect(html).toContain('id="dinheiro-valor" name="valor" value=""');
    expect(html).toContain(
      'id="dinheiro-obra" name="obra" value=""></div></div>' +
        '<div class="pair"><div class="field"><label for="data">Data</label>' +
        '<input class="input" type="date" id="data" name="data" required value=""></div>' +
        '<input type="hidden" name="combinado" value=""></div>' +
        '<button class="btn primary" name="acao" value="dinheiro">Registrar pagamento em dinheiro</button></form></details></section>',
    );
    expect(html).toContain('name="data"');
    expect(html).toContain('name="acao" value="dinheiro"');
    expect(await mainAt(entryAt(streetKeys.market), records)).not.toContain("Registrar em dinheiro");
    const { answer, after } = cash(records);
    expect(answer).toMatchObject({ status: 303, location: entryAt(cimento, "?feito=dinheiro") });
    expect(after.ledger.payments).toEqual([
      {
        id: "cash-payment:cash-1",
        payer: personIdOf(streetKeys.post),
        receiver: ownSide,
        statedDay: "2026-01-09",
        origin: "statement",
        documents: [],
        job: "cozinha",
        amount: 5000_00,
      },
    ]);
    expect(after.bank).toEqual(records.bank);
    expect(cash(after).after).toEqual(after);
    expect(cash(after, { valor: "25,00" }).answer.status).toBe(409);
    const page = await mainAt(entryAt(cimento, "?feito=dinheiro"), after);
    expect(page).toContain("Pagamento em dinheiro registrado.");
    expect(page).toContain('value="desfazer"');
    expect(page).toContain("09/01/2026");
    expect(page).toContain("Recebi");
    expect(page).toContain("Informado por você");
    expect(await mainAt("/conferir?tipo=decididas", after)).toContain("Recebi em dinheiro");
    const undone = decide(after, "cash:cash-1", 2, "desfazer").after;
    expect(undone.ledger).toEqual(records.ledger);
    const waiting = await mainAt("/conferir", undone);
    expect(waiting).toContain("Registrar o pagamento em dinheiro?");
    expect(waiting).toContain("09/01/2026");
    expect(waiting).toContain("Casa do Cimento");
    const detail = await mainAt("/conferir/" + codeOf("cash:cash-1"), undone);
    expect(detail).toContain("Informado por você, sem confirmação do banco.");
    expect(detail).toContain(
      '<h3 class="label">A proposta</h3><p>Recebi em dinheiro · Casa do Cimento · R$ 5.000,00 · 09/01/2026 · cozinha</p>',
    );
    expect(detail).toContain('value="confirmar"');
    expect(decide(undone, "cash:cash-1", 3, "confirmar").after.ledger).toEqual(after.ledger);
    const gone = decide(undone, "registered:registro-1", 2, "desfazer", "gone").after;
    expect(decide(gone, "cash:cash-1", 3, "confirmar").answer.status).toBe(409);
  });
  it("can pay against an open agreement, applying just its balance", async () => {
    const records = agreedIn(cimento, withCimento(), owes);
    const combinado = codeOf("agreement:pedido-1");
    const before = await mainAt(entryAt(cimento), records);
    expect(before).toContain(`<option value="${combinado}">`);
    expect(before).toContain(
      '<div class="field"><label for="combinado">Combinado (opcional)</label>' +
        '<select class="input" id="combinado" name="combinado"><option value="">Sem vínculo</option>' +
        `<option value="${combinado}">Pagar · banheiro · R$ 1.200,00</option></select><p class="note">Só o saldo em aberto será abatido.</p></div>`,
    );

    const invalid = cash(records, { ...owes, data: "", combinado }).answer;
    expect(invalid.status).toBe(422);
    expect(invalid.body).toContain(`<option value="${combinado}" selected>`);
    expect(invalid.body).toContain('aria-describedby="data-erro"');
    const changes = { ...owes, valor: "1.500,00", combinado };
    const { after, answer } = cash(records, changes);
    expect(answer.status).toBe(303);
    expect(cash(after, changes).after).toEqual(after);
    expect(after.ledger.allocations).toMatchObject([{ amount: 1200_00, obligation: "agreement:pedido-1" }]);
    expect(after.ledger.payments).toMatchObject([
      { amount: 1500_00, receiver: personIdOf(streetKeys.post), payer: ownSide },
    ]);
    const page = await mainAt(entryAt(cimento), after);
    expect(page).toContain("Paguei");
    expect(page).toContain("09/01/2026 · R$ 1.200,00 de um pagamento de R$ 1.500,00 · em dinheiro");
    expect(await mainAt("/conferir?tipo=decididas", after)).toContain("R$ 1.200,00 no combinado");
    expect(page).not.toContain(`<option value="${combinado}">`);
    expect(await mainAt("/conferir?tipo=decididas", after)).toContain("Paguei em dinheiro");
    expect(decide(after, "cash:cash-1", 2, "desfazer").after.ledger).toEqual(records.ledger);
    for (const change of [{ combinado: "unknown" }, { quem: "pessoa" }, { obra: "other" }]) {
      expect(cash(records, { ...changes, ...change }).answer.status).toBe(409);
    }
  });
  it("shows only this person's cash, newest entry first, while the agreement options use open balances", async () => {
    const records = agreedIn(cimento, withCimento(), owing, owes);
    const first = cash(records).after;
    const second = cash(first, { ...owes, pedido: "out" }).after;
    const last = cash(second, { pedido: "another", valor: "5,00", obra: "outra" }, streetKeys.fulana).after;
    const page = await mainAt(entryAt(cimento), last);
    expect(page).toContain("Receber · cozinha · R$ 5.000,00</option></select>");
    expect(page).toContain("Pagar · banheiro · R$ 1.200,00</option><option");
    expect(page).toContain('<ul class="sheet latest"><li><span class="who">Paguei · banheiro</span>');
    expect(page).toContain('Informado por você</span></li><li><span class="who">Recebi · cozinha</span>');
    expect(page).not.toContain("· outra</span>");
    expect(await mainAt(entryAt(streetKeys.fulana), last)).not.toContain("Recebi · cozinha");
  });
  it("can display an existing statement with no job yet on the person and in its decision", async () => {
    const records = withCimento();
    const statement = payment("cash-payment:manual", 125, {
      origin: "statement",
      payer: ownSide,
      receiver: personIdOf(streetKeys.post),
      job: undefined,
      statedDay: "2026-01-09",
    });
    const kept: Records = {
      ...records,
      ledger: accepted(recordPayment(records.ledger, statement)),
      proposals: [
        ...records.proposals,
        {
          id: "cash:manual",
          version: 1,
          state: "suggested",
          decisions: [],
          changes: [{ kind: "record-payment", payment: statement }],
        },
      ],
    };
    expect(await mainAt(entryAt(cimento), kept)).toContain("Paguei · sem trabalho definido");
    expect(await mainAt("/conferir/" + codeOf("cash:manual"), kept)).toContain("09/01/2026 · sem trabalho definido");
  });
  it("rejects stale entries, missing fields, invalid dates and amounts without storing anything", async () => {
    const records = withCimento();
    expect(cash(records, {}, "unknown").answer.status).toBe(404);
    expect(cash(records, {}, streetKeys.market).answer.status).toBe(409);
    for (const missing of ["data", "combinado", "obra", "valor"]) {
      expect(formOf(cimento, Object.fromEntries(Object.entries(fields).filter(([key]) => key !== missing))).ok).toBe(
        false,
      );
    }
    const invalid = cash(records, { valor: "0", data: "2026-01-09" }).answer;
    expect(invalid.status).toBe(422);
    expect(String(invalid.body).match(/<details class="disclosure agree" open>/g)).toHaveLength(1);
    expect(invalid.body).toContain('<details class="disclosure agree"><summary>');
    expect(invalid.body).toContain('id="data" name="data" required value="2026-01-09">');
    expect(invalid.body).not.toContain("Informe uma data válida.");
    for (const data of ["", "2025-02-29"]) {
      const { answer, after } = cash(records, { data, valor: "0", obra: " " });
      expect(answer.status).toBe(422);
      expect(answer.body).toContain("Informe uma data válida.");
      expect(answer.body).toContain('aria-invalid="true"');
      expect(after).toBe(records);
    }
    const { after } = cash(records, { obra: "<b>casa</b>" });
    const page = await mainAt(entryAt(cimento), after);
    expect(page).toContain("&lt;b&gt;casa&lt;/b&gt;");
    expect(page).not.toContain("<b>");
  });
});

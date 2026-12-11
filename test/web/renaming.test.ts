import { describe, expect, it } from "vitest";
import { decide, suggest } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { registered, registeringOf, registrationAnswer } from "../../src/web/registration.ts";
import { renamed, renamingAnswer } from "../../src/web/renaming.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { paidStreet } from "./payment-support.ts";
import { entryAt, personIdOf, street, streetKeys } from "./registration-support.ts";
import { codeOf, holding, keys, mainOf, walkTimeout, withoutIcons } from "./support.ts";

// Renaming a person of Pessoas from their page, worked out without a socket, on the invented street: the depot the
// bank names DEPOSITO EXEMPLO, recorded by paying its receipt for the gravel, and the market recorded by the money that
// came in from it. Every name, number, id and request is invented.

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

/** The key of the depot's entry once it is a person, recorded by paying its receipt. */
const depot = `p:${personIdOf(streetKeys.depot)}`;

/** The key of the market's entry once it is a person, recorded by the money that came in from it. */
const market = `p:${personIdOf(streetKeys.market)}`;

/** The key of the petrol station's entry once it is registered by hand. */
const post = `p:${personIdOf(streetKeys.post)}`;

/** What the form posted to the entry whose key is `key` asks with `fields`, as the server reads it, checked to be read. */
function askedFor(key: string, fields: Readonly<Record<string, string>>) {
  const body = new URLSearchParams({ pedido: "pedido-1", chave: keys.secret, ...fields });
  const asked = registeringOf({ code: codeOf(key), body: new TextEncoder().encode(String(body)) }, keys.secret, at);
  if (!asked.ok || asked.value.action === "agree" || asked.value.action === "settle") {
    throw new Error("the form is refused");
  }
  return asked.value;
}

/**
 * The records after the rename the form under `Mudar o nome` of the entry whose key is `key` asks with `nome` and
 * `fields`, as the server takes it, and the answer.
 */
function rename(
  key: string,
  records: Records,
  nome: string,
  fields: Readonly<Record<string, string>> = {},
  query = "",
) {
  const asked = askedFor(key, { acao: "renomear", nome, ...fields });
  const outcome = renamed(records, asked);
  return {
    asked,
    outcome,
    after: outcome.ok ? outcome.value : records,
    answer: renamingAnswer(outcome, asked, view(), query),
  };
}

/** The records after `records` with each rename of `names` in turn, under `pedido-1`, `pedido-2` and so on. */
function renamedIn(key: string, records: Records, ...names: readonly string[]): Records {
  return names.reduce((current, nome, index) => {
    const { outcome, after } = rename(key, current, nome, { pedido: `pedido-${index + 1}` });
    expect(outcome.ok).toBe(true);
    return after;
  }, records);
}

/** The records after the undo of the proposal `id` at `version`, as A conferir sends it, and the answer. */
function undo(records: Records, id: string, version: number, request = "desfazer-1") {
  const body = new URLSearchParams({ acao: "desfazer", versao: String(version), pedido: request, chave: keys.secret });
  const asked = askedOf({ code: codeOf(id), query: "", body: new TextEncoder().encode(String(body)) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the undo's form is refused");
  }
  const outcome = decided(records, asked.value);
  return { outcome, after: outcome.ok ? outcome.value : records, answer: decisionAnswer(outcome, asked.value, view()) };
}

/** The disclosure that renames, closed, as a person's page draws it, holding `name`. */
const disclosure = (key: string, name: string) =>
  '<details class="disclosure rename"><summary>Mudar o nome</summary>' +
  `<form class="disclosed" method="post" action="${entryAt(key)}">` +
  '<input type="hidden" name="pedido" value="invented-decision-1">' +
  '<input type="hidden" name="chave" value="invented-secret-of-this-run"><div class="field">' +
  '<label for="nome">Nome</label><input class="input text" id="nome" name="nome" type="text" ' +
  `value="${name}" maxlength="200" required aria-describedby="nome-ajuda"><p class="note" id="nome-ajuda">Muda só ` +
  "como a pessoa aparece aqui. O que a identifica, como o nome no banco e o telefone, continua igual.</p></div>" +
  '<button class="btn primary" name="acao" value="renomear">Salvar o nome</button></form></details>';

/** The line under the field of a name that cannot be taken, as the forms that register and rename say it. */
const nameError = '<p class="field-error" id="nome-erro">Escreva um nome com até 200 letras.</p>';

describe("accept-rename-person: a recorded person's page has a closed disclosure that renames them", () => {
  it("draws it under the head, closed, its form sent to the person's own address with the hidden fields, the name, the line of what stays and the button", async () => {
    const page = await mainAt(entryAt(depot), paidStreet());

    expect(page).toContain(
      `<h1>DEPOSITO EXEMPLO</h1><p class="status">registrada</p></div></div>${disclosure(depot, "DEPOSITO EXEMPLO")}` +
        '<section class="person-part"><h2 class="section-title">Como aparece</h2>',
    );
  });

  it("draws none on the page of an entry nobody recorded, which keeps its form that registers, nor of an appearance of more than one person", async () => {
    for (const key of [streetKeys.post, streetKeys.stranger]) {
      expect(await mainAt(entryAt(key), street())).not.toMatch(/Mudar o nome|disclosure|renomear/);
    }
    expect(await mainAt(entryAt(streetKeys.post), street())).toContain("Registrar como pessoa");
  });

  it("writes the name the person has into the field as text, never as markup", async () => {
    const records = paidStreet();
    const odd = {
      ...records,
      people: records.people.map((each) => ({ ...each, name: `${each.name} "<b>&` })),
    };

    expect(await mainAt(entryAt(depot), odd)).toContain(
      'value="DEPOSITO EXEMPLO &quot;&lt;b&gt;&amp;" maxlength="200"',
    );
  });
});

describe("accept-rename-person: the post renames the person, under the request's id, as one decision", () => {
  it("renames them, keeping their identifiers, and sends the browser on with 303 to the same address saying the name was changed", () => {
    const records = paidStreet();
    const { outcome, after, answer } = rename(depot, records, "Depósito Exemplo");
    const before = records.people.find(({ id }) => id === personIdOf(streetKeys.depot));

    expect(outcome.ok).toBe(true);
    expect(answer).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: `${entryAt(depot)}?feito=nome`,
    });
    expect(after.people).toEqual(
      records.people.map((each) => (each === before ? { ...each, name: "Depósito Exemplo" } : each)),
    );
    expect(after.proposals.at(-1)).toEqual({
      id: "renamed:pedido-1",
      state: "confirmed",
      version: 2,
      changes: [
        {
          kind: "rename-person",
          person: personIdOf(streetKeys.depot),
          replaces: "DEPOSITO EXEMPLO",
          name: "Depósito Exemplo",
        },
      ],
      decisions: [
        { id: "pedido-1", proposal: "renamed:pedido-1", expectedVersion: 1, author: "owner", at, action: "confirm" },
      ],
    });
    expect({ ...after, people: records.people, proposals: records.proposals }).toEqual(records);
  });

  it("keeps the person's address, the code of their key, whatever their name", async () => {
    const after = renamedIn(depot, paidStreet(), "Depósito Exemplo");
    const list = await mainAt("/pessoas", after);

    expect(list).toContain(`<a href="${entryAt(depot)}">Depósito Exemplo</a>`);
    expect(await mainAt(entryAt(depot), after)).toContain("<h1>Depósito Exemplo</h1>");
  });

  it("reads the name as typed without the whitespace at its ends, each run inside it one space", () => {
    const { after } = rename(depot, paidStreet(), "  Depósito \t Exemplo\n");

    expect(after.people.map(({ name }) => name)).toContain("Depósito Exemplo");
  });

  it("records nothing for the name the person has, once read, and answers with 303 to their page as it is opened", () => {
    for (const nome of ["DEPOSITO EXEMPLO", " DEPOSITO   EXEMPLO "]) {
      const records = paidStreet();
      const { outcome, answer } = rename(depot, records, nome);

      expect(outcome).toEqual({ ok: true, value: records });
      expect(answer.location).toBe(entryAt(depot));
    }
  });

  it("answers the same request again as done, sending the browser to the same page and writing nothing more", () => {
    const { after: once, answer: first } = rename(depot, paidStreet(), "Depósito Exemplo");
    const { outcome, answer } = rename(depot, once, "Depósito Exemplo");

    expect(outcome).toEqual({ ok: true, value: once });
    expect(answer).toEqual(first);
  });

  it("refuses the same request again with another name with 409, its id being taken, writing nothing", () => {
    const once = renamedIn(depot, paidStreet(), "Depósito Exemplo");
    const { outcome, answer } = rename(depot, once, "Outro Nome");

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused", refusal: { reason: "duplicate-id" } } });
    expect(answer.status).toBe(409);
    expect(String(answer.body)).toContain(
      '<p class="alert person-alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
  });
});

describe("accept-rename-refused: a name that cannot be taken, a person not recorded, and a form not from the page", () => {
  it("answers a blank name and one longer than a name may be with 422, the disclosure open holding what was typed, marked, with the line under it, writing nothing", async () => {
    for (const nome of ["", "   ", "x".repeat(201)]) {
      const records = paidStreet();
      const { outcome, answer } = rename(depot, records, nome);
      const page = withoutIcons(mainOf(String(answer.body)));

      expect(outcome).toMatchObject({ ok: false, refusal: { records, reason: "refused" } });
      expect(answer.status).toBe(422);
      expect(page).toContain(
        disclosure(depot, nome)
          .replace('<details class="disclosure rename">', '<details class="disclosure rename" open>')
          .replace(
            'required aria-describedby="nome-ajuda">',
            `required aria-invalid="true" aria-describedby="nome-erro nome-ajuda">${nameError}`,
          ),
      );
      expect(page).not.toContain('role="alert"');
    }
  });

  it("answers the post for a person no longer recorded, their registration undone meanwhile, with the page not found, writing nothing", () => {
    const records = registeredPost();
    const { after } = undo(records, "registered:pedido-1", 2);
    const { outcome, answer } = rename(post, after, "Posto Novo");

    expect(outcome).toEqual({ ok: false, refusal: { records: after, reason: "unknown" } });
    expect(answer.status).toBe(404);
  });

  it("answers the post to an entry that is no person recorded with 409, its page as kept and the alert, writing nothing", () => {
    const { outcome, answer } = rename(streetKeys.post, street(), "Posto Novo");

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused", refusal: { reason: "not-a-person" } } });
    expect(answer.status).toBe(409);
    expect(String(answer.body)).toContain("Isto mudou enquanto você olhava. Confira de novo.");
    expect(String(answer.body)).toContain("Registrar como pessoa");
  });

  it("reads a form with acao=renomear as a rename, without it as a registration, and refuses with 400 any other acao", () => {
    const body = (fields: Readonly<Record<string, string>>) =>
      new TextEncoder().encode(String(new URLSearchParams({ chave: keys.secret, pedido: "p", nome: "x", ...fields })));
    const read = (fields: Readonly<Record<string, string>>) =>
      registeringOf({ code: "c", body: body(fields) }, keys.secret, at);

    expect(read({ acao: "renomear" })).toEqual({
      ok: true,
      value: { action: "rename", code: "c", id: "p", name: "x", at },
    });
    expect(read({})).toEqual({ ok: true, value: { action: "register", code: "c", id: "p", name: "x", at } });
    for (const acao of ["", "confirmar", "desfazer", "Renomear"]) {
      expect(read({ acao })).toEqual({
        ok: false,
        refusal: { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." },
      });
    }
  });
});

/** The street with the petrol station registered by hand as `Auto Posto Avenida`, under `pedido-1`. */
function registeredPost(): Records {
  const asked = askedFor(streetKeys.post, { nome: "Auto Posto Avenida" });
  const outcome = registered(street(), asked);
  expect(registrationAnswer(outcome, asked, view(), "").status).toBe(303);
  return outcome.ok ? outcome.value : street();
}

describe("accept-rename-shown: what was done, and the name, are shown where the person is", () => {
  it("says on the person's page, when the address says so, Nome mudado. with a link to the decision and the form that undoes it", async () => {
    const after = renamedIn(depot, paidStreet(), "Depósito Exemplo");
    const page = await mainAt(`${entryAt(depot)}?feito=nome`, after);
    const decision = `/conferir/${codeOf("renamed:pedido-1")}`;

    expect(page).toMatch(
      new RegExp(
        '^<main id="conteudo"><a class="back" href="/pessoas">Pessoas</a><div class="done-line" role="status">' +
          `<span>Nome mudado\\.</span> <a href="${decision}">Ver a decisão</a>` +
          `<form class="undo" method="post" action="${decision}"><input type="hidden" name="versao" value="2">` +
          '<input type="hidden" name="pedido" value="invented-decision-1"><input type="hidden" name="chave" ' +
          'value="invented-secret-of-this-run"><button class="btn" name="acao" value="desfazer">Desfazer</button>' +
          '</form></div><div class="person-head">',
      ),
    );
  });

  it("says nothing without feito, with another feito, for a person no rename by hand stands for, or once it is undone", async () => {
    const after = renamedIn(depot, paidStreet(), "Depósito Exemplo");
    const { after: undone } = undo(after, "renamed:pedido-1", 2);

    for (const [address, records] of [
      [entryAt(depot), after],
      [`${entryAt(depot)}?feito=${codeOf("renamed:pedido-1")}`, after],
      [`${entryAt(depot)}?feito=nome`, paidStreet()],
      [`${entryAt(depot)}?feito=nome`, undone],
    ] as const) {
      expect(await mainAt(address, records)).not.toContain("done-line");
    }
  });

  it("says Nome mudado. without Desfazer when the rename cannot be undone, a rename not by hand having followed it", async () => {
    const after = renamedIn(depot, paidStreet(), "Depósito Exemplo");
    const person = personIdOf(streetKeys.depot);
    const suggested = suggest(after, {
      id: "outra-mudanca",
      changes: [{ kind: "rename-person", person, replaces: "Depósito Exemplo", name: "Depósito Exemplo Ltda" }],
    });
    if (!suggested.ok) {
      throw new Error("the other rename is refused");
    }
    const confirmed = decide(suggested.value, {
      id: "confirmar-outra",
      proposal: "outra-mudanca",
      expectedVersion: 1,
      author: "owner",
      at,
      action: "confirm",
    });
    if (!confirmed.ok) {
      throw new Error("the other rename is refused");
    }
    const page = await mainAt(`${entryAt(depot)}?feito=nome`, { ...after, ...confirmed.value });

    expect(page).toContain(
      `<div class="done-line" role="status"><span>Nome mudado.</span> <a href="/conferir/${codeOf("renamed:pedido-1")}">` +
        "Ver a decisão</a></div>",
    );
  });

  it("lists the rename under Decididas saying what it did, with Desfazer on its page", async () => {
    const after = renamedIn(depot, paidStreet(), "Depósito Exemplo");
    const decided = await mainAt("/conferir?tipo=decididas", after);
    const page = await mainAt(`/conferir/${codeOf("renamed:pedido-1")}`, after);

    expect(decided).toContain(
      '<span class="qq">Nome mudado: DEPOSITO EXEMPLO → Depósito Exemplo</span><span class="qm">confirmada em 10/12/2026 às 14:05</span>',
    );
    expect(page).toContain(
      '<h2 class="question" id="pergunta">Nome mudado: DEPOSITO EXEMPLO → Depósito Exemplo</h2>' +
        '<p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p><form class="undo"',
    );
    expect(page).toContain('<button class="btn" name="acao" value="desfazer">Desfazer</button>');
  });

  it(
    "shows the new name in the list, under a job's receipt it paid and in the question of the payment that recorded them",
    async () => {
      const after = renamedIn(market, paidStreet("from-market"), "Mercado do Bairro");
      const marketPage = entryAt(market);

      expect(await mainAt("/pessoas", after)).toContain(`<a href="${marketPage}">Mercado do Bairro</a>`);
      expect(await mainAt(`/obras/${codeOf("cozinha")}`, after)).toContain(
        `Pago por <a href="${marketPage}">Mercado do Bairro</a> em 14/01/2026`,
      );
      expect(await mainAt("/conferir?tipo=decididas", after)).toContain(
        '<span class="qq">Recebimento de R$\u00a0480,00 de Mercado do Bairro, em 14/01/2026.</span>',
      );
      const page = await mainAt("/pessoas", after);
      expect(page).not.toContain("Mercado Central<");
    },
    walkTimeout,
  );
});

describe("accept-rename-shown: undone, a rename waits as a question, and the two orders of undoing", () => {
  it("undoes from the done line's form: the earlier name comes back, and the rename waits under Quem é quem to be confirmed or refused", async () => {
    const after = renamedIn(depot, paidStreet(), "Depósito Exemplo");
    const { outcome, after: undone, answer } = undo(after, "renamed:pedido-1", 2);
    const question = `/conferir/${codeOf("renamed:pedido-1")}`;

    expect(outcome.ok).toBe(true);
    expect(answer.location).toBe(`${question}?feito=${codeOf("renamed:pedido-1")}`);
    expect(await mainAt(entryAt(depot), undone)).toContain("<h1>DEPOSITO EXEMPLO</h1>");
    const page = await mainAt(`${question}?feito=${codeOf("renamed:pedido-1")}`, undone);
    expect(page).toContain("<span>Desfeito. A pergunta voltou para a fila.</span>");
    expect(page).toContain(
      '<h2 class="question" id="pergunta">Mudar o nome de DEPOSITO EXEMPLO para Depósito Exemplo?</h2>' +
        '<section class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Você mudou o nome desta ' +
        "pessoa e depois desfez. Confirme para mudar de novo, ou recuse.</p></section>" +
        '<section class="q-section"><h3 class="label">A proposta</h3><div class="to-line"><span>Passa a se chamar ' +
        'Depósito Exemplo, em vez de DEPOSITO EXEMPLO.</span><span class="m">Muda só como a pessoa aparece aqui. O ' +
        "que a identifica, como o nome no banco e o telefone, continua igual.</span></div></section>",
    );
    expect(page).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, mudar o nome</button>' +
        '<button class="btn" name="acao" value="recusar">Não mudar</button>' +
        '<button class="btn quiet" name="acao" value="depois">Decidir depois</button>',
    );
    expect(await mainAt("/conferir?tipo=pessoas", undone)).toContain(
      '<span class="qq">Mudar o nome de DEPOSITO EXEMPLO para Depósito Exemplo?</span><span class="qm">mudança de nome</span>',
    );

    const confirmed = decided(undone, asking("renamed:pedido-1", 3, "confirmar"));
    expect(confirmed.ok && confirmed.value.people.map(({ name }) => name)).toContain("Depósito Exemplo");
    const line = await mainAt(`/conferir?feito=${codeOf("renamed:pedido-1")}`, confirmed.ok ? confirmed.value : undone);
    expect(line).toContain(
      `<span>Decidido: Sim, mudar o nome.</span> <a href="${question}">Nome mudado: DEPOSITO EXEMPLO → Depósito ` +
        'Exemplo</a><form class="undo"',
    );
    const rejected = decided(undone, asking("renamed:pedido-1", 3, "recusar"));
    expect(rejected.ok && rejected.value.people.map(({ name }) => name)).toContain("DEPOSITO EXEMPLO");
  });

  it("refuses to undo a rename while a later one stands, saying to undo that first, and undoes both in the other order", async () => {
    const twice = renamedIn(depot, paidStreet(), "Depósito Exemplo", "Depósito Exemplo Ltda");
    const first = undo(twice, "renamed:pedido-1", 2);
    const words = "Não dá para desfazer: o nome foi mudado de novo depois. Desfaça primeiro a mudança mais recente.";

    expect(first.outcome.ok).toBe(false);
    expect(first.answer.status).toBe(409);
    expect(String(first.answer.body)).toContain(`<p class="alert" role="alert">${words}</p>`);
    expect(await mainAt(`/conferir/${codeOf("renamed:pedido-1")}`, twice)).toContain(
      `<p class="undo-none">${words}</p>`,
    );

    const second = undo(twice, "renamed:pedido-2", 2, "desfazer-2");
    const both = undo(second.after, "renamed:pedido-1", 2, "desfazer-3");
    expect(both.after.people.map(({ name }) => name)).toContain("DEPOSITO EXEMPLO");
  });

  it("refuses to undo the registration of a person renamed since, saying to undo the rename first, and undoes both in the other order", async () => {
    const after = renamedIn(post, registeredPost(), "Posto da Avenida");
    const registration = undo(after, "registered:pedido-1", 2);
    const words = "Não dá para desfazer: o nome desta pessoa foi mudado depois. Desfaça primeiro a mudança de nome.";

    expect(registration.outcome.ok).toBe(false);
    expect(registration.answer.status).toBe(409);
    expect(String(registration.answer.body)).toContain(`<p class="alert" role="alert">${words}</p>`);
    expect(await mainAt(`/conferir/${codeOf("registered:pedido-1")}`, after)).toContain(
      `<p class="undo-none">${words}</p>`,
    );

    const renameUndone = undo(after, "renamed:pedido-1", 2, "desfazer-2");
    const both = undo(renameUndone.after, "registered:pedido-1", 2, "desfazer-3");
    expect(both.outcome.ok).toBe(true);
    expect(both.after.people.map(({ id }) => id)).not.toContain(personIdOf(streetKeys.post));
  });
});

/** A decision of A conferir on the proposal `id` at `version` by the button `acao`, as the server reads it. */
function asking(id: string, version: number, acao: string) {
  const body = new URLSearchParams({ acao, versao: String(version), pedido: `${acao}-1`, chave: keys.secret });
  const asked = askedOf({ code: codeOf(id), query: "", body: new TextEncoder().encode(String(body)) }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the decision's form is refused");
  }
  return asked.value;
}

describe("accept-no-raw-ids-on-screen: no page of a rename shows its proposal's id, the person's or an entry's key", () => {
  it(
    "shows none on the person's page, the decision's, the list of what was decided, and once undone the question",
    async () => {
      const after = renamedIn(depot, paidStreet(), "Depósito Exemplo");
      const { after: undone } = undo(after, "renamed:pedido-1", 2);
      const decision = `/conferir/${codeOf("renamed:pedido-1")}`;
      const pages = [
        await get(`${entryAt(depot)}?feito=nome`, after),
        await get(decision, after),
        await get("/conferir?tipo=decididas", after),
        await get(decision, undone),
      ];

      expect(pages.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
      for (const { body } of pages) {
        expect(String(body).replace(/<[^>]*>/g, " ")).not.toMatch(/person:|renamed:|pedido-|[pna]:\{|5500000000/);
      }
    },
    walkTimeout,
  );
});

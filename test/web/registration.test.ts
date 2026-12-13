import { describe, expect, it } from "vitest";
import type { Records } from "../../src/store/rows.ts";
import { askedOf, decided } from "../../src/web/decision.ts";
import {
  type Naming,
  registered,
  registeringOf,
  registrationAnswer,
  registrationAt,
} from "../../src/web/registration.ts";
import { renamed } from "../../src/web/renaming.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { fetchedFile } from "../core/conversation-support.ts";
import { absent, readFile } from "../core/reading-support.ts";
import {
  entryAt,
  fulana,
  personIdOf,
  strangerQuestion,
  street,
  streetKeys,
  twoDepots,
} from "./registration-support.ts";
import {
  codeOf,
  contents,
  holding,
  kept,
  keys,
  mainOf,
  quote,
  readingOf,
  walkTimeout,
  withoutIcons,
} from "./support.ts";

// Registering an entry of Pessoas as a person, worked out without a socket, on an invented street. Every name, number,
// id and request is invented.

const at = "2026-12-10T17:05:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-10", keys });

/** The answer to a GET of `address` of `records`. */
const get = (address: string, records: Records) => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(records, view(), { method: "GET", path, query });
};

/** The `main` of the page at `address` of `records`, without icons, checked to answer `status`. */
async function mainAt(address: string, records: Records = street(), status = 200): Promise<string> {
  const answer = await get(address, records);
  expect([address, answer.status]).toEqual([address, status]);
  return withoutIcons(mainOf(String(answer.body)));
}

/** The form a browser sends from an entry's page: `fields` instead of its own. */
const formOf = (fields: Readonly<Record<string, string>> = {}) =>
  new TextEncoder().encode(
    new URLSearchParams({ pedido: "pedido-1", chave: keys.secret, nome: "Posto da Avenida", ...fields }).toString(),
  );

/** What the form posted to the entry whose key is `key` asks, checked to be taken. */
const asking = (key: string, fields: Readonly<Record<string, string>> = {}): Naming => {
  const outcome = registeringOf({ code: codeOf(key), body: formOf(fields) }, keys.secret, at);
  expect(outcome.ok && "name" in outcome.value).toBe(true);
  return outcome.ok && "name" in outcome.value ? outcome.value : { action: "register", code: "", id: "", name: "", at };
};

/** The records after registering the entry whose key is `key` on `records`, and the answer. */
function register(key: string, records: Records = street(), fields: Readonly<Record<string, string>> = {}, query = "") {
  const asked = asking(key, fields);
  const outcome = registered(records, asked);
  return {
    outcome,
    after: outcome.ok ? outcome.value : records,
    answer: registrationAnswer(outcome, asked, view(), query),
  };
}

/** The form of the entry whose key is `key`, holding `name`, as its page draws it. */
const formFor = (key: string, name: string) =>
  `<form class="sheet register" method="post" action="${entryAt(key)}">` +
  '<input type="hidden" name="pedido" value="invented-decision-1">' +
  '<input type="hidden" name="chave" value="invented-secret-of-this-run"><label for="nome">Nome</label>' +
  '<div class="register-row"><input class="input name" id="nome" name="nome" type="text" ' +
  `value="${name}" maxlength="200" required><button class="btn primary">Registrar como pessoa</button></div>` +
  '<p class="note">Junta estes registros sob este nome. Dá para desfazer depois.</p></form>';

const unconfirmed = '<p class="unconfirmed">Estes registros ainda não foram confirmados como uma pessoa.';

/** The id of the person the petrol station is registered as. */
const postPerson = personIdOf(streetKeys.post);

describe("accept-register-from-screen: an entry of nobody's that no question touches has a form that registers it", () => {
  it("puts the form under the sentence that it is not confirmed, in a sheet, holding the entry's name", async () => {
    expect(await mainAt(entryAt(streetKeys.post))).toContain(
      `${unconfirmed}</p></div></div>${formFor(streetKeys.post, "Auto Posto Avenida")}<form class="mine-line" ` +
        `method="post" action="${entryAt(streetKeys.post)}"><input type="hidden" name="pedido" ` +
        `value="${keys.decisionId}"><input type="hidden" name="chave" value="${keys.secret}"><span>É você ou o seu ` +
        'negócio?</span><button class="btn" name="acao" value="sou-eu">Sou eu</button></form>' +
        '<section class="person-part"><h2 class="section-title">Como aparece</h2>',
    );
  });

  it("leaves the field empty for an entry with no name", async () => {
    expect(await mainAt(entryAt(streetKeys.quiet))).toContain(formFor(streetKeys.quiet, ""));
  });

  it("draws no form that registers on the page of an entry a question touches, which links to it, of a person, or of an appearance of more than one person", async () => {
    const stranger = await mainAt(entryAt(streetKeys.stranger));

    expect(stranger).toContain(
      `${unconfirmed} <a href="/conferir/${codeOf(strangerQuestion.id)}">Responder em A conferir</a></p></div></div>` +
        '<section class="person-part">',
    );
    for (const page of [
      stranger,
      await mainAt(entryAt(streetKeys.fulana)),
      await mainAt(entryAt(streetKeys.ambiguous), twoDepots()),
    ]) {
      expect(page).not.toMatch(/class="sheet register"|Registrar como pessoa/);
    }
    for (const page of [stranger, await mainAt(entryAt(streetKeys.ambiguous), twoDepots())]) {
      expect(page).not.toMatch(/<form|name="nome"/);
    }
    expect(await mainAt(entryAt(streetKeys.ambiguous), twoDepots())).toContain(
      '<p class="status">pode ser de mais de uma pessoa: Depósito Matriz, Depósito Filial</p>',
    );
  });
});

describe("accept-register-from-screen: the post's answers", () => {
  it("registers the entry and sends the browser on, with 303, to the person's page saying it was registered", () => {
    const { outcome, after, answer } = register(streetKeys.post);
    const person = {
      id: postPerson,
      name: "Posto da Avenida",
      identifiers: [{ kind: "name", value: "auto posto avenida" }],
    };

    expect(outcome.ok).toBe(true);
    expect(answer).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: `/pessoas/${codeOf(`p:${postPerson}`)}?feito=registrada`,
    });
    expect(after.people).toEqual([fulana, person]);
    expect(after.proposals.at(-1)).toEqual({
      id: "registered:pedido-1",
      state: "confirmed",
      version: 2,
      changes: [{ kind: "record-person", person }],
      decisions: [
        { id: "pedido-1", proposal: "registered:pedido-1", expectedVersion: 1, author: "owner", at, action: "confirm" },
      ],
    });
  });

  it("records the name typed as a rename reads it, without the whitespace at its ends and each run inside it one space, which a rename to the same name then leaves as it is", async () => {
    const { after } = register(streetKeys.post, street(), { nome: "  Posto \t da   Avenida\n" });
    const person = `p:${postPerson}`;
    const body = new TextEncoder().encode(
      new URLSearchParams({
        pedido: "pedido-2",
        chave: keys.secret,
        acao: "renomear",
        nome: " Posto da  Avenida",
      }).toString(),
    );
    const asked = registeringOf({ code: codeOf(person), body }, keys.secret, at);

    expect(after.people.at(-1)?.name).toBe("Posto da Avenida");
    expect(await mainAt(`/pessoas/${codeOf(person)}`, after)).toContain("<h1>Posto da Avenida</h1>");
    expect(asked.ok && asked.value.action === "rename" && renamed(after, asked.value)).toEqual({
      ok: true,
      value: after,
    });
  });

  it("answers the same request again as done, sending the browser to the same page and writing nothing more", () => {
    const { after: once, answer: first } = register(streetKeys.post);
    const { outcome, answer } = register(streetKeys.post, once, { nome: "Outro Nome" });

    expect(outcome).toEqual({ ok: true, value: once });
    expect(answer).toEqual(first);
  });

  it("takes the same request again once its decision is undone as any other, refused with 409 since its question waits again, writing nothing", () => {
    const { after } = register(streetKeys.post);
    const undone = decided(after, undo("registered:pedido-1", 2));
    const records = undone.ok ? undone.value : after;
    const { outcome, answer } = register(streetKeys.post, records);
    const page = String(answer.body);

    expect(undone.ok).toBe(true);
    expect(outcome).toMatchObject({
      ok: false,
      refusal: { records, reason: "refused", refusal: { reason: "asked-in-review", proposal: "registered:pedido-1" } },
    });
    expect(answer.status).toBe(409);
    expect(page).toContain("Isto mudou enquanto você olhava. Confira de novo.");
    expect(page).toContain(`<a href="/conferir/${codeOf("registered:pedido-1")}">Responder em A conferir</a>`);
    expect(page.match(/<form/g)).toHaveLength(1);
    expect(page).toContain('<form role="search"');
  });

  it("takes the same request again once its question is refused as any other, refused with 409 since its id is taken, writing nothing", () => {
    const { after } = register(streetKeys.post);
    const undone = decided(after, undo("registered:pedido-1", 2));
    const refusedOnce = undone.ok
      ? decided(undone.value, { ...undo("registered:pedido-1", 3), id: "recusar-1", action: "reject" })
      : undone;
    const records = refusedOnce.ok ? refusedOnce.value : after;
    const { outcome, answer } = register(streetKeys.post, records);

    expect(refusedOnce.ok).toBe(true);
    expect(outcome).toMatchObject({
      ok: false,
      refusal: { records, reason: "refused", refusal: { reason: "duplicate-id" } },
    });
    expect(answer.status).toBe(409);
  });

  it("answers a name the people refuse with 422, the entry's page holding the name as typed in its field, marked with the line under it that says how long a name may be, writing nothing", async () => {
    for (const nome of ["", "   ", "x".repeat(201)]) {
      const { outcome, answer } = register(streetKeys.post, street(), { nome });
      const page = withoutIcons(mainOf(String(answer.body)));

      expect(outcome).toMatchObject({ ok: false, refusal: { records: street(), reason: "refused" } });
      expect(answer.status).toBe(422);
      expect(String(answer.body)).toContain("<title>Auto Posto Avenida · Work Ledger</title>");
      expect(page).toContain(
        `</div></div>${formFor(streetKeys.post, nome)
          .replace(" required>", ' required aria-invalid="true" aria-describedby="nome-erro">')
          .replace(
            '</div><p class="note">',
            '</div><p class="field-error" id="nome-erro">Escreva um nome com até 200 letras.</p><p class="note">',
          )}`,
      );
      expect(page).not.toContain('role="alert"');
    }
  });

  it("answers an address that is no entry's code with the page not found, writing nothing", () => {
    for (const key of ["nada", `p:${postPerson}`]) {
      const { outcome, answer } = register(key);

      expect(outcome).toEqual({ ok: false, refusal: { records: street(), reason: "unknown" } });
      expect(answer.status).toBe(404);
      expect(String(answer.body)).toContain("<title>Página não encontrada · Work Ledger</title>");
    }
  });

  it("answers the post of an entry a question touches, of a person and of an appearance of more than one person with 409, the page as it is and an alert, writing nothing", () => {
    for (const [key, kept] of [
      [streetKeys.stranger, street()],
      [streetKeys.fulana, street()],
      [streetKeys.ambiguous, twoDepots()],
    ] as const) {
      const { outcome, answer } = register(key, kept);
      const page = withoutIcons(mainOf(String(answer.body)));

      expect(outcome).toMatchObject({ ok: false, refusal: { records: kept, reason: "refused" } });
      expect(answer.status).toBe(409);
      expect(page).toMatch(
        /<\/div><\/div><p class="alert person-alert" role="alert">Isto mudou enquanto você olhava\. Confira de novo\.<\/p>(<details class="disclosure rename">.*<\/details>)?<section class="person-part">/,
      );
    }
  });

  it("answers a taking that holds no registration under its request with the page not found", () => {
    const asked = asking(streetKeys.post);

    expect(registrationAnswer({ ok: true, value: street() }, asked, view(), "").status).toBe(404);
  });

  it("answers with 409 and no name kept a registration the people refuse for anything but its name, a person recorded under its id already holding other identifiers, writing nothing", () => {
    const kept = {
      ...street(),
      people: [...street().people, { id: personIdOf(streetKeys.market), name: "Mercado Antigo", identifiers: [] }],
    };
    const { outcome, answer } = register(streetKeys.market, kept, { nome: "Mercado Novo" });
    const page = String(answer.body);

    expect(outcome).toMatchObject({
      ok: false,
      refusal: { reason: "refused", refusal: { reason: "change-refused", refusal: { reason: "repeated-person" } } },
    });
    expect(answer.status).toBe(409);
    expect(page).toContain(
      '<p class="alert person-alert" role="alert">Isto mudou enquanto você olhava. Confira de novo.</p>',
    );
    expect(page).not.toContain("Mercado Novo");
  });

  it("answers a forged post to the page of a person a registration recorded with 409 and no line saying they were just registered", () => {
    const { after } = register(streetKeys.post);
    const { answer } = register(`p:${postPerson}`, after, { pedido: "pedido-2" });

    expect(answer.status).toBe(409);
    expect(String(answer.body)).toContain("Isto mudou enquanto você olhava.");
    expect(String(answer.body)).not.toContain("Registrada.");
  });

  it("shows on a refused page the money of the period the address posted to asks for, as that address's page would", () => {
    const { answer } = register(streetKeys.post, street(), { nome: "" }, "de=2026-01-05&ate=2026-01-06");
    const { answer: plain } = register(streetKeys.post, street(), { nome: "" });

    expect(answer.status).toBe(422);
    expect(String(answer.body)).toContain('value="2026-01-05"');
    expect(String(plain.body)).not.toContain('value="2026-01-05"');
  });
});

describe("accept-register-from-screen: the person's page says it was just registered, from the records", () => {
  it("says Registrada. above the head, with a link to the decision, when the address says so", async () => {
    const { after } = register(streetKeys.post);
    const page = await mainAt(`/pessoas/${codeOf(`p:${postPerson}`)}?feito=registrada`, after);

    expect(page).toMatch(
      new RegExp(
        '^<main id="conteudo"><a class="back" href="/pessoas">Pessoas</a><div class="done-line" role="status">' +
          `<span>Registrada\\.</span> <a href="/conferir/${codeOf("registered:pedido-1")}">Ver a decisão</a></div>` +
          '<div class="person-head">',
      ),
    );
    expect(page).toContain(
      '<h1>Posto da Avenida</h1><p class="status">registrada</p></div></div><details class="disclosure rename">',
    );
  });

  it("says nothing without feito, with another feito, for a person no decision recorded, or once the decision is undone", async () => {
    const { after } = register(streetKeys.post);
    const person = `/pessoas/${codeOf(`p:${postPerson}`)}`;
    const undone = decided(after, undo("registered:pedido-1", 2));

    for (const [address, records] of [
      [person, after],
      [`${person}?feito=${codeOf("registered:pedido-1")}`, after],
      [`${entryAt(streetKeys.fulana)}?feito=registrada`, after],
      [`${entryAt(streetKeys.market)}?feito=registrada`, after],
    ] as const) {
      expect(await mainAt(address, records)).not.toContain("done-line");
    }
    expect(undone.ok).toBe(true);
    expect((await get(`${person}?feito=registrada`, undone.ok ? undone.value : after)).status).toBe(404);
  });
});

/** The undo of the proposal `id` at `version`, as A conferir sends it. */
function undo(id: string, version: number) {
  const body = new TextEncoder().encode(
    new URLSearchParams({
      acao: "desfazer",
      versao: String(version),
      pedido: "desfazer-1",
      chave: keys.secret,
    }).toString(),
  );
  const asked = askedOf({ code: codeOf(id), query: "", body }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the undo's form is refused");
  }
  return asked.value;
}

describe("accept-register-from-screen: once undone, the registration waits in A conferir as any question of who is who", () => {
  it("asks whether to register an entry of one appearance, the entry's page linking to it and drawing no form", async () => {
    const { after } = register(streetKeys.market, street(), { nome: "Mercado" });
    const undone = decided(after, undo("registered:pedido-1", 2));
    const records = undone.ok ? undone.value : after;
    const question = await mainAt(`/conferir/${codeOf("registered:pedido-1")}`, records);

    expect(question).toContain('<h2 class="question" id="pergunta">Registrar Mercado como uma pessoa?</h2>');
    expect(question).toContain(
      '<h3 class="label">Por que estou perguntando</h3><p>Você registrou esta pessoa e depois desfez. Confirme para ' +
        "registrar de novo, ou recuse.</p>",
    );
    expect(question).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, registrar</button>' +
        '<button class="btn" name="acao" value="recusar">Não registrar</button>',
    );
    const entry = await mainAt(entryAt(streetKeys.market), records);
    expect(entry).toContain(
      `<a href="/conferir/${codeOf("registered:pedido-1")}">Responder em A conferir</a></p></div></div><section`,
    );
    expect(entry).not.toContain("<form");
  });

  it("asks whether two appearances are the same person, and registers again under a new request once the question is refused", async () => {
    const { after } = register(streetKeys.depot, street(), { nome: "Depósito" });
    const undone = decided(after, undo("registered:pedido-1", 2));
    const records = undone.ok ? undone.value : after;
    const question = await mainAt(`/conferir/${codeOf("registered:pedido-1")}`, records);

    expect(question).toContain(
      '<h2 class="question" id="pergunta">DEPOSITO EXEMPLO e Depósito Exemplo Ltda são a mesma pessoa?</h2>',
    );
    expect(question).toContain(
      "<p>Você registrou esta pessoa e depois desfez. Confirme para registrar de novo, ou recuse.</p>",
    );
    expect(question).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, é a mesma pessoa</button>' +
        '<button class="btn" name="acao" value="recusar">Não é a mesma pessoa</button>',
    );
    const rejected = decided(records, { ...undo("registered:pedido-1", 3), id: "recusar-1", action: "reject" });
    const again = register(streetKeys.depot, rejected.ok ? rejected.value : records, { pedido: "pedido-2" });

    expect(await mainAt(entryAt(streetKeys.depot), rejected.ok ? rejected.value : records)).toContain(
      formFor(streetKeys.depot, "DEPOSITO EXEMPLO"),
    );
    expect(again.answer.location).toBe(`/pessoas/${codeOf(`p:${personIdOf(streetKeys.depot)}`)}?feito=registrada`);
    expect(again.after.proposals.map(({ id, state }) => [id, state])).toEqual([
      [strangerQuestion.id, "suggested"],
      ["registered:pedido-1", "rejected"],
      ["registered:pedido-2", "confirmed"],
    ]);
  });

  it("asks of three appearances or more whether they are the same person, by the name registered", async () => {
    const records = street();
    const receiver = { name: { state: "read", value: "Depósito Exemplo", excerpt: "x" }, taxNumber: absent } as const;
    const three: Records = {
      ...records,
      conversations: {
        ...records.conversations,
        observations: [...records.conversations.observations, kept(quote)],
        attachments: [...records.conversations.attachments, fetchedFile(quote, contents.quote)],
      },
      readings: [...records.readings, readFile(contents.quote, readingOf({ receiver }))],
    };
    const { after } = register(streetKeys.depot, three, { nome: "Depósito" });
    const undone = decided(after, undo("registered:pedido-1", 2));
    const question = await mainAt(`/conferir/${codeOf("registered:pedido-1")}`, undone.ok ? undone.value : after);

    expect(question).toContain(
      '<h2 class="question" id="pergunta">Estes 3 registros são da mesma pessoa, Depósito?</h2>',
    );
    expect(question).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, é a mesma pessoa</button>',
    );
  });
});

describe("accept-register-only-from-own-page: a registration is a small form from the application's own page", () => {
  it("takes a POST to an entry's address as a registration, and nothing else", () => {
    expect(registrationAt(entryAt(streetKeys.post))).toBe(codeOf(streetKeys.post));
    expect(registrationAt("/pessoas/")).toBe("");
    for (const path of ["/pessoas", "/", "/conferir/x", "/pessoasx/a", "/x/pessoas/a"]) {
      expect(registrationAt(path)).toBeUndefined();
    }
  });

  it("refuses a form whose chave, by its first value, is not the secret of this run, before reading any other field", () => {
    const notFromHere = {
      status: 403,
      type: "text/plain; charset=utf-8",
      body: "Pedido recusado: não veio desta tela.",
    };
    const posted = (body: string) =>
      registeringOf({ code: "c", body: new TextEncoder().encode(body) }, keys.secret, at);

    for (const body of [
      "pedido=p&nome=x",
      "chave=&pedido=p&nome=x",
      `chave=outra&chave=${keys.secret}&pedido=p&nome=x`,
      "chave=invented-secret-of-this-ru",
    ]) {
      expect(posted(body)).toEqual({ ok: false, refusal: notFromHere });
    }
    expect(posted(`chave=${keys.secret}&chave=outra&pedido=p&pedido=q&nome=x&nome=y`)).toEqual({
      ok: true,
      value: { action: "register", code: "c", id: "p", name: "x", at },
    });
  });

  it("refuses with 400 a form with no nome, or a pedido empty or longer than 100 characters, and takes an empty nome", () => {
    const malformed = { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." };
    const posted = (fields: Readonly<Record<string, string>>) =>
      registeringOf(
        {
          code: "c",
          body: new TextEncoder().encode(new URLSearchParams({ chave: keys.secret, ...fields }).toString()),
        },
        keys.secret,
        at,
      );

    for (const fields of [
      { pedido: "p" },
      { nome: "x" },
      { pedido: "", nome: "x" },
      { pedido: "p".repeat(101), nome: "x" },
    ]) {
      expect(posted(fields)).toEqual({ ok: false, refusal: malformed });
    }
    expect(posted({ pedido: "😀".repeat(100), nome: "" })).toEqual({
      ok: true,
      value: { action: "register", code: "c", id: "😀".repeat(100), name: "", at },
    });
  });
});

describe("accept-no-raw-ids-on-screen: no page of a registration shows its proposal's id, the person's or an entry's key", () => {
  it(
    "shows none on the person's page, the decision's, the list of what was decided, and once undone the question and the entry's page",
    async () => {
      const { after } = register(streetKeys.quiet, street(), { nome: "Vizinha" });
      const undone = decided(after, undo("registered:pedido-1", 2));
      const person = `/pessoas/${codeOf(`p:${personIdOf(streetKeys.quiet)}`)}`;
      const decision = `/conferir/${codeOf("registered:pedido-1")}`;
      const pages = [
        await get(`${person}?feito=registrada`, after),
        await get(decision, after),
        await get("/conferir?tipo=decididas", after),
        await get("/pessoas", after),
        await get(decision, undone.ok ? undone.value : after),
        await get(entryAt(streetKeys.quiet), undone.ok ? undone.value : after),
      ];

      expect(pages.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200, 200]);
      for (const { body } of pages) {
        expect(String(body).replace(/<[^>]*>/g, " ")).not.toMatch(
          /person:|registered:|pedido-|[pna]:\{|whatsapp|5500000000/,
        );
      }
      expect(String(pages[0]?.body)).toContain("Registrada.");
    },
    walkTimeout,
  );
});

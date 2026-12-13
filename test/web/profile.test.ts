import { request } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import { defaultProfile, type Profile } from "../../src/core/profile.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { openStore, type Store } from "../../src/store/store.ts";
import { profilingAnswer, profilingOf, saved } from "../../src/web/profiling.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { type Running, serve } from "../../src/web/server.ts";
import { codeOf, keys, mainOf } from "./support.ts";

// The page Perfil do negócio and its form, over invented records: a business with no own record yet, and one whose own
// record is an invented name. Every word is invented or among those offered.

const view: View = {
  business: undefined,
  file: async () => ({ ok: false, refusal: undefined }),
  today: "2026-01-10",
  keys,
};

const prumo = (): Records => ({
  ...emptyRecords,
  people: [{ id: ownSide, name: "Prumo <Reformas>", identifiers: [] }],
});

const services: Profile = { work: { singular: "serviço", plural: "serviços", gender: "m" } };
const lessons: Profile = { work: { singular: "aula particular", plural: "aulas particulares", gender: "f" } };

/** The page at `address` of `records`, whole. */
const pageAt = async (address: string, records: Records = emptyRecords) => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(records, view, { method: "GET", path, query });
};

/** What the main element of the page at `address` holds, without icons. */
const mainAt = async (address: string, records: Records = emptyRecords) =>
  mainOf(String((await pageAt(address, records)).body));

/** A card of the group, as the page draws it, its radio checked when `checked`. */
const card = (value: string, label: string, line: string, checked = false) =>
  `<label class="work-choice"><input type="radio" name="palavra" value="${value}"${checked ? " checked" : ""}>` +
  `<span class="work-label">${label}</span><span class="work-line">${line}</span></label>`;

/** The cards of the words offered, `chosen` checked. */
const presetCards = (chosen: string | undefined) =>
  [
    ["obras", "Obras e reformas", "uma obra, várias obras"],
    ["encomendas", "Encomendas", "uma encomenda, várias encomendas"],
    ["atendimentos", "Atendimentos", "um atendimento, vários atendimentos"],
    ["serviços", "Serviços", "um serviço, vários serviços"],
    ["projetos", "Projetos", "um projeto, vários projetos"],
    ["turmas", "Turmas e aulas", "uma turma, várias turmas"],
    ["pedidos", "Pedidos de clientes", "um pedido, vários pedidos"],
  ]
    .map(([value = "", label = "", line = ""]) => card(value, label, line, value === chosen))
    .join("");

/** The fields of `Outro`, holding `singular`, `plural` and `gender`, each in `faults` marked with its line. */
function otherFields(
  singular = "",
  plural = "",
  gender: string | undefined = undefined,
  faults: readonly string[] = [],
): string {
  const marked = (name: string) =>
    faults.includes(name) ? ` aria-invalid="true" aria-describedby="${name}-erro"` : "";
  const line = (name: string, words: string) =>
    faults.includes(name) ? `<p class="field-error" id="${name}-erro">${words}</p>` : "";
  const field = (name: string, label: string, value: string) =>
    `<div class="field"><label for="${name}">${label}</label><input class="input text" type="text" id="${name}" ` +
    `name="${name}" value="${value}"${marked(name)}>${line(name, "Escreva a palavra, só com letras.")}</div>`;
  const choice = (value: string, label: string) =>
    `<label class="choice"><input type="radio" name="genero" value="${value}"${gender === value ? " checked" : ""}>` +
    `${label}</label>`;
  return (
    `<div class="other-fields"><div class="pair">${field("singular", "Um(a)", singular)}` +
    `${field("plural", "Vários(as)", plural)}</div><fieldset class="choices"${marked("genero")}><legend>A palavra é</legend>` +
    `${choice("f", "feminina (a obra)")}${choice("m", "masculina (o serviço)")}` +
    `${line("genero", "Escolha se a palavra é feminina ou masculina.")}</fieldset></div>`
  );
}

/** The sample of the screens, its three sentences. */
const sample = (...sentences: readonly string[]) =>
  '<section class="sample" aria-labelledby="amostra"><h2 id="amostra">Como fica nas telas, com a palavra salva</h2>' +
  `<ul>${sentences.map((each) => `<li>${each}</li>`).join("")}</ul></section>`;

const feminineSample = sample("Nenhuma obra ainda.", "Ver na obra", "2 recibos lidos desta obra esperam sua decisão.");

const head =
  '<h1>Perfil do negócio</h1><p class="lead">A estrutura é a mesma para qualquer negócio. Aqui você escolhe as ' +
  "palavras do seu.</p>";

const noOwnRecord =
  '<section class="sheet appears" aria-labelledby="aparece"><h2 id="aparece">Como seu negócio aparece</h2>' +
  '<p class="appears-none">Ainda não dissemos quem é você: responda «Sou eu» em Pessoas ou em Quem é quem.</p>' +
  '<a href="/pessoas">Ir para Pessoas</a></section>';

/** The form as the page draws it, with `cards`, its fields of `Outro` and `sampled`. */
const form = (cards: string, sampled: string) =>
  `<form class="sheet profile-form" method="post" action="/perfil">` +
  `<input type="hidden" name="chave" value="${keys.secret}"><fieldset class="work-cards">` +
  `<legend>Como você chama um trabalho</legend><div class="work-grid">${cards}</div></fieldset>${sampled}` +
  '<button class="btn primary">Salvar</button></form>';

const otherCard = (checked: boolean, fields: string) =>
  `<div class="work-card other">${card("outro", "Outro", "uma palavra sua", checked)}${fields}</div>`;

describe("accept-profile-page: Perfil do negócio shows how the business appears and what it calls a piece of work", () => {
  it("shows, for the default, its title, that it has no own record yet, the words offered with obra chosen, Outro empty, the sample and Salvar", async () => {
    const answer = await pageAt("/perfil");

    expect(answer.status).toBe(200);
    expect(String(answer.body)).toContain("<title>Perfil do negócio · Work Ledger</title>");
    expect(await mainAt("/perfil")).toBe(
      `<main id="conteudo">${head}${noOwnRecord}` +
        form(`${presetCards("obras")}${otherCard(false, otherFields())}`, feminineSample) +
        initialSettings +
        "</main>",
    );
  });

  it("names the business's own record, as text, with a link to its page", async () => {
    expect(await mainAt("/perfil", prumo())).toContain(
      '<section class="sheet appears" aria-labelledby="aparece"><h2 id="aparece">Como seu negócio aparece</h2>' +
        `<p class="appears-name">Prumo &lt;Reformas&gt;</p><a href="/pessoas/${codeOf(`p:${ownSide}`)}">` +
        "Ver como você aparece</a></section>",
    );
  });

  it("chooses the card of a word offered that is kept, and draws the sample from it", async () => {
    const page = await mainAt("/perfil", { ...emptyRecords, profile: services });

    expect(page).toContain(
      `<legend>Como você chama um trabalho</legend><div class="work-grid">${presetCards("serviços")}`,
    );
    expect(page).toContain(`${otherCard(false, otherFields())}</div></fieldset>`);
  });

  it("draws the sample from a masculine word kept, its articles agreeing", async () => {
    expect(await mainAt("/perfil", { ...emptyRecords, profile: services })).toContain(
      sample("Nenhum serviço ainda.", "Ver no serviço", "2 recibos lidos deste serviço esperam sua decisão."),
    );
  });

  it.each<[string, Profile["work"]]>([
    ["for one", { singular: "obrinha", plural: "obras", gender: "f" }],
    ["for many", { singular: "obra", plural: "obrinhas", gender: "f" }],
    ["of gender", { singular: "obra", plural: "obras", gender: "m" }],
  ])("chooses Outro for a word kept that differs from one offered only in its word %s", async (_what, work) => {
    const page = await mainAt("/perfil", { ...emptyRecords, profile: { work } });

    expect(page).toContain(
      `${presetCards(undefined)}${otherCard(true, otherFields(work.singular, work.plural, work.gender))}`,
    );
  });

  it("chooses Outro for a word kept that is none offered, its fields holding it and its gender", async () => {
    const page = await mainAt("/perfil", { ...emptyRecords, profile: lessons });

    expect(page).toContain(
      `${presetCards(undefined)}${otherCard(true, otherFields("aula particular", "aulas particulares", "f"))}`,
    );
    expect(page).toContain(
      sample(
        "Nenhuma aula particular ainda.",
        "Ver na aula particular",
        "2 recibos lidos desta aula particular esperam sua decisão.",
      ),
    );
  });

  it("says Perfil salvo. in the line of what was just done, with no undo, only when the address says so", async () => {
    const done = '<div class="done-line" role="status"><span>Perfil salvo.</span></div>';

    expect(await mainAt("/perfil?feito=salvo")).toBe(
      `<main id="conteudo">${head}${done}${noOwnRecord}` +
        form(`${presetCards("obras")}${otherCard(false, otherFields())}`, feminineSample) +
        initialSettings +
        "</main>",
    );
    for (const query of ["", "?feito=salva", "?feito=", "?salvo"]) {
      expect(await mainAt(`/perfil${query}`)).not.toContain("done-line");
    }
  });
});

const secret = keys.secret;
const bodyOf = (fields: Readonly<Record<string, string>>) =>
  new TextEncoder().encode(new URLSearchParams(fields).toString());

describe("accept-profile-page: the form gives a word offered, or the word typed under Outro", () => {
  it.each<[string, Readonly<Record<string, string>>, Profile["work"]]>([
    [
      "a word offered",
      { chave: secret, palavra: "encomendas" },
      { singular: "encomenda", plural: "encomendas", gender: "f" },
    ],
    [
      "a word offered, whatever Outro holds",
      { chave: secret, palavra: "serviços", singular: "1", plural: "", genero: "x" },
      { singular: "serviço", plural: "serviços", gender: "m" },
    ],
    ["the default", { chave: secret, palavra: "obras" }, { singular: "obra", plural: "obras", gender: "f" }],
    [
      "the word typed under Outro, as it is kept",
      { chave: secret, palavra: "outro", singular: " Aula  Particular ", plural: "AULAS particulares", genero: "f" },
      { singular: "aula particular", plural: "aulas particulares", gender: "f" },
    ],
  ])("reads %s", (_what, fields, work) => {
    expect(profilingOf(bodyOf(fields), secret)).toEqual({ ok: true, value: { ok: true, value: work } });
  });

  it("takes each field by its first value", () => {
    const body = new TextEncoder().encode(
      `chave=${secret}&palavra=outro&palavra=obras&singular=turma&singular=x1&plural=turmas&plural=&genero=f&genero=x`,
    );

    expect(profilingOf(body, secret)).toEqual({
      ok: true,
      value: { ok: true, value: { singular: "turma", plural: "turmas", gender: "f" } },
    });
  });

  it.each<[string, Readonly<Record<string, string>>, readonly string[]]>([
    ["a blank word for one", { singular: " ", plural: "aulas", genero: "f" }, ["singular"]],
    ["a word for many with a digit", { singular: "aula", plural: "aulas2", genero: "m" }, ["plural"]],
    ["no gender chosen", { singular: "aula", plural: "aulas" }, ["gender"]],
    ["a gender that is neither", { singular: "aula", plural: "aulas", genero: "n" }, ["gender"]],
    ["nothing typed", { singular: "", plural: "" }, ["singular", "plural", "gender"]],
  ])("refuses Outro with %s, keeping what was typed", (_what, fields, faults) => {
    const typed = { singular: "", plural: "", ...fields };

    expect(profilingOf(bodyOf({ chave: secret, palavra: "outro", ...fields }), secret)).toEqual({
      ok: true,
      value: {
        ok: false,
        refusal: { choice: "outro", singular: typed.singular, plural: typed.plural, gender: fields["genero"], faults },
      },
    });
  });

  it.each<[string, Readonly<Record<string, string>>]>([
    ["no card chosen", { chave: secret }],
    ["a card that is none of the page's", { chave: secret, palavra: "obra" }],
    [
      "a card that is none of the page's, with the fields of Outro",
      { chave: secret, palavra: "outra", singular: "aula", plural: "aulas", genero: "f" },
    ],
    ["Outro without its word for one", { chave: secret, palavra: "outro", plural: "aulas", genero: "f" }],
    ["Outro without its word for many", { chave: secret, palavra: "outro", singular: "aula", genero: "f" }],
  ])("refuses as malformed a form with %s", (_what, fields) => {
    expect(profilingOf(bodyOf(fields), secret)).toEqual({
      ok: false,
      refusal: { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." },
    });
  });

  it.each<[string, Readonly<Record<string, string>>]>([
    ["no chave", { palavra: "obras" }],
    ["a wrong chave", { chave: `${secret}x`, palavra: "obras" }],
  ])("refuses a form with %s as not from here, before any field is used", (_what, fields) => {
    expect(profilingOf(bodyOf(fields), secret)).toEqual({
      ok: false,
      refusal: { status: 403, type: "text/plain; charset=utf-8", body: "Pedido recusado: não veio desta tela." },
    });
  });
});

describe("accept-profile-page: a word saved is the profile whole; one that cannot be taken is answered 422, saving nothing", () => {
  it("puts the word in the place of the one kept and goes on to the page saying it was saved", () => {
    const outcome = saved(prumo(), { ok: true, value: services.work });

    expect(outcome).toEqual({ ok: true, value: { ...prumo(), profile: services } });
    expect(profilingAnswer(outcome, view)).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: "/perfil?feito=salvo",
    });
  });

  it("answers a word that cannot be taken with 422 and the page holding what was typed, each part at fault marked, as text", async () => {
    const typed = {
      choice: "outro",
      singular: "<b>",
      plural: "aulas",
      gender: undefined,
      faults: ["singular", "gender"],
    } as const;
    const outcome = saved({ ...prumo(), profile: services }, { ok: false, refusal: typed });

    expect(outcome).toEqual({ ok: false, refusal: { records: { ...prumo(), profile: services }, typed } });
    const answer = profilingAnswer(outcome, view);

    expect(answer.status).toBe(422);
    const main = mainOf(String(answer.body));

    expect(main).toContain(
      `${presetCards(undefined)}${otherCard(true, otherFields("&lt;b&gt;", "aulas", undefined, ["singular", "genero"]))}`,
    );
    expect(main).toContain(
      sample("Nenhum serviço ainda.", "Ver no serviço", "2 recibos lidos deste serviço esperam sua decisão."),
    );
    expect(main).not.toContain("done-line");
    expect(String(answer.body)).toContain('<nav aria-label="Principal">');
    expect(String(answer.body)).toContain("Serviços</a></li>");
  });

  it("marks the word for many and the gender chosen as typed", () => {
    const typed = { choice: "outro", singular: "aula", plural: "aulas!", gender: "m", faults: ["plural"] } as const;
    const main = mainOf(String(profilingAnswer(saved(emptyRecords, { ok: false, refusal: typed }), view).body));

    expect(main).toContain(otherCard(true, otherFields("aula", "aulas!", "m", ["plural"])));
  });
});

/** One request to the running application, with the headers given, a header given as `undefined` left out. */
function ask(
  url: string,
  options: {
    readonly method?: string;
    readonly headers?: Readonly<Record<string, string | undefined>>;
    readonly body?: string;
  } = {},
): Promise<{ readonly status: number; readonly location: string | undefined; readonly body: string }> {
  return new Promise((resolve, reject) => {
    const headers = Object.fromEntries(
      Object.entries({
        ...(options.body === undefined ? {} : { "content-length": String(Buffer.byteLength(options.body)) }),
        ...options.headers,
      }).filter((entry): entry is [string, string] => entry[1] !== undefined),
    );
    const sent = request(url, { method: options.method ?? "GET", headers }, (response) => {
      const parts: Buffer[] = [];
      response.on("data", (part: Buffer) => parts.push(part));
      response.on("end", () =>
        resolve({
          status: response.statusCode ?? 0,
          location: response.headers.location,
          body: Buffer.concat(parts).toString("utf8"),
        }),
      );
    });
    sent.on("error", reject);
    sent.end(options.body);
  });
}

const open: { store: Store; running: Running }[] = [];

afterEach(async () => {
  for (const { store, running } of open.splice(0)) {
    await running.close();
    store.close();
  }
});

/** The application serving the invented business with its own record, with the tests' secret. */
async function serving() {
  const store = openStore(":memory:");
  store.change(() => ({ ok: true, value: prumo() }));
  const running = await serve(store, { port: 0, secret });
  open.push({ store, running });
  const own = running.url.slice(0, -1);
  return { store, own };
}

/** A POST of the profile's form with `fields`, as the browser sends it from the page at `own`, `headers` instead. */
const send = (
  own: string,
  fields: Readonly<Record<string, string>>,
  headers: Readonly<Record<string, string | undefined>> = {},
  path = "/perfil",
) =>
  ask(`${own}${path}`, {
    method: "POST",
    headers: {
      origin: own,
      "sec-fetch-site": "same-origin",
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: new URLSearchParams(fields).toString(),
  });

describe("accept-profile-page: the profile is saved from its page, in one transaction, not as a proposal, and every screen uses it from the next request", () => {
  it("saves a word offered, answers 303 to the page saying so, and the screens use it from then on, with no proposal", async () => {
    const { store, own } = await serving();

    expect(await send(own, { chave: secret, palavra: "encomendas" })).toMatchObject({
      status: 303,
      location: "/perfil?feito=salvo",
    });
    expect(store.read()).toEqual({
      ...prumo(),
      profile: { work: { singular: "encomenda", plural: "encomendas", gender: "f" } },
    });
    expect(store.read().proposals).toEqual([]);
    const list = await ask(`${own}/obras`);

    expect(list.body).toContain("<h1>Encomendas</h1>");
    expect(list.body).toContain('<p class="sheet empty">Nenhuma encomenda ainda.</p>');
    expect((await ask(`${own}/perfil?feito=salvo`)).body).toContain("<span>Perfil salvo.</span>");
  });

  it("saves the default again in the place of another word, which is the undo", async () => {
    const { store, own } = await serving();
    await send(own, { chave: secret, palavra: "outro", singular: "aula", plural: "aulas", genero: "f" });

    expect(store.read().profile).toEqual({ work: { singular: "aula", plural: "aulas", gender: "f" } });
    await send(own, { chave: secret, palavra: "obras" });

    expect(store.read()).toEqual({ ...prumo(), profile: defaultProfile });
  });

  it("saves the same form sent twice as the same word, once kept", async () => {
    const { store, own } = await serving();
    const fields = { chave: secret, palavra: "projetos" };

    expect((await send(own, fields)).status).toBe(303);
    expect((await send(own, fields)).status).toBe(303);
    expect(store.read()).toEqual({
      ...prumo(),
      profile: { work: { singular: "projeto", plural: "projetos", gender: "m" } },
    });
  });

  it("draws the cards in as many columns as fit and one on a phone, the chosen one marked with the accent", async () => {
    const rules = String((await pageAt("/estilo.css")).body);
    const phone = /@media \(max-width: 600px\) \{([\s\S]*?)\n\}/.exec(rules)?.[1] ?? "";

    expect(rules).toContain(
      "\n.work-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }",
    );
    expect(rules).toContain(
      "\n.work-choice:has(input:checked) { background: var(--accent-soft); border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }",
    );
    expect(rules).toContain("\n.work-card.other { grid-column: 1 / -1;");
    expect(phone).toContain("\n  .work-grid { grid-template-columns: minmax(0, 1fr); }");
    expect(phone).toContain("\n  .profile-form > .btn.primary { justify-self: stretch; }");
  });

  it("answers a word that cannot be taken with 422 and the page holding it, saving nothing", async () => {
    const { store, own } = await serving();
    const answer = await send(own, { chave: secret, palavra: "outro", singular: "aula", plural: "", genero: "m" });

    expect(answer.status).toBe(422);
    expect(answer.body).toContain('<p class="field-error" id="plural-erro">Escreva a palavra, só com letras.</p>');
    expect(store.read()).toEqual(prumo());
  });

  it.each<[string, Readonly<Record<string, string | undefined>>, Readonly<Record<string, string>>, number]>([
    ["with no Origin", { origin: undefined }, { chave: secret, palavra: "turmas" }, 403],
    ["from another site", { origin: "http://example.com" }, { chave: secret, palavra: "turmas" }, 403],
    [
      "a browser says comes from another site",
      { "sec-fetch-site": "cross-site" },
      { chave: secret, palavra: "turmas" },
      403,
    ],
    ["with a wrong chave", {}, { chave: `${secret}x`, palavra: "turmas" }, 403],
    ["that is no form", { "content-type": "text/plain" }, { chave: secret, palavra: "turmas" }, 415],
    ["too large", {}, { chave: secret, palavra: "turmas", x: "x".repeat(4096) }, 413],
    ["malformed", {}, { chave: secret, palavra: "turma" }, 400],
  ])("accept-decide-only-from-own-page: refuses a form %s, writing nothing", async (_what, headers, fields, status) => {
    const { store, own } = await serving();

    expect((await send(own, fields, headers)).status).toBe(status);
    expect(store.read()).toEqual(prumo());
  });

  it.each(["PUT", "DELETE"])(
    "accept-decide-nothing-else-writes: refuses %s to the page with 405, writing nothing",
    async (method) => {
      const { store, own } = await serving();

      expect((await ask(`${own}/perfil`, { method })).status).toBe(405);
      expect(store.read()).toEqual(prumo());
    },
  );

  it("accept-decide-nothing-else-writes: refuses the profile's form sent to another address with 405, and never writes on a GET", async () => {
    const { store, own } = await serving();

    expect((await send(own, { chave: secret, palavra: "turmas" }, {}, "/perfil/")).status).toBe(405);
    expect((await ask(`${own}/perfil?chave=${secret}&palavra=turmas`)).status).toBe(200);
    expect(store.read()).toEqual(prumo());
  });
});

const settingsFields = {
  chave: secret,
  palavra: "preferencias",
  cliente: "  Responsável ",
  fechamento: "Acerto   de sexta",
  ritmo: "week",
  staged: "sim",
  tab: "sim",
  agenda: "sim",
  team: "sim",
};
const settings = {
  client: "responsável",
  closing: "Acerto de sexta",
  rhythm: "week",
  shapes: ["staged", "tab"],
  agenda: true,
  team: true,
  costs: false,
};

describe("accept-business-settings: the owner can change words, agreement shapes, modules and closing rhythm independently of work", () => {
  it("saves and edits preferences without losing a work word or altering the ledger", async () => {
    const { store, own } = await serving();
    const before = store.read();
    expect(await send(own, settingsFields)).toMatchObject({ status: 303, location: "/perfil?feito=salvo" });
    expect(store.read()).toEqual({ ...before, profile: { ...before.profile, settings } });
    const page = (await ask(`${own}/perfil`)).body;
    expect(page).toContain('name="cliente" value="responsável"');
    expect(page).toContain('name="fechamento" value="Acerto de sexta"');
    expect(page).toContain('<option value="week" selected>Semana</option>');
    expect(page).toContain('name="staged" value="sim" checked>Em etapas');
    expect(page).toContain('name="tab" value="sim" checked>Conta');
    expect(page).toContain('name="agenda" value="sim" checked>Agenda');
    expect(page).toContain('name="team" value="sim" checked>Pagamentos à equipe');
    expect(page).toContain('name="costs" value="sim">Custos repassados');
    expect(page).toContain('name="single" value="sim">Único');
    await send(own, { chave: secret, palavra: "serviços" });
    expect(store.read().profile).toEqual({ ...services, settings });
    expect((await ask(`${own}/combinados`)).body).toContain("A receber de cada responsável e a pagar a fornecedores.");
    expect((await send(own, { ...settingsFields, ritmo: "month", costs: "sim", agenda: "", team: "" })).status).toBe(
      303,
    );
    expect(store.read().profile).toEqual({
      ...services,
      settings: { ...settings, rhythm: "month", costs: true, agenda: false, team: false },
    });
  });
  it("rejects invalid words, missing fields, unknown rhythms and unauthorized writes", async () => {
    const { store, own } = await serving();
    const before = store.read();
    for (const change of [{ cliente: "<X>" }, { fechamento: "123" }, { ritmo: "hora" }]) {
      expect((await send(own, { ...settingsFields, ...change })).status).toBe(400);
    }
    for (const field of ["cliente", "fechamento", "ritmo"]) {
      const form: Record<string, string> = { ...settingsFields };
      delete form[field];
      expect((await send(own, form)).status).toBe(400);
    }
    expect((await send(own, { ...settingsFields, chave: "wrong" })).status).toBe(403);
    expect(store.read()).toEqual(before);
  });
});

const initialSettings = (() => {
  const word = (name: string, label: string) =>
    `<label class="field">${label}<input class="input text" name="${name}" value="${name === "cliente" ? name : label}" maxlength="30" pattern="[\\p{L} \\-]*\\p{L}[\\p{L} \\-]*" required></label>`;
  const choice = (key: string, name: string, checked = false) =>
    `<label class="choice"><input type="checkbox" name="${key}" value="sim"${checked ? " checked" : ""}>${name}</label>`;
  return (
    '<form class="sheet profile-form" method="post" action="/perfil">' +
    `<input type="hidden" name="chave" value="${keys.secret}"><input type="hidden" name="palavra" value="preferencias">` +
    '<h2>Como você trabalha</h2><div class="pair">' +
    word("cliente", "Cliente") +
    word("fechamento", "Fechamento") +
    '</div><fieldset class="choices"><legend>Formas de combinado em uso</legend><div class="work-grid">' +
    choice("single", "Único", true) +
    choice("staged", "Em etapas") +
    choice("recurring", "Mensal") +
    choice("tab", "Conta") +
    choice("pack", "Pacote") +
    choice("pool", "Rateio") +
    '</div></fieldset><fieldset class="choices"><legend>Módulos</legend>' +
    choice("agenda", "Agenda") +
    choice("costs", "Custos repassados", true) +
    choice("team", "Pagamentos à equipe", true) +
    '</fieldset><label class="field">Ritmo de fechamento<select class="input" name="ritmo">' +
    '<option value="day">Dia</option><option value="week">Semana</option><option value="fortnight">Quinzena</option><option value="month">Mês</option><option value="job" selected>Por trabalho</option>' +
    '</select></label><button class="btn primary">Salvar preferências</button></form>'
  );
})();

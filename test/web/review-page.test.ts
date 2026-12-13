import { describe, expect, it } from "vitest";
import { emptyBank, type Movement } from "../../src/core/bank.ts";
import { ownSide, type Payment } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import type { Identifier, Person } from "../../src/core/people.ts";
import { type Change, type Command, decide, type Proposal, type ProposalState } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { allocation, bought, owed, paid, reais, weekMovements } from "../core/support.ts";
import { perTest } from "../per-test.ts";
import { bankOf, invented, week } from "./money-support.ts";
import {
  codeOf,
  contents,
  friday,
  holding,
  itemProposal,
  keys,
  mainOf,
  png,
  proposedItem,
  walkTimeout,
} from "./support.ts";

// A conferir over the invented Friday: its files, what reading them gave, the bank's invented week, and proposals of
// every kind and form made of invented names, numbers and changes.

const name = (value: string): Identifier => ({ kind: "name", value });
const tax = (value: string): Identifier => ({ kind: "tax-number", value });
const chat = (value: string): Identifier => ({ kind: "chat-sender", source: "wacli", value });

/** The invented Friday's sender, under whom the chat appearance is; and one who never wrote. */
const sender = chat("5500000000001@s.whatsapp.net");
const silentSender = chat("5500000000777@s.whatsapp.net");
const cliente = name("cliente inventado");
const deposito = name("deposito exemplo");
const depositoTax = tax("00000000000000");

const fulana: Person = { id: "person:fulana", name: "Fulana Exemplo", identifiers: [name("fulana exemplo")] };

/** A proposal under `id` holding `changes`, in `state`, decided by `decisions`. */
function proposalOf(
  id: string,
  changes: readonly Change[],
  state: ProposalState = "suggested",
  decisions: readonly Command[] = [],
): Proposal {
  return { id, state, version: 1 + decisions.length, changes, decisions };
}

const newPerson = (id: string, person: Person) => proposalOf(id, [{ kind: "record-person", person }]);
const added = (id: string, person: string, identifier: Identifier) =>
  proposalOf(id, [{ kind: "add-identifier", person, identifier }]);

const evidence = { id: "evidence-2", payment: "transfer", source: "saldo", transaction: "t-2" } as const;

/** The proposals of the queue, in the order they are kept. */
const proposals = {
  gravel: itemProposal(proposedItem(contents.gravel)),
  pair: newPerson("who-is-who:pair", {
    id: "person:cliente",
    name: "Cliente Inventado",
    identifiers: [cliente, deposito],
  }),
  trio: newPerson("who-is-who:trio", {
    id: "person:empreiteiro",
    name: "Empreiteiro Inventado",
    identifiers: [sender, cliente, depositoTax],
  }),
  alone: newPerson("who-is-who:alone", { id: "person:cliente", name: "Cliente Inventado", identifiers: [cliente] }),
  known: added("who-is-who:known", fulana.id, sender),
  silent: added("who-is-who:silent", fulana.id, silentSender),
  nobody: added("who-is-who:nobody", "person:sicrano", tax("11111111111")),
  relink: proposalOf("relink:transfer", [{ kind: "relink-bank-evidence", evidence, replaces: "evidence-1" }]),
  mixed: proposalOf(
    "mixed",
    [
      { kind: "record-payment", payment: paid("transfer", 800) },
      { kind: "assign-job", payment: "transfer", job: "cozinha" },
      { kind: "withdraw", allocation: "a" },
    ],
    "pending",
  ),
} as const;

/** A decision on the proposal `id`, taken at `at`. */
const decision = (id: string, action: "confirm" | "reject", at: string): Command => ({
  id: `${action}-${at}`,
  proposal: id,
  expectedVersion: 1,
  author: "owner",
  at,
  action,
});

const decided = {
  confirmed: proposalOf(
    "decided:confirmed",
    [{ kind: "assign-job", payment: "transfer", job: "cozinha" }],
    "confirmed",
    [decision("decided:confirmed", "confirm", "2026-12-10T17:05:00.000Z")],
  ),
  corrected: proposalOf("decided:corrected", [{ kind: "withdraw", allocation: "a" }], "corrected", [
    decision("decided:corrected", "confirm", "2026-01-10T02:59:59.000Z"),
  ]),
  rejected: proposalOf("decided:rejected", [{ kind: "withdraw", allocation: "a" }], "rejected", [
    decision("decided:rejected", "reject", "2026-01-09T12:00:00.000Z"),
    decision("decided:rejected", "reject", "not an instant"),
  ]),
  undated: proposalOf("decided:undated", [{ kind: "withdraw", allocation: "a" }], "rejected"),
} as const;

/**
 * The invented Friday with the bank's week, Fulana recorded, and every proposal above, each of `more` in the place of
 * the one of its id or after them all.
 */
const queue = (more: readonly Proposal[] = []): Records => {
  const kept = [...Object.values(proposals), ...Object.values(decided)];
  return {
    ...friday(),
    bank: week(),
    people: [fulana],
    proposals: [
      ...kept.map((proposal) => more.find(({ id }) => id === proposal.id) ?? proposal),
      ...more.filter(({ id }) => !kept.some((proposal) => proposal.id === id)),
    ],
  };
};

/** The answer to a request of `address`, a path and maybe a query, of `records`. */
const ask = (address: string, records: Records = queue(), method = "GET") => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(
    records,
    { business: "Empreiteiro", file: holding({ [contents.gravel]: png }), today: "2026-01-10", keys },
    { method, path, query },
  );
};

const bodyAt = async (address: string, records?: Records) => String((await ask(address, records)).body);
const mainAt = async (address: string, records?: Records) => mainOf(await bodyAt(address, records));

/** The address of the proposal `id` in A conferir, which holds the code of its id, with the query `query`. */
const at = (id: string, query = "") => `/conferir/${codeOf(id)}${query}`;

/** The detail of the page at `address`, without icons. */
const detailAt = async (address: string, records?: Records) => {
  const main = await mainAt(address, records);
  return main.slice(main.indexOf('<section class="q-detail"'), main.indexOf('<nav class="q-list"'));
};

/** The list of the page at `address`, without icons. */
const listAt = async (address: string, records?: Records) => {
  const main = await mainAt(address, records);
  return main.slice(main.indexOf('<nav class="q-list"'), main.indexOf("</main>"));
};

/** A row of the list, without its icon: a link to `href`, its question and its muted line, marked when `current`. */
const row = (href: string, question: string, muted: string, current = false, pending = false) =>
  `<li><a class="q-item" href="${href}"${current ? ' aria-current="true"' : ""}><span class="kind-ic"></span>` +
  `<span class="q-text"><span class="qq">${question}</span><span class="qm">${muted}</span>` +
  `${pending ? later : ""}</span></a></li>`;

/** The muted tag of a proposal left for later. */
const later = '<span class="tag">deixada para depois</span>';

/**
 * The bar of the proposal `id` at `version`, sent to its address with `query`: the hidden fields, then a button for
 * the answers `confirm`, when there is one, and `reject`, and for leaving it for later unless it was already.
 */
const bar = (
  id: string,
  confirm: string | undefined,
  reject: string,
  options: { query?: string; version?: number; pending?: boolean; mine?: boolean } = {},
) => {
  const { query = "", version = 1, pending = false, mine = false } = options;
  return (
    `<form class="q-actions" method="post" action="${at(id, query)}"><input type="hidden" name="versao" ` +
    `value="${version}"><input type="hidden" name="pedido" value="${keys.decisionId}"><input type="hidden" ` +
    `name="chave" value="${keys.secret}">` +
    `${confirm === undefined ? "" : `<button class="btn primary" name="acao" value="confirmar">${confirm}</button>`}` +
    `<button class="btn" name="acao" value="recusar">${reject}</button>` +
    `${mine ? '<button class="btn" name="acao" value="sou-eu">Sou eu</button>' : ""}` +
    `${pending ? "" : '<button class="btn quiet" name="acao" value="depois">Decidir depois</button>'}</form>`
  );
};

/** What the fields of the form that corrects an item hold, as the form sends them. */
type TypedFields = { readonly obra: string; readonly valor: string; readonly data: string; readonly descricao: string };

/** The fields of the form that corrects the gravel's item, filled with what its proposal says. */
const gravelFields: TypedFields = { obra: "cozinha", valor: "480,00", data: "2026-01-14", descricao: "Brita 2 m³" };

/**
 * The disclosure above the bar of the proposal `id` at `version`, closed unless `open`, whose form, sent to its address
 * with `query`, holds `typed` and offers the jobs `known`, a field of `faults` marked with the line `faults` gives it.
 */
const correctionOf = (
  id: string,
  typed: TypedFields = gravelFields,
  options: {
    query?: string;
    version?: number;
    known?: readonly string[];
    open?: boolean;
    faults?: Readonly<Partial<Record<keyof TypedFields, string>>>;
  } = {},
) => {
  const { query = "", version = 1, known = ["cozinha"], open = false, faults = {} } = options;
  const field = (name: keyof TypedFields, label: string, kind: string, more = "") => {
    const fault = faults[name];
    return (
      `<div class="field"><label for="${name}">${label}</label><input ${kind} id="${name}" name="${name}" ` +
      `value="${typed[name]}"${fault === undefined ? "" : ` aria-invalid="true" aria-describedby="${name}-erro"`}>` +
      `${more}${fault === undefined ? "" : `<p class="field-error" id="${name}-erro">${fault}</p>`}</div>`
    );
  };
  return (
    `<details class="disclosure correct"${open ? " open" : ""}><summary>Corrigir antes de confirmar</summary>` +
    `<form class="disclosed correct-form" method="post" action="${at(id, query)}"><input type="hidden" name="versao" ` +
    `value="${version}"><input type="hidden" name="pedido" value="${keys.decisionId}"><input type="hidden" ` +
    `name="chave" value="${keys.secret}">` +
    field(
      "obra",
      "Obra",
      'class="input text" type="text" list="obras" required',
      `<datalist id="obras">${known.map((job) => `<option value="${job}">`).join("")}</datalist>`,
    ) +
    `<div class="pair">${field("valor", "Valor (R$)", 'class="input" type="text" inputmode="decimal" required')}` +
    `${field("data", "Data", 'class="input" type="date"')}</div>` +
    field("descricao", "Descrição", 'class="input text" type="text" maxlength="200" required') +
    '<button class="btn primary" name="acao" value="corrigir">Confirmar com as correções</button></form></details>'
  );
};

/** The line where the bar would be, for a proposal this screen cannot decide. */
const undecidable = '<p class="q-actions none">Esta proposta ainda não pode ser decidida por aqui.</p>';

const nbsp = "\u00a0";

/** Each question of the queue, with its muted line, in order. */
const questions = [
  [proposals.gravel, `Registrar este recibo de R$${nbsp}480,00 em cozinha?`, "Depósito Exemplo Ltda · 14/01/2026"],
  [proposals.pair, "Cliente Inventado e Depósito Exemplo Ltda são a mesma pessoa?", "no banco · nos documentos"],
  [
    proposals.trio,
    "Estes 3 registros são da mesma pessoa, Empreiteiro Inventado?",
    "na conversa · no banco · nos documentos",
  ],
  [proposals.alone, "Registrar Cliente Inventado como uma pessoa?", "no banco"],
  [proposals.known, "Empreiteiro Inventado é Fulana Exemplo?", "na conversa"],
  [proposals.silent, "Quem escreve na conversa é Fulana Exemplo?", "em nenhum registro guardado"],
  [proposals.nobody, "De quem é «11111111111»? A pessoa não está mais registrada.", "em nenhum registro guardado"],
  [proposals.relink, "Religar um pagamento ao banco?", "1 mudança"],
  [proposals.mixed, "Uma proposta com 3 mudanças", "3 mudanças"],
] as const;

/** A chip of the queue, linking to `query`, marked when it is `current`. */
const chip = (query: string, label: string, count: number, current: string | undefined) =>
  `<a href="/conferir${query}"${query === current ? ' aria-current="true"' : ""}>${label}<span class="n">${count}</span></a>`;

/** The chips of the queue, `current` marked: Tudo, each kind that waits, and Decididas. */
const chipsOf = (current: string | undefined) =>
  `<div class="chips" role="group" aria-label="Filtrar decisões">${chip("", "Tudo", 9, current)}` +
  `${chip("?tipo=itens", "Itens de recibos", 1, current)}${chip("?tipo=pessoas", "Quem é quem", 6, current)}` +
  `${chip("?tipo=religar", "Pagamentos a religar", 1, current)}${chip("?tipo=outras", "Outras", 1, current)}` +
  `${chip("?tipo=decididas", "Decididas", 4, current)}</div>`;

/** The chips when nothing waits and `decided` proposals were decided, `current` marked. */
const decidedOnly = (decided: number, current = "") =>
  `<div class="chips" role="group" aria-label="Filtrar decisões">${chip("", "Tudo", 0, current)}` +
  `${chip("?tipo=decididas", "Decididas", decided, current)}</div>`;

describe("accept-review-queue: A conferir lists every proposal that waits as a question, one of them in the detail", () => {
  it("titles the page with the count of what waits, then the chips, then the detail and the list", async () => {
    const main = await mainAt("/conferir");

    expect(main).toMatch(
      /^<main id="conteudo"><h1 class="review-title">A conferir<span class="n">9<\/span><\/h1><div class="chips"/,
    );
    expect(main).toContain(
      `${chipsOf("")}<div class="queue"><section class="q-detail" aria-labelledby="pergunta">` +
        `<h2 class="question" id="pergunta">Registrar este recibo de R$${nbsp}480,00 em cozinha?</h2>`,
    );
    expect(main).toMatch(
      /<\/section><nav class="q-list" aria-label="Decisões que esperam"><ol><li>.*<\/ol><\/nav><\/div><\/main>$/,
    );
  });

  it("lists each proposal that waits, suggested or pending, in the order kept, each a link to itself, the first shown", async () => {
    expect(await listAt("/conferir")).toBe(
      '<nav class="q-list" aria-label="Decisões que esperam"><ol>' +
        questions
          .map(([proposal, question, muted], index) =>
            row(at(proposal.id), question, muted, index === 0, proposal.state === "pending"),
          )
          .join("") +
        "</ol></nav></div>",
    );
  });

  it("marks the proposal of the address as the one in the detail, and only it", async () => {
    const list = await listAt(at(proposals.relink.id));

    expect(list).toContain(row(at(proposals.relink.id), "Religar um pagamento ao banco?", "1 mudança", true));
    expect(list.split('aria-current="true"')).toHaveLength(2);
    expect(await detailAt(at(proposals.relink.id))).toContain(
      '<h2 class="question" id="pergunta">Religar um pagamento ao banco?</h2>',
    );
  });

  it("draws each kind of decision with its icon", async () => {
    const icons = [...(await bodyAt("/conferir")).matchAll(/<span class="kind-ic">(<svg[\s\S]*?<\/svg>)<\/span>/g)].map(
      (match) => match[1],
    );
    const iconIn = (path: string) =>
      `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
    const documents = iconIn(
      '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/>' +
        '<path d="M13.5 3.5V8h4.5M8.5 12h7M8.5 15.5h5"/>',
    );
    const person = iconIn('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>');
    const link = iconIn(
      '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/>' +
        '<path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    );
    const review = iconIn('<path d="M4 6h10M4 12h7M4 18h7"/><path d="m14 16 2.5 2.5L21 13"/>');

    expect(icons).toEqual([documents, person, person, person, person, person, person, link, review]);
  });

  it("says nothing waits, with the check mark, in place of the panes, with no count, and with no chips when nothing was decided either", async () => {
    const records: Records = { ...queue(), proposals: Object.values(decided) };
    const body = await bodyAt("/conferir", records);
    const quiet =
      '<div class="sheet panel"><div class="empty-state"><p class="title">Nada a conferir.</p></div></div></main>';

    expect(mainOf(body)).toBe(`<main id="conteudo"><h1 class="review-title">A conferir</h1>${decidedOnly(4)}${quiet}`);
    expect(await mainAt("/conferir", { ...queue(), proposals: [] })).toBe(
      `<main id="conteudo"><h1 class="review-title">A conferir</h1>${quiet}`,
    );
    expect(body).toContain(
      '<div class="empty-state"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.7 2.7 5-5.2"/></svg><p class="title">',
    );
  });
});

describe("accept-review-filters: the chips list one kind of decision, and every address keeps the kind chosen", () => {
  it("offers Tudo and each kind that waits, with its count, marking the one listed", async () => {
    for (const [query, current] of [
      ["", ""],
      ["?tipo=itens", "?tipo=itens"],
      ["?tipo=pessoas", "?tipo=pessoas"],
      ["?tipo=religar", "?tipo=religar"],
      ["?tipo=outras", "?tipo=outras"],
      ["?tipo=decididas", "?tipo=decididas"],
      ["?tipo=nada", ""],
      ["?tipo=pessoas&tipo=itens", "?tipo=pessoas"],
      ["?tipo=", ""],
    ] as const) {
      expect(await mainAt(`/conferir${query}`)).toContain(chipsOf(current));
    }
  });

  it("leaves out the chip of a kind with nothing waiting", async () => {
    const records: Records = { ...queue(), proposals: [proposals.gravel, proposals.mixed] };

    expect(await mainAt("/conferir", records)).toContain(
      '<div class="chips" role="group" aria-label="Filtrar decisões"><a href="/conferir" aria-current="true">Tudo' +
        '<span class="n">2</span></a><a href="/conferir?tipo=itens">Itens de recibos<span class="n">1</span></a>' +
        '<a href="/conferir?tipo=outras">Outras<span class="n">1</span></a></div>',
    );
  });

  it("lists only the kind chosen, its first in the detail, every row keeping the kind", async () => {
    const people = questions.slice(1, 7);

    expect(await listAt("/conferir?tipo=pessoas")).toBe(
      '<nav class="q-list" aria-label="Decisões que esperam"><ol>' +
        people
          .map(([proposal, question, muted], index) =>
            row(at(proposal.id, "?tipo=pessoas"), question, muted, index === 0),
          )
          .join("") +
        "</ol></nav></div>",
    );
    expect(await detailAt("/conferir?tipo=pessoas")).toContain(`id="pergunta">${people[0]?.[1]}</h2>`);
    expect(await listAt("/conferir?tipo=outras")).toBe(
      '<nav class="q-list" aria-label="Decisões que esperam"><ol>' +
        row(at(proposals.mixed.id, "?tipo=outras"), "Uma proposta com 3 mudanças", "3 mudanças", true, true) +
        "</ol></nav></div>",
    );
  });

  it("keeps the kind on the page of one proposal, whichever kind it is", async () => {
    const list = await listAt(at(proposals.mixed.id, "?tipo=religar"));

    expect(list).toBe(
      '<nav class="q-list" aria-label="Decisões que esperam"><ol>' +
        row(at(proposals.relink.id, "?tipo=religar"), "Religar um pagamento ao banco?", "1 mudança") +
        "</ol></nav></div>",
    );
    expect(await detailAt(at(proposals.mixed.id, "?tipo=religar"))).toContain(
      'id="pergunta">Uma proposta com 3 mudanças</h2>',
    );
  });

  it("says nothing of the kind chosen waits, linking to every kind, and keeps the chips", async () => {
    const records: Records = { ...queue(), proposals: [proposals.gravel] };
    const main = await mainAt("/conferir?tipo=pessoas", records);

    expect(main).toBe(
      '<main id="conteudo"><h1 class="review-title">A conferir<span class="n">1</span></h1>' +
        '<div class="chips" role="group" aria-label="Filtrar decisões"><a href="/conferir">Tudo<span class="n">1</span>' +
        '</a><a href="/conferir?tipo=itens">Itens de recibos<span class="n">1</span></a></div><div class="sheet panel">' +
        '<div class="empty-state"><p><span class="title">Nada deste tipo a conferir.</span> <a href="/conferir">Ver todas' +
        "</a></p></div></div></main>",
    );
  });

  it("shows a proposal asked for in the detail even when nothing of the kind chosen waits, and says so in the list", async () => {
    const records: Records = { ...queue(), proposals: [proposals.gravel] };

    expect(await listAt(at(proposals.gravel.id, "?tipo=outras"), records)).toBe(
      '<nav class="q-list" aria-label="Decisões que esperam"><div class="empty-state"><p><span class="title">Nada deste ' +
        'tipo a conferir.</span> <a href="/conferir">Ver todas</a></p></div></nav></div>',
    );
  });
});

describe("accept-review-item: an item read from a receipt asks to record it, with the reading as evidence", () => {
  it("asks why, then shows the document becoming the item, then what was read and a link to the document", async () => {
    const detail = await detailAt(at(proposals.gravel.id));
    const page = `/documentos/${contents.gravel}`;

    expect(detail).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Registrar este recibo de ' +
        `R$${nbsp}480,00 em cozinha?</h2><section class="q-section"><h3 class="label">Por que estou perguntando</h3>` +
        "<p>Este valor foi lido de um recibo recebido na conversa. Nada foi registrado ainda.</p></section>" +
        '<section class="q-section"><h3 class="label">A proposta</h3><div class="strip"><div class="from">' +
        `<a class="ev-card" href="${page}"><span class="ev-ic"></span><span class="ev-text"><span class="t">Recibo, ` +
        '<span class="amt"><span class="cur">R$ </span>480,00</span></span><span class="m">Depósito Exemplo Ltda, ' +
        '14/01/2026</span></span></a></div><span class="arrow"></span><div class="to"><div class="to-line"><span>Um item ' +
        'de <span class="amt"><span class="cur">R$ </span>480,00</span> em cozinha</span><span class="m">Brita 2 m³</span>' +
        '<span class="m">Depósito Exemplo Ltda · 14/01/2026</span></div></div></div></section><section class="q-section">' +
        `<h3 class="label">As evidências</h3>${await readingOnItsPage()}<p class="open"><a href="${page}">Abrir o ` +
        'documento</a></p><p class="near-line">No banco: ainda não importado para esta data.</p></section>' +
        `${correctionOf(proposals.gravel.id)}${bar(proposals.gravel.id, "Registrar", "Não registrar")}</section>`,
    );
  });

  it("shows what was read as the document's page does, under smaller headings", async () => {
    const read = await readingOnItsPage();

    expect(read).toMatch(/^<section class="sheet"><h4>O que foi lido<\/h4><dl class="fields"><div><dt>Tipo<\/dt>/);
    expect(read).toContain('<section class="sheet table"><h4>Linhas</h4><table>');
    expect(read).toMatch(/<section class="sheet"><h4>Observações<\/h4><p>Nenhuma observação.<\/p><\/section>$/);
    expect(read).not.toContain("<h2>");
  });

  it("draws the document's card with the documents' icon, and the arrow", async () => {
    const body = await bodyAt(at(proposals.gravel.id));

    expect(body).toContain(
      '<span class="ev-ic"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 3.5h7l4 ' +
        '4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/>',
    );
    expect(body).toContain(
      '<span class="arrow"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path d="M4 12h15M13 6l6 6-6 6"/></svg></span>',
    );
  });

  it("says the reading is not kept when the document failed to be read, still linking to it", async () => {
    const sand = itemProposal(proposedItem(contents.sand, { description: "Areia", supplierName: undefined }));
    const detail = await detailAt(at(sand.id), queue([sand]));
    const page = `/documentos/${contents.sand}`;

    expect(detail).toContain(
      `<a class="ev-card" href="${page}"><span class="ev-ic"></span><span class="ev-text"><span class="t">Leitura ` +
        "falhou</span></span></a>",
    );
    expect(detail).toContain(
      '<span class="m">Areia</span><span class="m">14/01/2026</span></div>' +
        '</div></div></section><section class="q-section"><h3 class="label">As evidências</h3><p class="missing">A ' +
        `leitura deste documento não está mais guardada.</p><p class="open"><a href="${page}">Abrir o documento</a></p>`,
    );
  });

  it("says the reading is not kept, with a card that links nowhere, when the document is not kept", async () => {
    const lost = itemProposal(proposedItem(contents.voice, { day: undefined, supplierName: undefined }));
    const detail = await detailAt(at(lost.id), queue([lost]));

    expect(detail).toContain(
      '<div class="from"><div class="ev-card"><span class="ev-ic"></span><span class="ev-text"><span class="t">Documento' +
        '</span><span class="m">leitura não guardada</span></span></div></div>',
    );
    expect(detail).toContain(
      '<span class="m">Brita 2 m³</span></div></div></div></section><section class="q-section"><h3 class="label">As ' +
        'evidências</h3><p class="missing">A leitura deste documento não está mais guardada.</p></section>' +
        `${correctionOf(lost.id, { ...gravelFields, data: "" })}${bar(lost.id, "Registrar", "Não registrar")}</section>`,
    );
    expect(detail).not.toContain("Abrir o documento");
  });

  it("gives the supplier and the day in the list, either when only it is known, else what the item is", async () => {
    const items = [
      proposedItem(contents.sand, { supplierName: undefined }),
      proposedItem(contents.quote, { day: undefined }),
      proposedItem(contents.proof, { day: undefined, supplierName: undefined, description: "Cimento <CP II>" }),
    ].map((item) => itemProposal(item));
    const list = await listAt("/conferir?tipo=itens", { ...queue(), proposals: items });

    expect(list).toContain('<span class="qm">14/01/2026</span>');
    expect(list).toContain('<span class="qm">Depósito Exemplo Ltda</span>');
    expect(list).toContain('<span class="qm">Cimento &lt;CP II&gt;</span>');
  });

  it("takes a total that was not read, and a receiver or day not read, out of the card", async () => {
    const records = queue();
    const readings = records.readings.map((record) =>
      record.hash === contents.gravel && record.state === "read"
        ? {
            ...record,
            reading: {
              ...record.reading,
              total: { state: "unreadable" as const, excerpt: undefined },
              date: { state: "absent" as const },
              receiver: { ...record.reading.receiver, name: { state: "absent" as const } },
            },
          }
        : record,
    );
    const detail = await detailAt(at(proposals.gravel.id), { ...records, readings });

    expect(detail).toContain('<span class="ev-text"><span class="t">Recibo</span></span></a>');
  });
});

/** The gravel's R$ 480,00, gone out at noon in São Paulo of `day` of January 2026 to `counterparty`. */
const gravelPaid = (transaction: string, day: number, counterparty?: string) =>
  invented(transaction, {
    date: `2026-01-${String(day).padStart(2, "0")}T15:00:00.000Z`,
    amount: centavos(480_00),
    direction: "out",
    counterparty,
  });

/** The queue with a bank that kept `movements` over the days `from` to `to` of January 2026 instead of the week. */
const queueBeside = (movements: readonly Movement[], from = "2026-01-01", to = "2026-01-31"): Records => ({
  ...queue(),
  bank: bankOf(movements, { from, to }),
});

/** The line of the bank in the evidence of the gravel's question, of `records`, or nothing when there is none. */
const nearLineOf = async (records: Records) => {
  const detail = await detailAt(at(proposals.gravel.id), records);
  return /<p class="near-line">.*?<\/p>/.exec(detail)?.[0] ?? "";
};

describe("accept-question-near-bank: an item's question says, among its evidence, what the bank has near its document", () => {
  it("counts the movements of the same amount near the document's date, linking to them on its page, after the document's evidence", async () => {
    const page = `/documentos/${contents.gravel}`;
    const one = queueBeside([gravelPaid("a", 14, "Depósito Exemplo")]);
    const three = queueBeside([gravelPaid("a", 12), gravelPaid("b", 14), gravelPaid("c", 17)]);

    expect(await detailAt(at(proposals.gravel.id), one)).toContain(
      `<p class="open"><a href="${page}">Abrir o documento</a></p><p class="near-line">No banco: <a href="${page}` +
        '#no-banco">1 movimento do mesmo valor perto da data.</a></p></section><details class="disclosure correct">',
    );
    expect(await nearLineOf(three)).toBe(
      `<p class="near-line">No banco: <a href="${page}#no-banco">3 movimentos do mesmo valor perto da data.</a></p>`,
    );
    expect(await bodyAt(`${page}`, three)).toContain('<section class="sheet table near" id="no-banco">');
  });

  it("says there is none when the bank covers the days near the date", async () => {
    expect(await nearLineOf(queueBeside([gravelPaid("far", 18), gravelPaid("before", 10)]))).toBe(
      '<p class="near-line">No banco: nenhum movimento do mesmo valor perto da data.</p>',
    );
  });

  it("says the bank was not imported for the date when it covers none of the days or only part of them, or was never imported", async () => {
    const notYet = '<p class="near-line">No banco: ainda não importado para esta data.</p>';

    expect(await nearLineOf(queueBeside([], "2026-01-01", "2026-01-15"))).toBe(notYet);
    expect(await nearLineOf(queueBeside([], "2026-01-01", "2026-01-10"))).toBe(notYet);
    expect(await nearLineOf({ ...queue(), bank: emptyBank })).toBe(notYet);
  });

  it("has no such line when the item's document has no total or no date read, was not read, or is not kept", async () => {
    const records = queueBeside([gravelPaid("a", 14)]);
    const unread = (field: "total" | "date") => ({
      ...records,
      readings: records.readings.map((record) =>
        record.hash === contents.gravel && record.state === "read"
          ? { ...record, reading: { ...record.reading, [field]: { state: "absent" as const } } }
          : record,
      ),
    });
    const sand = itemProposal(proposedItem(contents.sand));
    const lost = itemProposal(proposedItem(contents.voice));

    const ending = (hash: string) =>
      `<p class="open"><a href="/documentos/${hash}">Abrir o documento</a></p></section><details class="disclosure correct">`;
    expect(await nearLineOf(unread("total"))).toBe("");
    expect(await detailAt(at(proposals.gravel.id), unread("total"))).toContain(ending(contents.gravel));
    expect(await nearLineOf(unread("date"))).toBe("");
    expect(await detailAt(at(proposals.gravel.id), unread("date"))).toContain(ending(contents.gravel));
    expect(await detailAt(at(sand.id), { ...records, proposals: [sand] })).toContain(ending(contents.sand));
    expect(await detailAt(at(lost.id), { ...records, proposals: [lost] })).not.toContain("near-line");
  });

  it("changes nothing else of the question: its words, its muted line, the rest of its detail and its buttons", async () => {
    const movements = [gravelPaid("a", 14, "Depósito Exemplo"), gravelPaid("b", 15)];
    const withSome = queueBeside(movements);
    const without = queueBeside(movements.map((each) => ({ ...each, amount: centavos(481_00) })));
    const rest = async (records: Records) =>
      (await detailAt(at(proposals.gravel.id), records)).replace(/<p class="near-line">.*?<\/p>/, "");

    expect(await nearLineOf(withSome)).toContain("2 movimentos");
    expect(await rest(withSome)).toBe(await rest(without));
    expect(await listAt(at(proposals.gravel.id), withSome)).toBe(await listAt(at(proposals.gravel.id), without));
    expect(await detailAt(at(proposals.gravel.id), withSome)).toContain(
      bar(proposals.gravel.id, "Registrar", "Não registrar"),
    );
  });

  it("is decided as it would be without the bank: confirming records the same item, and nothing of the bank", async () => {
    const without = queueBeside([]);
    const withSome = queueBeside([gravelPaid("a", 14, "Depósito Exemplo")]);
    const confirm = (records: Records) =>
      decide(records, decision(proposals.gravel.id, "confirm", "2026-12-10T17:05:00.000Z"));
    const [after, afterWith] = [confirm(without), confirm(withSome)];

    expect(after.ok && afterWith.ok).toBe(true);
    expect(afterWith.ok && afterWith.value.ledger).toEqual(after.ok && after.value.ledger);
    expect(afterWith.ok && afterWith.value.proposals).toEqual(after.ok && after.value.proposals);
  });
});

/**
 * The queue beside two movements near the gravel's receipt, the second of 15 January, and a payment naming the receipt
 * by `fields`, by the business's own side unless they say, linked to that movement unless `linked` is false.
 */
const queuePaid = (fields: Partial<Payment> = {}, linked = true): Records => {
  const records = queueBeside([gravelPaid("a", 14), gravelPaid("b", 15), { ...gravelPaid("c", 16), direction: "in" }]);
  const payment = paid("gravel-paid", 480, {
    payer: ownSide,
    receiver: "person:deposito",
    documents: [contents.gravel],
    ...fields,
  });
  const bankEvidence = linked ? [{ id: "link", payment: payment.id, source: "saldo" as const, transaction: "b" }] : [];
  return { ...records, ledger: { ...records.ledger, payments: [payment], bankEvidence } };
};

describe("accept-question-near-bank: once a payment names the item's document, its line says the document was paid", () => {
  const page = `/documentos/${contents.gravel}`;

  it("says it was paid on the day of its movement, linking to the payment on the document's page, in place of the count", async () => {
    expect(await nearLineOf(queuePaid())).toBe(
      `<p class="near-line">No banco: <a href="${page}#no-banco">pago em 15/01/2026.</a></p>`,
    );
  });

  it("says it was received when the business's own side did not pay it, and leaves the day out with no movement", async () => {
    const received = queuePaid({ payer: "person:cliente", receiver: ownSide });

    expect(await nearLineOf(received)).toBe(
      `<p class="near-line">No banco: <a href="${page}#no-banco">recebido em 15/01/2026.</a></p>`,
    );
    expect(await nearLineOf(queuePaid({}, false))).toBe(
      `<p class="near-line">No banco: <a href="${page}#no-banco">pago.</a></p>`,
    );
  });

  it("says it whatever the bank has near the date, and only of a payment naming that document", async () => {
    const elsewhere = queuePaid({ documents: [contents.sand] });

    expect(await nearLineOf(queuePaid())).not.toContain("movimento");
    expect(await nearLineOf({ ...queuePaid(), bank: bankOf([], { from: "2026-01-01", to: "2026-01-31" }) })).toBe(
      `<p class="near-line">No banco: <a href="${page}#no-banco">pago.</a></p>`,
    );
    expect(await nearLineOf(elsewhere)).toBe(
      `<p class="near-line">No banco: <a href="${page}#no-banco">3 movimentos do mesmo valor perto da data.</a></p>`,
    );
  });

  it("changes nothing else of the question", async () => {
    // The jobs the form that corrects the item offers include the payment's, which has nothing to do with the question.
    const rest = async (records: Records) =>
      (await detailAt(at(proposals.gravel.id), records))
        .replace(/<p class="near-line">.*?<\/p>/, "")
        .replace(/<datalist.*?<\/datalist>/, "");
    const unpaid = { ...queuePaid(), ledger: queue().ledger };

    expect(await rest(queuePaid())).toBe(await rest(unpaid));
    expect(await listAt(at(proposals.gravel.id), queuePaid())).toBe(await listAt(at(proposals.gravel.id), unpaid));
  });
});

/**
 * What was read of the gravel's receipt, as its document's page shows it from the heading "O que foi lido" to the
 * remarks, with the page's headings one level down, as the detail shows it.
 */
async function readingOnItsPage(): Promise<string> {
  const page = mainOf(await bodyAt(`/documentos/${contents.gravel}`));
  const from = page.indexOf('<section class="sheet"><h2>O que foi lido</h2>');
  const remarks = page.indexOf("<h2>Observações</h2>", from);
  const to = page.indexOf("</section>", remarks) + "</section>".length;
  return page.slice(from, to).replaceAll("<h2>", "<h4>").replaceAll("</h2>", "</h4>");
}

describe("accept-review-who-is-who: who is who shows where the names and numbers appear, and what one person would hold", () => {
  it("asks whether two names are one person, showing each appearance becoming one person and the evidence", async () => {
    expect(await detailAt(at(proposals.pair.id))).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Cliente Inventado e ' +
        'Depósito Exemplo Ltda são a mesma pessoa?</h2><section class="q-section"><h3 class="label">Por que estou ' +
        "perguntando</h3><p>Os nomes são parecidos ou apareceram juntos num documento. Nomes sozinhos não provam quem é " +
        'quem: por isso a pergunta.</p></section><section class="q-section"><h3 class="label">A proposta</h3>' +
        '<div class="strip"><div class="from"><div class="ev-card"><span class="ev-ic"></span><span class="ev-text">' +
        '<span class="t">No banco</span><span class="m">Cliente Inventado</span><span class="m">2 movimentos: entrou ' +
        '<span class="amt"><span class="cur">R$ </span>5.800,00</span></span></span></div><div class="ev-card"><span class="ev-ic"></span><span class="ev-text">' +
        '<span class="t">Nos documentos</span><span class="m">Depósito Exemplo Ltda</span><span class="m">3 documentos, ' +
        'como recebedor</span></span></div></div><span class="arrow"></span><div class="to">' +
        '<div class="to-line"><span>Uma pessoa: Cliente Inventado</span><ul class="ids"><li>nome «cliente inventado»' +
        '</li><li>nome «deposito exemplo»</li></ul></div></div></div></section><section class="q-section">' +
        '<h3 class="label">As evidências</h3><ul class="facts"><li><span class="where"><strong>No banco</strong>, como ' +
        "Cliente Inventado</span><span>Em 09/01/2026</span><span>Escrito como «Cliente Inventado»</span></li><li>" +
        '<span class="where"><strong>Nos documentos</strong>, como Depósito Exemplo Ltda</span><span>' +
        `<a href="/documentos/${contents.gravel}">Recibo, <span class="amt"><span class="cur">R$ </span>480,00</span>` +
        `</a></span><span><a href="/documentos/${contents.quote}">Orçamento, <span class="amt">` +
        '<span class="cur">R$ </span>480,00</span></a></span><span>' +
        `<a href="/documentos/${contents.late}">Comprovante de pagamento, <span class="amt"><span class="cur">R$ </span>` +
        "480,00</span></a></span></li></ul></section>" +
        `${bar(proposals.pair.id, "Sim, é a mesma pessoa", "Não é a mesma pessoa", { mine: true })}</section>`,
    );
  });

  it("names the chat by what the sender was shown as, with the messages and the days, never by the sender's id", async () => {
    const detail = await detailAt(at(proposals.trio.id));

    expect(detail).toContain(
      '<div class="ev-card"><span class="ev-ic"></span><span class="ev-text"><span class="t">Na conversa</span>' +
        '<span class="m">Empreiteiro Inventado</span><span class="m">5 mensagens</span></span></div>',
    );
    expect(detail).toContain(
      '<span>Uma pessoa: Empreiteiro Inventado</span><ul class="ids"><li>quem escreve na conversa</li><li>nome «cliente ' +
        "inventado»</li><li>CPF ou CNPJ 00000000000000</li></ul>",
    );
    expect(detail).toContain(
      '<li><span class="where"><strong>Na conversa</strong>, como Empreiteiro Inventado</span><span>Em 09/01/2026</span>' +
        "</li>",
    );
    for (const proposal of [proposals.trio, proposals.known, proposals.silent]) {
      const body = await bodyAt(at(proposal.id));
      expect(body).not.toContain("5500000000001");
      expect(body).not.toContain("5500000000777");
      expect(body).not.toContain("whatsapp");
    }
  });

  it("asks whether someone recorded is also who wrote in the chat, showing what they would hold too", async () => {
    const detail = await detailAt(at(proposals.known.id));

    expect(detail).toContain('id="pergunta">Empreiteiro Inventado é Fulana Exemplo?</h2>');
    expect(detail).toContain(
      '<div class="to-line"><span>Fulana Exemplo passa a ter também:</span><ul class="ids"><li>quem escreve na conversa' +
        "</li></ul></div>",
    );
  });

  it("asks whose an identifier is when its person is no longer recorded, never naming them by their id, offering only to dismiss it", async () => {
    expect(await detailAt(at(proposals.nobody.id))).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">De quem é ' +
        '«11111111111»? A pessoa não está mais registrada.</h2><section class="q-section"><h3 class="label">Por que ' +
        "estou perguntando</h3><p>Esta pergunta dava este nome ou número a uma pessoa que foi retirada. Dispense a " +
        "pergunta; se a pessoa voltar a ser registrada, ela pode ser respondida.</p></section>" +
        '<section class="q-section"><h3 class="label">A proposta</h3><div class="strip"><div class="from">' +
        '<p class="m">Nada do que foi importado traz estes nomes ou números.</p></div><span class="arrow"></span>' +
        '<div class="to"><div class="to-line"><span>A pessoa não está mais registrada.</span></div></div></div>' +
        '</section><section class="q-section"><h3 class="label">As evidências</h3><p class="m">Nenhuma evidência ' +
        `guardada.</p></section>${bar(proposals.nobody.id, undefined, "Dispensar")}</section>`,
    );
  });

  it("asks it by the first name the appearances show when they show one", async () => {
    const gone = added("who-is-who:gone", "person:sicrano", cliente);

    expect(await detailAt(at(gone.id), queue([gone]))).toContain(
      '<h2 class="question" id="pergunta">De quem é «Cliente Inventado»? A pessoa não está mais registrada.</h2>',
    );
  });

  it("reads and answers as identifiers for someone again once the person is recorded again, whatever the proposal's history", async () => {
    const sicrano: Person = { id: "person:sicrano", name: "Sicrano Exemplo", identifiers: [name("sicrano exemplo")] };
    const undone = decidedAs(proposals.nobody, "suggested", [
      pressed(proposals.nobody.id, "reject"),
      pressed(proposals.nobody.id, "undo", "owner", "x"),
    ]);
    for (const proposal of [proposals.nobody, undone]) {
      const records: Records = { ...queue([proposal]), people: [fulana, sicrano] };
      const detail = await detailAt(at(proposal.id), records);

      expect(detail).toContain('<h2 class="question" id="pergunta">11111111111 é Sicrano Exemplo?</h2>');
      expect(detail).toContain("<span>Sicrano Exemplo passa a ter também:</span>");
      expect(detail).toContain("<p>Os nomes são parecidos ou apareceram juntos num documento.");
      expect(detail).toContain(bar(proposal.id, "Sim, é Sicrano Exemplo", "Não é", { version: proposal.version }));
      expect(await detailAt(at(proposal.id), queue([proposal]))).toContain(
        bar(proposal.id, undefined, "Dispensar", { version: proposal.version }),
      );
    }
  });

  it("draws each place with its icon", async () => {
    const body = await bodyAt(at(proposals.trio.id));
    const marks = [
      ...body.matchAll(
        /<span class="ev-ic"><svg[^>]*>([\s\S]*?)<\/svg><\/span><span class="ev-text"><span class="t">([^<]*)/g,
      ),
    ].map((match) => [match[2], match[1]]);

    expect(marks).toEqual([
      [
        "Na conversa",
        '<path d="M5 18.5V6.8A1.8 1.8 0 0 1 6.8 5h10.4A1.8 1.8 0 0 1 19 6.8v7.4a1.8 1.8 0 0 1-1.8 1.8H8.5z"/>' +
          '<path d="M9 9.5h6M9 12.5h4"/>',
      ],
      ["No banco", '<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M5 10v7.5M9.5 10v7.5M14.5 10v7.5M19 10v7.5M3.5 20h17"/>'],
      [
        "Nos documentos",
        '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/>' +
          '<path d="M13.5 3.5V8h4.5M8.5 12h7M8.5 15.5h5"/>',
      ],
    ]);
  });
});

/** Every kind of change there is, in one proposal. */
const everyChange = (): readonly Change[] => {
  const identifier = name("deposito exemplo");
  return [
    { kind: "record-item", item: bought("gravel-receipt", 480) },
    { kind: "record-payment", payment: paid("transfer", 800) },
    { kind: "record-obligation", obligation: owed("stage", 500) },
    { kind: "allocate", allocation: allocation(paid("transfer", 800), owed("stage", 500), 500) },
    { kind: "assign-job", payment: "transfer", job: "cozinha" },
    { kind: "withdraw", allocation: "a" },
    { kind: "refund", refund: { id: "back", payment: "transfer", amount: reais(100) } },
    { kind: "link-bank-evidence", evidence },
    { kind: "relink-bank-evidence", evidence, replaces: "earlier" },
    { kind: "record-person", person: { id: "depot", name: "Depósito", identifiers: [identifier] } },
    { kind: "add-identifier", person: "depot", identifier },
    { kind: "remove-identifier", person: "depot", identifier },
    { kind: "rename-person", person: "depot", replaces: "Depósito", name: "Depósito Exemplo" },
  ];
};

/**
 * The queue with Fulana holding the sender of the invented Friday, whose messages then show no name, and one more
 * message, from a sender never recorded who shows no name either.
 */
const nameless = (): Records => {
  const records = queue();
  const { observations } = records.conversations;
  const [first] = observations;
  const unnamed = observations.map((each) => ({ ...each, message: { ...each.message, senderName: undefined } }));
  const stranger =
    first === undefined
      ? []
      : [
          {
            ...first,
            message: {
              ...first.message,
              message: "3EB0STRANGER",
              fromOwner: false,
              sender: silentSender.value,
              senderName: undefined,
              attachment: undefined,
            },
          },
        ];
  return {
    ...records,
    conversations: { ...records.conversations, observations: [...unnamed, ...stranger] },
    people: [{ ...fulana, identifiers: [...fulana.identifiers, sender] }],
    bank: bankOf([...weekMovements(), gravelPaid("near-gravel", 11)]),
  };
};

/** Every page of `records` reached by following the links of the pages from the home page and from `starts`, with its body. */
async function everyPageOf(records: Records, starts: readonly string[]): Promise<ReadonlyMap<string, string>> {
  const pages = new Map<string, string>();
  const waiting = ["/", ...starts];
  for (let address = waiting.shift(); address !== undefined; address = waiting.shift()) {
    if (!pages.has(address)) {
      const body = await bodyAt(String(address.split("#")[0]), records);
      pages.set(address, body);
      waiting.push(
        ...[...body.matchAll(/ href="(\/[^"]*)"/g)]
          .map((match) => String(match[1]).replaceAll("&amp;", "&"))
          .filter((each) => /^\/(\?|$)|^\/(conferir|pessoas|obras|documentos|dinheiro)(\/|\?|$)/.test(each)),
      );
    }
  }
  return pages;
}

describe("accept-no-raw-ids-on-screen: no page shows the id of a proposal, a person or a chat's sender, or the key of an entry, as text", () => {
  it(
    "shows none on any page there is, those of every proposal and of every entry of Pessoas included",
    async () => {
      const records = nameless();
      const starts = ["/conferir?tipo=decididas", ...records.proposals.map(({ id }) => at(id))];
      const pages = await everyPageOf(records, starts);

      expect([...pages.keys()].filter((address) => address.startsWith("/pessoas/")).length).toBeGreaterThan(4);
      expect([...pages.keys()].filter((address) => address.startsWith("/documentos/")).length).toBeGreaterThan(4);
      expect([...pages.keys()]).toContain(`/documentos/${contents.gravel}#no-banco`);
      expect(pages.get("/dinheiro?periodo=total")).toContain(
        `Parece com: <a href="/documentos/${contents.late}#no-banco">`,
      );
      for (const [address, body] of pages) {
        const text = body.replace(/<[^>]*>/g, " ");

        expect([address, text]).not.toEqual([
          address,
          expect.stringMatching(/person:|who-is-who:|item-proposal:|relink:|whatsapp|5500000000|[pna]:\{/),
        ]);
      }
    },
    walkTimeout,
  );

  it("names a sender with no name by the person recorded with their id, else as one with no name", async () => {
    const records = nameless();
    const page = await mainAt(`/documentos/${contents.gravel}`, records);

    expect(page).toContain(
      `<strong><a class="sender" href="/pessoas/${codeOf("p:person:fulana")}">Fulana Exemplo</a></strong>`,
    );
    expect(await mainAt("/pessoas", records)).toContain(">Remetente sem nome</a>");
  });
});

describe("accept-review-other: a re-link and any other proposal list their changes in words, having no screen of their own", () => {
  it("asks to re-link a payment to the bank, and lists the change", async () => {
    expect(await detailAt(at(proposals.relink.id))).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Religar um pagamento ao ' +
        'banco?</h2><section class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Esta proposta ainda ' +
        'não tem uma tela própria.</p></section><section class="q-section"><h3 class="label">A proposta</h3>' +
        `<ol class="changes"><li>Religar um pagamento a outro movimento do banco</li></ol></section>${undecidable}` +
        "</section>",
    );
  });

  it("says every kind of change in words, in order", async () => {
    const every = proposalOf("every", everyChange());
    const detail = await detailAt(at(every.id), queue([every]));

    expect(detail).toContain('id="pergunta">Uma proposta com 13 mudanças</h2>');
    expect(detail).toContain(
      '<ol class="changes"><li>Registrar um item comprado para uma obra</li><li>Registrar um pagamento</li>' +
        "<li>Registrar um valor a pagar ou a receber</li><li>Ligar um pagamento a um valor a pagar ou a receber</li>" +
        "<li>Ligar um pagamento a uma obra</li><li>Desfazer a ligação de um pagamento</li><li>Registrar uma devolução " +
        "de um pagamento</li><li>Ligar um pagamento a um movimento do banco</li><li>Religar um pagamento a outro " +
        "movimento do banco</li><li>Registrar uma pessoa</li><li>Dar a uma pessoa mais um nome ou número</li><li>Tirar " +
        "de uma pessoa um nome ou número</li><li>Mudar o nome de uma pessoa</li></ol>",
    );
  });
});

describe("accept-review-decided-and-unknown: a decided proposal says how and when; an unknown one is not found", () => {
  it("shows a decided proposal's question and how it was decided, in São Paulo time, and nothing else but whether it can be undone", async () => {
    expect(await detailAt(at(decided.confirmed.id))).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Uma proposta com 1 ' +
        'mudança</h2><p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p>' +
        '<p class="undo-none">Não dá para desfazer por aqui.</p></section>',
    );
    expect(await detailAt(at(decided.corrected.id))).toContain(
      '<p class="decided-line">Já decidida: corrigida em 09/01/2026 às 23:59</p>',
    );
  });

  it("says only how when the last decision's instant cannot be written, or there is no decision", async () => {
    expect(await detailAt(at(decided.rejected.id))).toContain('<p class="decided-line">Já decidida: recusada</p>');
    expect(await detailAt(at(decided.undated.id))).toContain('<p class="decided-line">Já decidida: recusada</p>');
  });

  it("lists what waits as usual beside a decided proposal, none of the rows marked", async () => {
    const list = await listAt(at(decided.confirmed.id, "?tipo=outras"));

    expect(list).toBe(
      '<nav class="q-list" aria-label="Decisões que esperam"><ol>' +
        row(at(proposals.mixed.id, "?tipo=outras"), "Uma proposta com 3 mudanças", "3 mudanças", false, true) +
        "</ol></nav></div>",
    );
  });

  it("shows a decided proposal even when nothing waits, the list saying so", async () => {
    const records: Records = { ...queue(), proposals: [decided.confirmed] };
    const main = await mainAt(at(decided.confirmed.id), records);

    expect(main).toContain(`<h1 class="review-title">A conferir</h1>${decidedOnly(1)}<div class="queue">`);
    expect(main).toContain(
      '<nav class="q-list" aria-label="Decisões que esperam"><div class="empty-state"><p class="title">Nada a conferir.' +
        "</p></div></nav></div></main>",
    );
  });

  it("answers an address that is no proposal's code with the page not found, a proposal's id among them", async () => {
    for (const address of [
      "/conferir/nada",
      "/conferir/",
      "/conferir/%E0%A4%A",
      "/conferir/mixed",
      "/conferir/who-is-who:pair",
      `/conferir/${encodeURIComponent("who-is-who:pair")}`,
      at(codeOf("mixed")),
      `${at("mixed")}/`,
      `/conferir/${codeOf("mixed").toUpperCase()}`,
      `/conferir/${codeOf("mixed").slice(0, 31)}`,
    ]) {
      const answer = await ask(address);

      expect(answer.status).toBe(404);
      expect(String(answer.body)).toContain("<title>Página não encontrada · Work Ledger</title>");
    }
    expect((await ask(at("mixed"))).status).toBe(200);
    expect((await ask(at("who-is-who:pair"))).status).toBe(200);
  });
});

/** A decision by `author` on the proposal `id`, the button `action` pressed, under the id `pedido`. */
const pressed = (id: string, action: Command["action"], author = "owner", pedido = `pedido-${action}`): Command =>
  action === "correct"
    ? { id: pedido, proposal: id, expectedVersion: 1, author, at: "2026-12-10T17:05:00.000Z", action, changes: [] }
    : { id: pedido, proposal: id, expectedVersion: 1, author, at: "2026-12-10T17:05:00.000Z", action };

/** `proposal` decided by `decisions`, in `state`, at the version that follows them. */
const decidedAs = (proposal: Proposal, state: ProposalState, decisions: readonly Command[]): Proposal => ({
  ...proposal,
  state,
  version: proposal.version + decisions.length,
  decisions,
});

/** An item proposal left for later, at version 2. */
const pendingItem = () =>
  decidedAs(itemProposal(proposedItem(contents.quote)), "pending", [
    pressed(itemProposal(proposedItem(contents.quote)).id, "defer"),
  ]);

describe("accept-decide-from-screen: each question that can be decided here carries its buttons; any other says it cannot", () => {
  it("answers an item with Registrar, Não registrar and Decidir depois, in a bar at the foot of the detail", async () => {
    expect(await detailAt(at(proposals.gravel.id))).toMatch(
      new RegExp(`${escapeRegExp(bar(proposals.gravel.id, "Registrar", "Não registrar"))}</section>$`),
    );
  });

  it("answers a new person seen more than once as the same person, and one seen once or never as one to record", async () => {
    const never = newPerson("who-is-who:never", {
      id: "person:nunca",
      name: "Nunca Visto",
      identifiers: [tax("22222222222")],
    });
    const records = queue([never]);

    for (const proposal of [proposals.pair, proposals.trio]) {
      expect(await detailAt(at(proposal.id), records)).toContain(
        bar(proposal.id, "Sim, é a mesma pessoa", "Não é a mesma pessoa", { mine: true }),
      );
    }
    for (const proposal of [proposals.alone, never]) {
      expect(await detailAt(at(proposal.id), records)).toContain(
        bar(proposal.id, "Sim, registrar", "Não registrar", { mine: true }),
      );
    }
  });

  it("answers identifiers for someone with the person's name, as text, or only by dismissing it when they are not recorded", async () => {
    const hostile: Person = { id: "person:hostil", name: 'Marina <b>"L."</b>', identifiers: [name("hostil")] };
    const giving = added("who-is-who:hostil", hostile.id, tax("33333333333"));
    const records: Records = { ...queue([giving]), people: [fulana, hostile] };

    expect(await detailAt(at(proposals.known.id))).toContain(bar(proposals.known.id, "Sim, é Fulana Exemplo", "Não é"));
    expect(await detailAt(at(proposals.silent.id))).toContain(
      bar(proposals.silent.id, "Sim, é Fulana Exemplo", "Não é"),
    );
    expect(await detailAt(at(proposals.nobody.id))).toContain(bar(proposals.nobody.id, undefined, "Dispensar"));
    expect(await detailAt(at(giving.id), records)).toContain(
      bar(giving.id, "Sim, é Marina &lt;b&gt;&quot;L.&quot;&lt;/b&gt;", "Não é"),
    );
  });

  it("sends the form to the proposal's own address, keeping the kind listed, with the version shown, the id of the request and the secret", async () => {
    const later = decidedAs(proposals.alone, "pending", [pressed(proposals.alone.id, "defer")]);
    const records = queue([]);
    const withLater: Records = {
      ...records,
      proposals: records.proposals.map((each) => (each.id === later.id ? later : each)),
    };
    const page = await respond(
      withLater,
      {
        business: undefined,
        file: holding({}),
        today: "2026-01-10",
        keys: { secret: 'segredo <"inventado">', decisionId: "pedido-inventado-2" },
      },
      { method: "GET", path: at(later.id), query: "?tipo=pessoas" },
    );

    expect(String(page.body)).toContain(
      `<form class="q-actions" method="post" action="${at(later.id, "?tipo=pessoas")}"><input type="hidden" ` +
        'name="versao" value="2"><input type="hidden" name="pedido" value="pedido-inventado-2"><input ' +
        'type="hidden" name="chave" value="segredo &lt;&quot;inventado&quot;&gt;"><button class="btn primary" ' +
        'name="acao" value="confirmar">Sim, registrar</button><button class="btn" name="acao" value="recusar">Não ' +
        'registrar</button><button class="btn" name="acao" value="sou-eu">Sou eu</button></form>',
    );
  });

  it("offers no Decidir depois for a proposal left for later, and tags it in its row and under its question", async () => {
    const pending = pendingItem();
    const records = queue([pending]);
    const detail = await detailAt(at(pending.id), records);

    expect(detail).toContain(
      `<h2 class="question" id="pergunta">Registrar este recibo de R$${nbsp}480,00 em cozinha?</h2>` +
        `<p class="later">${later}</p><section class="q-section">`,
    );
    expect(detail).toContain(bar(pending.id, "Registrar", "Não registrar", { version: 2, pending: true }));
    expect(detail).not.toContain("Decidir depois");
    expect(await listAt(at(pending.id), records)).toContain(
      row(
        at(pending.id),
        `Registrar este recibo de R$${nbsp}480,00 em cozinha?`,
        "Depósito Exemplo Ltda · 14/01/2026",
        true,
        true,
      ),
    );
    expect(await detailAt(at(proposals.gravel.id), records)).not.toContain('class="later"');
  });

  it("carries no form for a re-link or any other proposal, saying in its place that it cannot be decided here", async () => {
    for (const proposal of [proposals.relink, proposals.mixed]) {
      const detail = await detailAt(at(proposal.id));

      expect(detail).toMatch(new RegExp(`${escapeRegExp(undecidable)}</section>$`));
      expect(detail).not.toMatch(/<form|<button|<input/);
    }
  });

  it("carries no bar, and no line in its place, for a decided proposal", async () => {
    const confirmed = decidedAs(proposals.gravel, "confirmed", [pressed(proposals.gravel.id, "confirm")]);
    for (const proposal of [...Object.values(decided), confirmed]) {
      const detail = await detailAt(at(proposal.id), queue([confirmed]));

      expect(detail).not.toMatch(/q-actions|confirmar|recusar|depois/);
    }
  });

  it("has forms only for the rail search and the proposal in its detail, with a button nowhere else", async () => {
    for (const address of ["/conferir", ...[...Object.values(proposals)].map((proposal) => at(proposal.id))]) {
      const body = await bodyAt(address);
      const forms = body.match(/<form[\s\S]*?<\/form>/g) ?? [];
      const kinds = forms.map((form) => /^<form (?:class|role)="([^"]*)"/.exec(form)?.[1]);
      const item = address === "/conferir" || address === at(proposals.gravel.id);
      const none = [proposals.relink, proposals.mixed].some((proposal) => address === at(proposal.id));

      expect([address, kinds]).toEqual([
        address,
        item ? ["search", "disclosed correct-form", "q-actions"] : none ? ["search"] : ["search", "q-actions"],
      ]);
      expect(forms.join("").match(/<button/g)?.length ?? 0).toBe(body.match(/<button/g)?.length ?? 0);
      expect(body).not.toMatch(/<select|<textarea/);
    }
  });
});

describe("accept-decide-nothing-else-writes: the pages answer only a GET, and leave the records as they were", () => {
  it("refuses any other method with 405, at every address of A conferir, a proposal's among them", async () => {
    const records = queue();
    const before = structuredClone(records);
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) {
      for (const address of ["/conferir", at(proposals.gravel.id), `${at(proposals.gravel.id)}?tipo=itens`]) {
        expect([method, address, (await ask(address, records, method)).status]).toEqual([method, address, 405]);
      }
    }
    expect(records).toEqual(before);
  });
});

/**
 * The line above the panes that says what was just decided, without its icon, saying `said` of the proposal at `href`
 * asked by `question`, and ending with `undo`, the form that undoes it, when it can be.
 */
const doneLine = (said: string, href: string, question: string, undo = "") =>
  `<div class="done-line" role="status"><span>${said}</span> <a href="${href}">${question}</a>${undo}</div>`;

/** The form whose one button undoes the last decision on `proposal`, sent to `href`. */
const undoFormOf = (proposal: Proposal, href = at(proposal.id)) =>
  `<form class="undo" method="post" action="${href}"><input type="hidden" name="versao" value="${proposal.version}">` +
  `<input type="hidden" name="pedido" value="${keys.decisionId}"><input type="hidden" name="chave" value="${keys.secret}">` +
  '<button class="btn" name="acao" value="desfazer">Desfazer</button></form>';

describe("accept-decide-answers: the page after a decision says what was decided, from the records", () => {
  const item = perTest(() => itemProposal(proposedItem(contents.quote)));
  const itemQuestion = `Registrar este recibo de R$${nbsp}480,00 em cozinha?`;

  it("says the words of the button the last decision of the proposal named by feito records, then its question as a link, above the panes", async () => {
    const records = queue([decidedAs(item(), "confirmed", [pressed(item().id, "confirm")])]);
    const main = await mainAt(`/conferir?tipo=itens&feito=${codeOf(item().id)}`, records);

    expect(main).toContain(
      `</div>${doneLine("Decidido: Registrar.", at(item().id, "?tipo=itens"), itemQuestion)}<div class="queue">`,
    );
    expect(main.split('role="status"')).toHaveLength(2);
  });

  it("draws the check mark before the words", async () => {
    const records = queue([decidedAs(item(), "confirmed", [pressed(item().id, "confirm")])]);

    expect(await bodyAt(`/conferir?feito=${codeOf(item().id)}`, records)).toContain(
      '<div class="done-line" role="status"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.7 2.7 5-5.2"/></svg><span>Decidido',
    );
  });

  it("says each answer's words, the last decision's, and Deixada para depois for one left for later, ending with Desfazer when the engine says it can be undone", async () => {
    const marina: Person = { id: "person:marina", name: "Marina L.", identifiers: [name("marina l")] };
    const toMarina = added("who-is-who:marina", marina.id, tax("44444444444"));
    const cases = [
      [decidedAs(item(), "rejected", [pressed(item().id, "reject")]), "Decidido: Não registrar.", itemQuestion, true],
      [
        decidedAs(proposals.pair, "rejected", [pressed(proposals.pair.id, "reject")]),
        "Decidido: Não é a mesma pessoa.",
        "Cliente Inventado e Depósito Exemplo Ltda são a mesma pessoa?",
        true,
      ],
      [
        decidedAs(proposals.trio, "confirmed", [pressed(proposals.trio.id, "confirm")]),
        "Decidido: Sim, é a mesma pessoa.",
        "Estes 3 registros são da mesma pessoa, Empreiteiro Inventado?",
        false,
      ],
      [
        decidedAs(proposals.alone, "confirmed", [pressed(proposals.alone.id, "confirm")]),
        "Decidido: Sim, registrar.",
        "Registrar Cliente Inventado como uma pessoa?",
        false,
      ],
      [
        decidedAs(toMarina, "confirmed", [pressed(toMarina.id, "confirm")]),
        "Decidido: Sim, é Marina L.",
        "44444444444 é Marina L.?",
        false,
      ],
      [
        decidedAs(proposals.known, "pending", [pressed(proposals.known.id, "defer")]),
        "Deixada para depois.",
        "Empreiteiro Inventado é Fulana Exemplo?",
        true,
      ],
      [
        decidedAs(proposals.nobody, "rejected", [
          pressed(proposals.nobody.id, "defer"),
          pressed(proposals.nobody.id, "reject", "owner", "x"),
        ]),
        "Decidido: Dispensar.",
        "De quem é «11111111111»? A pessoa não está mais registrada.",
        true,
      ],
    ] as const;
    for (const [proposal, said, question, undoable] of cases) {
      const records: Records = { ...queue([proposal]), people: [fulana, marina] };

      expect(await mainAt(`/conferir?feito=${codeOf(proposal.id)}`, records)).toContain(
        doneLine(said, at(proposal.id), question, undoable ? undoFormOf(proposal) : ""),
      );
    }
  });

  it("works the words out from the records, whatever else the address says", async () => {
    const records = queue([decidedAs(item(), "rejected", [pressed(item().id, "reject")])]);
    const main = await mainAt(
      `/conferir?feito=${codeOf(item().id)}&feito=nada&acao=confirmar&decidido=Registrar`,
      records,
    );

    expect(main).toContain(
      doneLine(
        "Decidido: Não registrar.",
        at(item().id),
        itemQuestion,
        undoFormOf(records.proposals.at(-1) as Proposal),
      ),
    );
  });

  it("says nothing for a feito that names no proposal, one not decided, one whose last decision no button of this screen records, or one this screen cannot decide", async () => {
    const corrected = decidedAs(proposals.pair, "corrected", [pressed(proposals.pair.id, "correct")]);
    const byAnother = decidedAs(proposals.gravel, "confirmed", [pressed(proposals.gravel.id, "confirm", "intake")]);
    const rejectedThenCorrected = decidedAs(proposals.alone, "corrected", [
      pressed(proposals.alone.id, "defer"),
      pressed(proposals.alone.id, "correct", "owner", "c"),
    ]);
    const undecidable = decidedAs(proposals.relink, "confirmed", [pressed(proposals.relink.id, "confirm")]);
    const records = queue([corrected, byAnother, rejectedThenCorrected, undecidable]);
    const plain = await bodyAt("/conferir", records);
    for (const feito of [
      "?feito=",
      "?feito=nada",
      `?feito=${codeOf(proposals.pair.id)}`,
      `?feito=${codeOf(corrected.id)}`,
      `?feito=${codeOf(byAnother.id)}`,
      `?feito=${codeOf(rejectedThenCorrected.id)}`,
      `?feito=${codeOf(decided.confirmed.id)}`,
      `?feito=${codeOf(decided.rejected.id)}`,
      `?feito=${codeOf(undecidable.id)}`,
    ]) {
      expect([feito, await bodyAt(`/conferir${feito}`, records)]).toEqual([feito, plain]);
    }
    expect(plain).not.toMatch(/role="status"|done-line/);
  });

  it("says it above the quiet state when nothing waits any more", async () => {
    const records: Records = {
      ...queue(),
      proposals: [decidedAs(item(), "confirmed", [pressed(item().id, "confirm")])],
    };

    expect(await mainAt(`/conferir?feito=${codeOf(item().id)}`, records)).toBe(
      `<main id="conteudo"><h1 class="review-title">A conferir</h1>${decidedOnly(1)}` +
        `${doneLine("Decidido: Registrar.", at(item().id), itemQuestion)}` +
        '<div class="sheet panel"><div class="empty-state"><p class="title">Nada a conferir.</p></div></div></main>',
    );
  });
});

/** `records` after the owner's `action` on the proposal `id` at the version it has, under the id `pedido`. */
const takenOn = (
  records: Records,
  id: string,
  action: Exclude<Command["action"], "correct">,
  pedido = `pedido-${action}`,
): Records => {
  const proposal = records.proposals.find((each) => each.id === id) as Proposal;
  const outcome = decide(records, {
    id: pedido,
    proposal: id,
    expectedVersion: proposal.version,
    author: "owner",
    at: "2026-12-10T17:05:00.000Z",
    action,
  });
  if (!outcome.ok) {
    throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return { ...records, ...outcome.value };
};

/** The proposal `id` as `records` keep it. */
const keptOf = (records: Records, id: string) => records.proposals.find((each) => each.id === id) as Proposal;

/** `records` with a reimbursement recorded that rests on the gravel's item. */
const restingOnGravel = (records: Records): Records => ({
  ...records,
  ledger: {
    ...records.ledger,
    obligations: [
      ...records.ledger.obligations,
      owed("brita", 480, {
        job: "cozinha",
        purpose: { kind: "reimbursement", item: proposedItem(contents.gravel).id },
      }),
    ],
  },
});

const gravelQuestion = `Registrar este recibo de R$${nbsp}480,00 em cozinha?`;

/** The link from a confirmed item of the kitchen to the kitchen's page. */
const seenInJob = `<a class="to-job" href="/obras/${codeOf("cozinha")}">Ver na obra</a>`;

describe("accept-undo-from-screen: the line of what was decided, and a decided proposal's page, offer Desfazer when the engine allows it", () => {
  it("ends the line of a confirmation, a rejection and a leaving for later with the form that undoes it, at the version now, keeping the filter", async () => {
    for (const [action, said] of [
      ["confirm", "Decidido: Registrar."],
      ["reject", "Decidido: Não registrar."],
      ["defer", "Deixada para depois."],
    ] as const) {
      const records = takenOn(queue(), proposals.gravel.id, action);
      const href = at(proposals.gravel.id, "?tipo=itens");
      const done = keptOf(records, proposals.gravel.id);
      const toJob = action === "confirm" ? ` ${seenInJob}` : "";

      expect(await mainAt(`/conferir?tipo=itens&feito=${codeOf(proposals.gravel.id)}`, records)).toContain(
        doneLine(said, href, gravelQuestion, `${toJob}${undoFormOf(done, href)}`),
      );
    }
  });

  it("ends the line with no form when the engine refuses the undo, a record resting on what it recorded", async () => {
    const records = restingOnGravel(takenOn(queue(), proposals.gravel.id, "confirm"));

    expect(await mainAt(`/conferir?feito=${codeOf(proposals.gravel.id)}`, records)).toContain(
      doneLine("Decidido: Registrar.", at(proposals.gravel.id), gravelQuestion, ` ${seenInJob}`),
    );
  });

  it("shows under a decided proposal the form that undoes it, the only form beside search, at the version now", async () => {
    const records = takenOn(queue(), proposals.pair.id, "confirm");
    const body = await bodyAt(at(proposals.pair.id, "?tipo=decididas"), records);

    expect(mainOf(body)).toContain(
      '<p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p>' +
        `${undoFormOf(keptOf(records, proposals.pair.id), at(proposals.pair.id, "?tipo=decididas"))}</section>`,
    );
    expect(body.match(/<form/g)).toHaveLength(2);
    expect(body.match(/<button/g)).toHaveLength(3);
    expect(body).toContain('<form role="search"');
  });

  it("says in one muted line why a decided proposal cannot be undone: a record resting on it, a change with no reverse, or a proposal of no screen of its own, even a rejection", async () => {
    const restedOn = restingOnGravel(takenOn(queue(), proposals.gravel.id, "confirm"));
    const corrected: Proposal = {
      ...proposals.gravel,
      state: "corrected",
      version: 2,
      decisions: [
        {
          id: "correcao",
          proposal: proposals.gravel.id,
          expectedVersion: 1,
          author: "intake",
          at: "2026-12-10T17:05:00.000Z",
          action: "correct",
          changes: [{ kind: "withdraw", allocation: "a" }],
        },
      ],
    };
    const cases = [
      [restedOn, proposals.gravel.id, "Não dá para desfazer: outro registro já depende deste."],
      [queue([corrected]), proposals.gravel.id, "Não dá para desfazer por aqui."],
      [queue(), decided.confirmed.id, "Não dá para desfazer por aqui."],
      [queue(), decided.rejected.id, "Não dá para desfazer por aqui."],
    ] as const;
    for (const [records, id, why] of cases) {
      const detail = await detailAt(at(id), records);

      expect(detail).toMatch(new RegExp(`</p><p class="undo-none">${escapeRegExp(why)}</p></section>$`));
      expect(detail).not.toMatch(/<form|<button/);
    }
  });

  it("offers no undo in the bar of a proposal left for later, which waits", async () => {
    const records = takenOn(queue(), proposals.gravel.id, "defer");
    const detail = await detailAt(at(proposals.gravel.id), records);

    expect(detail).toContain(bar(proposals.gravel.id, "Registrar", "Não registrar", { version: 2, pending: true }));
    expect(detail).not.toContain("desfazer");
  });

  it("says, once undone, that the question is back in the queue, from the records, and shows it waiting with its bar", async () => {
    const records = takenOn(takenOn(queue(), proposals.gravel.id, "confirm"), proposals.gravel.id, "undo");
    const body = await bodyAt(`${at(proposals.gravel.id)}?feito=${codeOf(proposals.gravel.id)}`, records);
    const main = mainOf(body);

    expect(main).toContain(
      '<div class="done-line" role="status"><span>Desfeito. A pergunta voltou para a fila.</span></div><div class="queue">',
    );
    expect(body).toContain(
      '<div class="done-line" role="status"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H11"/></svg>' +
        "<span>Desfeito.",
    );
    expect(main.split('role="status"')).toHaveLength(2);
    expect(main).toContain(bar(proposals.gravel.id, "Registrar", "Não registrar", { version: 3 }));
    expect(main).not.toMatch(/decided-line|Já decidida|undo-none|desfazer/);
    expect(main).toContain('<h1 class="review-title">A conferir<span class="n">9</span></h1>');
  });

  it("says nothing of a confirmation of identifiers for someone no longer recorded, which no button of this screen now offers", async () => {
    const confirmed = decidedAs(proposals.nobody, "confirmed", [pressed(proposals.nobody.id, "confirm")]);

    const records = queue([confirmed]);

    expect(await bodyAt(`/conferir?feito=${codeOf(confirmed.id)}`, records)).toBe(await bodyAt("/conferir", records));
  });

  it("says nothing of an undo by another, or of one this screen cannot decide", async () => {
    const byAnother = decidedAs(proposals.gravel, "suggested", [
      pressed(proposals.gravel.id, "confirm"),
      pressed(proposals.gravel.id, "undo", "intake", "x"),
    ]);
    const undecidable = decidedAs(proposals.relink, "suggested", [
      pressed(proposals.relink.id, "confirm"),
      pressed(proposals.relink.id, "undo", "owner", "x"),
    ]);
    for (const proposal of [byAnother, undecidable]) {
      expect(await mainAt(`/conferir?feito=${codeOf(proposal.id)}`, queue([proposal]))).not.toContain("done-line");
    }
  });
});

describe("accept-review-decided-list: Decididas lists what was decided, the most recently decided first", () => {
  const query = "?tipo=decididas";

  it("lists the decided proposals by the instant of their last decision, those it cannot write last in the order kept", async () => {
    expect(await listAt(`/conferir${query}`)).toBe(
      '<nav class="q-list" aria-label="Decisões tomadas"><ol>' +
        row(at(decided.confirmed.id, query), "Uma proposta com 1 mudança", "confirmada em 10/12/2026 às 14:05", true) +
        row(at(decided.corrected.id, query), "Uma proposta com 1 mudança", "corrigida em 09/01/2026 às 23:59") +
        row(at(decided.rejected.id, query), "Uma proposta com 1 mudança", "recusada") +
        row(at(decided.undated.id, query), "Uma proposta com 1 mudança", "recusada") +
        "</ol></nav></div>",
    );
  });

  it("keeps in the order kept those decided at the same instant, each decided from the page listed by its question", async () => {
    const records = takenOn(takenOn(queue(), proposals.alone.id, "reject"), proposals.gravel.id, "confirm");
    const first = [
      row(at(proposals.gravel.id, query), gravelQuestion, "confirmada em 10/12/2026 às 14:05", true),
      row(
        at(proposals.alone.id, query),
        "Registrar Cliente Inventado como uma pessoa?",
        "recusada em 10/12/2026 às 14:05",
      ),
      row(at(decided.confirmed.id, query), "Uma proposta com 1 mudança", "confirmada em 10/12/2026 às 14:05"),
    ];

    expect(await listAt(`/conferir${query}`, records)).toMatch(
      new RegExp(`^<nav class="q-list" aria-label="Decisões tomadas"><ol>${escapeRegExp(first.join(""))}<li>`),
    );
  });

  it("shows the first decided in the detail as a decided proposal, the count of the title and of Tudo still what waits", async () => {
    const main = await mainAt(`/conferir${query}`);

    expect(main).toContain('<h1 class="review-title">A conferir<span class="n">9</span></h1>');
    expect(main).toContain(chipsOf(query));
    expect(main).toContain(
      '<h2 class="question" id="pergunta">Uma proposta com 1 mudança</h2><p class="decided-line">Já decidida: ' +
        "confirmada em 10/12/2026 às 14:05</p>",
    );
  });

  it("leaves out an undone proposal, which waits again, and the chip when nothing was decided", async () => {
    const undone = takenOn(takenOn(queue(), proposals.gravel.id, "confirm"), proposals.gravel.id, "undo");
    const waiting: Records = { ...queue(), proposals: Object.values(proposals) };

    expect(await listAt(`/conferir${query}`, undone)).not.toContain(codeOf(proposals.gravel.id));
    expect(await mainAt("/conferir", waiting)).not.toContain("decididas");
  });
});

/** `records` after the owner corrects the proposal `id`'s item to `item`, as the form that corrects it would. */
const correctedOn = (records: Records, id: string, item: ReturnType<typeof proposedItem>): Records => {
  const outcome = decide(records, {
    id: "pedido-correct",
    proposal: id,
    expectedVersion: keptOf(records, id).version,
    author: "owner",
    at: "2026-12-10T17:05:00.000Z",
    action: "correct",
    changes: [{ kind: "record-item", item }],
  });
  if (!outcome.ok) {
    throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return { ...records, ...outcome.value };
};

describe("accept-correct-item: a receipt's item that waits can be corrected before it is confirmed", () => {
  it("closes the disclosure, under the facts and above the bar, of an item that waits, suggested or left for later, sending the form where the bar sends it", async () => {
    const pending = pendingItem();
    const records = queue([pending]);

    expect(await detailAt(at(proposals.gravel.id, "?tipo=itens"), records)).toContain(
      `</section>${correctionOf(proposals.gravel.id, gravelFields, { query: "?tipo=itens" })}<form class="q-actions"`,
    );
    expect(await detailAt(at(pending.id), records)).toContain(
      `</section>${correctionOf(pending.id, gravelFields, { version: 2 })}<form class="q-actions"`,
    );
  });

  it("draws an arrow in its summary, which turns once it is open", async () => {
    expect(await bodyAt(at(proposals.gravel.id))).toContain(
      '<details class="disclosure correct"><summary><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">',
    );
  });

  it("offers the jobs of the ledger and of the items that wait, each once, in Portuguese alphabetical order, and no other", async () => {
    const waiting = (hash: string, job: string) => itemProposal(proposedItem(hash, { job }));
    const records: Records = {
      ...queue([
        waiting(contents.sand, "Banheiro"),
        waiting(contents.quote, "cozinha"),
        decidedAs(waiting(contents.voice, "Telhado"), "rejected", [
          pressed(waiting(contents.voice, "Telhado").id, "reject"),
        ]),
      ]),
      ledger: { ...queue().ledger, items: [bought("a", 10, { job: "Zélia" }), bought("b", 10, { job: "área" })] },
    };

    expect(await detailAt(at(proposals.gravel.id), records)).toContain(
      '<datalist id="obras"><option value="área"><option value="Banheiro"><option value="cozinha">' +
        '<option value="Zélia"></datalist>',
    );
  });

  it("offers no correction for any question but a receipt's item, nor for one decided", async () => {
    const confirmed = decidedAs(proposals.gravel, "confirmed", [pressed(proposals.gravel.id, "confirm")]);
    for (const proposal of [...Object.values(proposals).slice(1), confirmed]) {
      expect(await detailAt(at(proposal.id), queue([confirmed]))).not.toMatch(/<details|correct-form|corrigir/);
    }
  });
});

describe("accept-corrected-shown: a corrected item says what it was corrected to, and what changed", () => {
  const corrected = proposedItem(contents.gravel, {
    job: "banheiro",
    amount: centavos(490_00),
    day: undefined,
    description: "Brita 1",
  });
  const records = perTest(() => correctedOn(queue(), proposals.gravel.id, corrected));
  const question = `Registrar este recibo de R$${nbsp}490,00 em banheiro?`;
  const amountOf = (reais: string) => `<span class="amt"><span class="cur">R$ </span>${reais}</span>`;

  it("says Confirmada com correções, the question as corrected, its job and the form that undoes it", async () => {
    const main = await mainAt(`/conferir?tipo=itens&feito=${codeOf(proposals.gravel.id)}`, records());

    expect(main).toContain(
      `<span>Confirmada com correções.</span> <a href="${at(proposals.gravel.id, "?tipo=itens")}">${question}</a> ` +
        `<a class="to-job" href="/obras/${codeOf("banheiro")}">Ver na obra</a>` +
        `${undoFormOf(keptOf(records(), proposals.gravel.id), at(proposals.gravel.id, "?tipo=itens"))}</div>`,
    );
  });

  it("shows under Decididas the question as corrected, one line under it for each field changed, then its job and the undo", async () => {
    const detail = await detailAt(at(proposals.gravel.id, "?tipo=decididas"), records());

    expect(detail).toContain(
      `<h2 class="question" id="pergunta">${question}</h2><p class="decided-line">Já decidida: corrigida em ` +
        '10/12/2026 às 14:05</p><ul class="corrections"><li>Obra: cozinha → banheiro</li>' +
        `<li>Valor: ${amountOf("480,00")} → ${amountOf("490,00")}</li><li>Data: 14/01/2026 → sem data</li>` +
        '<li>Descrição: Brita 2 m³ → Brita 1</li></ul><p class="to-job-line"><a class="to-job" href="/obras/' +
        `${codeOf("banheiro")}">Ver na obra</a></p>`,
    );
    expect(await listAt("/conferir?tipo=decididas", records())).toContain(
      row(at(proposals.gravel.id, "?tipo=decididas"), question, "corrigida em 10/12/2026 às 14:05", true),
    );
  });

  it("has no such lines for an item confirmed as proposed", async () => {
    const confirmed = takenOn(queue(), proposals.gravel.id, "confirm");

    expect(await detailAt(at(proposals.gravel.id), confirmed)).not.toContain("corrections");
  });

  it("asks again with what was read once the correction is undone", async () => {
    const undone = takenOn(records(), proposals.gravel.id, "undo");
    const detail = await detailAt(at(proposals.gravel.id), undone);

    expect(detail).toContain(`<h2 class="question" id="pergunta">Registrar este recibo de R$${nbsp}480,00 em cozinha?`);
    expect(detail).toContain(correctionOf(proposals.gravel.id, gravelFields, { version: 3 }));
    expect(detail).not.toContain("corrections");
  });
});

/** `text` as a regular expression that matches it literally. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("the visual system: A conferir's rules", () => {
  it("draws the correction's summary as a quiet control whose arrow turns once open, its fields one column on a phone and the amount beside the day from 720 px, a field it cannot take in the colour of what asks, and nothing of it under the bar", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("border-radius: var(--r-ctl); color: var(--accent); font-size: 14px; font-weight: 500;");
    expect(sheet).toContain("cursor: pointer; list-style: none;");
    expect(sheet).toContain(".disclosure > summary::-webkit-details-marker { display: none; }");
    expect(sheet).toContain(".disclosure[open] > summary .ic { transform: rotate(90deg); }");
    expect(sheet).toContain(".correct > summary, .correct-form :is(.input, .btn) { scroll-margin-bottom: 128px; }");
    expect(sheet).toContain(".q-detail:has(> .correct[open]) > .q-actions { position: static; }");
    expect(sheet).toContain(
      ".q-detail:has(> .correct[open]) > .q-actions .btn.primary {\n  background: var(--sheet); border-color: var(--rule); color: var(--ink);\n}",
    );
    expect(sheet).toContain(
      ".q-detail:has(> .correct[open]) > .q-actions .btn.primary:hover { background: var(--sheet-2); border-color: var(--rule-strong); }",
    );
    expect(sheet).toContain("display: grid; gap: 16px; max-width: 560px;");
    expect(sheet).toContain(".disclosed label { font-size: 13px; font-weight: 600; color: var(--ink-2); }");
    expect(sheet).toContain(".disclosed .input { width: 100%; min-width: 0; }");
    expect(sheet).toContain(".disclosed .input.text { font: 400 15px var(--font-ui); }");
    expect(sheet).toContain(".correct-form .pair { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }");
    expect(sheet).toContain(
      "@media (min-width: 720px) {\n  .correct-form .pair { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }\n}",
    );
    expect(sheet).toContain(".field-error { font-size: 13px; font-weight: 500; line-height: 1.4; color: var(--ask); }");
    expect(sheet).toContain(
      ".state ~ .corrections { margin: 16px 0 0; padding-top: 16px; border-top: 1px solid var(--rule); }",
    );
    expect(sheet).toContain('.input[aria-invalid="true"] { border-color: var(--ask); }');
    expect(sheet).toContain("margin: -16px 0 0; padding: 0; list-style: none; font-size: 14px; color: var(--ink-2);");
    const phone = sheet.slice(sheet.lastIndexOf("@media (max-width: 600px)"));
    expect(phone).toContain("\n  .disclosed { padding: 12px 14px 16px; }");
    expect(phone).toContain("\n  .disclosed .btn { justify-self: stretch; }");
  });

  it("sets the list at 380 px beside the detail, one column below 1100 px with the detail first", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("grid-template-columns: 380px minmax(0, 1fr)");
    expect(sheet).toContain(".q-list { grid-column: 1; grid-row: 1;");
    expect(sheet).toContain(".q-detail {\n  grid-column: 2; grid-row: 1;");
    const narrow = sheet.slice(sheet.indexOf("@media (max-width: 1099px) {\n  .queue"));
    expect(narrow).toMatch(
      /^@media \(max-width: 1099px\) \{\n {2}\.queue \{ grid-template-columns: minmax\(0, 1fr\); \}/,
    );
    expect(narrow).toContain("\n  .q-detail { grid-column: 1; grid-row: 1; }");
    expect(narrow).toContain("\n  .q-list { grid-column: 1; grid-row: 2;");
  });

  it("cuts a question at two lines, marks the row shown with the accent's edge and fill, and gives the nav its pill", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("-webkit-line-clamp: 2;");
    expect(sheet).toContain("\n.facts strong { font-size: 12px; font-weight: 600; color: var(--ink-2); }");
    expect(sheet).toContain('.q-item[aria-current="true"] { background: var(--accent-soft); }');
    expect(sheet).toContain("width: 3px; background: var(--accent);");
    expect(sheet).toContain("background: var(--ask-soft); color: var(--ask); font: 500 12px/1 var(--font-num);");
  });

  it("keeps the bar of answers at the foot of the pane, the primary in the accent, the quiet one at the far end", () => {
    const sheet = stylesheet();

    expect(sheet).toContain(
      ".q-detail {\n  grid-column: 2; grid-row: 1; min-width: 0; display: flex; flex-direction: column;",
    );
    expect(sheet).toContain("position: sticky; bottom: 0; z-index: 2;");
    expect(sheet).toContain("margin: auto -32px -32px; padding: 16px 32px; background: var(--sheet);");
    expect(sheet).toContain(".btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }");
    expect(sheet).toContain(".btn.quiet { background: transparent; border-color: transparent; color: var(--accent);");
    expect(sheet).toContain(".q-actions .btn.quiet { margin-left: auto; }");
    const phone = sheet.slice(sheet.lastIndexOf("@media (max-width: 600px)"));
    expect(phone).toContain("\n  .q-actions { margin: auto -16px -16px; padding: 12px 16px; }");
    expect(phone).toContain("\n  .q-actions .btn { flex: 1 1 auto; }");
  });

  it("draws the line of what was decided in ink, as the prototype does, with Desfazer outlined in white at its end, and the alert in the colour of what asks", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("border-radius: var(--r-ctl); background: var(--ink); color: #fff; font-size: 14px;");
    expect(sheet).toContain(".done-line a { min-width: 0; color: rgba(255, 255, 255, .78);");
    expect(sheet).toContain(".done-line form { margin-left: auto; }");
    expect(sheet).toContain(
      "min-height: 32px; padding: 0 12px; border-color: rgba(255, 255, 255, .45); background: transparent; color: #fff;",
    );
    expect(sheet).toContain(".undo-none { font-size: 14px; color: var(--ink-2); }");
    expect(sheet).toContain(
      "border-radius: var(--r-ctl); background: var(--ask-soft); color: var(--ask); font-size: 14px;",
    );
  });
});

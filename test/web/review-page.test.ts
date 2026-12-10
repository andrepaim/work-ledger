import { describe, expect, it } from "vitest";
import type { Identifier, Person } from "../../src/core/people.ts";
import type { Change, Command, Proposal, ProposalState } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { stylesheet } from "../../src/web/stylesheet.ts";
import { allocation, bought, owed, paid, reais } from "../core/support.ts";
import { week } from "./money-support.ts";
import { contents, friday, holding, itemProposal, mainOf, png, proposedItem } from "./support.ts";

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

/** The invented Friday with the bank's week, Fulana recorded, and every proposal above. */
const queue = (more: readonly Proposal[] = []): Records => ({
  ...friday(),
  bank: week(),
  people: [fulana],
  proposals: [...Object.values(proposals), ...Object.values(decided), ...more],
});

/** The answer to a request of `address`, a path and maybe a query, of `records`. */
const ask = (address: string, records: Records = queue(), method = "GET") => {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  return respond(
    records,
    { business: "Empreiteiro", file: holding({ [contents.gravel]: png }), today: "2026-01-10" },
    { method, path, query },
  );
};

const bodyAt = async (address: string, records?: Records) => String((await ask(address, records)).body);
const mainAt = async (address: string, records?: Records) => mainOf(await bodyAt(address, records));

/** The address of the proposal `id` in A conferir, with the query `query`. */
const at = (id: string, query = "") => `/conferir/${encodeURIComponent(id)}${query}`;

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
const row = (href: string, question: string, muted: string, current = false) =>
  `<li><a class="q-item" href="${href}"${current ? ' aria-current="true"' : ""}><span class="kind-ic"></span>` +
  `<span class="q-text"><span class="qq">${question}</span><span class="qm">${muted}</span></span></a></li>`;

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
  [proposals.nobody, "11111111111 é person:sicrano?", "em nenhum registro guardado"],
  [proposals.relink, "Religar um pagamento ao banco?", "1 mudança"],
  [proposals.mixed, "Uma proposta com 3 mudanças", "3 mudanças"],
] as const;

/** The chips of the queue, `current` marked. */
const chipsOf = (current: string | undefined) => {
  const chip = (query: string, label: string, count: number) =>
    `<a href="/conferir${query}"${query === current ? ' aria-current="true"' : ""}>${label}<span class="n">${count}</span></a>`;
  return (
    `<div class="chips" role="group" aria-label="Filtrar decisões">${chip("", "Tudo", 9)}` +
    `${chip("?tipo=itens", "Itens de recibos", 1)}${chip("?tipo=pessoas", "Quem é quem", 6)}` +
    `${chip("?tipo=religar", "Pagamentos a religar", 1)}${chip("?tipo=outras", "Outras", 1)}</div>`
  );
};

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
          .map(([proposal, question, muted], index) => row(at(proposal.id), question, muted, index === 0))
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

  it("says nothing waits, with the check mark, in place of the panes and with no chips nor count", async () => {
    const records: Records = { ...queue(), proposals: Object.values(decided) };
    const body = await bodyAt("/conferir", records);

    expect(mainOf(body)).toBe(
      '<main id="conteudo"><h1 class="review-title">A conferir</h1><div class="sheet panel"><div class="empty-state">' +
        '<p class="title">Nada a conferir.</p></div></div></main>',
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
        row(at(proposals.mixed.id, "?tipo=outras"), "Uma proposta com 3 mudanças", "3 mudanças", true) +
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
        "documento</a></p></section></section>",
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
        'evidências</h3><p class="missing">A leitura deste documento não está mais guardada.</p></section></section>',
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
        "480,00</span></a></span></li></ul></section></section>",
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

  it("names a person not recorded by their id, and says nothing imported carries what is proposed", async () => {
    expect(await detailAt(at(proposals.nobody.id))).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">11111111111 é ' +
        'person:sicrano?</h2><section class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Os nomes são ' +
        "parecidos ou apareceram juntos num documento. Nomes sozinhos não provam quem é quem: por isso a pergunta.</p>" +
        '</section><section class="q-section"><h3 class="label">A proposta</h3><div class="strip"><div class="from">' +
        '<p class="m">Nada do que foi importado traz estes nomes ou números.</p></div><span class="arrow"></span>' +
        '<div class="to"><div class="to-line"><span>person:sicrano passa a ter também:</span><ul class="ids">' +
        '<li>CPF ou CNPJ 11111111111</li></ul></div></div></div></section><section class="q-section"><h3 class="label">' +
        'As evidências</h3><p class="m">Nenhuma evidência guardada.</p></section></section>',
    );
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
    { kind: "rename-person", person: "depot", name: "Depósito Exemplo" },
  ];
};

describe("accept-review-other: a re-link and any other proposal list their changes in words, having no screen of their own", () => {
  it("asks to re-link a payment to the bank, and lists the change", async () => {
    expect(await detailAt(at(proposals.relink.id))).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Religar um pagamento ao ' +
        'banco?</h2><section class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Esta proposta ainda ' +
        'não tem uma tela própria.</p></section><section class="q-section"><h3 class="label">A proposta</h3>' +
        '<ol class="changes"><li>Religar um pagamento a outro movimento do banco</li></ol></section></section>',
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
  it("shows a decided proposal's question and how it was decided, in São Paulo time, and nothing else", async () => {
    expect(await detailAt(at(decided.confirmed.id))).toBe(
      '<section class="q-detail" aria-labelledby="pergunta"><h2 class="question" id="pergunta">Uma proposta com 1 ' +
        'mudança</h2><p class="decided-line">Já decidida: confirmada em 10/12/2026 às 14:05</p></section>',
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
        row(at(proposals.mixed.id, "?tipo=outras"), "Uma proposta com 3 mudanças", "3 mudanças") +
        "</ol></nav></div>",
    );
  });

  it("shows a decided proposal even when nothing waits, the list saying so", async () => {
    const records: Records = { ...queue(), proposals: [decided.confirmed] };
    const main = await mainAt(at(decided.confirmed.id), records);

    expect(main).toContain('<h1 class="review-title">A conferir</h1><div class="queue">');
    expect(main).toContain(
      '<nav class="q-list" aria-label="Decisões que esperam"><div class="empty-state"><p class="title">Nada a conferir.' +
        "</p></div></nav></div></main>",
    );
  });

  it("answers an id no proposal has, or one that cannot be decoded, with the page not found", async () => {
    for (const address of [
      "/conferir/nada",
      "/conferir/",
      "/conferir/%E0%A4%A",
      "/conferir/mixed/",
      "/conferir/MIXED",
    ]) {
      const answer = await ask(address);

      expect(answer.status).toBe(404);
      expect(String(answer.body)).toContain("<title>Página não encontrada · Work Ledger</title>");
    }
    expect((await ask("/conferir/mixed")).status).toBe(200);
    expect((await ask("/conferir/who-is-who:pair")).status).toBe(200);
  });
});

describe("accept-review-decides-nothing: A conferir only reads; it has no form or button, and a request to change is refused", () => {
  it("has no form, button or field on any of its pages", async () => {
    const addresses = [
      "/conferir",
      ...["itens", "pessoas", "religar", "outras"].map((kind) => `/conferir?tipo=${kind}`),
      ...[...Object.values(proposals), ...Object.values(decided)].map((proposal) => at(proposal.id)),
    ];
    for (const address of addresses) {
      const body = await bodyAt(address);
      expect(body).not.toMatch(/<form|<button|<input|<select|<textarea|method=/);
    }
  });

  it("refuses any method but GET, and leaves the records as they were", async () => {
    const records = queue();
    const before = structuredClone(records);
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) {
      for (const address of ["/conferir", at(proposals.gravel.id)]) {
        const answer = await ask(address, records, method);
        expect(answer.status).toBe(405);
      }
    }
    expect(records).toEqual(before);
  });
});

describe("the visual system: A conferir's rules", () => {
  it("sets the list at 380 px beside the detail, one column below 1100 px with the detail first", () => {
    const sheet = stylesheet();

    expect(sheet).toContain("grid-template-columns: 380px minmax(0, 1fr)");
    expect(sheet).toContain(".q-list { grid-column: 1; grid-row: 1;");
    expect(sheet).toContain(".q-detail { grid-column: 2; grid-row: 1;");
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
});

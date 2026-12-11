import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import type { Identifier } from "../../src/core/people.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { type Owning, owned, owningAnswer } from "../../src/web/owning.ts";
import { registeringOf } from "../../src/web/registration.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { owed } from "../core/support.ts";
import { client, long, ownedBank, ownRecordOf, sameQuestion, short } from "./own-support.ts";
import { nearBank, payable, receiptAt } from "./payment-support.ts";
import { entryAt, keyOfNobody, street, streetKeys } from "./registration-support.ts";
import { amountOf, codeOf, holding, keys, mainOf, withoutIcons } from "./support.ts";

// Saying from an entry's page of Pessoas that it is the business's own, and where the business is then seen, worked out
// without a socket, on the invented owner's bank. Every name, number, id and request is invented.

const at = "2026-12-11T10:00:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-10", keys });

/** The `main` of the page at `address` of `records`, without icons, checked to answer `status`. */
async function mainAt(address: string, records: Records, status = 200): Promise<string> {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  const answer = await respond(records, view(), { method: "GET", path, query });
  expect([address, answer.status]).toEqual([address, status]);
  return withoutIcons(mainOf(String(answer.body)));
}

const shortKey = keyOfNobody(short);
const longKey = keyOfNobody(long);
const ownAt = `/pessoas/${codeOf("p:own-side")}`;
const proposalAt = (id: string, query = "") => `/conferir/${codeOf(id)}${query}`;

/** What the line `Sou eu` sent to the entry whose key is `key` under `pedido` asks, checked to be read. */
const asking = (key: string, pedido = "pedido-1"): Owning => {
  const body = new TextEncoder().encode(new URLSearchParams({ pedido, chave: keys.secret, acao: "sou-eu" }).toString());
  const outcome = registeringOf({ code: codeOf(key), body }, keys.secret, at);
  if (!outcome.ok || outcome.value.action !== "mine") {
    throw new Error("the form was refused");
  }
  return outcome.value;
};

/** The records after `Sou eu` on the entry whose key is `key` of `records`, and the answer. */
function mine(key: string, records: Records = ownedBank([]), pedido = "pedido-1") {
  const outcome = owned(records, asking(key, pedido));
  return { outcome, after: outcome.ok ? outcome.value : records, answer: owningAnswer(outcome, view(), "") };
}

/** The line `Sou eu` of the entry whose key is `key`, as its page draws it. */
const line = (key: string) =>
  `<form class="mine-line" method="post" action="${entryAt(key)}"><input type="hidden" name="pedido" ` +
  `value="${keys.decisionId}"><input type="hidden" name="chave" value="${keys.secret}"><span>É você ou o seu ` +
  'negócio?</span><button class="btn" name="acao" value="sou-eu">Sou eu</button></form>';

/** The decision on the proposal `id` at `version` pressing `acao`, under `pedido`, on `records`. */
function press(records: Records, id: string, acao: string, version: number, pedido: string) {
  const body = new TextEncoder().encode(
    new URLSearchParams({ versao: String(version), pedido, chave: keys.secret, acao }).toString(),
  );
  const asked = askedOf({ code: codeOf(id), query: "", body }, keys.secret, at);
  if (!asked.ok) {
    throw new Error("the form was refused");
  }
  const outcome = decided(records, asked.value);
  return { after: outcome.ok ? outcome.value : records, answer: decisionAnswer(outcome, asked.value, view()) };
}

describe("accept-this-is-me-entry: an entry of nobody's is said, from its page, to be the business's own", () => {
  it("draws, under the form that registers an entry, one quiet line and the secondary button Sou eu", async () => {
    expect(await mainAt(entryAt(shortKey), ownedBank([]))).toContain(
      `Dá para desfazer depois.</p></form>${line(shortKey)}<section class="person-part">`,
    );
  });

  it("draws it nowhere the register form is not, nor for an entry with no name while the business has no record", async () => {
    const records = { ...street(), people: [...street().people, ownRecordOf()] };

    expect(await mainAt(entryAt(shortKey), ownedBank())).not.toContain("sou-eu");
    expect(await mainAt(`/pessoas/${codeOf(`p:${client.id}`)}`, ownedBank([]))).not.toContain("sou-eu");
    expect(await mainAt(entryAt(streetKeys.quiet), street())).toContain(
      'Dá para desfazer depois.</p></form><section class="person-part">',
    );
    expect(await mainAt(entryAt(streetKeys.quiet), records)).toContain(line(streetKeys.quiet));
  });

  it("reads acao=sou-eu, which needs no name", () => {
    expect(asking(shortKey)).toEqual({ action: "mine", code: codeOf(shortKey), id: "pedido-1", at });
  });

  it("records the business's own record under the entry's name and identifiers, and answers 303 to Pessoas", () => {
    const { after, answer } = mine(shortKey);

    expect(after.people).toEqual([client, { id: ownSide, name: "DONA INVENTADA", identifiers: [short] }]);
    expect(after.proposals).toEqual([
      {
        id: "mine:pedido-1",
        state: "confirmed",
        version: 2,
        changes: [{ kind: "record-person", person: { id: ownSide, name: "DONA INVENTADA", identifiers: [short] } }],
        decisions: [
          { id: "pedido-1", proposal: "mine:pedido-1", expectedVersion: 1, author: "owner", at, action: "confirm" },
        ],
      },
    ]);
    expect(answer).toMatchObject({ status: 303, location: "/pessoas?feito=sou-eu" });
  });

  it("gives the record there is the entry's identifiers, its name staying", () => {
    const { after } = mine(longKey, mine(shortKey).after, "pedido-2");

    expect(after.people).toEqual([client, { id: ownSide, name: "DONA INVENTADA", identifiers: [short, long] }]);
  });

  it("says on Pessoas Anotado: é você., Ver a decisão and Desfazer, found in the records", async () => {
    const { after } = mine(shortKey);
    const said =
      `<div class="done-line" role="status"><span>Anotado: é você.</span> <a href="${proposalAt("mine:pedido-1")}">` +
      `Ver a decisão</a><form class="undo" method="post" action="${proposalAt("mine:pedido-1")}"><input ` +
      `type="hidden" name="versao" value="2"><input type="hidden" name="pedido" value="${keys.decisionId}"><input ` +
      `type="hidden" name="chave" value="${keys.secret}"><button class="btn" name="acao" value="desfazer">` +
      "Desfazer</button></form></div>";

    expect(await mainAt("/pessoas?feito=sou-eu", after)).toContain(`<span class="n">3</span></h1>${said}`);
    expect(await mainAt("/pessoas", after)).not.toContain("done-line");
    expect(await mainAt("/pessoas?feito=sou-eu", ownedBank([]))).toBe(await mainAt("/pessoas", ownedBank([])));
  });

  it("offers no Desfazer on Pessoas when the engine would refuse the undo", async () => {
    const { after } = mine(shortKey);
    const renamed = { ...after, people: [client, { ...ownRecordOf(short), name: "Outro" }] };

    expect(await mainAt("/pessoas?feito=sou-eu", renamed)).toContain("Ver a decisão</a></div>");
  });

  it("takes a request again once its proposal is undone, as any other, and refuses it", () => {
    const { after } = mine(shortKey);
    const undone = press(after, "mine:pedido-1", "desfazer", 2, "pedido-2").after;
    const again = mine(shortKey, undone);

    expect(again.answer.status).toBe(409);
    expect(again.after).toEqual(undone);
  });

  it("asks, while it waits, with every way of appearing it gives, the evidence beside them", async () => {
    const waiting: Proposal = {
      id: "mine:pedido-9",
      state: "suggested",
      version: 1,
      changes: [{ kind: "record-person", person: { ...ownRecordOf(short, long), name: "Dona" } }],
      decisions: [],
    };
    const detail = await mainAt(proposalAt(waiting.id), ownedBank([waiting]));

    expect(detail).toContain('<h3 class="label">A proposta</h3>');
    expect(detail).toContain(
      '<ul class="ids"><li>nome «dona inventada»</li><li>nome «dona maria inventada»</li></ul></div>',
    );
    expect(detail).toContain('<h3 class="label">As evidências</h3><ul class="facts">');
  });

  it("asks of records with no name as sem nome", async () => {
    const nameless: Proposal = {
      id: "mine:pedido-9",
      state: "suggested",
      version: 1,
      changes: [{ kind: "add-identifier", person: ownSide, identifier: { kind: "tax-number", value: "00000000191" } }],
      decisions: [],
    };

    expect(await mainAt(proposalAt(nameless.id), ownedBank([nameless]))).toContain(
      "Este registro é seu? sem nome e 1 forma de aparecer</h2>",
    );
  });

  it("is one decision when the same form is sent twice", () => {
    const { after } = mine(shortKey);
    const again = mine(shortKey, after);

    expect(again.after).toEqual(after);
    expect(again.answer).toMatchObject({ status: 303, location: "/pessoas?feito=sou-eu" });
  });

  it("is refused 409 for an entry a question touches, the page not found for no entry's code, 409 when nameless", async () => {
    const touched = mine(shortKey, ownedBank());
    const nameless = mine(streetKeys.quiet, street());

    expect(touched.outcome.ok).toBe(false);
    expect(touched.answer.status).toBe(409);
    expect(String(touched.answer.body)).toContain("Isto mudou enquanto você olhava. Confira de novo.");
    expect(mine("n:nobody").answer.status).toBe(404);
    expect(nameless.answer.status).toBe(409);
    expect(nameless.after).toEqual(street());
  });

  it("undone, waits in Quem é quem as Este registro é seu?, to be confirmed or refused", async () => {
    const { after } = mine(shortKey);
    const undone = press(after, "mine:pedido-1", "desfazer", 2, "pedido-2").after;
    const detail = await mainAt(proposalAt("mine:pedido-1"), undone);

    expect(undone.people).toEqual([client]);
    expect(detail).toContain(
      '<h2 class="question" id="pergunta">Este registro é seu? «DONA INVENTADA» e 1 forma de aparecer</h2>' +
        '<section class="q-section"><h3 class="label">Por que estou perguntando</h3><p>Você disse que estes ' +
        "registros são seus e depois desfez. Confirme para dizer de novo, ou recuse.</p></section>",
    );
    expect(detail).toContain(
      '<div class="to-line"><span>Você, o seu negócio, aparecendo como:</span><ul class="ids"><li>nome «dona ' +
        "inventada»</li></ul></div>",
    );
    expect(detail).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, sou eu</button><button class="btn" ' +
        'name="acao" value="recusar">Não sou eu</button><button class="btn quiet" name="acao" value="depois">',
    );
    expect(await mainAt("/conferir", undone)).toContain('<span class="qm">no banco</span>');
    expect(await mainAt(entryAt(shortKey), undone)).toContain("Responder em A conferir");
    expect(await mainAt(entryAt(shortKey), undone)).not.toContain("<form");
  });

  it("confirmed again, says Anotado: é você. with the question, and is listed under Decididas as É você", async () => {
    const { after } = mine(shortKey);
    const undone = press(after, "mine:pedido-1", "desfazer", 2, "pedido-2").after;
    const { after: again, answer } = press(undone, "mine:pedido-1", "confirmar", 3, "pedido-3");

    expect(again.people).toEqual(after.people);
    expect(await mainAt(String(answer.location), again)).toContain(
      `<span>Anotado: é você.</span> <a href="${proposalAt("mine:pedido-1")}">Este registro é seu? «DONA ` +
        "INVENTADA» e 1 forma de aparecer</a>",
    );
    expect(await mainAt("/conferir?tipo=decididas", again)).toContain(
      '<span class="qq">É você: «DONA INVENTADA» e 1 forma de aparecer</span>',
    );
    expect(await mainAt(proposalAt("mine:pedido-1"), again)).toContain(
      '<ul class="ids owned"><li>nome «dona inventada»</li></ul>',
    );
  });

  it("refused once undone, says Decidido: Não sou eu., and asks it no more", async () => {
    const { after } = mine(shortKey);
    const undone = press(after, "mine:pedido-1", "desfazer", 2, "pedido-2").after;
    const { after: refused, answer } = press(undone, "mine:pedido-1", "recusar", 3, "pedido-3");

    expect(refused.people).toEqual([client]);
    expect(await mainAt(String(answer.location), refused)).toContain("<span>Decidido: Não sou eu.</span>");
    expect(await mainAt(proposalAt("mine:pedido-1"), refused)).toContain(
      '<h2 class="question" id="pergunta">Este registro é seu? «DONA INVENTADA» e 1 forma de aparecer</h2>',
    );
    expect(await mainAt(proposalAt("mine:pedido-1"), refused)).not.toContain("ids owned");
  });
});

describe("accept-own-record-shown: the business is seen apart at the top of Pessoas, and on a page of its own", () => {
  const records = (): Records => ({ ...ownedBank([]), people: [client, ownRecordOf(short, long)] });

  it("lists the others only, counting and filtering without it, under one quiet row Você that links to its page", async () => {
    const list = await mainAt("/pessoas", records());

    expect(list).toContain(
      '<h1 class="people-title">Pessoas<span class="n">2</span></h1>' +
        `<a class="own-row" href="${ownAt}"><span class="own-text"><span class="you">Você</span> <span ` +
        'class="own-name"><span class="sep">·\u00a0</span>Dona Inventada</span> <span class="own-ways"><span ' +
        'class="sep">·\u00a0</span>2 formas de aparecer</span></span></a><div class="chips"',
    );
    expect(list).toContain('<a href="/pessoas?mostrar=registradas">Registradas<span class="n">1</span></a>');
    expect(list.match(/<tr class="link"/g)).toHaveLength(2);
    expect(list).not.toContain("DONA INVENTADA");
    expect(await mainAt("/pessoas?mostrar=registradas", records())).toContain('Pessoas<span class="n">1</span>');
  });

  it("says one way of appearing in the words that fit one, and has no row with no record", async () => {
    expect(await mainAt("/pessoas", { ...records(), people: [ownRecordOf(short)] })).toContain(
      '<span class="sep">·\u00a0</span>1 forma de aparecer</span>',
    );
    expect(await mainAt("/pessoas", ownedBank([]))).not.toContain("own-row");
  });

  it("shows its page as a person's, tagged você, renamed under its own helper line, with nothing agreed", async () => {
    const page = await mainAt(ownAt, records());

    expect(page).toContain('<h1>Dona Inventada</h1><p class="status">você</p>');
    expect(page).toContain('<p class="note" id="nome-ajuda">É como o seu negócio aparece aqui.</p>');
    expect(page).toContain('<h2 class="section-title">Como aparece</h2>');
    expect(page).toContain('<h2 class="section-title">Dinheiro</h2>');
    expect(page).not.toContain("Combinados");
    expect(page).not.toContain("sou-eu");
    expect(await mainAt(`/pessoas/${codeOf(`p:${client.id}`)}`, records())).toContain("Combinados");
  });

  it("goes on naming the business's own side as você, whatever its record is called", async () => {
    const agreement: Proposal = {
      id: "agreed:pedido-1",
      state: "suggested",
      version: 1,
      changes: [
        {
          kind: "record-obligation",
          obligation: owed("agreement:pedido-1", 500, { debtor: ownSide, creditor: client.id, job: "cozinha" }),
        },
      ],
      decisions: [],
    };

    expect(await mainAt(proposalAt(agreement.id), { ...records(), proposals: [agreement, sameQuestion] })).toContain(
      "Registrar este combinado? Você paga a Cliente Inventado",
    );
  });
});

describe("accept-own-record: a movement whose other side is the business's own record pays nobody", () => {
  it("says on a document's page, under such a movement, what it says of one between the owner's own accounts", async () => {
    const market = { kind: "name", value: "mercado central" } as const;
    const records = payable(nearBank(), { people: [...street().people, ownRecordOf(market)] });
    const said = "Entre suas contas: não é um pagamento a outra pessoa.";

    expect(await mainAt(receiptAt, records)).toContain(said);
    expect(await mainAt(receiptAt, payable())).not.toContain(said);
  });
});

describe("accept-own-record-between-accounts: what the owner says is theirs moved between their accounts, wherever the sums are", () => {
  const money = "/dinheiro?periodo=total";
  const today = "/?periodo=total";
  /** The figure Saiu of the money page, of `written` in `count`. */
  const saiu = (written: string, count: string) =>
    `<section class="sheet"><h2>Saiu</h2><p class="figure">${amountOf(written)}</p><p class="count">${count}</p></section>`;
  /** The figure Saiu of Hoje, of `written` in `count`. */
  const todaySaiu = (written: string, count: string) =>
    '<span class="label">Saiu</span><span class="sr-only">, </span>' +
    `<span class="figure">${amountOf(written)}</span><span class="sr-only">, </span><span class="count">${count}</span>`;
  const ownLine =
    `<p class="line">2 movimentos entre suas contas ficam fora dessas somas: ${amountOf("R$ 2.200,00")} saíram. ` +
    '<a href="/dinheiro?periodo=total&amp;filtro=suas-contas">Ver</a></p>';
  /** What a row says it is, between the owner's accounts by the owner's word, for money out or in. */
  const why = (words: string) =>
    `<td class="what" role="cell"><span class="tag">Entre suas contas</span> <span class="why">${words}: você disse ` +
    "que este nome é seu.</span></td>";
  const latestToOwner = '<li><span class="who">DONA INVENTADA</span>';

  it("counts a transfer to the owner's name in Saiu; after Sou eu, out of Saiu and in the line of what stays out; undone, in Saiu again", async () => {
    const before = await mainAt(money, ownedBank([]));
    const { after } = mine(shortKey);
    const said = await mainAt(money, after);
    const undone = press(after, "mine:pedido-1", "desfazer", 2, "pedido-2").after;

    expect(before).toContain(`${saiu("R$ 2.289,90", "3 movimentos")}</div><div class="chips"`);
    expect(said).toContain(`${saiu("R$ 89,90", "1 movimento")}</div>${ownLine}<div class="chips"`);
    expect(said).toContain(`<td class="who" role="cell">DONA INVENTADA</td>`);
    expect(undone.people).toEqual([client]);
    expect(await mainAt(money, undone)).toBe(before);
  });

  it("says on the row of a transfer to the owner's name and of one from it why it is between the owner's accounts", async () => {
    const { after } = mine(longKey, mine(shortKey).after, "pedido-2");
    const said = await mainAt(money, after);
    const rows = said.split("<tr ").slice(2, -1);

    expect(rows.map((row) => row.includes(why("Para uma conta sua")))).toEqual([true, true, false, false, false]);
    expect(rows.map((row) => row.includes(why("De uma conta sua")))).toEqual([false, false, true, false, false]);
    expect(await mainAt(`${money}&filtro=suas-contas`, after)).toContain("Entre suas contas, 3 movimentos");
    expect(await mainAt(money, ownedBank([]))).not.toContain("você disse que este nome é seu");
  });

  it("leaves it out of Hoje's figures and latest movements, and brings it back once undone", async () => {
    const { after } = mine(shortKey);
    const undone = press(after, "mine:pedido-1", "desfazer", 2, "pedido-2").after;
    const [before, said, again] = await Promise.all(
      [ownedBank([]), after, undone].map((records) => mainAt(today, records)),
    );

    expect(before).toContain(todaySaiu("R$ 2.289,90", "3 movimentos"));
    expect(before).toContain(latestToOwner);
    expect(said).toContain(todaySaiu("R$ 89,90", "1 movimento"));
    expect(said).toContain(`</a></div>${ownLine}<div class="cols">`);
    expect(said).not.toContain(latestToOwner);
    expect(again).toContain(todaySaiu("R$ 2.289,90", "3 movimentos"));
    expect(again).toContain(latestToOwner);
  });

  it("counts none of the own record's money on its page, which an entry of nobody's under that name counted", async () => {
    const figure = (label: string, written: string, count: string) =>
      `<section class="sheet"><h3>${label}</h3><p class="figure">${amountOf(written)}</p><p class="count">${count}</p>`;
    const page = await mainAt(ownAt, mine(shortKey).after);

    expect(await mainAt(entryAt(shortKey), ownedBank([]))).toContain(figure("Saiu", "R$ 2.200,00", "2 movimentos"));
    expect(page).toContain(figure("Entrou", "R$ 0,00", "nenhum movimento"));
    expect(page).toContain(figure("Saiu", "R$ 0,00", "nenhum movimento"));
    expect(page).toContain(why("Para uma conta sua"));
  });

  it("says on a document's page, on the row of such a movement near it, why it is between the owner's accounts", async () => {
    const market = { kind: "name", value: "mercado central" } as const;
    const records = payable(nearBank(), { people: [...street().people, ownRecordOf(market)] });

    expect(await mainAt(receiptAt, records)).toContain(why("De uma conta sua"));
    expect(await mainAt(receiptAt, payable())).not.toContain("você disse que este nome é seu");
  });
});

describe("accept-own-record: a question that gives the business's own record an identifier asks the owner, as você", () => {
  const giving = (...identifiers: readonly Identifier[]): Proposal => ({
    id: "who-is-who:own",
    state: "suggested",
    version: 1,
    changes: identifiers.map((identifier) => ({ kind: "add-identifier", person: ownSide, identifier })),
    decisions: [],
  });
  const records = (proposal: Proposal): Records => ({
    ...ownedBank([proposal]),
    people: [client, ownRecordOf(short)],
  });
  const at = proposalAt("who-is-who:own");

  it("asks «X» é você?, says why in the same voice, shows the record as você, and answers Sim, sou eu or Não sou eu", async () => {
    const detail = await mainAt(at, records(giving(long)));

    expect(detail).toContain('<h2 class="question" id="pergunta">«DONA MARIA INVENTADA» é você?</h2>');
    expect(detail).toContain(
      "<p>Estes nomes ou números aparecem junto dos seus, ou parecidos com eles. Nomes sozinhos não provam que são " +
        "seus: por isso a pergunta.</p>",
    );
    expect(detail).toContain("<span>Você (Dona Inventada) passa a ter também:</span>");
    expect(detail).toContain(
      '<button class="btn primary" name="acao" value="confirmar">Sim, sou eu</button><button class="btn" ' +
        'name="acao" value="recusar">Não sou eu</button><button class="btn quiet"',
    );
    expect(await mainAt("/conferir", records(giving(long)))).toContain(
      '<span class="qq">«DONA MARIA INVENTADA» é você?</span><span class="qm">no banco</span>',
    );
  });

  it("asks of several records Estes N registros são seus?", async () => {
    expect(await mainAt(at, records(giving(long, { kind: "name", value: "mercado central" })))).toContain(
      '<h2 class="question" id="pergunta">Estes 2 registros são seus?</h2>',
    );
  });

  it("confirmed, says Anotado: é você. with the question, and is listed under Decididas as É você", async () => {
    const { after, answer } = press(records(giving(long)), "who-is-who:own", "confirmar", 1, "pedido-1");

    expect(after.people).toEqual([client, ownRecordOf(short, long)]);
    expect(await mainAt(String(answer.location), after)).toContain(
      `<span>Anotado: é você.</span> <a href="${at}">«DONA MARIA INVENTADA» é você?</a>`,
    );
    expect(await mainAt("/conferir?tipo=decididas", after)).toContain(
      '<span class="qq">É você: «DONA MARIA INVENTADA» e 1 forma de aparecer</span>',
    );
    expect(await mainAt(at, after)).toContain('<ul class="ids owned"><li>nome «dona maria inventada»</li></ul>');
  });

  it("refused, says Decidido: Não sou eu. and keeps its question as its heading", async () => {
    const { after, answer } = press(records(giving(long)), "who-is-who:own", "recusar", 1, "pedido-1");

    expect(after.people).toEqual([client, ownRecordOf(short)]);
    expect(await mainAt(String(answer.location), after)).toContain("<span>Decidido: Não sou eu.</span>");
    expect(await mainAt(at, after)).toContain('<h2 class="question" id="pergunta">«DONA MARIA INVENTADA» é você?</h2>');
    expect(await mainAt(at, after)).not.toContain("ids owned");
  });

  it("asks of another person's identifiers in the third person, as before", async () => {
    const other: Proposal = {
      ...giving(long),
      changes: [{ kind: "add-identifier", person: client.id, identifier: long }],
    };

    expect(await mainAt(at, records(other))).toContain(
      '<h2 class="question" id="pergunta">DONA MARIA INVENTADA é Cliente Inventado?</h2>',
    );
  });
});

import { describe, expect, it } from "vitest";
import { ownSide } from "../../src/core/ledger.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { type Asked, askedOf, decided, decisionAnswer } from "../../src/web/decision.ts";
import { respond, type View } from "../../src/web/respond.ts";
import { client, givingQuestion, long, ownedBank, ownRecordOf, sameQuestion, short } from "./own-support.ts";
import { codeOf, holding, keys, mainOf, withoutIcons } from "./support.ts";

// Answering a question of who is who with "this is me", from A conferir, worked out without a socket, on the invented
// owner's bank. Every name, number, id and request is invented.

const at = "2026-12-11T10:00:00.000Z";
const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-10", keys });

/** The `main` of the page at `address` of `records`, without icons, checked to answer `status`. */
async function mainAt(address: string, records: Records, status = 200): Promise<string> {
  const [path = "", query = ""] = address.split(/(?=\?)/);
  const answer = await respond(records, view(), { method: "GET", path, query });
  expect([address, answer.status]).toEqual([address, status]);
  return withoutIcons(mainOf(String(answer.body)));
}

/** The bar's form of a question at `version`, pressing `acao`, under `pedido`. */
const form = (acao: string, version = 1, pedido = "pedido-1") =>
  new TextEncoder().encode(
    new URLSearchParams({ versao: String(version), pedido, chave: keys.secret, acao }).toString(),
  );

/** What the form pressing `acao` sent to the proposal `id` asks, checked to be read. */
const asking = (id: string, acao = "sou-eu", version = 1, pedido = "pedido-1"): Asked => {
  const outcome = askedOf({ code: codeOf(id), query: "", body: form(acao, version, pedido) }, keys.secret, at);
  if (!outcome.ok) {
    throw new Error("the form was refused");
  }
  return outcome.value;
};

/** The records after `Sou eu` on the proposal `id` of `records`, under `pedido`, and the answer. */
function mine(records: Records, id = sameQuestion.id, pedido = "pedido-1", version = 1) {
  const asked = asking(id, "sou-eu", version, pedido);
  const outcome = decided(records, asked);
  return { outcome, after: outcome.ok ? outcome.value : records, answer: decisionAnswer(outcome, asked, view()) };
}

const proposalAt = (id: string, query = "") => `/conferir/${codeOf(id)}${query}`;

/** The bar of the question of the two names, with `Sou eu` when `offered`. */
const bar = (offered: boolean) =>
  `<form class="q-actions" method="post" action="${proposalAt(sameQuestion.id)}"><input type="hidden" ` +
  `name="versao" value="1"><input type="hidden" name="pedido" value="${keys.decisionId}"><input type="hidden" ` +
  `name="chave" value="${keys.secret}"><button class="btn primary" name="acao" value="confirmar">Sim, é a mesma ` +
  'pessoa</button><button class="btn" name="acao" value="recusar">Não é a mesma pessoa</button>' +
  `${offered ? '<button class="btn" name="acao" value="sou-eu">Sou eu</button>' : ""}` +
  '<button class="btn quiet" name="acao" value="depois">Decidir depois</button></form>';

describe("accept-this-is-me-question: a question that would record a new person can be answered Sou eu", () => {
  it("offers Sou eu, secondary, after the two answers and before leaving it for later", async () => {
    expect(await mainAt(proposalAt(sameQuestion.id), ownedBank())).toContain(bar(true));
  });

  it("offers it while the business's record lacks one of the identifiers, never when it holds both", async () => {
    const lacking = { ...ownedBank(), people: [client, ownRecordOf(short)] };
    const full = { ...ownedBank(), people: [client, ownRecordOf(long, short)] };

    expect(await mainAt(proposalAt(sameQuestion.id), lacking)).toContain(bar(true));
    expect(await mainAt(proposalAt(sameQuestion.id), full)).toContain(bar(false));
  });

  it("offers it not when the people would refuse it, as when another person holds one of the identifiers", async () => {
    const taken = { ...ownedBank(), people: [{ ...client, identifiers: [long] }] };

    expect(await mainAt(proposalAt(sameQuestion.id), taken)).toContain(bar(false));
  });

  it("offers it on no question that does not record a new person", async () => {
    expect(await mainAt(proposalAt(givingQuestion.id), ownedBank())).not.toContain("sou-eu");
  });

  it("records, in place of the person, the business's own record under its reserved id, as the owner's correction", () => {
    const { after } = mine(ownedBank());
    const [question] = after.proposals as readonly Proposal[];
    const changes = [
      { kind: "record-person", person: { id: ownSide, name: "DONA INVENTADA", identifiers: [short, long] } },
    ];

    expect(after.people).toEqual([client, { id: ownSide, name: "DONA INVENTADA", identifiers: [short, long] }]);
    expect(question).toEqual({
      ...sameQuestion,
      state: "corrected",
      version: 2,
      decisions: [
        {
          id: "pedido-1",
          proposal: sameQuestion.id,
          expectedVersion: 1,
          author: "owner",
          at,
          action: "correct",
          changes,
        },
      ],
    });
  });

  it("gives the record there is each identifier it lacks, its name staying", () => {
    const { after } = mine({ ...ownedBank(), people: [ownRecordOf(long), client] });

    expect(after.people).toEqual([ownRecordOf(long, short), client]);
  });

  it("is answered 303 to the next question, whose page says Anotado: é você., the question as a link and Desfazer", async () => {
    const { after, answer } = mine(ownedBank());
    const done = `?feito=${codeOf(sameQuestion.id)}`;

    expect(answer).toMatchObject({ status: 303, location: proposalAt(givingQuestion.id, done) });
    expect(await mainAt(proposalAt(givingQuestion.id, done), after)).toContain(
      '<div class="done-line" role="status"><span>Anotado: é você.</span> ' +
        `<a href="${proposalAt(sameQuestion.id)}">DONA INVENTADA e DONA MARIA INVENTADA são a mesma pessoa?</a>` +
        `<form class="undo" method="post" action="${proposalAt(sameQuestion.id)}"><input type="hidden" ` +
        `name="versao" value="2"><input type="hidden" name="pedido" value="${keys.decisionId}"><input ` +
        `type="hidden" name="chave" value="${keys.secret}"><button class="btn" name="acao" value="desfazer">` +
        "Desfazer</button></form></div>",
    );
  });

  it("is listed under Decididas as É você, with the ways of appearing, its page listing them and Desfazer", async () => {
    const { after } = mine(ownedBank());
    const list = await mainAt("/conferir?tipo=decididas", after);
    const detail = await mainAt(proposalAt(sameQuestion.id), after);

    expect(list).toContain('<span class="qq">É você: «DONA INVENTADA» e 2 formas de aparecer</span>');
    expect(detail).toContain(
      '<h2 class="question" id="pergunta">É você: «DONA INVENTADA» e 2 formas de aparecer</h2>' +
        '<p class="decided-line">Já decidida: corrigida em 11/12/2026 às 07:00</p><ul class="ids owned">' +
        "<li>nome «dona inventada»</li><li>nome «dona maria inventada»</li></ul>" +
        `<form class="undo" method="post" action="${proposalAt(sameQuestion.id)}">`,
    );
  });

  it("says one way of appearing in the words that fit one", async () => {
    const one: Proposal = {
      ...sameQuestion,
      changes: [{ kind: "record-person", person: { id: "person:dona", name: "Dona", identifiers: [short] } }],
    };
    const { after } = mine(ownedBank([one]));

    expect(await mainAt(proposalAt(one.id), after)).toContain("É você: «Dona» e 1 forma de aparecer</h2>");
  });

  it("says nothing was just decided of a new person corrected otherwise than by Sou eu", async () => {
    const other: Proposal = {
      ...sameQuestion,
      state: "corrected",
      version: 2,
      decisions: [
        {
          id: "pedido-1",
          proposal: sameQuestion.id,
          expectedVersion: 1,
          author: "owner",
          at,
          action: "correct",
          changes: [{ kind: "record-person", person: { id: "person:outra", name: "Outra", identifiers: [short] } }],
        },
      ],
    };

    expect(await mainAt(`/conferir?feito=${codeOf(sameQuestion.id)}`, ownedBank([other]))).not.toContain("done-line");
  });

  it("is one decision when the same form is sent twice", () => {
    const { after } = mine(ownedBank());
    const again = mine(after);

    expect(again.after).toEqual(after);
    expect(again.answer).toMatchObject({ status: 303 });
  });

  it("is undone like any other, the question then waiting again as it was, with its three answers", async () => {
    const { after } = mine(ownedBank());
    const asked = asking(sameQuestion.id, "desfazer", 2, "pedido-2");
    const undone = decided(after, asked);
    const records = undone.ok ? undone.value : after;

    expect(records.people).toEqual([client]);
    expect(records.proposals[0]).toMatchObject({ state: "suggested", version: 3 });
    expect(await mainAt(proposalAt(sameQuestion.id), records)).toContain(bar(true).replace('value="1"', 'value="3"'));
  });

  it("is refused 409, with no alert, for a question that does not record a new person, and changes nothing", async () => {
    const { outcome, answer } = mine(ownedBank(), givingQuestion.id);

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "undecidable" } });
    expect(answer.status).toBe(409);
    expect(String(answer.body)).not.toContain('role="alert"');
  });

  it("is refused 409, as what cannot be recorded, when the business's record holds every identifier already", () => {
    const { outcome, answer } = mine({ ...ownedBank(), people: [client, ownRecordOf(short, long)] });

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused", refusal: { reason: "no-changes" } } });
    expect(answer.status).toBe(409);
    expect(String(answer.body)).toContain(
      "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.",
    );
  });

  it("is refused 409 for a version that is not the one kept, as any decision", () => {
    const { outcome, answer } = mine(ownedBank(), sameQuestion.id, "pedido-1", 7);

    expect(outcome).toMatchObject({ ok: false, refusal: { reason: "refused", refusal: { reason: "stale-version" } } });
    expect(answer.status).toBe(409);
  });
});

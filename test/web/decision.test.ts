import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Identifier, Person } from "../../src/core/people.ts";
import { type Command, decide, type Proposal } from "../../src/core/proposals.ts";
import type { Records } from "../../src/store/rows.ts";
import { type Asked, askedOf, decided, decisionAnswer, decisionAt } from "../../src/web/decision.ts";
import { bodyLimit, refusedUnread, type Sender, tooLarge } from "../../src/web/own-form.ts";
import { type Response, respond, type View } from "../../src/web/respond.ts";
import { owed, reais } from "../core/support.ts";
import { week } from "./money-support.ts";
import { codeOf, contents, friday, holding, itemProposal, keys, mainOf, proposedItem } from "./support.ts";

// Decisions sent from A conferir, worked out without a socket: over the invented Friday's documents and the bank's
// invented week, with proposals of every form made of invented names, numbers and changes.

const name = (value: string): Identifier => ({ kind: "name", value });
const tax = (value: string): Identifier => ({ kind: "tax-number", value });

const fulana: Person = { id: "person:fulana", name: "Fulana Exemplo", identifiers: [name("fulana exemplo")] };
const beltrano: Person = { id: "person:beltrano", name: "Beltrano Exemplo", identifiers: [tax("55555555555")] };

const proposal = (id: string, changes: Proposal["changes"], fields: Partial<Proposal> = {}): Proposal => ({
  id,
  state: "suggested",
  version: 1,
  changes,
  decisions: [],
  ...fields,
});

/** The ids of the proposals kept. */
const ids = {
  gravel: `item-proposal:${contents.gravel}`,
  pair: "who-is-who:pair",
  taken: "who-is-who:taken",
  relink: "relink:transfer",
  quote: `item-proposal:${contents.quote}`,
  done: `item-proposal:${contents.late}`,
  sand: `item-proposal:${contents.sand}`,
} as const;

/** The proposals kept, in order: of every form, waiting or decided. */
const proposals = () => ({
  gravel: itemProposal(proposedItem(contents.gravel)),
  pair: proposal("who-is-who:pair", [
    {
      kind: "record-person",
      person: { id: "person:cliente", name: "Cliente Inventado", identifiers: [name("cliente inventado")] },
    },
  ]),
  taken: proposal("who-is-who:taken", [{ kind: "add-identifier", person: fulana.id, identifier: tax("55555555555") }]),
  relink: proposal("relink:transfer", [
    {
      kind: "relink-bank-evidence",
      evidence: { id: "evidence-2", payment: "transfer", source: "saldo", transaction: "t-2" },
      replaces: "evidence-1",
    },
  ]),
  quote: itemProposal(proposedItem(contents.quote), "pending"),
  done: { ...itemProposal(proposedItem(contents.late)), state: "confirmed", version: 2 } as Proposal,
  sand: itemProposal(proposedItem(contents.sand)),
});

const records = (): Records => ({
  ...friday(),
  bank: week(),
  people: [fulana, beltrano],
  proposals: Object.values(proposals()),
});

const own = "127.0.0.1:4320";
const at = "2026-12-10T17:05:00.000Z";

/** A sender from the application's own page, with `fields` instead. */
const sender = (fields: Partial<Sender> = {}): Sender => ({
  host: own,
  origin: `http://${own}`,
  fetchSite: "same-origin",
  contentType: "application/x-www-form-urlencoded",
  ...fields,
});

/** A form's body, its fields in order, as the browser writes it. */
const body = (fields: readonly (readonly [string, string])[]) =>
  new TextEncoder().encode(new URLSearchParams(fields.map(([key, value]) => [key, value])).toString());

/** The bar's form of `id` at `version`, pressing `acao`, sent under `pedido`, with `more` fields after. */
const form = (acao: string, fields: { versao?: string; pedido?: string; chave?: string } = {}) =>
  body([
    ["versao", fields.versao ?? "1"],
    ["pedido", fields.pedido ?? "pedido-1"],
    ["chave", fields.chave ?? keys.secret],
    ["acao", acao],
  ]);

/** The form `bytes` sent with `query` to the address of the proposal `id`, which holds its code. */
const posted = (id: string, bytes: Uint8Array, query = "") => ({ code: codeOf(id), query, body: bytes });

/** What the form `bytes` sent to the proposal `id` asks, the secret being the tests'. */
const ask = (id: string, bytes: Uint8Array, query = "") => askedOf(posted(id, bytes, query), keys.secret, at);

/** What `bytes` asks, as the tests expect it was accepted. */
const asked = (id: string, bytes: Uint8Array, query = ""): Asked => {
  const outcome = ask(id, bytes, query);
  if (!outcome.ok) {
    throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return outcome.value;
};

const view = (): View => ({ business: undefined, file: holding({}), today: "2026-01-10", keys });

const notFromHere = { status: 403, type: "text/plain; charset=utf-8", body: "Pedido recusado: não veio desta tela." };
const malformed = { status: 400, type: "text/plain; charset=utf-8", body: "Pedido malformado." };

describe("accept-decide-only-from-own-page: a decision is taken only from the application's own page", () => {
  it("takes a POST to a proposal's address as a decision, and nothing else", () => {
    expect(decisionAt(`/conferir/${codeOf(ids.pair)}`)).toBe(codeOf(ids.pair));
    expect(decisionAt("/conferir/who-is-who%3Apair")).toBe("who-is-who%3Apair");
    expect(decisionAt("/conferir/")).toBe("");
    for (const path of ["/conferir", "/", "/obras/conferir/x", "/conferirx/a", "/documentos/x"]) {
      expect(decisionAt(path)).toBeUndefined();
    }
  });

  it("accepts the Origin of the name it was addressed to, by either of its own names, with or without Sec-Fetch-Site", () => {
    for (const host of ["127.0.0.1:4320", "localhost:4320"]) {
      for (const fetchSite of ["same-origin", undefined]) {
        expect(refusedUnread(sender({ host, origin: `http://${host}`, fetchSite }))).toBeUndefined();
      }
    }
  });

  it.each([
    ["no Origin", undefined],
    ["the Origin of an opaque page", "null"],
    ["another site's Origin", "http://example.com"],
    ["another site's Origin on the same port", "http://example.com:4320"],
    ["its own address on another port", "http://127.0.0.1:1"],
    ["its other name, not the one it was addressed to", "http://localhost:4320"],
    ["its address over HTTPS", "https://127.0.0.1:4320"],
    ["its address with a path", "http://127.0.0.1:4320/"],
    ["its address twice", "http://127.0.0.1:4320, http://127.0.0.1:4320"],
    ["its address in capitals", "HTTP://127.0.0.1:4320"],
    ["no scheme", "127.0.0.1:4320"],
  ])("refuses %s as not coming from its page", (_what, origin) => {
    expect(refusedUnread(sender({ origin }))).toEqual(notFromHere);
  });

  it.each(["cross-site", "same-site", "none", "", "Same-Origin", "same-origin, cross-site"])(
    "refuses a request the browser says comes from %j",
    (fetchSite) => {
      expect(refusedUnread(sender({ fetchSite }))).toEqual(notFromHere);
    },
  );

  it("refuses by where it comes from before what it holds", () => {
    expect(refusedUnread(sender({ origin: "http://example.com", contentType: "text/plain" }))).toEqual(notFromHere);
  });

  it("refuses a form whose chave is not the secret of this run, before reading any other field", () => {
    for (const chave of [
      undefined,
      "",
      "invented-secret-of-this-ru",
      "invented-secret-of-this-runs",
      "Invented-secret-of-this-run",
      " invented-secret-of-this-run",
      "invented-secret-of-this-rum",
    ]) {
      const fields: [string, string][] = [["acao", "nada"]];
      expect(ask(ids.gravel, body(chave === undefined ? fields : [...fields, ["chave", chave]]))).toEqual({
        ok: false,
        refusal: notFromHere,
      });
    }
  });

  it("reads the chave by its first value", () => {
    const twice = (first: string, second: string) =>
      body([
        ["chave", first],
        ["chave", second],
        ["acao", "confirmar"],
        ["versao", "1"],
        ["pedido", "p"],
      ]);

    expect(ask(ids.gravel, twice("outra", keys.secret))).toEqual({ ok: false, refusal: notFromHere });
    expect(ask(ids.gravel, twice(keys.secret, "outra")).ok).toBe(true);
  });

  it("refuses an empty chave even against an empty secret's digest of anything else", () => {
    expect(askedOf(posted(ids.gravel, form("confirmar")), "", at)).toEqual({
      ok: false,
      refusal: notFromHere,
    });
    expect(askedOf(posted(ids.gravel, form("confirmar", { chave: "" })), "", at).ok).toBe(true);
  });
});

describe("accept-decide-request-limits: a decision is a small form with the bar's fields", () => {
  it.each([
    "application/x-www-form-urlencoded",
    "application/x-www-form-urlencoded; charset=UTF-8",
    "application/x-www-form-urlencoded ;charset=utf-8",
    "Application/X-WWW-Form-URLEncoded",
  ])("takes a body of %j", (contentType) => {
    expect(refusedUnread(sender({ contentType }))).toBeUndefined();
  });

  it.each([
    undefined,
    "",
    "text/plain",
    "multipart/form-data; boundary=x",
    "application/json",
    "application/x-www-form-urlencodedx",
    "application/x-www-form-urlencoded-x",
    "x-application/x-www-form-urlencoded",
  ])("refuses a body of %j with 415, saying it must come from a form", (contentType) => {
    expect(refusedUnread(sender({ contentType }))).toEqual({
      status: 415,
      type: "text/plain; charset=utf-8",
      body: "Este pedido precisa vir de um formulário.",
    });
  });

  it("allows a body of 4096 bytes and says a longer one is too large", () => {
    expect(bodyLimit).toBe(4096);
    expect(tooLarge).toEqual({ status: 413, type: "text/plain; charset=utf-8", body: "Pedido grande demais." });
  });

  it("reads each button's acao as its action, the version, the id of the request, the proposal's code and the kind listed", () => {
    for (const [acao, action] of [
      ["confirmar", "confirm"],
      ["recusar", "reject"],
      ["depois", "defer"],
      ["desfazer", "undo"],
    ] as const) {
      expect(ask(ids.pair, form(acao, { versao: "7", pedido: "pedido-a" }), "?tipo=pessoas")).toEqual({
        ok: true,
        value: { code: codeOf(ids.pair), filter: "people", id: "pedido-a", expectedVersion: 7, action, at },
      });
    }
  });

  it("reads every field by its first value, and nothing else of the form", () => {
    const bytes = body([
      ["acao", "recusar"],
      ["acao", "confirmar"],
      ["versao", "2"],
      ["versao", "x"],
      ["pedido", "primeiro"],
      ["pedido", ""],
      ["chave", keys.secret],
      ["author", "intruso"],
      ["at", "2000-01-01T00:00:00.000Z"],
      ["proposal", "outra"],
    ]);

    expect(asked(ids.gravel, bytes)).toEqual({
      code: codeOf(ids.gravel),
      filter: undefined,
      id: "primeiro",
      expectedVersion: 2,
      action: "reject",
      at,
    });
  });

  it.each([
    undefined,
    "",
    "Confirmar",
    "confirm",
    "reject",
    "defer",
    "correct",
    "corrigir",
    "undo",
    "Desfazer",
    "constructor",
    "toString",
  ])("refuses an acao of %j as malformed", (acao) => {
    const fields: [string, string][] = [
      ["versao", "1"],
      ["pedido", "p"],
      ["chave", keys.secret],
    ];
    expect(ask(ids.gravel, body(acao === undefined ? fields : [...fields, ["acao", acao]]))).toEqual({
      ok: false,
      refusal: malformed,
    });
  });

  it("reads a version written in plain digits, as many as there are", () => {
    for (const [versao, version] of [
      ["0", 0],
      ["1", 1],
      ["007", 7],
      ["1234567890", 1_234_567_890],
    ] as const) {
      expect(asked(ids.gravel, form("confirmar", { versao })).expectedVersion).toBe(version);
    }
  });

  it.each(["", " 1", "1 ", "+1", "-1", "1.0", "1e3", "0x1", "1_000", "١", "１", "Infinity"])(
    "refuses a version of %j as malformed",
    (versao) => {
      expect(ask(ids.gravel, form("confirmar", { versao }))).toEqual({ ok: false, refusal: malformed });
      expect(
        ask(
          ids.gravel,
          body([
            ["acao", "confirmar"],
            ["pedido", "p"],
            ["chave", keys.secret],
          ]),
        ),
      ).toEqual({ ok: false, refusal: malformed });
    },
  );

  it("takes an id of the request of 1 to 100 characters, counting each character once however it is written", () => {
    for (const pedido of ["x", "x".repeat(100), "😀".repeat(100)]) {
      expect(asked(ids.gravel, form("confirmar", { pedido })).id).toBe(pedido);
    }
    for (const pedido of ["", "x".repeat(101), "😀".repeat(101)]) {
      expect(ask(ids.gravel, form("confirmar", { pedido }))).toEqual({ ok: false, refusal: malformed });
    }
    expect(
      ask(
        ids.gravel,
        body([
          ["acao", "confirmar"],
          ["versao", "1"],
          ["chave", keys.secret],
        ]),
      ),
    ).toEqual({ ok: false, refusal: malformed });
  });

  it("takes what follows /conferir/ as the code of the proposal, as it is, decoding nothing", () => {
    for (const code of ["%E0%A4%A", "who-is-who%3Apair", codeOf(ids.pair)]) {
      expect(askedOf({ code, query: "", body: form("confirmar") }, keys.secret, at)).toMatchObject({
        ok: true,
        value: { code },
      });
    }
  });

  it("reads a body that is not UTF-8 as nothing it knows", () => {
    expect(ask(ids.gravel, new Uint8Array([0xff, 0xfe, 0x3d, 0x00]))).toEqual({
      ok: false,
      refusal: notFromHere,
    });
  });
});

/** The command a decision `asked` of a button of the bar or of the undo gives the engine. */
const commandOf = (value: Asked, id: string): Command => {
  if (value.action === "correct" || value.action === "mine") {
    throw new Error("a correction's command depends on its fields or on the people");
  }
  return {
    id: value.id,
    proposal: id,
    expectedVersion: value.expectedVersion,
    author: "owner",
    at: value.at,
    action: value.action,
  };
};

describe("accept-decide-writes-once: a decision is the engine's, taken against the version shown, once for each request", () => {
  it("confirms an item as the engine does, recording it with the decision by the owner, at the server's time", () => {
    const before = records();
    const value = asked(ids.gravel, form("confirmar"));
    const outcome = decided(before, value);
    const engine = decide(before, commandOf(value, ids.gravel));

    expect(engine.ok).toBe(true);
    expect(outcome).toEqual({ ok: true, value: { ...before, ...(engine.ok ? engine.value : {}) } });
    const after = outcome.ok ? outcome.value : before;
    expect(after.ledger.items).toEqual([...before.ledger.items, proposedItem(contents.gravel)]);
    expect(after.proposals.find(({ id }) => id === ids.gravel)).toEqual({
      ...proposals().gravel,
      state: "confirmed",
      version: 2,
      decisions: [
        {
          id: "pedido-1",
          proposal: ids.gravel,
          expectedVersion: 1,
          author: "owner",
          at,
          action: "confirm",
        },
      ],
    });
    expect({ ...after, ledger: before.ledger, proposals: before.proposals }).toEqual(before);
  });

  it("changes the ledger and the people only on confirming: rejecting and leaving for later change only the proposal", () => {
    for (const [acao, state] of [
      ["recusar", "rejected"],
      ["depois", "pending"],
    ] as const) {
      for (const id of [ids.gravel, ids.pair]) {
        const before = records();
        const outcome = decided(before, asked(id, form(acao)));
        const after = outcome.ok ? outcome.value : before;

        expect(after.ledger).toEqual(before.ledger);
        expect(after.people).toEqual(before.people);
        expect(after.proposals.find((each) => each.id === id)?.state).toBe(state);
      }
    }
  });

  it("records a new person on confirming who is who", () => {
    const outcome = decided(records(), asked(ids.pair, form("confirmar")));

    expect(outcome.ok && outcome.value.people.map(({ id }) => id)).toEqual([fulana.id, beltrano.id, "person:cliente"]);
  });

  it("takes the same request arriving twice as one decision, whatever the second asks", () => {
    const first = decided(records(), asked(ids.gravel, form("confirmar")));
    const once = first.ok ? first.value : records();

    for (const again of [form("confirmar"), form("recusar"), form("depois", { versao: "9" })]) {
      expect(decided(once, asked(ids.gravel, again))).toEqual({ ok: true, value: once });
    }
  });

  it("decides a proposal left for later", () => {
    const outcome = decided(records(), asked(ids.quote, form("confirmar")));

    expect(outcome.ok && outcome.value.proposals.find(({ id }) => id === ids.quote)?.state).toBe("confirmed");
  });

  it.each([
    ["no proposal has the id", "nada", "unknown"],
    ["the proposal is a re-link, which this screen cannot decide", ids.relink, "undecidable"],
  ])("decides nothing when %s", (_what, id, reason) => {
    const before = records();

    expect(decided(before, asked(id, form("confirmar")))).toMatchObject({
      ok: false,
      refusal: { records: before, reason },
    });
  });

  it("decides nothing for a code no proposal has, the id of a proposal or its id through encodeURIComponent among them", () => {
    const before = records();
    for (const code of [ids.gravel, encodeURIComponent(ids.gravel), codeOf("nada")]) {
      const value = { ...asked(ids.gravel, form("confirmar")), code };

      expect(decided(before, value)).toEqual({ ok: false, refusal: { records: before, reason: "unknown" } });
    }
  });

  it("decides the proposal whose code the address gives, the command carrying its id", () => {
    const before = records();
    const value = asked(ids.pair, form("recusar"));
    const engine = decide(before, commandOf(value, ids.pair));

    expect(decided(before, value)).toEqual({ ok: true, value: engine.ok && { ...before, ...engine.value } });
  });

  it("passes on the engine's refusal, with the records as they were: a stale version, a state that allows it no more, a change refused", () => {
    for (const [id, fields, refusal] of [
      [ids.gravel, { versao: "2" }, { reason: "stale-version", current: 1 }],
      [ids.done, { versao: "2" }, { reason: "not-allowed", state: "confirmed", action: "confirm" }],
      [ids.taken, {}, { reason: "change-refused", index: 0 }],
    ] as const) {
      const before = records();
      const outcome = decided(before, asked(id, form("confirmar", fields)));

      expect(outcome).toMatchObject({
        ok: false,
        refusal: { records: before, reason: "refused", proposal: { id }, refusal },
      });
    }
  });
});

/** The answer to the form `bytes` sent to `id` with `query`, decided on `before`. */
const answerTo = (before: Records, id: string, bytes: Uint8Array, query = "") => {
  const value = asked(id, bytes, query);
  return decisionAnswer(decided(before, value), value, view());
};

const address = codeOf;

describe("accept-decide-answers: after a decision the browser goes on to the next proposal; a refusal shows the proposal again", () => {
  it("sends the browser on to the proposal that follows the decided one, saying which was decided", () => {
    expect(answerTo(records(), ids.gravel, form("confirmar"))).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: `/conferir/${address(ids.pair)}?feito=${address(ids.gravel)}`,
    });
  });

  it("goes on within the kind listed, skipping what was decided, from the last to the first, keeping the kind", () => {
    const location = (id: string, query: string, acao = "confirmar") =>
      (answerTo(records(), id, form(acao), query) as { location?: string }).location;

    expect(location(ids.gravel, "?tipo=itens")).toBe(
      `/conferir/${address(ids.quote)}?tipo=itens&feito=${address(ids.gravel)}`,
    );
    expect(location(ids.quote, "?tipo=itens")).toBe(
      `/conferir/${address(ids.sand)}?tipo=itens&feito=${address(ids.quote)}`,
    );
    expect(location(ids.sand, "?tipo=itens")).toBe(
      `/conferir/${address(ids.gravel)}?tipo=itens&feito=${address(ids.sand)}`,
    );
    expect(location(ids.pair, "?tipo=pessoas")).toBe(
      `/conferir/${address(ids.taken)}?tipo=pessoas&feito=${address(ids.pair)}`,
    );
  });

  it("goes on to the first of the kind listed when the decided one is of another kind", () => {
    expect((answerTo(records(), ids.pair, form("recusar"), "?tipo=itens") as { location?: string }).location).toBe(
      `/conferir/${address(ids.gravel)}?tipo=itens&feito=${address(ids.pair)}`,
    );
  });

  it("goes back to the list when nothing else of the kind waits, the one left for later still in it", () => {
    const only: Records = { ...records(), proposals: [proposals().gravel, proposals().pair] };

    for (const acao of ["confirmar", "depois"]) {
      expect((answerTo(only, ids.gravel, form(acao), "?tipo=itens") as { location?: string }).location).toBe(
        `/conferir?tipo=itens&feito=${address(ids.gravel)}`,
      );
    }
    expect((answerTo(only, ids.pair, form("confirmar")) as { location?: string }).location).toBe(
      `/conferir/${address(ids.gravel)}?feito=${address(ids.pair)}`,
    );
  });

  it("goes on past one left for later to the next, as before deciding", () => {
    expect((answerTo(records(), ids.gravel, form("depois"), "?tipo=itens") as { location?: string }).location).toBe(
      `/conferir/${address(ids.quote)}?tipo=itens&feito=${address(ids.gravel)}`,
    );
  });

  it("sends the same request arriving again where the first went", () => {
    const first = decided(records(), asked(ids.gravel, form("confirmar")));
    const once = first.ok ? first.value : records();

    expect(answerTo(once, ids.gravel, form("recusar"))).toMatchObject({
      status: 303,
      location: `/conferir/${address(ids.pair)}?feito=${address(ids.gravel)}`,
    });
  });

  it("answers an unknown proposal with the page not found", () => {
    const answer = answerTo(records(), "nada", form("confirmar"));

    expect(answer).toMatchObject({ status: 404, type: "text/html; charset=utf-8" });
    expect(answer.body).toContain("<h1>Página não encontrada</h1>");
    expect(answer.body).toContain('<span class="count"><span class="sr-only">, </span>6</span>');
  });

  it("answers an address that is no proposal's code with the page not found, the old address of a proposal among them, writing nothing", () => {
    const code = codeOf(ids.gravel);
    for (const sent of [
      encodeURIComponent(ids.gravel),
      ids.gravel,
      code.toUpperCase(),
      code.slice(0, 31),
      `${code}0`,
      `${code}/`,
      "",
      codeOf("nada"),
    ]) {
      const value = askedOf({ code: sent, query: "", body: form("confirmar") }, keys.secret, at);
      const outcome = value.ok ? decided(records(), value.value) : undefined;

      expect(outcome).toMatchObject({ ok: false, refusal: { reason: "unknown", records: records() } });
      expect(value.ok && outcome && decisionAnswer(outcome, value.value, view())).toMatchObject({ status: 404 });
    }
  });

  /** The alert of the detail of `answer`, as the page shows it. */
  const alertIn = (answer: Response) => /<p class="alert" role="alert">([^<]*)<\/p>/.exec(String(answer.body))?.[1];

  const changed = "Esta proposta mudou enquanto você olhava. Confira de novo antes de decidir.";
  const decidedAlready = "Esta proposta já tinha sido decidida.";

  it.each([
    ["a version not kept of one that still waits", ids.gravel, "confirmar", { versao: "2" }, changed],
    ["a version not kept of one left for later meanwhile", ids.quote, "recusar", { versao: "0" }, changed],
    ["one decided already, at the version kept", ids.done, "confirmar", { versao: "2" }, decidedAlready],
    ["one decided meanwhile, at the version the page showed", ids.done, "recusar", { versao: "1" }, decidedAlready],
    ["one decided already, left for later at its version", ids.done, "depois", { versao: "2" }, decidedAlready],
    [
      "a form leaving for later one left for later already",
      ids.quote,
      "depois",
      {},
      "Esta proposta já tinha sido deixada para depois.",
    ],
    [
      "a change the people refuse",
      ids.taken,
      "confirmar",
      {},
      "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.",
    ],
  ])(
    "answers %s with 409, the proposal again in the detail, as kept, under the alert, keeping the kind",
    (_what, id, acao, fields, alert) => {
      const answer = answerTo(records(), id, form(acao, fields), "?tipo=pessoas");
      const main = mainOf(String(answer.body));

      expect(answer).toMatchObject({ status: 409, type: "text/html; charset=utf-8" });
      expect(alertIn(answer)).toBe(alert);
      expect(main).toContain(
        `<section class="q-detail" aria-labelledby="pergunta"><p class="alert" role="alert">${alert}</p><h2 class="question"`,
      );
      expect(main).toContain('<a href="/conferir?tipo=pessoas" aria-current="true">Quem é quem');
      expect(main).not.toContain("done-line");
    },
  );

  it("shows a stale proposal at its version kept, with a new form", () => {
    const later: Records = {
      ...records(),
      proposals: records().proposals.map((each) => (each.id === ids.gravel ? { ...each, version: 3 } : each)),
    };
    const main = mainOf(String(answerTo(later, ids.gravel, form("confirmar")).body));

    expect(main).toContain('<input type="hidden" name="versao" value="3">');
    expect(main).toContain(`<input type="hidden" name="pedido" value="${keys.decisionId}">`);
  });

  it("shows one decided already with how it was decided, and no bar but the form that undoes it", () => {
    const main = mainOf(String(answerTo(records(), ids.done, form("recusar", { versao: "2" })).body));

    expect(main).toContain('<p class="decided-line">Já decidida: confirmada</p><form class="undo" method="post"');
    expect(main).not.toContain("q-actions");
    expect(main.match(/<form/g)).toHaveLength(1);
  });

  it("refuses a forged confirmation of identifiers for someone no longer recorded as the engine does, writing nothing", () => {
    const gone = proposal("who-is-who:gone", [
      { kind: "add-identifier", person: "person:sicrano", identifier: tax("11111111111") },
    ]);
    const before: Records = { ...records(), proposals: [...records().proposals, gone] };
    const outcome = decided(before, asked(gone.id, form("confirmar")));
    const answer = answerTo(before, gone.id, form("confirmar"));

    expect(outcome).toMatchObject({ ok: false, refusal: { records: before, reason: "refused" } });
    expect(answer.status).toBe(409);
    expect(alertIn(answer)).toBe(
      "Não foi possível registrar o que esta proposta pede. Nada foi alterado. Se ela não vale mais, recuse.",
    );
    expect(String(answer.body)).toContain('<button class="btn" name="acao" value="recusar">Dispensar</button>');
    expect(String(answer.body)).not.toContain('value="confirmar"');
  });

  it("answers a proposal this screen cannot decide with 409 and the page that says so, with no alert", () => {
    const answer = answerTo(records(), ids.relink, form("confirmar"));

    expect(answer.status).toBe(409);
    expect(answer.body).toContain('<p class="q-actions none">Esta proposta ainda não pode ser decidida por aqui.</p>');
    expect(alertIn(answer)).toBeUndefined();
  });
});

/** What the form that corrects an item sends in its fields: the gravel's as proposed, with `fields` instead. */
type Corrected = { readonly obra: string; readonly valor: string; readonly data: string; readonly descricao: string };

const asProposed: Corrected = { obra: "cozinha", valor: "480,00", data: "2026-01-14", descricao: "Brita 2 m³" };

/** The form that corrects an item, at `versao`, under `pedido`, its fields `typed`. */
const correction = (typed: Partial<Corrected> = {}, fields: { versao?: string; pedido?: string } = {}) =>
  body([
    ["versao", fields.versao ?? "1"],
    ["pedido", fields.pedido ?? "pedido-1"],
    ["chave", keys.secret],
    ...Object.entries({ ...asProposed, ...typed }),
    ["acao", "corrigir"],
  ]);

/** The gravel's item, as proposed, with `fields` instead. */
const gravelWith = (fields: Parameters<typeof proposedItem>[1]) => proposedItem(contents.gravel, fields);

describe("accept-correct-item: the owner corrects a receipt's item and confirms it in one step", () => {
  it("reads acao=corrigir with its four fields, each by its first value, as they were typed", () => {
    const bytes = body([
      ["acao", "corrigir"],
      ["versao", "1"],
      ["pedido", "p"],
      ["chave", keys.secret],
      ["obra", " banheiro "],
      ["obra", "outra"],
      ["valor", "x"],
      ["data", ""],
      ["descricao", "<b>"],
    ]);

    expect(asked(ids.gravel, bytes, "?tipo=itens")).toEqual({
      code: codeOf(ids.gravel),
      filter: "items",
      id: "p",
      expectedVersion: 1,
      action: "correct",
      typed: { job: " banheiro ", amount: "x", day: "", description: "<b>" },
      at,
    });
  });

  it("refuses as malformed a correction missing any of its fields, deciding nothing", () => {
    for (const missing of ["obra", "valor", "data", "descricao"]) {
      const fields = [...new URLSearchParams(new TextDecoder().decode(correction()))].filter(
        ([key]) => key !== missing,
      );

      expect([missing, ask(ids.gravel, body(fields))]).toEqual([missing, { ok: false, refusal: malformed }]);
    }
  });

  it("records the corrected item, the proposal corrected with the correction as its decision, as the engine does", () => {
    const before = records();
    const value = asked(ids.gravel, correction({ obra: "banheiro", valor: "R$ 490,00", data: "15/01/2026" }));
    const item = gravelWith({ job: "banheiro", amount: reais(490), day: "2026-01-15" });
    const command: Command = {
      id: "pedido-1",
      proposal: ids.gravel,
      expectedVersion: 1,
      author: "owner",
      at,
      action: "correct",
      changes: [{ kind: "record-item", item }],
    };
    const engine = decide(before, command);
    const outcome = decided(before, value);

    expect(engine.ok).toBe(true);
    expect(outcome).toEqual({ ok: true, value: { ...before, ...(engine.ok ? engine.value : {}) } });
    const after = outcome.ok ? outcome.value : before;
    expect(after.ledger.items).toEqual([item]);
    expect(after.proposals.find(({ id }) => id === ids.gravel)).toMatchObject({
      state: "corrected",
      version: 2,
      changes: proposals().gravel.changes,
      decisions: [command],
    });
  });

  it("confirms the item as proposed when nothing typed differs from it, however it is written", () => {
    for (const typed of [
      {},
      { obra: "  cozinha ", valor: "R$ 480", data: "14/01/2026", descricao: " Brita  2 m³" },
      { obra: "COZINHA", valor: "480,00" },
    ]) {
      const outcome = decided(records(), asked(ids.gravel, correction(typed)));
      const after = outcome.ok ? outcome.value : records();

      expect(after.ledger.items).toEqual([proposedItem(contents.gravel)]);
      expect(after.proposals.find(({ id }) => id === ids.gravel)).toMatchObject({
        state: "confirmed",
        decisions: [{ action: "confirm" }],
      });
    }
  });

  it("writes a job typed as a known job but for case, accents and spaces as the job is known", () => {
    const known = proposedItem(contents.late, { job: "Área de serviço" });
    const before: Records = { ...records(), ledger: { ...records().ledger, items: [known] } };
    const outcome = decided(before, asked(ids.gravel, correction({ obra: " area  DE servico" })));

    expect(outcome.ok && outcome.value.ledger.items).toEqual([known, gravelWith({ job: "Área de serviço" })]);
  });

  it("gives no day when the day is emptied", () => {
    const outcome = decided(records(), asked(ids.gravel, correction({ data: " " })));

    expect(outcome.ok && outcome.value.ledger.items).toEqual([gravelWith({ day: undefined })]);
  });

  it("takes the same correction arriving twice as one, and a correction arriving under an id already taken as that one", () => {
    const once = takenOn(records(), ids.gravel, correction({ obra: "banheiro" }));

    for (const again of [correction({ obra: "banheiro" }), correction({ obra: "" }), form("recusar")]) {
      expect(decided(once, asked(ids.gravel, again))).toEqual({ ok: true, value: once });
    }
    expect(answerTo(once, ids.gravel, correction({ obra: "" }))).toMatchObject({
      status: 303,
      location: `/conferir/${address(ids.pair)}?feito=${address(ids.gravel)}`,
    });
  });

  it("sends the browser on as any decision, naming the corrected one as done", () => {
    expect(answerTo(records(), ids.gravel, correction({ valor: "490" }), "?tipo=itens")).toEqual({
      status: 303,
      type: "text/plain; charset=utf-8",
      body: "",
      location: `/conferir/${address(ids.quote)}?tipo=itens&feito=${address(ids.gravel)}`,
    });
  });

  it("says on the document's page and in the list of documents that its item was corrected, showing it as recorded and what changed", async () => {
    const after = takenOn(records(), ids.gravel, correction({ obra: "banheiro", data: "" }));
    const shown = async (path: string) =>
      String((await respond(after, view(), { method: "GET", path, query: "" })).body);
    const page = await shown(`/documentos/${contents.gravel}`);

    expect(page).toContain(
      '<h2>Item registrado</h2><p class="state">Corrigido</p><dl class="fields"><div><dt>Obra</dt><dd>banheiro</dd>',
    );
    expect(page).toContain(
      "<div><dt>Dia da compra</dt><dd>Não informado</dd></div>" +
        "<div><dt>Fornecedor</dt><dd>Depósito Exemplo Ltda</dd></div><div><dt>CPF ou CNPJ do fornecedor</dt><dd>" +
        '00000000000000</dd></div></dl><ul class="corrections"><li>Obra: cozinha → banheiro</li><li>Data: ' +
        "14/01/2026 → sem data</li></ul></section>",
    );
    expect(await shown("/documentos")).toContain("<td>Corrigido</td>");
  });

  it("corrects an item left for later", () => {
    const outcome = decided(records(), asked(ids.quote, correction({ obra: "banheiro" })));

    expect(outcome.ok && outcome.value.proposals.find(({ id }) => id === ids.quote)?.state).toBe("corrected");
  });

  it("corrects only a receipt's item: who is who, and what this screen cannot decide, are answered 409 as undecidable", () => {
    for (const id of [ids.pair, ids.relink]) {
      const before = records();
      const outcome = decided(before, asked(id, correction()));

      expect(outcome).toMatchObject({
        ok: false,
        refusal: { records: before, reason: "undecidable", proposal: { id } },
      });
      expect(answerTo(before, id, correction()).status).toBe(409);
    }
  });
});

describe("accept-correct-item-refused: a value that cannot be taken decides nothing, and the form says which", () => {
  const faultsIn = (answer: Response) =>
    [...String(answer.body).matchAll(/<p class="field-error" id="([a-z]+)-erro">([^<]*)<\/p>/g)].map(
      (match) => `${match[1]}: ${match[2]}`,
    );

  it.each([
    [{ obra: "  " }, ["obra: Diga a obra."]],
    [{ valor: "4,8" }, ["valor: Escreva o valor como 1.234,56."]],
    [{ valor: "0" }, ["valor: Escreva o valor como 1.234,56."]],
    [{ valor: "1.000.000.000,01" }, ["valor: Escreva o valor como 1.234,56."]],
    [{ data: "2026-02-30" }, ["data: Escreva a data como dd/mm/aaaa."]],
    [{ descricao: "\t" }, ["descricao: Diga o que é."]],
    [
      { obra: "", valor: "", data: "x", descricao: "" },
      [
        "obra: Diga a obra.",
        "valor: Escreva o valor como 1.234,56.",
        "data: Escreva a data como dd/mm/aaaa.",
        "descricao: Diga o que é.",
      ],
    ],
  ])(
    "answers %j with 422, the form open holding what was typed under a new id, a line under each field it cannot take",
    (typed, faults) => {
      const before = records();
      const value = asked(ids.gravel, correction(typed), "?tipo=itens");
      const outcome = decided(before, value);
      const answer = decisionAnswer(outcome, value, view());
      const main = mainOf(String(answer.body));

      expect(outcome).toMatchObject({ ok: false, refusal: { records: before, reason: "unreadable" } });
      expect(answer).toMatchObject({ status: 422, type: "text/html; charset=utf-8" });
      expect(faultsIn(answer)).toEqual(faults);
      expect(main).toContain('<details class="disclosure correct" open><summary>');
      for (const [name, sent] of Object.entries({ ...asProposed, ...typed })) {
        expect(main).toContain(`name="${name}" value="${sent}"`);
      }
      expect(main.match(/<input type="hidden" name="pedido" value="([^"]*)">/g)).toEqual([
        `<input type="hidden" name="pedido" value="${keys.decisionId}">`,
        `<input type="hidden" name="pedido" value="${keys.decisionId}">`,
      ]);
      expect(main).not.toContain("pedido-1");
      expect(main).not.toContain('role="alert"');
      expect(main).toContain('<a href="/conferir?tipo=itens" aria-current="true">Itens');
    },
  );

  it("names the refusal of the records as they were, and what was typed", () => {
    const before = records();
    const typed = { obra: " ", valor: "x", data: "", descricao: "Areia" };

    expect(decided(before, asked(ids.gravel, correction(typed)))).toEqual({
      ok: false,
      refusal: {
        records: before,
        reason: "unreadable",
        proposal: proposals().gravel,
        correcting: { typed: { job: " ", amount: "x", day: "", description: "Areia" }, faults: ["job", "amount"] },
      },
    });
  });

  it("answers as any decision would, before reading the fields, one whose version is not kept or that was decided already", () => {
    const changed = "Esta proposta mudou enquanto você olhava. Confira de novo antes de decidir.";
    const stale = answerTo(records(), ids.gravel, correction({ obra: "" }, { versao: "2" }));
    const done = answerTo(records(), ids.done, correction({ obra: "" }, { versao: "2" }));

    expect(stale.status).toBe(409);
    expect(String(stale.body)).toContain(`<p class="alert" role="alert">${changed}</p>`);
    expect(String(stale.body)).not.toContain("field-error");
    expect(String(stale.body)).toContain('<details class="disclosure correct"><summary>');
    expect(done.status).toBe(409);
    expect(String(done.body)).toContain('<p class="alert" role="alert">Esta proposta já tinha sido decidida.</p>');
  });

  it("refuses as the engine does what the fields take but the ledger does not, writing nothing", () => {
    const before = records();
    const answer = answerTo(before, ids.gravel, correction({ descricao: "x".repeat(201) }));

    expect(decided(before, asked(ids.gravel, correction({ descricao: "x".repeat(201) })))).toMatchObject({
      ok: false,
      refusal: { records: before, reason: "refused", refusal: { reason: "change-refused" } },
    });
    expect(answer.status).toBe(409);
    expect(String(answer.body)).toContain(
      '<p class="alert" role="alert">Não foi possível registrar o que esta proposta pede. Nada foi alterado.',
    );
  });
});

/** The ids of the proposals of `records()` that this screen can decide. */
const decidable = new Set<string>([ids.gravel, ids.pair, ids.taken, ids.quote, ids.done, ids.sand]);

/** A request's every part as the server reads it, then decided as the server decides it, on `before`. */
function served(
  before: Records,
  request: { readonly sender: Sender; readonly code: string; readonly query: string; readonly body: Uint8Array },
): { readonly after: Records; readonly answer: Response } {
  const unread = refusedUnread(request.sender);
  if (unread !== undefined) {
    return { after: before, answer: unread };
  }
  if (request.body.length > bodyLimit) {
    return { after: before, answer: tooLarge };
  }
  const value = askedOf(request, keys.secret, at);
  if (!value.ok) {
    return { after: before, answer: value.refusal };
  }
  const outcome = decided(before, value.value);
  return { after: outcome.ok ? outcome.value : before, answer: decisionAnswer(outcome, value.value, view()) };
}

const someField = (known: readonly string[]) => fc.oneof(fc.constantFrom(...known), fc.string());

describe("accept-decide-only-from-own-page: whatever is sent, only a decision from the page changes what is kept", () => {
  it("changes the records only by the engine's decision on a proposal this screen can decide, sent from its page with the secret", () => {
    const known = Object.values(ids);
    const request = fc.record({
      sender: fc.record({
        host: fc.constantFrom(own, "localhost:4320"),
        origin: fc.option(someField([`http://${own}`, "http://localhost:4320", "http://example.com"]), {
          nil: undefined,
        }),
        fetchSite: fc.option(someField(["same-origin", "cross-site", "same-site", "none"]), { nil: undefined }),
        contentType: fc.option(someField(["application/x-www-form-urlencoded", "text/plain"]), { nil: undefined }),
      }),
      code: fc.oneof(fc.constantFrom(...known).map(codeOf), fc.constantFrom(...known), fc.string()),
      query: fc.oneof(fc.constantFrom("", "?tipo=itens", "?tipo=pessoas"), fc.string()),
      body: fc.oneof(
        fc
          .array(
            fc.tuple(
              someField(["chave", "acao", "versao", "pedido"]),
              someField([keys.secret, "confirmar", "recusar", "depois", "desfazer", "1", "2", "pedido-1"]),
            ),
            { maxLength: 8 },
          )
          .map(body),
        fc.uint8Array({ maxLength: 5000 }),
      ),
    });

    fc.assert(
      fc.property(request, (sent) => {
        const before = records();
        const { after, answer } = served(before, sent);

        expect([303, 400, 403, 404, 409, 413, 415]).toContain(answer.status);
        if (answer.status !== 303) {
          expect(after).toEqual(before);
          return;
        }
        const value = askedOf(sent, keys.secret, at);
        const fields = new URLSearchParams(new TextDecoder().decode(sent.body));
        expect(sent.sender.origin).toBe(`http://${sent.sender.host}`);
        expect(fields.get("chave")).toBe(keys.secret);
        const id = known.find((each) => value.ok && codeOf(each) === value.value.code);
        expect(decidable.has(String(id))).toBe(true);
        const engine = value.ok ? decide(before, commandOf(value.value, String(id))) : undefined;
        expect(engine?.ok).toBe(true);
        expect(after).toEqual(engine?.ok ? { ...before, ...engine.value } : undefined);
      }),
    );
  });
});

/** `before` after the form `bytes` sent to `id` with `query`, as the tests expect it was taken. */
const takenOn = (before: Records, id: string, bytes: Uint8Array, query = ""): Records => {
  const outcome = decided(before, asked(id, bytes, query));
  if (!outcome.ok) {
    throw new Error(`refused: ${JSON.stringify(outcome.refusal)}`);
  }
  return outcome.value;
};

/** The undo's form of the proposal at `versao`, sent under `pedido`. */
const undoForm = (versao: string, pedido = "pedido-desfazer") => form("desfazer", { versao, pedido });

/** The records with the gravel's item confirmed from the page. */
const gravelConfirmed = () => takenOn(records(), ids.gravel, form("confirmar"));

describe("accept-undo-from-screen: Desfazer undoes the last decision as the engine does, and answers on the proposal itself", () => {
  it("takes back what a confirmation recorded, as the engine does, the proposal waiting again with both decisions kept", () => {
    const confirmed = gravelConfirmed();
    const value = asked(ids.gravel, undoForm("2"));
    const engine = decide(confirmed, commandOf(value, ids.gravel));
    const undone = takenOn(confirmed, ids.gravel, undoForm("2"));

    expect(engine.ok && { ...confirmed, ...engine.value }).toEqual(undone);
    expect({ ...undone, proposals: records().proposals }).toEqual(records());
    expect(undone.proposals.find(({ id }) => id === ids.gravel)).toMatchObject({
      state: "suggested",
      version: 3,
      decisions: [{ action: "confirm" }, { id: "pedido-desfazer", author: "owner", at, action: "undo" }],
    });
  });

  it("takes back a rejection, a leaving for later and a new person, changing only what the decision changed", () => {
    for (const [id, acao] of [
      [ids.gravel, "recusar"],
      [ids.gravel, "depois"],
      [ids.pair, "confirmar"],
      [ids.pair, "recusar"],
    ] as const) {
      const undone = takenOn(takenOn(records(), id, form(acao)), id, undoForm("2"));

      expect({ ...undone, proposals: records().proposals }).toEqual(records());
      expect(undone.proposals.find((each) => each.id === id)?.state).toBe("suggested");
    }
  });

  it("takes the same undo arriving twice as one", () => {
    const undone = takenOn(gravelConfirmed(), ids.gravel, undoForm("2"));

    expect(decided(undone, asked(ids.gravel, undoForm("2")))).toEqual({ ok: true, value: undone });
  });

  it("undoes nothing of a proposal this screen cannot decide", () => {
    const corrected: Records = {
      ...records(),
      proposals: records().proposals.map((each) =>
        each.id === ids.relink ? { ...each, state: "confirmed", version: 2 } : each,
      ),
    };

    expect(decided(corrected, asked(ids.relink, undoForm("2")))).toMatchObject({
      ok: false,
      refusal: { reason: "undecidable" },
    });
  });

  it("sends the browser, with 303, to the proposal undone, naming it as done, keeping the kind listed when it lists it", () => {
    for (const [query, kept] of [
      ["", ""],
      ["?tipo=itens", "tipo=itens&"],
      ["?tipo=pessoas", ""],
      ["?tipo=decididas", ""],
    ] as const) {
      expect(answerTo(gravelConfirmed(), ids.gravel, undoForm("2"), query)).toEqual({
        status: 303,
        type: "text/plain; charset=utf-8",
        body: "",
        location: `/conferir/${address(ids.gravel)}?${kept}feito=${address(ids.gravel)}`,
      });
    }
  });

  it("sends the same undo arriving again to the same place", () => {
    const undone = takenOn(gravelConfirmed(), ids.gravel, undoForm("2"));

    expect(answerTo(undone, ids.gravel, undoForm("2"), "?tipo=itens")).toMatchObject({
      status: 303,
      location: `/conferir/${address(ids.gravel)}?tipo=itens&feito=${address(ids.gravel)}`,
    });
  });

  it("keeps the kind listed by the kind of the proposal undone, not of another kept before it", () => {
    const confirmed = takenOn(records(), ids.pair, form("confirmar"));

    for (const [query, kept] of [
      ["?tipo=pessoas", "tipo=pessoas&"],
      ["?tipo=itens", ""],
    ] as const) {
      expect(answerTo(confirmed, ids.pair, undoForm("2"), query)).toMatchObject({
        status: 303,
        location: `/conferir/${address(ids.pair)}?${kept}feito=${address(ids.pair)}`,
      });
    }
  });
});

describe("accept-undo-from-screen: an undo the engine refuses is answered 409, saying why, and nothing is written", () => {
  /** The alert of the detail of `answer`, as the page shows it. */
  const alertOf = (answer: Response) => /<p class="alert" role="alert">([^<]*)<\/p>/.exec(String(answer.body))?.[1];

  const changed = "Esta proposta mudou enquanto você olhava. Confira de novo antes de decidir.";

  /** The gravel's item confirmed, then a reimbursement recorded that rests on it. */
  const restedOn = (): Records => {
    const confirmed = gravelConfirmed();
    const reimbursement = owed("brita", 480, {
      job: "cozinha",
      purpose: { kind: "reimbursement", item: proposedItem(contents.gravel).id },
    });
    return {
      ...confirmed,
      ledger: { ...confirmed.ledger, obligations: [...confirmed.ledger.obligations, reimbursement] },
    };
  };

  /** The gravel's proposal corrected elsewhere, by another, with a change that has no reverse. */
  const correctedElsewhere = (): Records => ({
    ...records(),
    proposals: records().proposals.map((each) =>
      each.id === ids.gravel
        ? {
            ...each,
            state: "corrected",
            version: 2,
            decisions: [
              {
                id: "correcao",
                proposal: ids.gravel,
                expectedVersion: 1,
                author: "intake",
                at,
                action: "correct",
                changes: [{ kind: "withdraw", allocation: "x" }],
              },
            ],
          }
        : each,
    ),
  });

  it.each([
    [
      "one undone already",
      () => takenOn(gravelConfirmed(), ids.gravel, undoForm("2")),
      "2",
      "Esta decisão já tinha sido desfeita.",
    ],
    [
      "one undone already, at the version kept",
      () => takenOn(gravelConfirmed(), ids.gravel, undoForm("2")),
      "3",
      "Esta decisão já tinha sido desfeita.",
    ],
    [
      "one decided again since, at the version the page showed",
      () =>
        takenOn(
          takenOn(gravelConfirmed(), ids.gravel, undoForm("2")),
          ids.gravel,
          form("recusar", { versao: "3", pedido: "outra" }),
        ),
      "2",
      changed,
    ],
    ["one never decided", records, "1", changed],
    ["one a record rests on", restedOn, "2", "Não dá para desfazer: outro registro já depende deste."],
    ["one whose change has no reverse", correctedElsewhere, "2", "Não dá para desfazer por aqui."],
  ])("answers an undo of %s with 409 and the alert, writing nothing", (_what, before, versao, alert) => {
    const kept = before();
    const value = asked(ids.gravel, undoForm(versao, "pedido-novo"), "?tipo=itens");
    const outcome = decided(kept, value);
    const answer = decisionAnswer(outcome, value, view());

    expect(outcome).toMatchObject({ ok: false, refusal: { records: kept, reason: "refused" } });
    expect(answer).toMatchObject({ status: 409, type: "text/html; charset=utf-8" });
    expect(alertOf(answer)).toBe(alert);
    expect(mainOf(String(answer.body))).toContain(
      '<a href="/conferir?tipo=itens" aria-current="true">Itens de recibos',
    );
  });
});

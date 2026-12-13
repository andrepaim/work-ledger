import { describe, expect, it } from "vitest";
import { agreedId, agreeWith } from "../../src/core/agreements.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { accepted } from "../../src/core/outcome.ts";
import { defaults, type Rhythm } from "../../src/core/profile.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { openStore } from "../../src/store/store.ts";
import { respond } from "../../src/web/respond.ts";
import { undoRefusalWords } from "../../src/web/review-page.ts";
import { serve } from "../../src/web/server.ts";
import { accepted as acceptedValue, allocation, owed } from "../core/support.ts";
import { paidStreet } from "./payment-support.ts";
import { codeOf, holding, keys, mainOf } from "./support.ts";

const depot = `person:${JSON.stringify({ kind: "name", value: "deposito exemplo" })}`;
const code = codeOf(`p:${depot}`);
const path = `/extrato/${code}`;
const person = `/pessoas/${code}`;
const range = "?de=2026-01-14&ate=2026-01-16";
const view = { business: undefined, file: holding({}), keys, today: "2026-01-20" };

function books(): Records {
  const street = paidStreet();
  const payment = street.ledger.payments[0];
  if (!payment) throw new Error("fixture lacks payment");
  const job = "cozinha";
  const fields = { job, debtor: ownSide, creditor: depot };
  const first = owed("fatura secreta", 350, fields);
  const second = owed("restante", 200, fields);
  const incoming = owed("outro", 90, { job: "loja <b>&", debtor: depot, creditor: ownSide });
  const allocations = [allocation(payment, first, 350), allocation(payment, second, 130)];
  return { ...street, ledger: { ...street.ledger, obligations: [first, incoming, second], allocations } };
}
async function page(records: Records, address = path, query = "", expected = 200) {
  const result = await respond(records, view, { method: "GET", path: address, query });
  expect(result.status).toBe(expected);
  return mainOf(String(result.body));
}
describe("accept-person-statement-page: bank movements in the chosen period beside the person's current undated agreements", () => {
  it("links to a person's statement and lists both sides with evidence, outside the period totals", async () => {
    const records = books();
    expect(await page(records, person)).toContain(`<a class="btn" href="${path}?periodo=total">Ver extrato</a>`);
    const answer = await respond(records, view, { method: "GET", path, query: "" });
    expect(answer.body).toContain("<title>Extrato · DEPOSITO EXEMPLO · Work Ledger</title>");
    expect(answer.body).toContain('<a href="/pessoas" aria-current="page">');
    expect(answer.body).toContain('<path d="m15 6-6 6 6 6"/></svg>DEPOSITO EXEMPLO</a>');
    const monthly = await page(records, path, range);
    expect(monthly).toContain('</section><section class="sheet closing"><h3>loja');
    expect(monthly).toContain('Quitado</li><li><a href="/combinados/');
    expect(monthly).toContain("</form></section></section></main>");
    expect(monthly).not.toContain("Versões confirmadas");
    expect(monthly).toContain(`<a class="back" href="${person}">DEPOSITO EXEMPLO</a><h1>Extrato</h1>`);
    expect(monthly).toContain(`href="${path}?periodo=semana"`);
    expect(monthly).toContain("15/01/2026");
    expect(monthly).toContain('</h2><p class="muted">');
    expect(monthly).toContain("Versão 1 · Aberta</p><ul><li>");
    expect(monthly).toContain("Fechamento");
    expect(
      await page({
        ...records,
        profile: { ...records.profile, settings: { ...defaults, closing: "Acerto de sexta" } },
      }),
    ).toContain('<h2 class="section-title">Acerto de sexta</h2>');
    expect(monthly).toContain(
      "O fechamento considera todos os combinados desta pessoa. O período acima vale apenas para os movimentos do banco.",
    );
    expect(monthly).toContain("cozinha · A pagar");
    expect(monthly).toContain("loja &lt;b&gt;&amp; · A receber");
    expect(monthly).toContain(
      `<a href="/combinados/${codeOf("fatura secreta")}">Combinado 1</a> · R$ 350,00 · Pago R$ 350,00 · Quitado`,
    );
    expect(monthly).toContain(
      `<a href="/combinados/${codeOf("restante")}">Combinado 2</a> · R$ 200,00 · Pago R$ 130,00 · Falta R$ 70,00`,
    );
    expect(monthly).toContain("Combinado R$ 550,00 · Pago R$ 480,00 · Falta R$ 70,00");
    expect(monthly).toContain("Combinado R$ 90,00 · Recebido R$ 0,00 · Falta R$ 90,00");
    expect(monthly).not.toMatch(/fatura secreta|<b>|statement:|pix-depot|person:/);
    const day = await page(records, path, "?periodo=dia");
    expect(day).not.toContain("15/01/2026");
    expect(day.slice(day.indexOf("Fechamento"))).toContain("Falta R$ 70,00");
    expect(day).toContain(`method="post" action="${path}?periodo=dia"`);
  });
  it("distinguishes an unchosen range from an empty day while keeping the closing visible", async () => {
    const records = books();
    const picking = await page(records, path, "?periodo=outro");
    const empty = await page(records, path, "?periodo=dia");
    for (const body of [picking, empty]) {
      expect(body).toContain('<div class="head has-period part-head"><h2 class="section-title">Dinheiro</h2>');
      expect(body).toContain("Combinado R$ 550,00 · Pago R$ 480,00 · Falta R$ 70,00");
      expect(body).not.toContain("15/01/2026");
    }
    expect(picking).toContain(
      '<p class="sheet empty">Escolha o primeiro e o último dia do período e clique em Ver.</p></section>',
    );
    expect(picking).not.toMatch(/Nenhum movimento neste período|<h3>Entrou/);
    expect(empty).toContain('<p class="sheet empty">Nenhum movimento neste período.</p></section>');
    expect(empty).toContain("<h3>Entrou</h3>");
  });
  it("shows no close form without an agreement and excludes unknown and own records", async () => {
    const plain = paidStreet();
    const empty = await page(plain);
    expect(empty).toContain("Nenhum combinado com esta pessoa.");
    expect(empty).not.toContain("Confirmar o fechamento");
    await page(emptyRecords, path, "", 404);
    await page(plain, "/extrato/qualquer", "", 404);
    const me = { id: ownSide, name: "Eu", identifiers: [] };
    const ownCode = codeOf(`p:${ownSide}`);
    await page({ ...emptyRecords, people: [me] }, `/extrato/${ownCode}`, "", 404);
    expect(undoRefusalWords({ reason: "reverse-refused", index: 0, refusal: { reason: "in-settlement" } })).toBe(
      "Este registro faz parte de um fechamento já confirmado.",
    );
  });
});

describe("accept-close-statement: review a job's current amounts, close a version and reopen it with a reason", () => {
  it("rejects foreign, invalid and stale forms and preserves the previous figures and reason in SQLite", async () => {
    const store = openStore(":memory:");
    store.change(() => accepted(books()));
    const app = await serve(store, { port: 0, secret: keys.secret, now: () => new Date("2026-01-20T16:00:00.000Z") });
    const origin = new URL(app.url).origin;
    const url = origin + path + range;
    const html = async () => mainOf(await (await fetch(url)).text());
    const token = (body: string) => {
      const match = /name="acerto" value="([0-9a-f]{32})"/.exec(body)?.[1];
      if (!match) throw new Error("missing settlement code");
      return match;
    };
    const send = (acerto: string, fields: Record<string, string> = {}, address = url) =>
      fetch(address, {
        method: "POST",
        headers: { Origin: origin },
        body: new URLSearchParams({ pedido: "request", chave: keys.secret, acao: "fechar", acerto, ...fields }),
        redirect: "manual",
      });
    try {
      const initial = await html();
      expect(initial).toContain(`method="post" action="${path}?de=2026-01-14&amp;ate=2026-01-16"`);
      expect(initial).toContain('name="acao" value="fechar">Confirmar o fechamento</button>');
      const first = token(initial);
      expect((await send(first, { chave: "bad" })).status).toBe(403);
      for (const bad of [{ pedido: "" }, { acao: "outra" }, { acerto: "" }])
        expect((await send(first, bad)).status).toBe(400);
      expect((await send(first, {}, `${origin}/extrato/nada`)).status).toBe(404);
      expect((await send(first, { acao: "reabrir", motivo: "antes" })).status).toBe(409);
      expect(store.read().settlements).toEqual([]);
      const result = await send(first);
      expect([result.status, result.headers.get("location")]).toEqual([303, path + range]);
      const closed = await html();
      expect(closed).toContain("Versão 1 · Fechada");
      expect(closed).toContain('name="motivo" required');
      expect(closed).toContain('name="acao" value="reabrir">Reabrir</button>');
      expect(closed).not.toContain("Os valores mudaram desde o fechamento.");
      const stale = await send(first);
      expect(stale.status).toBe(409);
      expect(await stale.text()).toContain(
        '<p class="alert" role="alert">O fechamento mudou. Confira os valores e tente de novo.</p>',
      );
      const reopen = token(closed);
      expect((await send(reopen)).status).toBe(409);
      expect((await send(reopen, { acao: "reabrir" })).status).toBe(422);
      for (const motivo of ["", "  "]) {
        const result = await send(reopen, { acao: "reabrir", motivo });
        expect(result.status).toBe(422);
        expect(await result.text()).toContain("Informe o motivo para reabrir.");
      }
      store.change((records) =>
        accepted({
          ...records,
          ledger: { ...records.ledger, withdrawals: ['bank-payment:["saldo","pix-depot"]-to-restante'] },
        }),
      );
      const changed = await html();
      expect(changed).toContain("Os valores mudaram desde o fechamento.");
      expect(changed).toContain("Combinado R$ 550,00 · Pago R$ 350,00 · Falta R$ 200,00");
      expect(changed).toContain("Combinado R$ 550,00 · Pago R$ 480,00 · Falta R$ 70,00");
      expect((await send(reopen, { acao: "reabrir", motivo: "ajuste" })).status).toBe(409);
      expect((await send(token(changed), { acao: "reabrir", motivo: "<i>Ajuste</i>" })).status).toBe(303);
      const revision = await html();
      expect(revision).toContain("Versão 2 · Aberta");
      expect(revision).toContain("Motivo: &lt;i&gt;Ajuste&lt;/i&gt;");
      expect((await send(first)).status).toBe(409);
      expect((await send(token(revision))).status).toBe(303);
      const last = await html();
      expect(last).toContain("Versão 2 · Fechada");
      expect(last).toContain("<details><summary>Versões confirmadas</summary><h4>Versão 1</h4><ul>");
      expect(last).toContain("Falta R$ 70,00</p><h4>Versão 2</h4>");
      expect(last).not.toContain("Os valores mudaram desde o fechamento.");
      expect(last).toContain("Motivo: &lt;i&gt;Ajuste&lt;/i&gt;");
      expect(last).not.toContain("<i>Ajuste</i>");
      const stored = store.read();
      const added = owed("frete", 25, { job: "cozinha", debtor: ownSide, creditor: depot });
      const updated = await page({
        ...stored,
        ledger: { ...stored.ledger, obligations: [...stored.ledger.obligations, added] },
      });
      expect(updated).toContain("Os valores mudaram desde o fechamento.");
      const second = [...last.matchAll(/name="acerto" value="([0-9a-f]{32})"/g)][1]?.[1];
      if (!second) throw new Error("second settlement absent");
      const another = await send(second, {}, origin + path);
      expect(another.headers.get("location")).toBe(`${path}?periodo=total`);
      expect((await send(token(last), { acao: "reabrir", motivo: "mais uma vez" })).status).toBe(303);
      const snapshots = store.read().settlements;
      expect(snapshots).toHaveLength(2);
      expect(snapshots[1]?.job).toBe("loja <b>&");
      expect(snapshots[0]?.revision).toBe(3);
      expect(
        snapshots[0]?.closed.map(({ number, reason, lines }) => [
          number,
          reason,
          lines.map((each) => each.allocations.length),
        ]),
      ).toEqual([
        [1, undefined, [1, 1]],
        [2, "<i>Ajuste</i>", [1, 0]],
      ]);
    } finally {
      await app.close();
      store.close();
    }
  });
});

describe("accept-closing-rhythm: the configured rhythm sets the default bank period of a statement", () => {
  const configured = (rhythm: Rhythm): Records => {
    const records = books();
    return {
      ...records,
      profile: { ...records.profile, settings: { ...defaults, rhythm, closing: "Acerto do cliente" } },
    };
  };
  it.each([
    ["day", "dia", "Dia", false],
    ["week", "semana", "Semana", false],
    ["fortnight", "15dias", "Quinzena", true],
    ["month", "mes", "Mês", true],
    ["job", "total", "Por trabalho (todo o período)", true],
  ] as const)("uses %s on direct visits and through Ver extrato", async (rhythm, preset, label, includesPayment) => {
    const records = configured(rhythm);
    const statement = await page(records);
    const link = `${path}?periodo=${preset}`;
    expect(statement).toContain(`<a href="${link}" aria-current="true">`);
    expect(statement).toContain(
      `<h2 class="section-title">Acerto do cliente</h2><p class="muted">Ritmo de fechamento · ${label}</p>`,
    );
    expect(statement).toContain(`method="post" action="${link}"`);
    expect(statement.includes("15/01/2026")).toBe(includesPayment);
    expect(statement).toContain("Combinado R$ 550,00 · Pago R$ 480,00 · Falta R$ 70,00");
    const entry = await page(records, person);
    expect(entry).toContain(`<a class="btn" href="${link}">Ver extrato</a>`);
    expect(entry).toContain(`href="${person}?periodo=total" aria-current="true"`);
  });
  it("keeps legacy profiles at Total and explicit periods including custom dates and Total", async () => {
    const plain = await page(books());
    expect(plain).not.toContain("Ritmo de fechamento");
    expect(plain).toContain(`href="${path}?periodo=total" aria-current="true"`);
    const records = configured("day");
    expect(await page(records, path, "?periodo=unknown")).toEqual(await page(records));
    for (const period of ["total", "mes", "semana", "15dias", "outro"]) {
      const query = `?periodo=${period}&periodo=dia`;
      expect(await page(records, path, query)).toContain(`href="${path}?periodo=${period}" aria-current="true"`);
      expect(await page(records, person, query)).toContain(`href="${path}?periodo=${period}">Ver extrato`);
    }
    const custom = await page(records, path, range);
    expect(custom).toContain("15/01/2026");
    expect(custom).toContain('name="de" value="2026-01-14"');
    expect(await page(records, person, range)).toContain(`href="${path}?de=2026-01-14&amp;ate=2026-01-16">Ver extrato`);
    expect(await page(records, path, "?de=oops")).toContain("mostrando tudo");
  });
  it("retains the configured period through close and rejected reopen, with explicit choices preserved", async () => {
    const store = openStore(":memory:");
    const current = configured("week");
    const counterparty = current.people.find((each) => each.id === depot);
    if (!counterparty) throw new Error("missing person");
    const agreed = acceptedValue(
      agreeWith(current, {
        request: "fee",
        author: "owner",
        at: "2026-01-20T10:00:00.000Z",
        payer: "own-side",
        person: counterparty,
        job: "cozinha",
        amount: centavos(2500),
      }),
    );
    store.change(() => accepted({ ...current, ...agreed }));
    const app = await serve(store, { port: 0, secret: keys.secret, now: () => new Date("2026-01-20T16:00:00.000Z") });
    try {
      const origin = new URL(app.url).origin;
      const url = origin + path;
      const post = async (acao: string, query = "", motivo = "") => {
        const body = await (await fetch(url)).text();
        const acerto = /name="acerto" value="([0-9a-f]{32})"/.exec(body)?.[1];
        if (!acerto) throw new Error("no settlement token");
        return fetch(url + query, {
          method: "POST",
          headers: { Origin: origin },
          body: new URLSearchParams({ chave: keys.secret, pedido: "rhythm", acao, acerto, motivo }),
          redirect: "manual",
        });
      };
      const decision = `${origin}/conferir/${codeOf(agreedId("fee"))}`;
      expect(await (await fetch(decision)).text()).toContain('name="acao" value="desfazer"');
      const undo = async () => {
        const refused = await fetch(decision, {
          method: "POST",
          headers: { Origin: origin },
          redirect: "manual",
          body: new URLSearchParams({ chave: keys.secret, pedido: "undo-close", acao: "desfazer", versao: "2" }),
        });
        expect(refused.status).toBe(409);
        expect(await refused.text()).toContain("Este registro faz parte de um fechamento já confirmado.");
        expect(store.read().ledger.obligations).toHaveLength(4);
      };
      const confirmed = await post("fechar");
      expect([confirmed.status, confirmed.headers.get("location")]).toEqual([303, `${path}?periodo=semana`]);
      await undo();
      const missing = await post("reabrir");
      expect(missing.status).toBe(422);
      expect(await missing.text()).toContain(`href="${path}?periodo=semana" aria-current="true"`);
      const reopened = await post("reabrir", "?periodo=total", "correção");
      expect([reopened.status, reopened.headers.get("location")]).toEqual([303, `${path}?periodo=total`]);
      expect(store.read().settlements[0]?.closed).toHaveLength(1);
      await undo();
    } finally {
      await app.close();
      store.close();
    }
  });
});

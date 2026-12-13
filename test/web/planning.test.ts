import { describe, expect, it, onTestFinished } from "vitest";
import { defaults, shapeKeys } from "../../src/core/profile.ts";
import { friday } from "../../src/demo/friday.ts";
import { openStore } from "../../src/store/store.ts";
import { addressCode } from "../../src/web/address-code.ts";
import { serve } from "../../src/web/server.ts";
import { stageCosts } from "../../src/web/stage-costs.ts";

const fields = {
  chave: "here",
  pedido: "abc",
  forma: "staged",
  pessoa: addressCode("a"),
  lado: "receber",
  data: "2026-03-31",
  obra: "Sala",
  valor: "10,00",
  quantidade: "3",
};
async function app(active = shapeKeys) {
  const store = openStore(":memory:");
  store.change((r) => ({
    ok: true,
    value: {
      ...r,
      profile: { ...r.profile, settings: { ...defaults, shapes: active } },
      people: [
        { id: "own-side", name: "Minha empresa", identifiers: [] },
        { id: "a", name: "A & B", identifiers: [] },
        { id: "b", name: "B", identifiers: [] },
      ],
    },
  }));
  const server = await serve(store, { port: 0, secret: "here", now: () => new Date("2026-03-31T10:30:00Z") });
  onTestFinished(() => server.close());
  const url = new URL("combinados", server.url);
  return {
    store,
    change: (path: string, values: Record<string, string>) =>
      fetch(new URL(path, url), {
        method: "POST",
        headers: { origin: url.origin },
        body: new URLSearchParams(values),
        redirect: "manual",
      }),
    get: async (path = "") => (await fetch(new URL(path, url))).text(),
    send: (values: Record<string, string>, other = false) => {
      const body = new URLSearchParams(values);
      if (other) body.append("pessoa", addressCode("b"));
      return fetch(url, { method: "POST", headers: { origin: url.origin }, body, redirect: "manual" });
    },
  };
}
describe("accept-planning-page: the owner chooses and records a payment schedule", () => {
  it("presents six explicit options with opaque identifiers and different pricing rules", async () => {
    const { get, send, store } = await app();
    const page = await get("?novo=1");
    expect(page).toContain("<title>Novo combinado · Work Ledger</title>");
    expect(page.match(/action="\/combinados"/g)).toHaveLength(6);
    expect(page.match(/name="chave" value="here"/g)).toHaveLength(6);
    expect(page).toContain("A &amp; B");
    expect(page).not.toContain(`value="${addressCode("own-side")}"`);
    expect(page).toContain('name="data" value="2026-03-31" required');
    expect(page).toContain('name="obra" required');
    expect(page).toContain('name="valor" inputmode="decimal" required');
    expect(page).toContain(`name="pessoa" value="${addressCode("b")}">B`);
    expect(page).toContain('value="pagar">A pagar');
    expect(page).toContain('value="receber">A receber');
    expect(page).toContain('name="quantidade" min="2" max="60" required');
    for (const shape of shapeKeys) expect(page).toContain(`name="forma" value="${shape}"`);
    for (const label of [
      "Único",
      "Em etapas",
      "Mensal",
      "Conta",
      "Pacote",
      "Rateio",
      "Valor mensal",
      "Valor total",
      "Meses",
      "Etapas",
      "Unidades",
      "Salvar combinado",
      "Obra",
      "Vencimento",
      "Pessoa",
    ])
      expect(page).toContain(label);
    const ok = await send(fields);
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe("/combinados");
    expect((await send({ ...fields, valor: "12,00" })).status).toBe(409);
    expect(store.read().ledger.obligations.map((o) => o.amount)).toEqual([334, 333, 333]);
    const list = await get();
    expect(list).toContain("Em etapas · 1/3");
    expect(list).toContain("Vence hoje");
    expect(list).toContain("Vence em 30/04/2026");
    const detail = await get(`/combinados/${addressCode("agreement:plan:abc:2")}`);
    expect(detail).toContain("Em etapas · 2/3");
    expect(detail).toContain("Vence em 30/04/2026");
  });
  it("keeps an existing job's spelling when opening more charges for the same work", async () => {
    const { store, send } = await app();
    expect((await send({ ...fields, forma: "single", pedido: "first", obra: "Salão Azul" })).status).toBe(303);
    expect((await send({ ...fields, obra: " SALAO   azul " })).status).toBe(303);
    expect(store.read().ledger.obligations.map((each) => each.job)).toEqual(Array(4).fill("Salão Azul"));
  });
  it("identifies equal monthly charges in each settlement row and cash option by part and due date", async () => {
    const { get, send, change } = await app();
    expect((await send({ ...fields, forma: "recurring" })).status).toBe(303);
    const path = `/pessoas/${addressCode("p:a")}`;
    const cash = {
      chave: "here",
      acao: "dinheiro",
      quem: "pessoa",
      valor: "10,00",
      obra: "sala",
      pedido: "cash",
      data: fields.data,
      combinado: "",
    };
    expect((await change(path, cash)).status).toBe(303);
    const person = await get(path);
    const rows = person.split('<li class="agreement">').slice(1);
    expect(rows).toHaveLength(3);
    for (const [index, day] of ["31/03/2026", "30/04/2026", "31/05/2026"].entries()) {
      const code = addressCode(`agreement:plan:abc:${index + 1}`);
      const label = `Mensal · ${index + 1}/3 · vencimento ${day}`;
      const row = rows[2 - index]?.split("</form>")[0];
      expect(row).toContain(label);
      expect(row).toContain(`name="combinado" value="${code}"`);
      expect(person).toContain(`<option value="${code}">Receber · Sala · ${label} · R$ 10,00</option>`);
    }
    const first = { ...cash, pedido: "first", combinado: addressCode("agreement:plan:abc:1") };
    expect((await change(path, first)).status).toBe(303);
    const settled = await get(path);
    expect(settled).toContain("Quitado · Mensal · 1/3 · vencimento 31/03/2026");
    expect(settled).not.toContain(`<option value="${first.combinado}">`);
    expect(settled).toContain("Receber · Sala · Mensal · 2/3 · vencimento 30/04/2026");
  });
  it("accepts a pool, a pack and a single payable, and lists past and future dates accurately", async () => {
    const { store, send, get } = await app();
    expect((await send({ ...fields, forma: "pool" }, true)).status).toBe(303);
    const out = await send({ ...fields, forma: "single", pedido: "s", lado: "pagar", data: "2026-03-30" });
    expect(out.headers.get("location")).toBe("/combinados?lado=pagar");
    expect(await get("?lado=pagar")).toContain("Vencido em 30/03/2026");
    expect((await send({ ...fields, forma: "pack", pedido: "p" })).status).toBe(303);
    expect(await get()).toContain("Pacote · 3 unidades");
    const aging = await get("/dinheiro?lado=receber");
    expect(aging).toContain("Sala · Pacote · 3 unidades</a><span>31/03/2026");
    expect(aging).not.toContain("parte 1 de 3");
    const person = await get(`/pessoas/${addressCode("p:a")}`);
    expect(person).toContain("Pagar · Sala · Único · vencimento 30/03/2026 · R$ 10,00");
    expect(person).toContain("Receber · Sala · Pacote · 3 unidades · vencimento 31/03/2026 · R$ 10,00");
    expect(await get()).toContain("Rateio · 2/2");
    expect(store.read().ledger.obligations.map((o) => o.debtor)).toEqual(["a", "b", "own-side", "a"]);
  });
  it("refuses disabled shapes, forged requests and incomplete terms without creating any part", async () => {
    const { store, send, get } = await app(["staged"]);
    expect(await get("?novo=1")).toContain('href="/perfil">Ativar em Perfil do negócio</a>');
    expect((await send({ ...fields, chave: "else" })).status).toBe(403);
    for (const key of Object.keys(fields).filter((k) => k !== "chave")) {
      const form: Record<string, string> = { ...fields };
      delete form[key];
      expect((await send(form)).status, key).toBe(400);
    }
    for (const change of [
      { forma: "single" },
      { forma: "unknown" },
      { lado: "buy" },
      { pessoa: "x" },
      { pessoa: addressCode("own-side") },
      { valor: "bad" },
      { obra: " " },
      { data: "bad" },
      { quantidade: "0" },
    ])
      expect((await send({ ...fields, ...change })).status).toBe(400);
    expect(store.read().ledger.obligations).toEqual([]);
  });
});

describe("accept-pack-use: a use changes the remaining units, independently of payments", () => {
  it("shows the number left, protects a stale action and preserves corrections in the history", async () => {
    const { store, get, send, change } = await app();
    await send({ ...fields, forma: "pack", quantidade: "2" });
    await send({ ...fields, forma: "single", pedido: "other" });
    const path = `/combinados/${addressCode("agreement:plan:abc:1")}`;
    const original = store.read().ledger.obligations[0];
    const first = await get(path);
    expect(first).toContain("2 de 2 unidades disponíveis");
    expect(first).toContain(`method="post" action="${path}"`);
    expect(first).toContain('name="chave" value="here"');
    expect(first).toContain('name="versao" value="0"');
    expect(first).toContain('name="acao" value="usar">Registrar uso</button>');
    expect(first).toContain(
      '<section class="sheet deal-payments"><h2>Uso do pacote</h2><p>2 de 2 unidades disponíveis</p><ol></ol><form',
    );
    expect(first).toContain(">Registrar uso</button></form></section>");
    expect(first).not.toContain("Desfazer último uso");
    const form = { chave: "here", pedido: "use-one", versao: "0", acao: "usar" };
    expect((await change(path, { ...form, chave: "wrong" })).status).toBe(403);
    for (const values of [
      { acao: "other" },
      { pedido: "" },
      { versao: "" },
      { versao: "abc" },
      { versao: "a1" },
      { versao: "1z" },
    ]) {
      expect((await change(path, { ...form, ...values })).status).toBe(400);
    }
    expect((await change(path, { chave: "here", pedido: "p", acao: "usar" })).status).toBe(400);
    const absent = await change("/combinados/nada", form);
    expect(absent.status).toBe(404);
    expect(absent.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await absent.text()).toBe("Pacote não encontrado.");
    const stale = await change(path, { ...form, acao: "desfazer" });
    expect(stale.status).toBe(409);
    expect(stale.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await stale.text()).toBe("Confira o saldo do pacote e tente de novo.");
    const result = await change(path, form);
    expect(result.status).toBe(303);
    expect(result.headers.get("location")).toBe(path);
    expect((await change(path, form)).status).toBe(303);
    expect((await change(path, { ...form, pedido: "another" })).status).toBe(409);
    expect((await change(path, { ...form, acao: "desfazer", versao: "1" })).status).toBe(409);
    expect(await get(path)).toContain("1 de 2 unidades disponíveis");
    expect((await change(path, { ...form, versao: "1", pedido: "second" })).status).toBe(303);
    const full = await get(path);
    expect(full).toContain('name="versao" value="2"><button class="btn"');
    expect(full).not.toContain("Registrar uso");
    expect(full).toContain('name="acao" value="desfazer">Desfazer último uso</button>');
    expect((await change(path, { ...form, versao: "2", pedido: "third" })).status).toBe(409);
    expect((await change(path, { ...form, versao: "2", pedido: "back", acao: "desfazer" })).status).toBe(303);
    const page = await get(path);
    expect(page).toContain("<p>1 de 2 unidades disponíveis</p>");
    expect((await change(path, { ...form, versao: "10", pedido: "from-newer" })).status).toBe(409);
    expect(page).toContain(
      "<li>31/03/2026 · Uso registrado</li><li>31/03/2026 · Uso registrado</li><li>31/03/2026 · Uso desfeito</li>",
    );
    const current = store.read().ledger.obligations[0];
    expect(current?.amount).toBe(original?.amount);
    expect(store.read().ledger.payments).toEqual([]);
    const other = `/combinados/${addressCode("agreement:plan:other:1")}`;
    expect((await change(other, form)).status).toBe(404);
    expect(await get(other)).not.toContain("Registrar uso");
  });
});

describe("accept-stage-costs: the job result beside a stage is distinct from money passing through", () => {
  it("subtracts only allocated work costs, and honors the two module switches independently", () => {
    const example = friday.ledger.obligations.find((o) => o.id === "etapa-1");
    if (!example) throw Error("missing stage");
    const stage = { ...example, plan: { shape: "staged" as const, due: "2026-01-09", count: 2, group: "g", part: 1 } };
    const report = stageCosts(friday, stage);
    expect(report).toContain("<h2>Quanto ficou comigo</h2>");
    expect(report).toContain("Recebido pelo trabalho");
    expect(report).toContain("Custos seus");
    expect(report).toContain(
      '<h2 class="section-title">Todas as etapas · Reforma da cozinha</h2><div class="stage-costs">',
    );
    expect(report).toContain("Serviços pagos · ");
    expect(report).toContain("Contratos pagos · ");
    const obligations = friday.ledger.obligations.map((o) => ({
      ...o,
      purpose:
        o.purpose.kind === "service"
          ? { kind: "contract" as const }
          : o.purpose.kind === "contract"
            ? { kind: "service" as const }
            : o.purpose,
    }));
    expect(stageCosts({ ...friday, ledger: { ...friday.ledger, obligations } }, stage)).toContain("3.800,00");
    expect(report).toContain("Os repasses não entram nesta conta.");
    expect(report).toContain("Custos repassados");
    expect(report).toContain("Pagamentos a fornecedores e equipe");
    expect(report).toContain("3.800,00");
    expect(report).toContain("5.000,00");
    expect(report).toContain("1.200,00");
    expect(report).toContain("800,00");
    expect(report).toContain("150,00");
    expect(report).not.toContain("5.800,00");
    expect(report).not.toContain("Falta identificar");
    expect(stageCosts(friday, example)).toBe("");
    expect(stageCosts(friday, { ...stage, plan: { ...stage.plan, shape: "pack" } })).toBe("");
    const settings = { ...defaults, team: false, costs: false };
    const quiet = stageCosts({ ...friday, profile: { ...friday.profile, settings } }, stage);
    expect(quiet).not.toContain("Custos repassados");
    expect(quiet).not.toContain("Pagamentos a fornecedores");
    expect(quiet).toContain("3.800,00");
    expect(quiet).toContain("</p></section></div>");
    const side = stageCosts(
      { ...friday, profile: { ...friday.profile, settings: { ...settings, team: true } } },
      stage,
    );
    expect(side).toContain("Pagamentos a fornecedores");
    expect(side).not.toContain("Custos repassados");
    for (const omit of ["pagamento-eletricista", "reembolso-brita"]) {
      const ledger = { ...friday.ledger, allocations: friday.ledger.allocations.filter((a) => a.id !== omit) };
      const partial = stageCosts({ ...friday, ledger }, stage);
      expect(partial).toContain("Falta identificar");
      expect(partial).not.toContain("3.800,00");
      expect(partial).not.toContain("Quanto ficou comigo");
    }
  });
});

describe("accept-planning-page: every option explains what becomes due before submission", () => {
  it("explains prices and presents only the controls for each kind of agreement", async () => {
    const { get } = await app();
    const html = await get("?novo=1");
    expect(html).toContain('<a class="back" href="/combinados">Combinados</a><h1>Novo combinado</h1>');
    expect(html).toContain(
      'Para incluir uma pessoa, vá a <a href="/pessoas">Pessoas</a>.</p><div class="plan-options"><details class="sheet">',
    );
    const cards = html.split('<details class="sheet">').slice(1);
    expect(cards).toHaveLength(6);
    const choices = [
      ["Único", "Um valor e um vencimento."],
      ["Em etapas", "Dividir o total em etapas mensais. Os primeiros pagamentos recebem os centavos restantes."],
      ["Mensal", "Repetir o mesmo valor em cada mês do período contratado."],
      ["Conta", "Adicionar uma compra à conta da pessoa neste trabalho."],
      ["Pacote", "Cobrar um preço pelo conjunto de unidades."],
      ["Rateio", "Dividir o total em partes iguais entre as pessoas selecionadas."],
    ];
    expect(html).toContain("</form></details></div></main>");
    expect(html.match(/<\/details><details/g)).toHaveLength(5);
    for (const [i, card] of cards.entries()) {
      const [label, description] = choices[i] as string[];
      expect(card).toContain(
        `<summary><strong>${label}</strong><span>${description}</span></summary><form class="import-form" method="post" action="/combinados">`,
      );
      expect(card).toContain(i === 2 ? "<label>Valor mensal (R$)" : "<label>Valor total (R$)");
      expect(card).toContain([1, 2].includes(i) ? "<label>Vencimento inicial<input" : "<label>Vencimento<input");
      expect(card).toContain(">A pagar</option></select></label><label>Obra");
      expect(card).toContain('<button class="btn primary">Salvar combinado</button></form></details>');
      if (i === 5) {
        expect(card).toContain(
          '<fieldset class="choices"><legend>Escolha pelo menos duas pessoas</legend><label class="choice"><input type="checkbox" name="pessoa" value="' +
            addressCode("a") +
            '">A &amp; B</label><label class="choice">',
        );
        expect(card).toContain(">B</label></fieldset><label>Direção");
      } else {
        expect(card).toContain(
          '<label>Pessoa<select class="input" name="pessoa" required><option value="">Escolha</option><option value="' +
            addressCode("a") +
            '">A &amp; B</option><option value="' +
            addressCode("b") +
            '">B</option></select></label><label>Direção',
        );
      }
      if ([1, 2, 4].includes(i))
        expect(card).toContain(
          `<label>${["", "Etapas", "Meses", "", "Unidades"][i]}<input class="input" type="number"`,
        );
      else expect(card).toContain('value="2026-03-31" required></label><button');
    }
  });
  it("accepts an existing tab and displays the saved total only once", async () => {
    const { get, send, store } = await app();
    const response = await send({ ...fields, forma: "tab" });
    expect(response.status).toBe(303);
    expect(store.read().ledger.obligations).toHaveLength(1);
    expect(store.read().proposals[0]?.decisions[0]?.author).toBe("owner");
    expect(await get()).toContain('<span class="tag">Conta</span>');
    const conflict = await send({ ...fields, forma: "tab", valor: "25,00" });
    expect(conflict.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await conflict.text()).toBe("O combinado mudou. Confira os dados antes de tentar de novo.");
  });
});

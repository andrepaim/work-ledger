import { describe, expect, it, onTestFinished } from "vitest";
import { defaults, shapeKeys } from "../../src/core/profile.ts";
import { openStore } from "../../src/store/store.ts";
import { addressCode } from "../../src/web/address-code.ts";
import { serve } from "../../src/web/server.ts";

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
    get: async (path = "") => (await fetch(url.href + path)).text(),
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
    expect(page).toContain('name="data" value="2026-03-31" required');
    expect(page).toContain('name="obra" required');
    expect(page).toContain('name="valor" inputmode="decimal" required');
    expect(page).toContain('name="pessoa" value="' + addressCode("b") + '">B');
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
    const detail = await get("/" + addressCode("agreement:plan:abc:2"));
    expect(detail).toContain("Em etapas · 2/3");
    expect(detail).toContain("Vence em 30/04/2026");
  });
  it("accepts a pool, a pack and a single payable, and lists past and future dates accurately", async () => {
    const { store, send, get } = await app();
    expect((await send({ ...fields, forma: "pool" }, true)).status).toBe(303);
    const out = await send({ ...fields, forma: "single", pedido: "s", lado: "pagar", data: "2026-03-30" });
    expect(out.headers.get("location")).toBe("/combinados?lado=pagar");
    expect(await get("?lado=pagar")).toContain("Vencido em 30/03/2026");
    expect((await send({ ...fields, forma: "pack", pedido: "p" })).status).toBe(303);
    expect(await get()).toContain("Pacote · 3 unidades");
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
      { valor: "bad" },
      { obra: " " },
      { data: "bad" },
      { quantidade: "0" },
    ])
      expect((await send({ ...fields, ...change })).status).toBe(400);
    expect(store.read().ledger.obligations).toEqual([]);
  });
});

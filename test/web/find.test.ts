import fc from "fast-check";
import { describe, expect, it, onTestFinished } from "vitest";
import { centavos } from "../../src/core/money.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { searchPage } from "../../src/web/find.ts";
import { escapeHtml } from "../../src/web/markup.ts";
import { serve } from "../../src/web/server.ts";
import { ledgerOf } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { amountOf, codeOf, contents, friday, proposedItem } from "./support.ts";

const example = (): Records => ({
  ...friday(),
  people: [
    { id: "first", name: "Vera & Lia", identifiers: [{ kind: "name", value: "cafe folha" }] },
    { id: "next", name: "Loja 480", identifiers: [] },
  ],
  bank: bankOf([
    invented("arrived", { counterparty: "Café <Folha>", amount: centavos(48000), description: "Pagamento & sinal" }),
    invented("different", { amount: centavos(48001), description: "Um centavo a mais" }),
    invented("left", {
      direction: "out",
      amount: centavos(48000),
      date: "2026-01-11T12:00:00.000Z",
      description: "Parcela",
    }),
  ]),
});

describe("accept-find-page: a search returns grouped results with the links of the records", () => {
  it("explains a matching alias, with names shown as text and a link by code", () => {
    expect(searchPage(example(), "cafe").content).toContain(
      `<a href="/pessoas/${codeOf("p:first")}"><span class="item">Vera &amp; Lia<span class="sub">Café &lt;Folha&gt;</span></span>`,
    );
    expect(searchPage(example(), "folha").content).not.toMatch(/<table|>Documentos<|<Folha>/);
  });

  it("finds the exact amount in either direction across all days, and every matching document once, including a forwarded receipt", () => {
    const records = example();
    const { content, title, screen } = searchPage(records, " 480 ");
    expect([title, screen]).toEqual(["Busca", undefined]);
    expect(content).toMatch(
      /<h1>Resultados para “480”<\/h1>.*>Pessoas<.*Loja 480.*>Dinheiro<.*Parcela.*Pagamento &amp; sinal.*>Documentos</,
    );
    expect(content).not.toMatch(/Um centavo a mais|<tfoot|undefined|<form/);
    expect(content).toContain(`<a href="/pessoas/${codeOf("p:next")}"><span class="item">Loja 480</span>`);
    expect(content).toContain(amountOf("+R$ 480,00"));
    expect(content).toContain(amountOf("−R$ 480,00"));
    expect(content).toContain("No banco");
    const documents = content.split(">Documentos<")[1] ?? "";
    expect([...documents.matchAll(/href="\/documentos\/([^"]+)"/g)].map((each) => each[1])).toEqual([
      contents.gravel,
      contents.quote,
      contents.late,
    ]);
    expect(documents).toContain(
      `<span class="item">Recibo<span class="sub">${amountOf("R$ 480,00")} · 14/01/2026</span></span>`,
    );
    expect(documents.match(/<\/li><li>/g)).toHaveLength(2);
    expect(documents).toContain("Orçamento");
    expect(documents).toContain("Comprovante");
    expect(searchPage(records, "R$ 480,00").content).not.toContain(">Pessoas<");
  });

  it("leaves out documents when only the bank matches, and recognises an unmatched amount", () => {
    const records = example();
    const result = searchPage(records, "480,01").content;
    expect(result).toContain("Um centavo a mais");
    expect(result).not.toMatch(/>Pessoas<|>Documentos<|Pagamento &amp; sinal|Parcela/);
    expect(searchPage(records, "480,02").content).toContain("Nada encontrado para “480,02”.");
  });

  it("uses the corrected total and date, leaving a day out when not registered", () => {
    const ledger = ledgerOf([], [], [], [proposedItem(contents.gravel, { amount: centavos(123456), day: undefined })]);
    const records = { ...example(), ledger };
    const results = searchPage(records, "R$ 1.234,56").content;
    expect(results).toContain(
      `<a href="/documentos/${contents.gravel}"><span class="item">Recibo<span class="sub">${amountOf("R$ 1.234,56")}</span></span>`,
    );
    expect(results).not.toMatch(/>Pessoas<|>Dinheiro<|14\/01\/2026/);
    expect(searchPage(records, "480").content).not.toContain(contents.gravel);
  });

  it("offers help for an empty field and escapes an unsuccessful query in full, even when it looks like markup", () => {
    expect(searchPage(example(), " \t").content).toBe(
      '<div class="results"><h1>Busca</h1><p class="sheet empty">Digite um nome ou um valor, como 120 ou 120,50.</p></div>',
    );
    fc.assert(
      fc.property(fc.string(), (text) => {
        const query = `<em>"${text}&'</em>`;
        expect(searchPage(emptyRecords, query).content).toBe(
          `<div class="results"><h1>Busca</h1><p class="sheet empty">Nada encontrado para “${escapeHtml(query)}”.</p></div>`,
        );
      }),
    );
  });
});

describe("accept-find-here: a read-only search stays on the machine and out of addresses", () => {
  async function application() {
    const running = await serve(
      {
        read: example,
        change: () => {
          throw new Error("wrote");
        },
        close: () => undefined,
      },
      { port: 0 },
    );
    onTestFinished(() => running.close());
    return new URL("buscar", running.url);
  }

  it("takes only the first term in the form, with a fixed path, safely editable and never in the page title or a link", async () => {
    const url = await application();
    const direct = await fetch(new URL("?termo=480", url));
    expect(direct.status).toBe(200);
    expect(await direct.text()).toContain("Digite um nome ou um valor");
    const term = "Vera & Lia";
    const result = await fetch(url, {
      method: "POST",
      headers: { Origin: url.origin },
      body: new URLSearchParams([
        ["termo", term],
        ["termo", "480"],
      ]),
    });
    const page = await result.text();
    expect(result.status).toBe(200);
    expect(result.url).toBe(url.href);
    expect(result.headers.get("cache-control")).toBe("no-store");
    expect(page).toContain("<title>Busca · Work Ledger</title>");
    expect(page).toContain('name="termo" value="Vera &amp; Lia"');
    expect(page).toContain("<h1>Resultados para “Vera &amp; Lia”</h1>");
    expect(page).toContain(`href="/pessoas/${codeOf("p:first")}"`);
    expect(page).not.toContain("Loja 480");
    for (const match of page.matchAll(/ (?:action|href|src)="([^"]+)"/g)) {
      expect(match[1]).not.toMatch(/Vera|Lia|termo/);
    }
  });

  it("uses the same checks on the origin, content type and size as other forms, and refuses a missing field", async () => {
    const url = await application();
    const post = async (body: URLSearchParams | string, origin = url.origin) =>
      (await fetch(url, { method: "POST", headers: { Origin: origin }, body })).status;
    expect(await post(new URLSearchParams({ termo: "Vera" }), "https://example.org")).toBe(403);
    expect(await post("termo=Vera")).toBe(415);
    expect(await post(new URLSearchParams({ termo: "x".repeat(4096) }))).toBe(413);
    expect(await post(new URLSearchParams({ nome: "Vera" }))).toBe(400);
    expect((await fetch(url, { method: "PUT" })).status).toBe(405);
  });
});

import { describe, expect, it, onTestFinished } from "vitest";
import { exactMatches, settleMatches } from "../../src/core/exact.ts";
import { ownSide } from "../../src/core/ledger.ts";
import { emptyRecords, openStore } from "../../src/store/store.ts";
import { addressCode } from "../../src/web/address-code.ts";
import { exactPath } from "../../src/web/exact-page.ts";
import { serve } from "../../src/web/server.ts";
import { allocation, ledgerOf, owed, paid } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";

import { contents, itemProposal, mainOf, proposedItem } from "./support.ts";

const a = { id: "a", name: "Loja & Cia", identifiers: [] };
function example() {
  const incoming = paid("in", 100, { payer: "a", receiver: ownSide, origin: "statement", statedDay: "2026-02-02" });
  const outgoing = paid("out", 50, { payer: ownSide, receiver: "a", origin: "statement", statedDay: "2026-02-01" });
  const one = owed("one", 100, {
    debtor: "a",
    creditor: ownSide,
    plan: { shape: "staged", part: 1, count: 2, due: "2026-02-28", group: "build" },
  });
  const two = owed("two", 50, { debtor: ownSide, creditor: "a" });
  return {
    incoming,
    outgoing,
    one,
    two,
    records: {
      ...emptyRecords,
      people: [{ ...a, id: "other", name: "Outra" }, a],
      ledger: ledgerOf([incoming, outgoing], [one, two]),
    },
  };
}
describe("accept-exact-payments: only unique matches in the same job can be confirmed together", () => {
  it("requires known parties, job and evidence, and refuses ambiguous amounts in either direction", () => {
    const { records, incoming, outgoing, one, two } = example();
    expect(exactMatches(records)).toEqual([
      { amount: incoming.amount, payment: incoming, obligation: one, person: a },
      { amount: outgoing.amount, payment: outgoing, obligation: two, person: a },
    ]);
    expect(exactMatches({ ...records, people: [] })).toEqual([]);
    for (const payments of [
      [incoming, { ...incoming, id: "also" }],
      [{ ...incoming, job: undefined }],
      [{ ...incoming, job: "other" }],
      [paid("in", 100, { payer: "a", receiver: ownSide })],
      [{ ...incoming, amount: outgoing.amount }],
      [outgoing],
    ]) {
      expect(exactMatches({ ...records, ledger: ledgerOf(payments, [one]) })).toEqual([]);
    }
    expect(exactMatches({ ...records, ledger: ledgerOf([incoming], [one, { ...one, id: "other" }]) })).toEqual([]);
  });
  it("admits posted payments with a current link, including one that has replaced a missing movement", () => {
    const { records, one } = example();
    const payment = paid("in", 100, { receiver: ownSide, payer: "a" });
    const ledger = ledgerOf([payment], [one]);
    const current = { payment: "in", source: "saldo" as const, transaction: "bank", id: "first" };
    const bank = bankOf([invented("bank")]);
    for (const bankEvidence of [[current], [{ ...current, id: "replaced", transaction: "gone" }, current]]) {
      expect(exactMatches({ ...records, bank, ledger: { ...ledger, bankEvidence } })).toHaveLength(1);
    }
  });
  it("excludes fully paid charges, outside parties and decisions already made", () => {
    const { records, incoming, one } = example();
    const ledger = ledgerOf([incoming], [one], [allocation(incoming, one, 100)]);
    expect(exactMatches({ ...records, ledger })).toEqual([]);
    const outside = ledgerOf([{ ...incoming, receiver: "b" }], [{ ...one, creditor: "b" }]);
    expect(exactMatches({ ...records, ledger: outside })).toEqual([]);
    const matches = exactMatches(records);
    const result = settleMatches(records, matches, "all", "2026-01-01T00:00:00Z");
    if (!result.ok) throw Error("failed");
    expect(result.value.proposals.map((p) => p.id)).toEqual(["settled:exact:all:0", "settled:exact:all:1"]);
    expect(exactMatches({ ...records, proposals: result.value.proposals })).toEqual([]);
    expect(settleMatches(records, [...matches, ...matches], "again", "2026-01-01T00:00:00Z")).toEqual({
      ok: false,
      refusal: "conflict",
    });
  });
  it("keeps the other pending questions visible below the group", async () => {
    const { records } = example();
    const store = openStore(":memory:");
    const other = itemProposal(proposedItem(contents.gravel));
    store.change(() => ({ ok: true, value: { ...records, proposals: [other] } }));
    const server = await serve(store, { port: 0, secret: "local" });
    onTestFinished(() => server.close());
    const both = mainOf(await (await fetch(server.url + "conferir")).text());
    expect(both).toContain("Confirmar os 2");
    expect(both).toContain('<div class="queue">');
    expect(both).toContain("Brita");
  });
  it("offers the same review on Hoje, confirms only the reviewed set, and keeps separate undo decisions", async () => {
    const { records, incoming } = example();
    const store = openStore(":memory:");
    store.change(() => ({ ok: true, value: records }));
    const server = await serve(store, { port: 0, secret: "local" });
    onTestFinished(() => server.close());
    const url = new URL("conferir/exatos", server.url);
    expect(exactPath()).toBe(url.pathname);
    const read = async (path: string) => (await fetch(server.url + path)).text();
    const send = (fields: Record<string, string>) =>
      fetch(url, {
        method: "POST",
        body: new URLSearchParams(fields),
        headers: { origin: url.origin },
        redirect: "manual",
      });
    const home = await read("");
    expect(home).toContain("2 pagamentos batem exatamente");
    expect(home).toContain('<p class="lead-line">2 decisões esperam por você.</p>');
    expect(home).toContain('href="/conferir?tipo=pagamentos"');
    const page = await read("conferir");
    expect(page).toContain('class="exact sheet"');
    expect(page).toContain("Ver um por um");
    expect(page).toContain('action="/conferir/exatos"');
    expect(page).toContain("Confirmar os 2");
    expect(page).toContain("Recebido de Loja &amp; Cia · 02/02/2026");
    expect(page).toContain("Pago a Loja &amp; Cia · 01/02/2026");
    expect(page).toContain("Em etapas · 1/2 · vencimento 28/02/2026");
    expect(page).toContain("02/02/2026");
    expect(page).toContain('href="/combinados/' + addressCode("one") + '"');
    expect(page).toContain('em dinheiro</li><li><a href="/combinados/' + addressCode("two") + '">');
    expect(mainOf(page)).toContain('A conferir<span class="n">2</span>');
    expect(mainOf(page)).toMatch(/Confirmar os 2<\/button><\/form><\/section><\/main>$/);
    expect(page).not.toContain("Nada a conferir");
    expect(await read("conferir?tipo=pagamentos")).toContain("Confirmar os 2");
    expect(await read("conferir?tipo=itens")).not.toContain("Confirmar os 2");
    const version = /name="lote" value="([^"]+)"/.exec(page)?.[1] ?? "";
    expect(version).toHaveLength(32);
    const form = { chave: "local", pedido: "batch", lote: version };
    expect((await send({ ...form, chave: "bad" })).status).toBe(403);
    expect((await send({ ...form, pedido: "" })).status).toBe(400);
    expect((await send({ chave: "local", pedido: "test" })).status).toBe(400);
    store.change((r) => ({ ok: true, value: { ...r, ledger: { ...r.ledger, payments: [incoming] } } }));
    const stale = await send(form);
    expect(stale.status).toBe(409);
    expect(stale.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await stale.text()).toBe("Os pagamentos mudaram. Confira novamente.");
    expect(store.read().ledger.allocations).toEqual([]);
    expect(await read("conferir")).toContain("Confirmar pagamento");
    expect(await read("")).toContain("1 pagamento bate exatamente com o combinado.");
    store.change(() => ({ ok: true, value: records }));
    const result = await send(form);
    expect(result.status).toBe(303);
    expect(result.headers.get("location")).toBe("/conferir?tipo=decididas");
    expect((await send(form)).status).toBe(409);
    expect((await send({ ...form, lote: addressCode("[]") })).status).toBe(409);
    expect(store.read().ledger.allocations.map((x) => x.amount)).toEqual([10000, 5000]);
    expect(store.read().proposals.map((p) => p.decisions[0]?.author)).toEqual(["owner", "owner"]);
    expect(await read("conferir?tipo=decididas")).toContain("Desfazer");
    expect(await read("conferir")).not.toContain("Confirmar os 2");
  });
});

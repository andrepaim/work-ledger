import { describe, expect, it, onTestFinished } from "vitest";
import { emptyRecords } from "../../src/store/rows.ts";
import type { ImportRequest } from "../../src/web/import-form.ts";
import { serve } from "../../src/web/server.ts";

const bank = { fonte: "banco", de: "2026-01-05", ate: "2026-01-11", chave: "local" };
const chat = {
  ...bank,
  fonte: "conversa",
  trabalho: " Reforma da cozinha ",
  conversa: " 550000000000-1700000000@g.us ",
  leitura: "sim",
};

async function session(run: (ask: ImportRequest) => Promise<boolean>) {
  const server = await serve(
    {
      read: () => emptyRecords,
      change: () => {
        throw Error("unexpected write");
      },
      close: () => {},
    },
    { port: 0, secret: "local", importer: run, now: () => new Date("2026-10-19T01:01:00Z") },
  );
  onTestFinished(() => server.close());
  const endpoint = `${server.url}fontes`;
  return {
    get: async (query = "") => (await fetch(endpoint + query)).text(),
    send: (fields: Record<string, string>, origin = server.url.slice(0, -1)) =>
      fetch(endpoint, { method: "POST", headers: { origin }, body: new URLSearchParams(fields), redirect: "manual" }),
  };
}

describe("accept-import-from-sources: imports are requested deliberately from the local application", () => {
  it("offers separate bank and chat forms, today's date, the business's word and an explicit reading consent", async () => {
    const { get } = await session(async () => true);
    const markup = await get();
    expect(markup.match(/action="\/fontes"/g)).toHaveLength(2);
    expect(markup.match(/name="chave" value="local"/g)).toHaveLength(2);
    expect(markup).toContain('name="fonte" value="banco"');
    expect(markup).toContain('name="fonte" value="conversa"');
    expect(markup).toContain('name="de" value="2026-10-01"');
    expect(markup).toContain('name="ate" value="2026-10-18"');
    expect(markup).toContain('name="leitura" value="sim" required');
    expect(markup).toContain("Obra");
    expect(markup).toContain("Importar extrato");
    expect(markup).toContain("Importar conversa");
    expect(markup).toContain('<h2>Extrato bancário</h2><div class="import-days">');
    expect(markup).toContain("<h2>Conversa do WhatsApp</h2>");
    expect(markup).toContain('<label>ID da conversa<input class="input" name="conversa" required></label>');
    expect(markup).toContain("Todas as contas do Saldo. Somente leitura.");
    expect(markup).toContain('name="trabalho" required>');
    expect(markup).toContain('</dl></section></div><div class="cols">');
    expect(markup).toContain('<div class="stack source-page"><div class="cols">');
    expect(markup).not.toContain('role="status"');
  });
  it("takes only valid requests, passes only the dates for the bank, and marks a failure without exposing source output", async () => {
    const calls: ImportRequest[] = [];
    const { get, send } = await session(async (ask) => {
      calls.push(ask);
      return ask.source === "bank";
    });
    expect((await send(bank, "http://elsewhere.example")).status).toBe(403);
    expect((await send({ ...bank, chave: "wrong" })).status).toBe(403);
    for (const fields of [
      { ...bank, fonte: "" },
      { fonte: "banco", chave: "local", de: bank.de },
      { fonte: "banco", chave: "local", ate: bank.ate },
      { ...chat, fonte: "outra" },
      { ...bank, fonte: "conversa", leitura: "sim", trabalho: "Job" },
      { ...bank, fonte: "conversa", leitura: "sim", conversa: "1@lid" },
      { ...chat, trabalho: "A\0B" },
      { ...chat, conversa: "z100@g.us" },
      { ...chat, conversa: "100@g.us.abc" },
      { ...chat, conversa: "100@gXus" },
      { ...chat, conversa: "100@sXwhatsapp.net" },
      { ...chat, conversa: "100@s.whatsappXnet" },
      { ...chat, conversa: "100@wrong" },
      { ...chat, conversa: "-100@g.us" },
      { ...chat, conversa: "100a@g.us" },
      { ...bank, de: "" },
      { ...bank, ate: "" },
      { ...bank, de: "2026-02-30" },
      { ...bank, ate: "2026-01-04" },
      { ...chat, leitura: "nao" },
      { ...chat, trabalho: "  " },
      { ...chat, conversa: "--dry-run" },
      { ...chat, conversa: "" },
      { ...chat, trabalho: "" },
    ]) {
      expect((await send(fields)).status).toBe(400);
    }
    const ok = await send({ ...chat, fonte: "banco" });
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe("/fontes?resultado=ok");
    expect(await get("?resultado=ok")).toContain("Importação concluída.");
    const fail = await send(chat);
    expect(fail.status).toBe(303);
    expect(fail.headers.get("location")).toBe("/fontes?resultado=falhou");
    expect(await get("?resultado=falhou")).toContain("A importação não terminou.");
    expect(calls).toEqual([
      { source: "bank", from: bank.de, to: bank.ate },
      { source: "chat", from: bank.de, to: bank.ate, conversation: chat.conversa.trim(), job: chat.trabalho.trim() },
    ]);
  });
  it("allows one import at a time and releases the queue after an exception", async () => {
    let blocked: Response | undefined;
    const { send } = await session(async (request) => {
      if (request.source === "bank") {
        blocked = await send(chat);
        throw Error("private details");
      }
      return true;
    });
    const response = await send(bank);
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("private");
    const conflict = blocked as Response | undefined;
    expect(conflict?.status).toBe(409);
    expect(conflict?.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await conflict?.text()).toBe("Já há uma importação em andamento.");
    expect((await send(chat)).status).toBe(303);
  });
  it.each(["1@lid", "5501234@s.whatsapp.net", "12345@g.us"])("allows a %s conversation", async (conversa) => {
    const { send } = await session(async () => true);
    expect((await send({ ...chat, conversa })).status).toBe(303);
  });
});

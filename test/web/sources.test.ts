import { describe, expect, it } from "vitest";
import { recordImport } from "../../src/core/bank.ts";
import { emptyConversations, recordConversationImport } from "../../src/core/conversation.ts";
import { defaults } from "../../src/core/profile.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { chatReading } from "../core/conversation-support.ts";
import { accepted, reading } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { gravel, holding, keys, mainOf, withoutIcons } from "./support.ts";

async function sources(records: Records, query = "") {
  const result = await respond(
    records,
    {
      today: "2026-01-13",
      business: undefined,
      keys,
      file: holding({}),
      agenda: () => {
        throw Error("Fontes must never read the local calendar");
      },
    },
    { path: "/fontes", query, method: "GET" },
  );
  expect(result.status).toBe(200);
  expect(result.body).toContain("<title>Fontes · Work Ledger</title>");
  return withoutIcons(mainOf(String(result.body)));
}

describe("accept-sources-page: source coverage and import history are visible without revealing raw identifiers", () => {
  it("explains the two read-only sources, AI disclosure and first import when nothing has been read", async () => {
    const page = await sources(emptyRecords);
    expect(await sources(emptyRecords, "?resultado=ok")).toBe(page);
    expect(page).toContain('<div class="head"><h1>Fontes</h1></div><div class="stack source-page"><div class="cols">');
    expect(page).toContain("<h2>Como atualizar</h2>");
    expect(page).toContain('</section></div><p class="sheet empty">Nenhuma importação registrada.</p></div></main>');
    expect(page).toContain("nada importado ainda");
    expect(page).toContain("Nenhuma importação registrada.");
    expect(page).toContain("Nada é enviado nem marcado como lido.");
    expect(page).toContain("Nenhum pagamento é feito.</dd><dt>Leitura com ChatGPT</dt>");
    expect(page).toContain("Os documentos e as mensagens são enviados à OpenAI sem ocultar dados.");
    expect(page).toContain("npm run conversations");
    expect(page).toContain("npm run import:bank");
    expect(page).not.toContain("Importações recentes");
  });
  it("orders mixed imports by time, displaying exclusive chat ends and inclusive bank ends correctly", async () => {
    const chat = accepted(
      recordConversationImport(
        emptyConversations,
        chatReading("private", [gravel], { at: "2026-01-10T11:05:00.000Z" }),
      ),
    );
    const again = accepted(
      recordConversationImport(chat, chatReading("private2", [], { at: "2026-01-10T14:00:00.000Z" })),
    );
    const page = await sources({
      ...emptyRecords,
      conversations: again,
      bank: bankOf([invented("bank-id", { account: "private-account" })], { accounts: ["private-account"] }),
    });
    expect(page).toContain("1 conversa, lida até 09/01/2026");
    expect(page).toContain("importado até 11/01/2026");
    expect(page).toContain("<h2>Importações recentes</h2>");
    expect(page).toContain("O resultado mostra mensagens ou movimentos que mudaram em cada leitura.");
    expect(page).toContain('<ol class="read-history"><li>');
    expect(page).toContain("</li><li><div><strong>Banco");
    expect(page).toContain("</li></ol></section></div></main>");
    expect(page).toContain("<strong>WhatsApp</strong><span>10/01/2026 às 11:00</span>");
    expect(page).toMatch(
      /11:00.*09\/01\/2026.*Novos: 0 · Alterados: 0 · Ausentes: 1 · De volta: 0.*Banco.*09:00.*05\/01 a 11\/01\/2026.*Novos: 1.*WhatsApp.*08:05.*Novos: 1/,
    );
    expect(page).not.toMatch(/private|bank-id|whatsapp.net|@g.us|3EB0/);
  });
  it("shows all days of a conversation spanning more than one day", async () => {
    const conversations = accepted(
      recordConversationImport(emptyConversations, chatReading("chat", [], { from: "2026-01-08T03:00:00Z" })),
    );
    expect(await sources({ ...emptyRecords, conversations })).toContain("08/01 a 09/01/2026");
  });
});

describe("accept-source-details: local coverage for each conversation and account", () => {
  const at = "2026-01-13T11:00:00.000Z";
  const synced = "2026-01-13T10:58:00Z";
  const warning = '<strong class="line warn">Falta ler hoje</strong>';
  it("distinguishes coverage from activity and marks only chats without a current read", async () => {
    const early = accepted(recordConversationImport(emptyConversations, chatReading("private", [gravel])));
    const other = accepted(
      recordConversationImport(
        early,
        chatReading("secret", [], {
          conversation: "other@private",
          from: "2026-01-13T03:00:00Z",
          to: "2026-01-14T03:00:00Z",
          at,
          syncedAt: synced,
        }),
      ),
    );
    const later = { ...gravel, at: "2026-01-09T22:00:00Z", message: "later" };
    const earlier = { ...gravel, at: "2026-01-09T09:00:00Z", message: "earlier" };
    const again = accepted(recordConversationImport(other, chatReading("backfill", [later, gravel, earlier], { at })));
    const page = await sources({ ...emptyRecords, conversations: again });
    expect(page).toContain("<h2>Cobertura por conversa e conta</h2>");
    expect(page).toContain("Os números identificam as fontes nesta página.");
    expect(page).toContain('<ul class="read-history"><li>');
    expect(page).toContain("</li></ul></section>");
    expect(page.match(/<strong>Conversa/g)).toHaveLength(2);
    expect(page).toContain(
      "<li><div><strong>Conversa 1</strong><span>Até 09/01/2026</span></div>" +
        `<div>Última mensagem em 09/01/2026 às 19:00</div><span>${warning}</span></li>` +
        "<li><div><strong>Conversa 2</strong><span>Até 13/01/2026</span></div>" +
        "<div>Sem mensagens</div><span><span>Sincronização em 13/01/2026 às 07:58</span></span></li>",
    );
    expect(page.match(/Falta ler hoje/g)).toHaveLength(1);
    expect(page).toContain(warning);
    expect(page).toContain("<span>Conversa 2</span>");
    expect(page).not.toMatch(/private|secret|backfill|later|@g.us|3EB0|brita/);
    const missing = accepted(recordConversationImport(again, chatReading("gone", [], { at })));
    expect(await sources({ ...emptyRecords, conversations: missing })).not.toContain("Última mensagem");
  });
  it("uses all-account reads, pending card accounts and explicit scopes, including accounts without activity", async () => {
    const pending = invented("private-card", { account: "card-account", accountKind: "card", direction: "out" });
    const first = bankOf(
      [
        invented("secret-tx", { account: "main-account" }),
        invented("old-tx", { account: "main-account", date: "2026-01-09T10:00:00.000Z" }),
      ],
      { pendingCards: [pending] },
    );
    const current = accepted(
      recordImport(
        first,
        reading("current", [], {
          from: "2026-01-13",
          to: "2026-01-13",
          at,
          accounts: ["main-account", "empty-account"],
          availableUpTo: synced,
        }),
      ),
    );
    const page = await sources({ ...emptyRecords, bank: current });
    expect(page).toContain("<strong>Conta 1</strong><span>Até 13/01/2026</span>");
    expect(page).toContain("<strong>Conta 2</strong><span>Até 13/01/2026</span>");
    expect(page).toContain("<strong>Conta 3</strong><span>Até 11/01/2026</span>");
    expect(page).toContain("Último lançamento em 10/01/2026 às 09:00");
    expect(page).toContain("Sem lançamentos");
    expect(page.match(/Último lançamento em/g)).toHaveLength(1);
    expect(page.match(/Compra pendente em/g)).toHaveLength(1);
    expect(page).toContain("Compra pendente em 10/01/2026 às 09:00");
    expect(page.match(/Falta ler hoje/g)).toHaveLength(1);
    expect(page).toContain("<span>Conta 1, Conta 2</span>");
    expect(page).toContain("<span>Todas as contas</span>");
    expect(page).not.toMatch(/private|secret|account|old-tx/);
    const again = accepted(
      recordImport(current, reading("new", [], { from: "2026-01-13", to: "2026-01-13", at, availableUpTo: synced })),
    );
    const all = await sources({ ...emptyRecords, bank: again });
    expect(all).not.toContain(warning);
    expect(all.match(/Até 13\/01\/2026/g)).toHaveLength(3);
  });
  it("keeps an empty all-account read visible and detects stale synchronization in São Paulo time", async () => {
    const today = { from: "2026-01-13", to: "2026-01-13", at };
    const scope = (availableUpTo: string | undefined) =>
      sources({ ...emptyRecords, bank: bankOf([], { ...today, availableUpTo }) });
    const stale = await scope("2026-01-13T02:59:00Z");
    expect(stale).toContain(
      "<strong>Todas as contas</strong><span>Até 13/01/2026</span></div><div>Sem lançamentos</div>",
    );
    expect(stale).toContain('<strong class="line warn">Sincronização anterior a hoje</strong>');
    expect(stale).toContain("Sincronização em 12/01/2026 às 23:59");
    expect(await scope("2026-01-13T00:00:00-03:00")).not.toContain("anterior a hoje");
    for (const unknown of [undefined, "private-value"]) {
      const page = await scope(unknown);
      expect(page).toContain("Sincronização não informada");
      expect(page).not.toContain("private-value");
    }
    for (const fields of [{ at: "2026-01-13T02:59:00.000Z" }, { from: "2026-01-14", to: "2026-01-14" }]) {
      expect(await sources({ ...emptyRecords, bank: bankOf([], { ...today, ...fields }) })).toContain(warning);
    }
  });
  it("ignores missing activity, old backfills and older sync times on repeated reads", async () => {
    const activity = invented("gone", { account: "private" });
    const old = bankOf([activity], { from: "2026-01-10", to: "2026-01-13", at, availableUpTo: synced });
    const reread = accepted(
      recordImport(old, reading("older", [], { from: "2026-01-10", to: "2026-01-13", at: "2026-01-13T07:00:00.000Z" })),
    );
    const backfill = accepted(recordImport(reread, reading("week", [], { at: "2026-01-13T12:00:00.000Z" })));
    const page = await sources({ ...emptyRecords, bank: backfill });
    expect(page).toContain("<strong>Conta 1</strong><span>Até 13/01/2026</span></div><div>Sem lançamentos</div>");
    expect(page).not.toContain("Último lançamento");
    expect(page).not.toContain("Sincronização anterior a hoje");
    expect(page).toContain("Sincronização em 13/01/2026 às 07:58");
    expect(page).not.toContain("<strong>Todas as contas</strong>");
  });
  it("explains iCalendar only while enabled, without opening the file", async () => {
    expect(await sources(emptyRecords)).not.toContain("iCalendar");
    const profile = { ...emptyRecords.profile, settings: { ...defaults, agenda: true } };
    const page = await sources({ ...emptyRecords, profile });
    expect(page).toContain('<dt><a href="/agenda">Agenda</a></dt>');
    expect(page).toContain("iCalendar");
    expect(page).toContain("npm run serve -- --agenda arquivo.ics");
    expect(page).toContain("Troque o arquivo para atualizar.");
  });
});

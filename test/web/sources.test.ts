import { describe, expect, it } from "vitest";
import { emptyConversations, recordConversationImport } from "../../src/core/conversation.ts";
import { emptyRecords, type Records } from "../../src/store/rows.ts";
import { respond } from "../../src/web/respond.ts";
import { chatReading } from "../core/conversation-support.ts";
import { accepted } from "../core/support.ts";
import { bankOf, invented } from "./money-support.ts";
import { gravel, holding, keys, mainOf, withoutIcons } from "./support.ts";

async function sources(records: Records, query = "") {
  const result = await respond(
    records,
    { today: "2026-01-13", business: undefined, keys, file: holding({}) },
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
    expect(page).toContain("Nenhum pagamento é feito.");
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

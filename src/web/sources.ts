import type { BankImport } from "../core/bank.ts";
import type { ConversationImport } from "../core/conversation.ts";
import { dayIn, jobTimeZone } from "../core/days.ts";
import { capitalised, type WorkWord } from "../core/profile.ts";
import type { Records } from "../store/rows.ts";
import { hiddenField } from "./form-fields.ts";
import { formatInstant, formatPeriod } from "./format.ts";
import { sourcesSheet } from "./home-sheets.ts";
import { escapeHtml } from "./markup.ts";
import type { Page } from "./shell.ts";

/** The database records completed reads. It cannot tell whether a live account is still connected. */
export function sourcesPage(records: Records, today: string, query: string, secret: string | undefined): Page {
  const history = [...records.bank.imports, ...records.conversations.imports].sort((left, right) =>
    right.at.localeCompare(left.at),
  );
  const recent =
    history.length === 0
      ? '<p class="sheet empty">Nenhuma importação registrada.</p>'
      : '<section class="sheet"><h2>Importações recentes</h2><p class="note">Leituras concluídas, da mais recente à mais antiga. ' +
        "O resultado mostra mensagens ou movimentos que mudaram em cada leitura.</p>" +
        `<ol class="read-history">${history.map(importRow).join("")}</ol></section>`;
  return {
    title: "Fontes",
    screen: "sources",
    content:
      '<div class="head"><h1>Fontes</h1></div><div class="stack source-page">' +
      (secret === undefined ? "" : importStatus(query)) +
      '<div class="cols">' +
      sourcesSheet(records) +
      '<section class="sheet"><h2>Como atualizar</h2><p class="note">Você também pode importar pelo terminal.</p>' +
      '<dl class="source-help"><dt>WhatsApp</dt><dd>Nada é enviado nem marcado como lido. Veja as conversas com <code>npm run conversations</code> e use <code>npm run import</code> para ler uma delas.</dd>' +
      "<dt>Banco</dt><dd>Use <code>npm run import:bank</code> para ler o extrato pelo Saldo. Nenhum pagamento é feito.</dd>" +
      "<dt>Leitura com ChatGPT</dt><dd>Os documentos e as mensagens são enviados à OpenAI sem ocultar dados. Entre com <code>npm run sign-in</code> ou desconecte com <code>npm run sign-out</code>.</dd></dl></section></div>" +
      (secret === undefined ? "" : importForm(secret, today, records.profile.work)) +
      recent +
      "</div>",
  };
}

function importRow(run: BankImport | ConversationImport): string {
  const chat = run.source === "wacli";
  // A chat ends at the first instant not included in the import. The bank gives inclusive calendar days.
  const period = chat
    ? { from: dayIn(run.from, jobTimeZone), to: dayIn(new Date(Date.parse(run.to) - 1000).toISOString(), jobTimeZone) }
    : run;
  const { added, changed, missing, returned } = run.result;
  return (
    `<li><div><strong>${chat ? "WhatsApp" : "Banco"}</strong><span>${formatInstant(run.at)}</span></div>` +
    `<div>Período de leitura<span>${formatPeriod(period)}</span></div>` +
    `<span>Novos: ${added} · Alterados: ${changed} · Ausentes: ${missing} · De volta: ${returned}</span></li>`
  );
}

function importStatus(query: string): string {
  const result = new URLSearchParams(query).get("resultado");
  return result === "ok"
    ? '<p class="done-line" role="status">Importação concluída.</p>'
    : result === "falhou"
      ? '<p class="alert" role="alert">A importação não terminou. Confira o acesso à fonte e tente de novo. O que já foi importado fica salvo.</p>'
      : "";
}

function importForm(secret: string, today: string, work: WorkWord): string {
  const start = (source: string, title: string) =>
    '<form class="sheet import-form" action="/fontes" method="post" autocomplete="off">' +
    hiddenField("chave", secret) +
    hiddenField("fonte", source) +
    `<h2>${title}</h2>` +
    '<div class="import-days">' +
    `<label>De<input class="input" type="date" name="de" value="${today.slice(0, 7)}-01" required></label>` +
    `<label>Até<input class="input" type="date" name="ate" value="${today}" required></label></div>`;
  return (
    '<div class="cols">' +
    start("banco", "Extrato bancário") +
    '<p class="note">Todas as contas do Saldo. Somente leitura.</p><button class="btn primary">Importar extrato</button></form>' +
    start("conversa", "Conversa do WhatsApp") +
    '<label>ID da conversa<input class="input" name="conversa" required></label>' +
    `<label>${escapeHtml(capitalised(work.singular))}<input class="input" name="trabalho" required></label>` +
    '<label class="choice"><input type="checkbox" name="leitura" value="sim" required>Autorizo o envio das mensagens, do contexto e dos documentos à OpenAI para leitura.</label>' +
    '<button class="btn primary">Importar conversa</button></form></div>'
  );
}

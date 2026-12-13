import type { BankImport } from "../core/bank.ts";
import type { ConversationImport } from "../core/conversation.ts";
import { dayIn, jobTimeZone } from "../core/days.ts";
import { capitalised, type WorkWord } from "../core/profile.ts";
import type { Records } from "../store/rows.ts";
import { agendaEnabled } from "./agenda.ts";
import { hiddenField } from "./form-fields.ts";
import { formatDay, formatInstant, formatPeriod, writtenAtUtc } from "./format.ts";
import { sourcesSheet } from "./home-sheets.ts";
import { escapeHtml } from "./markup.ts";
import type { Page } from "./shell.ts";

type Run = BankImport | ConversationImport;
const allAccounts = "Todas as contas";

/** The database records completed reads. It cannot tell whether a live account is still connected. */
export function sourcesPage(records: Records, today: string, query: string, secret: string | undefined): Page {
  const history = [...records.bank.imports, ...records.conversations.imports].sort((left, right) =>
    right.at.localeCompare(left.at),
  );
  const { details, scope } = coverage(records, today);
  const recent =
    history.length === 0
      ? '<p class="sheet empty">Nenhuma importação registrada.</p>'
      : '<section class="sheet"><h2>Importações recentes</h2><p class="note">Leituras concluídas, da mais recente à mais antiga. ' +
        "O resultado mostra mensagens ou movimentos que mudaram em cada leitura.</p>" +
        `<ol class="read-history">${history.map((run) => importRow(run, scope(run))).join("")}</ol></section>`;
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
      (agendaEnabled(records.profile)
        ? '<dt><a href="/agenda">Agenda</a></dt><dd>Exporte o calendário em iCalendar e inicie com <code>npm run serve -- --agenda arquivo.ics</code>. A Agenda só lê o arquivo. Troque o arquivo para atualizar.</dd>'
        : "") +
      "<dt>Leitura com ChatGPT</dt><dd>Os documentos e as mensagens são enviados à OpenAI sem ocultar dados. Entre com <code>npm run sign-in</code> ou desconecte com <code>npm run sign-out</code>.</dd></dl></section></div>" +
      details +
      (secret === undefined ? "" : importForm(secret, today, records.profile.work)) +
      recent +
      "</div>",
  };
}

function periodOf(run: Run) {
  // A chat ends at the first instant not included in the import. The bank gives inclusive calendar days.
  return run.source === "wacli"
    ? { from: dayIn(run.from, jobTimeZone), to: dayIn(new Date(Date.parse(run.to) - 1000).toISOString(), jobTimeZone) }
    : run;
}

/** Number sources locally. A chat id is not its title and an account id is not a bank name. */
function coverage({ bank, conversations }: Records, today: string) {
  const chats = [...new Set(conversations.imports.map((run) => run.conversation))];
  const accounts = [
    ...new Set([
      ...bank.imports.flatMap((run) => run.accounts),
      ...bank.observations.map((each) => each.movement.account),
      ...bank.pendingCards.map((each) => each.movement.account),
    ]),
  ];
  const chat = (id: string) => `Conversa ${chats.indexOf(id) + 1}`;
  const account = (id: string) => `Conta ${accounts.indexOf(id) + 1}`;
  const scope = (run: Run) =>
    run.source === "wacli" ? chat(run.conversation) : run.accounts.map(account).join(", ") || allAccounts;
  const rows = chats.map((id) => {
    const runs = conversations.imports.filter((run) => run.conversation === id);
    const times = conversations.observations
      .filter((each) => each.message.conversation === id && each.missingSince === undefined)
      .map((each) => each.message.at);
    const last = times.sort().at(-1);
    return sourceRow(chat(id), runs, today, last ? `Última mensagem em ${formatInstant(last)}` : "Sem mensagens");
  });
  for (const id of accounts) {
    const runs = bank.imports.filter((run) => run.accounts.length === 0 || run.accounts.includes(id));
    const last = (entries: typeof bank.observations) =>
      entries
        .filter((each) => each.movement.account === id && each.missingSince === undefined)
        .map((each) => each.movement.date)
        .sort()
        .at(-1);
    const posted = last(bank.observations);
    const pending = last(bank.pendingCards);
    const activity = posted ? `Último lançamento em ${formatInstant(posted)}` : "Sem lançamentos";
    rows.push(
      sourceRow(
        account(id),
        runs,
        today,
        activity + (pending ? `<span>Compra pendente em ${formatInstant(pending)}</span>` : ""),
      ),
    );
  }
  if (accounts.length === 0) rows.push(sourceRow(allAccounts, bank.imports, today, "Sem lançamentos"));
  const list = rows.join("");
  const details = !list
    ? ""
    : '<section class="sheet"><h2>Cobertura por conversa e conta</h2><p class="note">Os números identificam as fontes nesta página. A data indica o último dia consultado. Para atualizar, importe o período em falta até hoje.</p>' +
      `<ul class="read-history">${list}</ul></section>`;
  return { details, scope };
}

/** The newest read covering today is the one whose source freshness matters. A backfill must not hide a gap. */
function sourceRow(name: string, runs: readonly Run[], today: string, activity: string): string {
  const periods = runs.map((run) => ({ run, ...periodOf(run) }));
  const end = periods
    .map((period) => period.to)
    .sort()
    .at(-1);
  if (!end) return "";
  const current = periods
    .filter(({ from, to, run }) => from <= today && today <= to && dayIn(run.at, jobTimeZone) === today)
    .map(({ run }) => run)
    .sort((a, b) => a.at.localeCompare(b.at))
    .at(-1);
  return `<li><div><strong>${name}</strong><span>Até ${formatDay(end)}</span></div><div>${activity}</div><span>${freshness(current, today)}</span></li>`;
}

function freshness(current: Run | undefined, today: string) {
  if (!current) return '<strong class="line warn">Falta ler hoje</strong>';
  const time = current.source === "wacli" ? current.syncedAt : current.availableUpTo;
  const sync = time === undefined ? undefined : writtenAtUtc(time);
  if (!sync) return "Sincronização não informada";
  const warning =
    dayIn(sync, jobTimeZone) < today ? '<strong class="line warn">Sincronização anterior a hoje</strong>' : "";
  return `${warning}<span>Sincronização em ${formatInstant(sync)}</span>`;
}

function importRow(run: Run, scope: string): string {
  const chat = run.source === "wacli";
  const period = periodOf(run);
  const { added, changed, missing, returned } = run.result;
  return (
    `<li><div><strong>${chat ? "WhatsApp" : "Banco"}</strong><span>${formatInstant(run.at)}</span><span>${scope}</span></div>` +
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

import { appearancesOf } from "../core/appearances.ts";
import { jobTimeZone } from "../core/days.ts";
import { isOwnEntry, moneyWith, ownerSaid } from "../core/entries.ts";
import { everyone, type Someone } from "../core/everyone.ts";
import { centavos, sum } from "../core/money.ts";
import type { Line } from "../core/settlements.ts";
import { type Statement, statementsFor } from "../core/statements.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { movementLine } from "./document-pages.ts";
import { type FormKeys, hiddenField, requestFields } from "./form-fields.ts";
import { escapeHtml, icon } from "./markup.ts";
import { figures as moneyFigures, movementsTable, noMovement } from "./money-page.ts";
import { chooseDays, figuresOf } from "./money-period.ts";
import { entryCoded, entryPath, statementPath } from "./people-query.ts";
import { notValidLine, periodControl } from "./period-control.ts";
import { addressOf, type PeriodQuery, periodPairs } from "./period-query.ts";
import { reais } from "./review-questions.ts";
import type { Page } from "./shell.ts";
import { rhythmLine } from "./statement-period.ts";

/** A recorded counterparty only. An ambiguous appearance or the business's own record has no statement. */
export function statementPerson(records: Records, code: string): Extract<Someone, { as: "person" }> | undefined {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entry = entryCoded(everyone(records.people, appearances), code);
  return entry?.as === "person" && !isOwnEntry(entry) ? entry : undefined;
}

/** The code of the exact version shown. A changed line or a version closed or reopened elsewhere invalidates the form. */
export function statementCode({ settlement, lines }: Statement): string {
  return addressCode(JSON.stringify([settlement.id, settlement.state, settlement.revision, lines]));
}

/** The bank's period does not date an agreement. The job snapshots stand apart from the dated flows. */
export function statementPage(
  records: Records,
  code: string,
  query: PeriodQuery,
  keys: FormKeys,
  alert?: string,
): Page | undefined {
  const entry = statementPerson(records, code);
  if (!entry) return undefined;
  const statements = statementsFor(records.ledger, records.settlements, entry.person.id);
  const path = statementPath(entry);
  const target = escapeHtml(addressOf(path, periodPairs(query)));
  const listed =
    statements.length === 0
      ? '<p class="sheet empty">Nenhum combinado com esta pessoa.</p>'
      : '<p class="muted">O fechamento considera todos os combinados desta pessoa. O período acima vale apenas para os movimentos do banco.</p>' +
        statements.map((each) => section(each, target, keys)).join("");
  return {
    title: `Extrato · ${entry.person.name}`,
    screen: "people",
    content:
      `<a class="back" href="${entryPath(entry)}">${icon("left")}${escapeHtml(entry.person.name)}</a><h1>Extrato</h1>` +
      movementsPart(records, entry, query, path) +
      `<section class="person-part"><h2 class="section-title">${escapeHtml(records.profile.settings?.closing ?? "Fechamento")}</h2>` +
      rhythmLine(records.profile) +
      (alert === undefined ? "" : `<p class="alert" role="alert">${alert}</p>`) +
      listed +
      "</section>",
  };
}

function section(statement: Statement, target: string, keys: FormKeys): string {
  const { settlement, lines, out } = statement;
  const closed = settlement.state === "closed";
  const changed =
    closed &&
    settlement.closed.some(
      (version) => version.number === settlement.revision && JSON.stringify(version.lines) !== JSON.stringify(lines),
    );
  const label = out ? "Pago" : "Recebido";
  const action = closed
    ? '<label>Motivo para reabrir<input class="input" name="motivo" required></label><button class="btn" name="acao" value="reabrir">Reabrir</button>'
    : '<button class="btn primary" name="acao" value="fechar">Confirmar o fechamento</button>';
  const history = settlement.closed
    .map((version) => `<h4>Versão ${version.number}</h4>${reason(version.reason)}${figures(version.lines, label)}`)
    .join("");
  return (
    `<section class="sheet closing"><h3>${escapeHtml(settlement.job)} · ${out ? "A pagar" : "A receber"}</h3>` +
    `<p class="muted">Versão ${settlement.revision} · ${closed ? "Fechada" : "Aberta"}</p>${reason(settlement.reason)}` +
    (changed ? '<p class="alert" role="alert">Os valores mudaram desde o fechamento.</p>' : "") +
    figures(lines, label) +
    `<form method="post" action="${target}">${requestFields(keys)}${hiddenField("acerto", statementCode(statement))}${action}</form>` +
    (history === "" ? "" : `<details><summary>Versões confirmadas</summary>${history}</details>`) +
    "</section>"
  );
}

function reason(text: string | undefined): string {
  return text === undefined ? "" : `<p class="note">Motivo: ${escapeHtml(text)}</p>`;
}

function figures(lines: readonly Line[], label: string): string {
  const rows = lines.map(
    (line, i) =>
      `<li><a href="/combinados/${addressCode(line.obligation)}">Combinado ${i + 1}</a> · ${amounts([line], label)}</li>`,
  );
  return `<ul>${rows.join("")}</ul><p class="line">Combinado ${amounts(lines, label)}</p>`;
}

function amounts(lines: readonly Line[], label: string): string {
  const total = sum(lines.map((line) => line.amount));
  const paid = sum(lines.flatMap((line) => line.allocations.map((each) => each.amount)));
  const rest = total === paid ? "Quitado" : `Falta ${reais(centavos(total - paid))}`;
  return `${reais(total)} · ${label} ${reais(paid)} · ${rest}`;
}

/** One person's bank movements with the period control pointing to the page that shows them. */
export function movementsPart(records: Records, entry: Someone, query: PeriodQuery, path: string): string {
  const said = ownerSaid(records.people, records.bank);
  const { shown } = query;
  const head =
    '<div class="head has-period part-head"><h2 class="section-title">Dinheiro</h2>' +
    `${periodControl(query, { path, kept: [] })}</div>${notValidLine(query)}`;
  if (shown.kind === "nothing") {
    return `<section class="person-part">${head}${chooseDays}</section>`;
  }
  const money = moneyWith(records.bank, entry, shown.kind === "days" ? shown.period : undefined, jobTimeZone, said);
  const listed = money.rows.length === 0 ? noMovement : movementsTable(money.rows, "tudo", movementLine(records));
  return `<section class="person-part">${head}${moneyFigures(figuresOf(money), "h3")}${listed}</section>`;
}

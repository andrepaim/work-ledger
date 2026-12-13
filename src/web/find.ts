import { appearancesOf } from "../core/appearances.ts";
import { jobTimeZone } from "../core/days.ts";
import { ownerSaid } from "../core/entries.ts";
import { everyone } from "../core/everyone.ts";
import { namedLike } from "../core/find.ts";
import { lookedFor } from "../core/looked-for.ts";
import type { Centavos } from "../core/money.ts";
import { moneyMoved } from "../core/money-moved.ts";
import { writtenAmountOf } from "../core/written-amounts.ts";
import type { Records } from "../store/rows.ts";
import { documentPath } from "./document-bank.ts";
import { labelOf, movementLine } from "./document-pages.ts";
import { documentsOf } from "./documents.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml, icon } from "./markup.ts";
import { moneyTable } from "./money-page.ts";
import { entryPath } from "./people-query.ts";
import type { Page } from "./shell.ts";

/**
 * The search term comes only from the form's body. It can be corrected in the rail and appears as text in the page,
 * never in a link or the title the browser keeps. A number can be part of a name too.
 */
export function searchPage(records: Records, text: string): Page {
  const search = text.trim();
  const value = writtenAmountOf(search);
  const results =
    people(records, search) + (value === undefined ? "" : money(records, value) + documents(records, value));
  const term = escapeHtml(search);
  const empty = search === "" ? "Digite um nome ou um valor, como 120 ou 120,50." : `Nada encontrado para “${term}”.`;
  const content =
    results === ""
      ? `<h1>Busca</h1><p class="sheet empty">${empty}</p>`
      : `<h1>Resultados para “${term}”</h1>${results}`;
  return { title: "Busca", screen: undefined, search, content: `<div class="results">${content}</div>` };
}

function section(title: string, content: string): string {
  return `<section class="person-part"><h2 class="section-title">${title}</h2>${content}</section>`;
}

function list(title: string, rows: readonly string[]): string {
  return rows.length === 0 ? "" : section(title, `<ul class="sheet rows">${rows.join("")}</ul>`);
}

function link(path: string, label: string, detail: string | undefined): string {
  const sub = detail === undefined ? "" : `<span class="sub">${detail}</span>`;
  return `<li><a href="${path}"><span class="item">${label}${sub}</span>${icon("right")}</a></li>`;
}

function people(records: Records, text: string): string {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const found = namedLike(everyone(records.people, appearances), text);
  return list(
    "Pessoas",
    found.map(({ entry, name, alias }) =>
      link(entryPath(entry), escapeHtml(name), alias === undefined ? undefined : escapeHtml(alias)),
    ),
  );
}

/** Only the matching rows, including own transfers, with the payment and document links of Dinheiro. */
function money(records: Records, value: Centavos): string {
  const said = ownerSaid(records.people, records.bank);
  const rows = moneyMoved(records.bank, undefined, jobTimeZone, said).rows.filter(
    ({ movement }) => movement.amount === value,
  );
  if (rows.length === 0) {
    return "";
  }
  const aside = movementLine(records);
  const table = moneyTable(
    rows.map((row) => ({ row, aside: aside(row) })),
    undefined,
  );
  return section("Dinheiro", `<div class="sheet table">${table}</div>`);
}

/** Find a document by the same amount the bank matches against it, including a correction the owner made. */
function documents(records: Records, value: Centavos): string {
  const rows = documentsOf(records).flatMap(({ record }) => {
    if (record.state !== "read") {
      return [];
    }
    const found = lookedFor(records.ledger, record.hash, record.reading);
    const day = found.day === undefined ? "" : ` · ${escapeHtml(formatDay(found.day))}`;
    return found.amount === value ? [link(documentPath(record.hash), labelOf(record), `${amount(value)}${day}`)] : [];
  });
  return list("Documentos", rows);
}

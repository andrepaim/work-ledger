import { balances, totalBalance } from "../core/balances.ts";
import type { Message } from "../core/conversation.ts";
import { dayIn, jobTimeZone, type Period } from "../core/days.ts";
import { appearancesIn, moneyWith, ownerSaid } from "../core/entries.ts";
import type { Someone } from "../core/everyone.ts";
import { bankReach, moneyMoved, moneyOf } from "../core/money-moved.ts";
import { folded } from "../core/people.ts";
import { forWork } from "../core/question-money.ts";
import type { Question } from "../core/questions.ts";
import type { Records } from "../store/rows.ts";
import { messageItem, movementLine, sendersOf } from "./document-pages.ts";
import { formatDay } from "./format.ts";
import { amount, escapeHtml } from "./markup.ts";
import { figures, moneyTable, noMovement } from "./money-page.ts";
import { figuresOf, link, listedBy } from "./money-period.ts";
import { filterPairs, periodAddress } from "./money-query.ts";
import { peopleAddress, personPath } from "./people-query.ts";
import { addressOf } from "./period-query.ts";

/** A reading once names have been matched, and the calendar period made explicit. */
export type Answer = {
  readonly what: Question["what"];
  readonly entry: Someone | undefined;
  readonly job: string | undefined;
  readonly period: Period | undefined;
  readonly about: string;
  readonly label: string;
  readonly openPerson: string | undefined;
};

export function answerOf(records: Records, filters: Answer): string {
  switch (filters.what) {
    case "receber":
    case "pagar":
      return outstanding(records, filters);
    case "conversa":
      return conversation(records, filters);
    case "recebido":
      return moved(records, filters, "entradas");
    case "pago":
      return moved(records, filters, "saidas");
    case "movimentos":
      return moved(records, filters, "tudo");
  }
}

function moved(
  records: Records,
  { entry, period, job, label, openPerson }: Answer,
  filter: "tudo" | "entradas" | "saidas",
): string {
  const { bank } = records;
  const { importedTo } = bankReach(bank);
  if (importedTo === undefined) return '<p class="sheet empty">Nenhum extrato importado ainda.</p>';
  const said = ownerSaid(records.people, bank);
  const money =
    entry === undefined
      ? moneyMoved(bank, period, jobTimeZone, said)
      : moneyWith(bank, entry, period, jobTimeZone, said);
  const listed = money.rows.filter(listedBy[filter]);
  const aside = movementLine(records);
  const rows =
    job === undefined
      ? listed.map((row) => ({ row, aside: aside(row) }))
      : forWork(records.ledger, job, listed).map((row) => ({
          row,
          aside: `<span class="bank-text">No banco, ${amount(row.bankAmount)}</span>${aside(row)}`,
        }));
  const amounts = figuresOf(moneyOf(rows.map((each) => each.row))).filter(
    (each) => filter === "tudo" || each.filter === filter,
  );
  const source = job === undefined ? "" : '<p class="note">Pagamentos ligados ao banco, sem repasses.</p>';
  const warn =
    period !== undefined && period.to > importedTo
      ? `<p class="line warn">Banco importado até ${formatDay(importedTo)}.</p>`
      : "";
  const table = rows.length === 0 ? noMovement : `<div class="sheet table">${moneyTable(rows, filter)}</div>`;
  const path =
    period === undefined
      ? periodAddress("total", filter)
      : addressOf("/dinheiro", [["de", period.from], ["ate", period.to], ...filterPairs(filter)]);
  return `<h2>${label}</h2>${source}${figures(amounts, "h3")}${warn}${table}<p>${openPerson ?? link(path, "Abrir em Dinheiro")}</p>`;
}

/** Periods filter the maturity of a current balance. Payments and imports never stand in for a due date. */
function outstanding(records: Records, { what, entry, job, period, label, openPerson }: Answer): string {
  const obligations = records.ledger.obligations.filter((o) => job === undefined || o.job === job);
  const dated = obligations.filter((o) => o.plan !== undefined);
  if (period !== undefined && dated.length === 0)
    return '<p class="sheet empty">Sem datas de vencimento nos registros. Escolha Total para ver o que está em aberto.</p>';
  const scope =
    period === undefined
      ? obligations
      : dated.filter(({ plan }) => plan && plan.due >= period.from && plan.due <= period.to);
  const scoped = { ...records.ledger, obligations: scope };
  const note =
    period === undefined
      ? ""
      : '<p class="note">Saldos atuais com vencimento no período. Os combinados sem data ficam de fora.</p>';
  const people = entry === undefined ? records.people : entry.as === "person" ? [entry.person] : [];
  const each = balances(scoped, people);
  const side = what === "receber" ? "toReceive" : "toPay";
  const total = totalBalance(each)[side];
  const rows = each
    .filter(({ balance }) => balance[side] !== 0)
    .map(
      ({ person, balance }) =>
        `<li><a href="${personPath(person)}">${escapeHtml(person.name)}${amount(balance[side])}</a></li>`,
    );
  const list =
    rows.length === 0 ? '<p class="sheet empty">Nada em aberto.</p>' : `<ul class="sheet rows">${rows.join("")}</ul>`;
  const next = openPerson ?? link(peopleAddress("balance"), "Ver saldos em Pessoas");
  return `<section class="sheet"><h2>${label}</h2><p class="figure">${amount(total)}</p></section>${note}${list}<p>${next}</p>`;
}

/** Quote the current messages in full, grouping by conversation without revealing any source id. */
function conversation(records: Records, { entry, job, period, about, label, openPerson }: Answer): string {
  if (job !== undefined)
    return `<p class="sheet empty">Não há relação entre conversas e ${escapeHtml(records.profile.work.plural)} nos registros.</p>`;
  const chats =
    entry === undefined
      ? undefined
      : new Set(
          appearancesIn(entry)
            .filter((each) => each.in === "chat")
            .flatMap((each) => each.conversations),
        );
  const found = records.conversations.observations
    .flatMap(({ message, missingSince }) => {
      if (missingSince !== undefined || (chats !== undefined && !chats.has(message.conversation))) return [];
      const day = dayIn(message.at, jobTimeZone);
      const words = message.text ?? message.attachment?.caption;
      if (period !== undefined && (day < period.from || day > period.to)) return [];
      return words !== undefined && folded(words).includes(folded(about)) ? [message] : [];
    })
    .sort((a, b) => a.at.localeCompare(b.at));
  const subject = about === "" ? "" : ` sobre “${escapeHtml(about)}”`;
  if (found.length === 0) return `<p class="sheet empty">Nenhuma mensagem${subject} nas conversas importadas.</p>`;
  const senders = sendersOf(records);
  const group = (messages: Message[], index: number) => {
    let lastDay: string | undefined;
    const list = messages.map((message) => {
      const day = dayIn(message.at, jobTimeZone);
      const heading = day === lastDay ? "" : `<li><h4>${formatDay(day)}</h4></li>`;
      lastDay = day;
      return heading + messageItem(message, senders, escapeHtml, "");
    });
    return `<section><h3>Conversa ${index + 1}</h3><ul class="messages">${list.join("")}</ul></section>`;
  };
  const byChat = new Map<string, Message[]>();
  for (const message of found) {
    const messages = byChat.get(message.conversation) ?? [];
    messages.push(message);
    byChat.set(message.conversation, messages);
  }
  const count = found.length === 1 ? "1 mensagem" : `${found.length} mensagens`;
  return `<h2>${label}</h2><p>${count}${subject} <span class="tag">Declarado</span></p>${[...byChat.values()].map(group).join("")}${openPerson ?? ""}`;
}

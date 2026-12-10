import { isDay } from "../core/days.ts";
import { formatPeriod } from "./format.ts";
import { escapeHtml } from "./markup.ts";
import {
  addressOf,
  type Pair,
  type PeriodChoice,
  type PeriodQuery,
  periodChoices,
  type Shown,
} from "./period-query.ts";

// The head of a page with a period, the same on every such page: the title, with a line under it when the page has
// one, and at the right the period control, the range it shows and, for Outro, the form of its two days. No script:
// each choice is a link, the form is sent to the page itself.

/** Where the period control points: the page's path, and what its addresses keep beside the period, such as a filter. */
export type PeriodTarget = { readonly path: string; readonly kept: readonly Pair[] };

const choiceLabels: Readonly<Record<PeriodChoice, string>> = {
  dia: "Dia",
  semana: "Semana",
  "15dias": "15 dias",
  mes: "Mês",
  total: "Total",
  outro: "Outro",
};

/** The address of the period `choice` on the page `target` names, keeping what it keeps. */
export function choiceAddress(target: PeriodTarget, choice: PeriodChoice): string {
  return addressOf(target.path, [["periodo", choice], ...target.kept]);
}

/**
 * The head of the page `target` names: its title, `under` it when given, markup the page wrote, and the period control
 * with the range it shows and, for Outro, the form of its two days. The title stays where it is whatever the control
 * shows beside it.
 */
export function periodHead(title: string, under: string | undefined, query: PeriodQuery, target: PeriodTarget): string {
  const heading = under === undefined ? `<h1>${title}</h1>` : `<div class="title"><h1>${title}</h1>${under}</div>`;
  return `<div class="head has-period">${heading}${periodControl(query, target)}</div>`;
}

/**
 * The period control of the page `target` names: its choices, the range it shows and, for Outro, the form of its two
 * days; the same at the head of a page and beside the heading of a section.
 */
export function periodControl(query: PeriodQuery, target: PeriodTarget): string {
  return (
    `<div class="period">${control(query.choice, target)}${range(query.shown)}` +
    `${query.choice === "outro" ? form(query, target) : ""}</div>`
  );
}

/**
 * The line that says the days asked are not a period, and what is shown instead, the month or everything kept; nothing
 * when they are a period.
 */
export function notValidLine(query: PeriodQuery): string {
  const instead = query.shown.kind === "everything" ? "tudo" : "o mês";
  return query.invalid ? `<p class="line">O período pedido não é válido; mostrando ${instead}.</p>` : "";
}

function control(current: PeriodChoice, target: PeriodTarget): string {
  const links = periodChoices.map(
    (each) =>
      `<a href="${escapeHtml(choiceAddress(target, each))}"${each === current ? ' aria-current="true"' : ""}>` +
      `${choiceLabels[each]}</a>`,
  );
  return `<div class="seg" role="group" aria-label="Período">${links.join("")}</div>`;
}

function range(shown: Shown): string {
  switch (shown.kind) {
    case "days":
      return `<p class="range">${formatPeriod(shown.period)}</p>`;
    case "everything":
      return '<p class="range all">tudo o que foi importado</p>';
    case "nothing":
      return "";
  }
}

/**
 * The form of the period Outro, sent to the page itself: its two days, each holding the day asked when it is a real
 * day, which is only digits and hyphens, and what the page keeps beside the period, which the page wrote.
 */
function form({ asked }: PeriodQuery, target: PeriodTarget): string {
  const value = (day: string | undefined) => (day !== undefined && isDay(day) ? ` value="${day}"` : "");
  const kept = target.kept.map(
    ([name, kept]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(kept)}">`,
  );
  return (
    `<form class="dates" method="get" action="${escapeHtml(target.path)}">` +
    `<label>De <input class="input" type="date" name="de"${value(asked?.from)}></label>` +
    `<label>Até <input class="input" type="date" name="ate"${value(asked?.to)}></label>` +
    `${kept.join("")}<button class="btn" type="submit">Ver</button></form>`
  );
}

import { appearancesOf } from "../core/appearances.ts";
import { inListOrder, isOwnEntry, keyOf, nameOf } from "../core/entries.ts";
import { everyone } from "../core/everyone.ts";
import { namedLike } from "../core/find.ts";
import { folded } from "../core/people.ts";
import { capitalised } from "../core/profile.ts";
import { periodFor, type Question, subjects, times } from "../core/questions.ts";
import { jobs } from "../core/totals.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { hiddenField } from "./form-fields.ts";
import { formatPeriod } from "./format.ts";
import { escapeHtml } from "./markup.ts";
import { link } from "./money-period.ts";
import { entryPath } from "./people-query.ts";
import { oneOf } from "./period-query.ts";
import { answerOf } from "./question-answer.ts";
import { type Page, questionPath } from "./shell.ts";

/** The menu returns only the codes of people and jobs. Resolve them again against the current records. */
export function chosen(form: URLSearchParams): Question | undefined {
  const what = oneOf(subjects(), form.get("what"));
  const when = oneOf(times(), form.get("when"));
  const who = form.get("who");
  const job = form.get("job");
  if (what === undefined || when === undefined || who === null || job === null) return undefined;
  return { what, when, who, job, about: form.get("about")?.trim() ?? "" };
}

function option(value: string, label: string, current: string | undefined): string {
  return `<option value="${value}"${value === current ? " selected" : ""}>${escapeHtml(label)}</option>`;
}

function menu(name: string, label: string, entries: readonly string[]): string {
  return `<label>${label}<select name="${name}">${entries.join("")}</select></label>`;
}

type Choice<T> = { readonly value: T; readonly code: string; readonly name: string };

function selection<T>(
  name: string,
  label: string,
  all: readonly Choice<T>[],
  text: string,
  matches: (item: Choice<T>) => boolean,
  byCode: boolean,
) {
  const fit = text === "" ? [] : all.filter((each) => (byCode ? each.code === text : matches(each)));
  const selected = fit.length === 1 ? fit[0] : undefined;
  const ambiguous = fit.length > 1;
  const unresolved = text !== "" && selected === undefined;
  const hint = ambiguous ? `Qual ${capitalised(text)}?` : "Escolha";
  const choices = (ambiguous ? fit : all).map((each) => option(each.code, each.name, selected?.code));
  const first = unresolved
    ? `<option value="" selected disabled>${escapeHtml(hint)}</option>`
    : option("", "Todos", selected?.code ?? "");
  const field = menu(name, label, [first, ...choices]);
  const problem = ambiguous ? hint : `Nenhuma correspondência para “${text}”.`;
  return { field, selected, warning: unresolved ? `<p class="line warn">${escapeHtml(problem)}</p>` : "" };
}

function interpretation(records: Records, text: string, today: string, filters: Question, byCode: boolean): string {
  const { what, who, job, about, when } = filters;
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entries = everyone(records.people, appearances);
  const people = inListOrder(entries).flatMap((value) => {
    const name = nameOf(value);
    return isOwnEntry(value) || name === undefined ? [] : [{ value, code: addressCode(keyOf(value)), name }];
  });
  const names = new Set(namedLike(entries, who).map((each) => each.entry));
  const person = selection("who", "Quem", people, who, (each) => names.has(each.value), byCode);
  const work = escapeHtml(capitalised(records.profile.work.singular));
  const known = jobs(records.ledger).map((value) => ({ value, name: value, code: addressCode(value) }));
  const project = selection("job", work, known, job, (each) => folded(each.name).includes(folded(job)), byCode);
  const labels = {
    recebido: "Recebido",
    pago: "Pago",
    receber: "A receber",
    pagar: "A pagar",
    movimentos: "Movimentos",
    conversa: "Conversa",
  };
  const timeNames: Readonly<Record<string, string>> = {
    total: "Total",
    dia: "Hoje",
    semana: "Esta semana",
    "15dias": "Últimos 15 dias",
    mes: "Este mês",
    marco: "Março",
  };
  const subject = menu(
    "what",
    "O quê",
    subjects().map((value) => option(value, labels[value], what)),
  );
  const time = menu(
    "when",
    "Quando",
    times().map((value) => option(value, timeNames[value] ?? capitalised(value), when)),
  );
  const words =
    what === "conversa" ? `<label>Sobre<input name="about" maxlength="200" value="${escapeHtml(about)}"></label>` : "";
  const form = `<h2>Entendi assim</h2><form class="filters" method="post" action="${questionPath}">${hiddenField("termo", text)}${subject}${person.field}${project.field}${time}${words}<button class="btn primary" name="modo" value="filtrar">Atualizar</button></form>`;
  const warning = person.warning + project.warning;
  if (warning !== "") return form + warning;
  const period = periodFor(when, today);
  const matched = person.selected;
  const name = project.selected;
  const parts = [labels[what]];
  if (matched !== undefined) parts.push(escapeHtml(matched.name));
  if (name !== undefined) parts.push(`${work} ${escapeHtml(name.name)}`);
  parts.push(period === undefined ? "Total" : formatPeriod(period));
  const openPerson =
    matched === undefined ? undefined : link(entryPath(matched.value), `Abrir ${escapeHtml(matched.name)}`);
  return (
    form +
    answerOf(records, {
      what,
      entry: matched?.value,
      job: name?.value,
      period,
      about,
      label: parts.join(" · "),
      openPerson,
    })
  );
}

function examples(text: string) {
  const samples = [
    "Quanto entrou hoje?",
    "Quem me deve?",
    "Quanto paguei esta semana?",
    "O que foi dito sobre o frete?",
  ];
  const buttons = samples.map((each) => `<button name="termo" value="${each}">${each}</button>`);
  const failed = text === "" ? "" : "<p>Não consegui ler essa pergunta.</p>";
  return (
    failed +
    "<p>Posso responder quanto entrou ou saiu, quem deve, o que você deve e o que foi dito numa conversa.</p>" +
    `<h2>Experimente perguntar</h2><form class="examples" method="post" action="${questionPath}">${buttons.join("")}</form>`
  );
}

/** External reading needs a separate deliberate action, and receives no filters or records. */
export function questionPage(
  records: Records,
  text: string,
  today: string,
  filters: Question | undefined,
  byCode: boolean,
  secret: string | undefined,
): Page {
  const heading = text === "" ? "Perguntar" : `“${escapeHtml(text)}”`;
  const result = filters === undefined ? examples(text) : interpretation(records, text, today, filters, byCode);
  const external =
    secret === undefined || text === ""
      ? ""
      : `<form method="post" action="${questionPath}">${hiddenField("termo", text)}${hiddenField("chave", secret)}<p class="note">Ao escolher esta opção, só o texto da pergunta é enviado para leitura.</p><button class="btn" name="modo" value="ler">Ler com ChatGPT</button></form>`;
  return {
    title: "Pergunta",
    screen: undefined,
    search: text,
    content: `<div class="results answer"><h1>${heading}</h1>${result}<p class="note">Calculado dos seus registros neste computador.</p>${external}</div>`,
  };
}

import { isDay, type Period, type Preset, presetPeriod } from "./days.ts";
import { collapsed } from "./item-corrections.ts";
import { folded } from "./people.ts";

export const subjects = () => ["recebido", "pago", "movimentos", "receber", "pagar", "conversa"] as const;
const months = () =>
  [
    "janeiro",
    "fevereiro",
    "marco",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ] as const;
export const times = () => ["total", "dia", "semana", "15dias", "mes", ...months()] as const;

/** Values from a question, before matching names. An empty string means that filter was absent. */
export type Question = {
  readonly what: ReturnType<typeof subjects>[number];
  readonly who: string;
  readonly job: string;
  readonly when: ReturnType<typeof times>[number];
  readonly about: string;
};

/** A calendar month in the year of today, or the same preset as Dinheiro. Total has no period. */
export function periodFor(when: Question["when"], today: string): Period | undefined {
  if (when === "total") return undefined;
  const presets: Readonly<Record<string, Preset>> = { dia: "day", semana: "week", "15dias": "fortnight", mes: "month" };
  const preset = presets[when];
  if (preset !== undefined) return presetPeriod(preset, today);
  const month = months().findIndex((name) => name === when) + 1;
  const start = `${today.slice(0, 4)}-${String(month).padStart(2, "0")}-`;
  const last = [31, 30, 29, 28].map((day) => start + day).find(isDay);
  return { from: start + "01", to: String(last) };
}

function withoutPeriod(words: string) {
  const relative: Readonly<Record<string, Question["when"]>> = {
    hoje: "dia",
    "esta semana": "semana",
    "este mes": "mes",
    "nos ultimos 15 dias": "15dias",
    "no total": "total",
  };

  for (const [phrase, when] of Object.entries(relative)) {
    if (words.endsWith(" " + phrase)) return { when, rest: words.slice(0, -phrase.length - 1) };
  }
  for (const when of months()) {
    for (const prefix of [" em ", " "]) {
      const phrase = prefix + when;
      if (words.endsWith(phrase)) return { when, rest: words.slice(0, -phrase.length) };
    }
  }
  return { when: "total" as const, rest: words };
}

function complete(): ReadonlyMap<string, Question["what"]> {
  return new Map([
    ["quanto recebi", "recebido"],
    ["quanto entrou", "recebido"],
    ["quanto paguei", "pago"],
    ["quanto saiu", "pago"],
    ["quanto gastei", "pago"],
    ["quem me deve", "receber"],
    ["quem nao pagou", "receber"],
    ["quem ainda nao pagou", "receber"],
    ["quanto devo", "pagar"],
    ["movimentos", "movimentos"],
  ]);
}

function starts(): readonly (readonly [Question["what"], string])[] {
  return [
    ["recebido", "quanto recebi de "],
    ["pago", "quanto paguei ao "],
    ["pago", "quanto paguei a "],
    ["pago", "quanto paguei no "],
    ["pagar", "quanto devo para a "],
    ["pagar", "quanto devo no "],
    ["pagar", "quanto devo a "],
    ["movimentos", "movimentos com a "],
    ["movimentos", "movimentos com "],
    ["conversa", "o que foi dito sobre o "],
    ["conversa", "o que foi dito sobre a "],
    ["conversa", "o que foi dito sobre "],
  ];
}

/**
 * The common questions understood without a model. Use whole phrases. Anything else needs an explicit reading or
 * different words. Even a recognised phrase still has to resolve its person against what the business knows.
 */
export function readLocally(text: string): Question | undefined {
  const words = folded(collapsed(text))
    .replace(/\?$/u, "")
    .replace(/^quanto eu /u, "quanto ");
  const { rest, when } = withoutPeriod(words);
  const filters = { when, who: "", job: "", about: "" };
  const whole = complete().get(rest);
  if (whole !== undefined) return { ...filters, what: whole };
  for (const [what, prefix] of starts()) {
    if (rest.startsWith(prefix)) {
      const value = rest.slice(prefix.length);
      return what === "conversa" ? { ...filters, what, about: value } : { ...filters, what, who: value };
    }
  }
  const paid = /^quanto [ao] (.+) pagou$/u.exec(rest);
  return paid === null ? undefined : { ...filters, what: "recebido", who: String(paid[1]) };
}

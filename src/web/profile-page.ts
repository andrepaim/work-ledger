import { ownRecord } from "../core/people.ts";
import {
  defaults,
  rhythms,
  type Settings,
  shapeKeys,
  shapes,
  type WorkWord,
  workPresets,
  workSaid,
} from "../core/profile.ts";
import type { Records } from "../store/rows.ts";
import { hiddenField } from "./form-fields.ts";
import { escapeHtml, icon } from "./markup.ts";
import { noJobsWords, seeInJobWords, waitingWords } from "./pages.ts";
import { personPath } from "./people-query.ts";
import type { Page } from "./shell.ts";

// The page Perfil do negócio, at `/perfil`, in Portuguese: how the business appears, and what it calls a piece of work,
// chosen among the words offered or typed, with a sample of the screens drawn from the word kept. Nothing on it is a
// proposal: the word is a preference about the screens, with no history and no undo, and saving another is the undo.
// Every text typed goes through `escapeHtml`; a word kept is letters, spaces and hyphens only.

/** The address of the page, and the one its form is sent to. */
export const profilePath = "/perfil";

/** The address of the page saying the profile was just saved. */
export const savedAddress = `${profilePath}?feito=salvo`;

/** The names of the form's fields: the card chosen, the word for one, the word for many and the gender of `Outro`. */
export const profileFields = { choice: "palavra", singular: "singular", plural: "plural", gender: "genero" } as const;

/** What the card `Outro` sends as the card chosen. */
export const otherChoice = "outro";

/** What each word offered sends as the card chosen: its word for many, which no two of them share. */
export const presetChoice = (word: WorkWord): string => word.plural;

/** A part of `Outro` that cannot be taken: the word for one, the word for many, or the gender. */
export type ProfileFault = "singular" | "plural" | "gender";

/**
 * What the form held: the card chosen, and what was typed and chosen under `Outro`, each as sent, the gender none when
 * neither was chosen; and the parts of `Outro` that cannot be taken.
 */
export type ProfileTyped = {
  readonly choice: string;
  readonly singular: string;
  readonly plural: string;
  readonly gender: string | undefined;
  readonly faults: readonly ProfileFault[];
};

/**
 * What the page shows besides the records: the secret its form carries; whether the profile was just saved; and what
 * the form held when it could not be taken, if it was not.
 */
export type ProfileShown = {
  readonly secret: string;
  readonly saved: boolean;
  readonly typed: ProfileTyped | undefined;
};

/** Whether the query of the page's address, `?feito=salvo`, says the profile was just saved. */
export function savedOf(query: string): boolean {
  return new URLSearchParams(query).get("feito") === "salvo";
}

/**
 * The page: its title and the line under it; the line that says it was just saved, when it was; how the business
 * appears (`appearsPart`); and the form that chooses the word, sent to the page's own address with the run's secret:
 * the cards (`workCards`), the sample of the screens drawn from the word kept (`samplePart`), and the button `Salvar`.
 */
export function profilePage(records: Records, shown: ProfileShown): Page {
  const { work } = records.profile;
  const done = shown.saved
    ? `<div class="done-line" role="status">${icon("done")}<span>Perfil salvo.</span></div>`
    : "";
  return {
    title: "Perfil do negócio",
    screen: "profile",
    content:
      '<h1>Perfil do negócio</h1><p class="lead">A estrutura é a mesma para qualquer negócio. Aqui você escolhe as ' +
      `palavras do seu.</p>${done}${appearsPart(records)}` +
      `<form class="sheet profile-form" method="post" action="${profilePath}">${hiddenField("chave", shown.secret)}` +
      `${workCards(work, shown.typed)}${samplePart(work)}` +
      '<button class="btn primary">Salvar</button></form>' +
      settingsForm(records.profile.settings ?? defaults, shown.secret),
  };
}

/**
 * How the business appears: the name of its own record, with a link to its page, `Ver como você aparece`; or, with no
 * own record, that it was not said yet who it is, with a link to Pessoas. Nothing is changed here.
 */
function appearsPart(records: Records): string {
  const own = ownRecord(records.people);
  const inside =
    own === undefined
      ? '<p class="appears-none">Ainda não dissemos quem é você: responda «Sou eu» em Pessoas ou em Quem é quem.</p>' +
        '<a href="/pessoas">Ir para Pessoas</a>'
      : `<p class="appears-name">${escapeHtml(own.name)}</p><a href="${personPath(own)}">Ver como você aparece</a>`;
  return (
    '<section class="sheet appears" aria-labelledby="aparece"><h2 id="aparece">Como seu negócio aparece</h2>' +
    `${inside}</section>`
  );
}

/**
 * What the form shows chosen and typed: what it held when it could not be taken; else the word kept, `work`, as the
 * card of the word offered that it is, or, when it is none of them, as `Outro` with its words and its gender.
 */
function shownChoice(work: WorkWord, typed: ProfileTyped | undefined): ProfileTyped {
  if (typed !== undefined) {
    return typed;
  }
  const preset = workPresets.find(({ word }) => sameWord(word, work));
  return preset === undefined
    ? { choice: otherChoice, singular: work.singular, plural: work.plural, gender: work.gender, faults: [] }
    : { choice: presetChoice(preset.word), singular: "", plural: "", gender: undefined, faults: [] };
}

function sameWord(one: WorkWord, other: WorkWord): boolean {
  return one.singular === other.singular && one.plural === other.plural && one.gender === other.gender;
}

/**
 * The group `Como você chama um trabalho`: a card for each word offered, in their order, its label and under it, in the
 * secondary look, one and many of it, `uma obra, várias obras`; then `Outro`, whose fields are always shown under it
 * and count only when it is chosen. The card `shown` says is chosen.
 */
function workCards(work: WorkWord, typed: ProfileTyped | undefined): string {
  const shown = shownChoice(work, typed);
  const presets = workPresets.map(({ label, word }) =>
    card(presetChoice(word), shown.choice, label, `${workSaid(word, "a")}, ${workSaid(word, "several")}`),
  );
  return (
    `<fieldset class="work-cards"><legend>Como você chama um trabalho</legend><div class="work-grid">` +
    `${presets.join("")}<div class="work-card other">${card(otherChoice, shown.choice, "Outro", "uma palavra sua")}` +
    `${otherFields(shown)}</div></div></fieldset>`
  );
}

/** A card: a radio of the card chosen, `value`, checked when `chosen` is it, with its label and its line. */
function card(value: string, chosen: string, label: string, line: string): string {
  return (
    `<label class="work-choice"><input type="radio" name="${profileFields.choice}" value="${escapeHtml(value)}"` +
    `${value === chosen ? " checked" : ""}><span class="work-label">${label}</span>` +
    `<span class="work-line">${line}</span></label>`
  );
}

/** What the line under a field of `Outro` at fault says. */
const faultWords: Readonly<Record<ProfileFault, string>> = {
  singular: "Escreva a palavra, só com letras.",
  plural: "Escreva a palavra, só com letras.",
  gender: "Escolha se a palavra é feminina ou masculina.",
};

/**
 * The fields of `Outro`: `Um(a)`, the word for one, and `Vários(as)`, the word for many, side by side where there is
 * room, then the gender, two choices under their legend; each holding what `shown` says, each at fault marked, with the
 * line that says why under it.
 */
function otherFields(shown: ProfileTyped): string {
  const faulty = (fault: ProfileFault) => shown.faults.includes(fault);
  const marked = (fault: ProfileFault) =>
    faulty(fault) ? ` aria-invalid="true" aria-describedby="${profileFields[fault]}-erro"` : "";
  const line = (fault: ProfileFault) =>
    faulty(fault) ? `<p class="field-error" id="${profileFields[fault]}-erro">${faultWords[fault]}</p>` : "";
  const field = (fault: "singular" | "plural", label: string) =>
    `<div class="field"><label for="${profileFields[fault]}">${label}</label>` +
    `<input class="input text" type="text" id="${profileFields[fault]}" name="${profileFields[fault]}" ` +
    `value="${escapeHtml(shown[fault])}"${marked(fault)}>${line(fault)}</div>`;
  const gender = (value: "f" | "m", label: string) =>
    `<label class="choice"><input type="radio" name="${profileFields.gender}" value="${value}"` +
    `${shown.gender === value ? " checked" : ""}>${label}</label>`;
  return (
    `<div class="other-fields"><div class="pair">${field("singular", "Um(a)")}${field("plural", "Vários(as)")}</div>` +
    `<fieldset class="choices"${marked("gender")}><legend>A palavra é</legend>` +
    `${gender("f", "feminina (a obra)")}${gender("m", "masculina (o serviço)")}${line("gender")}</fieldset></div>`
  );
}

/**
 * The sample, in a quiet sheet: three sentences of the screens as the word kept, `work`, makes them, `Nenhuma obra
 * ainda.`, `Ver na obra` and `2 recibos lidos desta obra esperam sua decisão.`, drawn by the functions the screens
 * draw them with.
 */
function samplePart(work: WorkWord): string {
  const sentences = [noJobsWords(work), seeInJobWords(work), waitingWords(2, work)];
  return (
    '<section class="sample" aria-labelledby="amostra"><h2 id="amostra">Como fica nas telas, com a palavra salva</h2>' +
    `<ul>${sentences.map((each) => `<li>${each}</li>`).join("")}</ul></section>`
  );
}

function settingsForm(settings: Settings, secret: string): string {
  const toggle = (key: string, label: string, on: boolean) =>
    `<label class="choice"><input type="checkbox" name="${key}" value="sim"${on ? " checked" : ""}>${label}</label>`;
  const text = (key: string, label: string, word: string) =>
    `<label class="field">${label}<input class="input text" name="${key}" value="${escapeHtml(word)}" maxlength="30" pattern="[\\p{L} \\-]*\\p{L}[\\p{L} \\-]*" required></label>`;
  return (
    '<form class="sheet profile-form" method="post" action="/perfil">' +
    hiddenField("chave", secret) +
    hiddenField("palavra", "preferencias") +
    '<h2>Como você trabalha</h2><div class="pair">' +
    text("cliente", "Cliente", settings.client) +
    text("fechamento", "Fechamento", settings.closing) +
    "</div>" +
    '<fieldset class="choices"><legend>Formas de combinado em uso</legend><div class="work-grid">' +
    shapeKeys.map((key) => toggle(key, shapes[key], settings.shapes.includes(key))).join("") +
    "</div></fieldset>" +
    '<fieldset class="choices"><legend>Módulos</legend>' +
    toggle("agenda", "Agenda", settings.agenda) +
    toggle("costs", "Custos repassados", settings.costs) +
    toggle("team", "Pagamentos à equipe", settings.team) +
    "</fieldset>" +
    '<label class="field">Ritmo de fechamento<select class="input" name="ritmo">' +
    Object.entries(rhythms)
      .map(([key, name]) => `<option value="${key}"${settings.rhythm === key ? " selected" : ""}>${name}</option>`)
      .join("") +
    '</select></label><button class="btn primary">Salvar preferências</button></form>'
  );
}

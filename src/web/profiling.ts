import { accepted, type Outcome, refused } from "../core/outcome.ts";
import {
  capitalised,
  type Rhythm,
  rhythms,
  type Settings,
  shapeKeys,
  type WorkWord,
  wordOf,
  workPresets,
  workWordOf,
} from "../core/profile.ts";
import type { Records } from "../store/rows.ts";
import { formFrom, malformed, seeOther } from "./own-form.ts";
import {
  otherChoice,
  type ProfileTyped,
  presetChoice,
  profileFields,
  profilePage,
  savedAddress,
} from "./profile-page.ts";
import { frameOf, page, type Response, type View } from "./respond.ts";

// The profile saved from its page, Perfil do negócio: a POST of the page's form to the page's own address, `/perfil`.
// It is taken only from the application's own page, with the same checks as every other form (`own-form.ts`), and only
// then saved, in one transaction of the store. It is no proposal: the word is a preference about the screens, not a
// fact about money or people, so it has no history and no undo, and saving another word is the undo. The same form
// sent twice saves the same word twice, which changes nothing the second time. This module only works out answers: the
// server reads the headers and the body, and runs `saved` in one transaction of the store.

/** What the form asks: the word it gives, or, when `Outro` gives one that cannot be taken, what it held. */
export type Profiling = Outcome<WorkWord | Settings, ProfileTyped>;

/**
 * What the form `body` holds, each field by its first value: refused, before any other field is used, when its `chave`
 * is not `secret` (`formFrom`); the word offered whose card it chose; with `Outro` chosen, the word its fields give as
 * `workWordOf` reads them, the gender none when neither was chosen, or what they held with the parts at fault when it
 * cannot be taken; and refused as malformed when it chose no card, a card that is none of the page's, or `Outro`
 * without its two words' fields.
 */
export function profilingOf(body: Uint8Array, secret: string): Outcome<Profiling, Response> {
  const form = formFrom(body, secret);
  if (!form.ok) {
    return form;
  }
  const choice = form.value.get(profileFields.choice);
  if (choice === "preferencias") return preferences(form.value);
  const preset = workPresets.find(({ word }) => presetChoice(word) === choice);
  if (preset !== undefined) {
    return accepted(accepted(preset.word));
  }
  const singular = form.value.get(profileFields.singular);
  const plural = form.value.get(profileFields.plural);
  if (choice !== otherChoice || singular === null || plural === null) {
    return refused(malformed);
  }
  const gender = form.value.get(profileFields.gender) ?? undefined;
  const word = workWordOf({ singular, plural, gender });
  return accepted(word.ok ? word : refused({ choice, singular, plural, gender, faults: word.refusal }));
}

/** Why a profile was not saved: what the form held, with the records as they are kept. */
export type NotSaved = { readonly records: Records; readonly typed: ProfileTyped };

/**
 * The records with the profile `asked` gives, written whole, its word in the place of the one kept; or, changing
 * nothing, what the form held when its word cannot be taken.
 */
export function saved(records: Records, asked: Profiling): Outcome<Records, NotSaved> {
  return asked.ok
    ? accepted({
        ...records,
        profile: {
          ...records.profile,
          ...("client" in asked.value ? { settings: asked.value } : { work: asked.value }),
        },
      })
    : refused({ records, typed: asked.refusal });
}

/**
 * The answer to the profile's form: once saved, `303 See Other` to the page saying so, `/perfil?feito=salvo`; when its
 * word cannot be taken, `422` with the page holding what the form held, each part at fault marked, and nothing saved.
 */
export function profilingAnswer(outcome: Outcome<Records, NotSaved>, view: View): Response {
  if (outcome.ok) {
    return seeOther(savedAddress);
  }
  const { records, typed } = outcome.refusal;
  return page(frameOf(records, view), profilePage(records, { secret: view.keys.secret, saved: false, typed }), 422);
}

function preferences(form: URLSearchParams): Outcome<Profiling, Response> {
  const rawClient = form.get("cliente");
  const rawClosing = form.get("fechamento");
  if (rawClient === null || rawClosing === null) return refused(malformed);
  const client = wordOf(rawClient);
  const closing = wordOf(rawClosing);
  const rhythm = form.get("ritmo");
  if (!client || !closing || rhythm === null || !Object.hasOwn(rhythms, rhythm)) return refused(malformed);
  const on = (name: string) => form.get(name) === "sim";
  return accepted(
    accepted({
      client,
      closing: capitalised(closing),
      rhythm: rhythm as Rhythm,
      shapes: shapeKeys.filter(on),
      agenda: on("agenda"),
      costs: on("costs"),
      team: on("team"),
    }),
  );
}

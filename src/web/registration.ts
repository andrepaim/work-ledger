import { appearancesOf } from "../core/appearances.ts";
import { everyone, type Someone } from "../core/everyone.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { type RegistrationRefusal, type RenamingRefusal, registerPerson, registrationUnder } from "../core/register.ts";
import type { Records } from "../store/rows.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { entryPageOf, renameAction } from "./people-pages.ts";
import { entryCoded, registeredAddress } from "./people-query.ts";
import { periodQueryOf } from "./period-query.ts";
import { after, frameOf, notFound, page, type Response, type View } from "./respond.ts";

// A person registered from an entry's page of Pessoas: a POST of the page's form to the entry's own address, which holds
// the code of its key, never the key. It is taken only from the application's own page, with the same checks as a
// decision of A conferir (`own-form.ts`), under the id of the page's request, so the same form sent twice is one
// registration. The form that renames a person is posted to the same address and read here too, told apart by its
// `acao` (`renaming.ts` takes it). This module only works out answers: the server reads the headers and the body, and
// runs `registered` in one transaction of the store.

/** The code, as the address writes it, of the entry a POST to `path` registers or renames; none for any other path. */
export function registrationAt(path: string): string | undefined {
  return after(path, "/pessoas/");
}

/**
 * What a form posted to an entry's address asks: to register the entry, or to rename the person it is; the code of the
 * entry its address names, and the name the form gives, as it was typed, under the id the form gives, at the instant
 * the server's clock said.
 */
export type Registering = {
  readonly action: "register" | "rename";
  readonly code: string;
  readonly id: string;
  readonly name: string;
  readonly at: string;
};

/**
 * What the form posted to an entry's address asks, each field by its first value: refused, before any field is used,
 * when its `chave` is not `secret` (`formFrom`); and refused as malformed when its `pedido` is not an id of a request
 * (`requestIdOf`), it has no `nome`, or it has an `acao` other than the rename's. With no `acao` it registers, with the
 * rename's it renames.
 */
export function registeringOf(
  posted: { readonly code: string; readonly body: Uint8Array },
  secret: string,
  at: string,
): Outcome<Registering, Response> {
  const form = formFrom(posted.body, secret);
  if (!form.ok) {
    return form;
  }
  const id = requestIdOf(form.value);
  const name = form.value.get("nome");
  const action = actions.get(form.value.get("acao"));
  return id === undefined || name === null || action === undefined
    ? refused(malformed)
    : accepted({ action, code: posted.code, id, name, at });
}

/** What each `acao` a form posted to an entry's address may send asks: none, to register; the rename's, to rename. */
const actions = new Map<string | null, Registering["action"]>([
  [null, "register"],
  [renameAction, "rename"],
]);

/**
 * Why a registration or a rename was not taken, with the records as they are kept: no entry has the code; or the engine
 * refused to register or rename the entry that has it, and why.
 */
export type NotRegistered = { readonly records: Records } & (
  | { readonly reason: "unknown" }
  | {
      readonly reason: "refused";
      readonly entry: Someone;
      readonly refusal: RegistrationRefusal | RenamingRefusal;
    }
);

/**
 * The records after the registration `asked`, by the owner, as `registerPerson` takes it, of the first entry of everyone,
 * in its order, whose code is the one asked; the records as they are when its request was taken already and the person
 * it recorded is still recorded; or, changing nothing, why it was not taken. A request taken once and since undone is
 * taken again as any other, and refused: its question waits again, or, decided since, its id is taken.
 */
export function registered(records: Records, asked: Registering): Outcome<Records, NotRegistered> {
  const done = registrationUnder(records.proposals, asked.id);
  if (done !== undefined && records.people.some(({ id }) => id === done.id)) {
    return accepted(records);
  }
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entry = entryCoded(everyone(records.people, appearances), asked.code);
  if (entry === undefined) {
    return refused({ records, reason: "unknown" });
  }
  const { id, name, at } = asked;
  const outcome = registerPerson(records, appearances, { entry, name, request: id, author: "owner", at });
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", entry, refusal: outcome.refusal });
}

/** What the page says of an entry that changed while the page that sent the registration showed it. */
const changedMeanwhile = "Isto mudou enquanto você olhava. Confira de novo.";

/**
 * The answer to a registration: once taken, or when its request was taken already, `303 See Other` to the page of the
 * person it recorded, saying they were just registered, or not found when the records hold no registration under its
 * request. When it was not taken, as for a rename not taken (`refusedAnswer`).
 */
export function registrationAnswer(
  outcome: Outcome<Records, NotRegistered>,
  asked: Registering,
  view: View,
  query: string,
): Response {
  if (outcome.ok) {
    const person = registrationUnder(outcome.value.proposals, asked.id);
    return person === undefined ? notFound(frameOf(outcome.value, view)) : seeOther(registeredAddress(person));
  }
  return refusedAnswer(outcome.refusal, asked, view, query);
}

/**
 * The answer to a registration or a rename not taken: the page not found for an unknown entry; `422` with the entry's
 * page, the name as it was typed in its field, marked as one that cannot be taken, with the line under it that says how
 * long a name may be, for a name the people refuse, as a correction's fields that cannot be taken are answered; and else
 * `409` with the entry's page as it is kept and an alert that says it changed meanwhile. Either page shows the money of
 * the period `query`, the query of the address posted to, says, as the entry's page at that address would.
 */
export function refusedAnswer(why: NotRegistered, asked: Registering, view: View, query: string): Response {
  const frame = frameOf(why.records, view);
  if (why.reason === "unknown") {
    return notFound(frame);
  }
  const { refusal } = why;
  const named = refusal.reason === "change-refused" && refusal.refusal.reason === "malformed-name";
  const shown = {
    query: periodQueryOf(query, view.today, "total"),
    keys: view.keys,
    done: undefined,
    name: named ? asked.name : undefined,
    alert: named ? undefined : changedMeanwhile,
  };
  return page(frame, entryPageOf(why.records, why.entry, shown), named ? 422 : 409);
}

import type { SettleRefusal } from "../core/agreements.ts";
import { appearancesOf } from "../core/appearances.ts";
import { everyone, type Someone } from "../core/everyone.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { type RegistrationRefusal, type RenamingRefusal, registerPerson, registrationUnder } from "../core/register.ts";
import type { Records } from "../store/rows.ts";
import {
  type Agreeing,
  type AgreementTyped,
  agreeAction,
  agreementTypedOf,
  settleAction,
  settleFields,
} from "./agreement-fields.ts";
import { formFrom, malformed, requestIdOf, seeOther } from "./own-form.ts";
import { entryPageOf, ownAction, renameAction } from "./people-pages.ts";
import { entryCoded, registeredAddress } from "./people-query.ts";
import { periodQueryOf } from "./period-query.ts";
import { after, frameOf, notFound, page, type Response, type View } from "./respond.ts";
import { statementPeriod } from "./statement-period.ts";

// A person registered from an entry's page of Pessoas: a POST of the page's form to the entry's own address, which holds
// the code of its key, never the key. It is taken only from the application's own page, with the same checks as a
// decision of A conferir (`own-form.ts`), under the id of the page's request, so the same form sent twice is one
// registration. The forms that rename a person, that say what was agreed with them and that say a payment is of one of
// their agreements are posted to the same address and read here too, told apart by their `acao` (`renaming.ts`,
// `agreeing.ts` and `settling.ts` take them). This module only works out answers: the server reads the headers and the
// body, and runs `registered` in one transaction of the store.

/** The code, as the address writes it, of the entry a POST to `path` registers or renames; none for any other path. */
export function registrationAt(path: string): string | undefined {
  return after(path, "/pessoas/");
}

/**
 * What a form posted to an entry's address asks: to register the entry, or to rename the person it is, with the name
 * the form gives, as it was typed; to say the entry is the business's own; to record what was agreed with the person, with what was chosen and typed in its
 * fields; or to say a payment is of one of their agreements, each named by the code the form gives; for the entry
 * whose code its address names, under the id the form gives, at the instant the server's clock said.
 */
export type Registering = { readonly code: string; readonly id: string; readonly at: string } & (
  | { readonly action: "register" | "rename"; readonly name: string }
  | { readonly action: "mine" }
  | { readonly action: "agree"; readonly typed: AgreementTyped }
  | { readonly action: "cash"; readonly typed: AgreementTyped; readonly day: string; readonly agreement: string }
  | { readonly action: "settle"; readonly agreement: string; readonly payment: string }
);

/** What a form posted to an entry's address asks with a name: to register the entry, or to rename the person. */
export type Naming = Extract<Registering, { readonly action: "register" | "rename" }>;

/**
 * What the form posted to an entry's address asks, each field by its first value: refused, before any field is used,
 * when its `chave` is not `secret` (`formFrom`); and refused as malformed when its `pedido` is not an id of a request
 * (`requestIdOf`), it has an `acao` other than the rename's, `Sou eu`'s, the agreement's or the settlement's, or, with
 * the agreement's, its fields are not the agreement's (`agreementTypedOf`), with the settlement's, it has no `combinado`
 * or no `pagamento`, and with no `acao` or the rename's, it has no `nome`. With no `acao` it registers, with the rename's
 * it renames, with `Sou eu`'s it says the entry is the business's own, with the agreement's it records what was agreed,
 * with the settlement's it says a payment is of an agreement.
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
  const action = actions.get(form.value.get("acao"));
  if (id === undefined || action === undefined) {
    return refused(malformed);
  }
  if (action === "cash") {
    const fields = cashFieldsOf(form.value);
    return fields === undefined ? refused(malformed) : accepted({ action, code: posted.code, id, ...fields, at });
  }
  if (action === "agree") {
    const typed = agreementTypedOf(form.value);
    return typed === undefined ? refused(malformed) : accepted({ action, code: posted.code, id, typed, at });
  }
  if (action === "mine") {
    return accepted({ action, code: posted.code, id, at });
  }
  if (action === "settle") {
    const agreement = form.value.get(settleFields.agreement);
    const payment = form.value.get(settleFields.payment);
    return agreement === null || payment === null
      ? refused(malformed)
      : accepted({ action, code: posted.code, id, agreement, payment, at });
  }
  const name = form.value.get("nome");
  return name === null ? refused(malformed) : accepted({ action, code: posted.code, id, name, at });
}

/** Cash requires an explicit day and the optional agreement selector, empty when nothing was chosen. */
function cashFieldsOf(form: URLSearchParams) {
  const typed = agreementTypedOf(form);
  const day = form.get("data");
  const agreement = form.get(settleFields.agreement);
  return typed === undefined || day === null || agreement === null ? undefined : { typed, day, agreement };
}

/**
 * What each `acao` a form posted to an entry's address may send asks: none, to register; the rename's, to rename;
 * `Sou eu`'s, to say the entry is the business's own; the agreement's, to record what was agreed; the settlement's, to
 * say a payment is of an agreement.
 */
const actions = new Map<string | null, Registering["action"]>([
  [null, "register"],
  [renameAction, "rename"],
  [ownAction, "mine"],
  [agreeAction, "agree"],
  ["dinheiro", "cash"],
  [settleAction, "settle"],
]);

/**
 * Why a registration, a rename, an agreement or a payment said of an agreement was not taken, with the records as they
 * are kept: no entry has the code; the engine refused to register or rename the entry that has it, to record the
 * agreement or to put the payment towards it, and why; or, for an agreement with a person recorded, a field cannot be
 * taken, with what was chosen and typed.
 */
export type NotRegistered = { readonly records: Records } & (
  | { readonly reason: "unknown" }
  | {
      readonly reason: "refused";
      readonly entry: Someone;
      readonly refusal: RegistrationRefusal | RenamingRefusal | SettleRefusal;
    }
  | { readonly reason: "unreadable"; readonly entry: Someone; readonly agreeing: Agreeing }
);

/**
 * The records after the registration `asked`, by the owner, as `registerPerson` takes it, of the first entry of everyone,
 * in its order, whose code is the one asked; the records as they are when its request was taken already and the person
 * it recorded is still recorded; or, changing nothing, why it was not taken. A request taken once and since undone is
 * taken again as any other, and refused: its question waits again, or, decided since, its id is taken.
 */
export function registered(records: Records, asked: Naming): Outcome<Records, NotRegistered> {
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
  asked: Naming,
  view: View,
  query: string,
): Response {
  if (outcome.ok) {
    const person = registrationUnder(outcome.value.proposals, asked.id);
    return person === undefined ? notFound(frameOf(outcome.value, view)) : seeOther(registeredAddress(person));
  }
  return refusedAnswer(outcome.refusal, asked.name, view, query);
}

/**
 * The answer to a registration, a rename, an entry said to be the business's own, an agreement or a payment said of one
 * not taken: the page not found for an unknown entry; `422` with
 * the entry's page, the name typed, `name`, in its field, marked as one that cannot be taken, with the line under it that
 * says how long a name may be, for a name the people refuse when one was typed, as a correction's fields that cannot be taken are answered;
 * `422` with the person's page, the form of the agreement open holding what was chosen and typed, each field that
 * cannot be taken marked, for an agreement whose fields cannot be taken; and else `409` with the entry's page as it is
 * kept and an alert that says it changed meanwhile. Either page shows the money of the period `query`, the query of the
 * address posted to, says, as the entry's page at that address would.
 */
export function refusedAnswer(why: NotRegistered, name: string | undefined, view: View, query: string): Response {
  const frame = frameOf(why.records, view);
  if (why.reason === "unknown") {
    return notFound(frame);
  }
  const base = {
    statementQuery: statementPeriod(why.records.profile, query, view.today),
    query: periodQueryOf(query, view.today, "total"),
    keys: view.keys,
    done: undefined,
  };
  if (why.reason === "unreadable") {
    const shown = { ...base, name: undefined, agreeing: why.agreeing, alert: undefined };
    return page(frame, entryPageOf(why.records, why.entry, shown), 422);
  }
  const { refusal } = why;
  const named =
    name !== undefined && refusal.reason === "change-refused" && refusal.refusal.reason === "malformed-name";
  const shown = {
    ...base,
    name: named ? name : undefined,
    agreeing: undefined,
    alert: named ? undefined : changedMeanwhile,
  };
  return page(frame, entryPageOf(why.records, why.entry, shown), named ? 422 : 409);
}

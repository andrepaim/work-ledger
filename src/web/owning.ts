import { appearancesOf } from "../core/appearances.ts";
import { everyone } from "../core/everyone.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { registerAsOwn } from "../core/register.ts";
import { mineId } from "../core/who-is-who.ts";
import type { Records } from "../store/rows.ts";
import { seeOther } from "./own-form.ts";
import { entryCoded, ownedAddress } from "./people-query.ts";
import { type NotRegistered, type Registering, refusedAnswer } from "./registration.ts";
import type { Response, View } from "./respond.ts";

// An entry of Pessoas said to be the business's own from its page: a POST of the line `Sou eu` under the form that
// registers it, to the entry's own address, which holds the code of its key, never the key. It is read as a
// registration is (`registeringOf`), told apart by its `acao`, and taken with the same checks, under the id of the
// page's request, so the same form sent twice is one decision. This module only works out answers: the server reads
// the headers and the body, and runs `owned` in one transaction of the store.

/** What a form posted to an entry's address asks when it says the entry is the business's own. */
export type Owning = Extract<Registering, { readonly action: "mine" }>;

/**
 * The records after saying, by the owner, that the first entry of everyone, in its order, whose code is the one asked
 * is the business's own, as `registerAsOwn` takes it; the records as they are when the proposal of its request is kept
 * confirmed already; or, changing nothing, why it was not taken. A request taken once and since undone is taken again
 * as any other, and refused: its question waits, or, decided since, its id is taken.
 */
export function owned(records: Records, asked: Owning): Outcome<Records, NotRegistered> {
  if (records.proposals.some(({ id, state }) => id === mineId(asked.id) && state === "confirmed")) {
    return accepted(records);
  }
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entry = entryCoded(everyone(records.people, appearances), asked.code);
  if (entry === undefined) {
    return refused({ records, reason: "unknown" });
  }
  const outcome = registerAsOwn(records, appearances, { entry, request: asked.id, author: "owner", at: asked.at });
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", entry, refusal: outcome.refusal });
}

/**
 * The answer to saying an entry is the business's own: once taken, or when its request was taken already, `303 See
 * Other` to the list of Pessoas saying so (`ownedAddress`), since the entry's address no longer lists an entry of
 * someone the business deals with. When it was not taken, as for a registration not taken (`refusedAnswer`), with no
 * name typed, so always `409` with the entry's page and an alert, or the page not found.
 */
export function owningAnswer(outcome: Outcome<Records, NotRegistered>, view: View, query: string): Response {
  return outcome.ok ? seeOther(ownedAddress) : refusedAnswer(outcome.refusal, undefined, view, query);
}

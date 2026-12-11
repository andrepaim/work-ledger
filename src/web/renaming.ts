import { appearancesOf } from "../core/appearances.ts";
import { everyone } from "../core/everyone.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { renamedUnder, renameRecorded } from "../core/register.ts";
import type { Records } from "../store/rows.ts";
import { seeOther } from "./own-form.ts";
import { entryCoded, renamedAddress } from "./people-query.ts";
import { type NotRegistered, type Registering, refusedAnswer } from "./registration.ts";
import type { Response, View } from "./respond.ts";

// A person renamed from their page of Pessoas: a POST of the form under `Mudar o nome` to the entry's own address, which
// holds the code of its key, never the key, and is the same whatever the person is called. It is read as a registration
// is (`registeringOf`), told apart by its `acao`, and taken with the same checks, under the id of the page's request, so
// the same form sent twice is one rename. This module only works out answers: the server reads the headers and the
// body, and runs `renamed` in one transaction of the store.

/**
 * The records after the rename `asked`, by the owner, as `renameRecorded` takes it, of the first entry of everyone, in
 * its order, whose code is the one asked; or, changing nothing, why it was not taken. The name the person has already
 * is taken as nothing to do, and so is the same request again while its rename leaves the person under the name it gave.
 */
export function renamed(records: Records, asked: Registering): Outcome<Records, NotRegistered> {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entry = entryCoded(everyone(records.people, appearances), asked.code);
  if (entry === undefined) {
    return refused({ records, reason: "unknown" });
  }
  const { id, name, at } = asked;
  const outcome = renameRecorded(records, { entry, name, request: id, author: "owner", at });
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", entry, refusal: outcome.refusal });
}

/**
 * The answer to a rename: once taken, `303 See Other` to the person's page, the address posted to, saying they were
 * just renamed when the records hold the rename of its request confirmed (`renamedUnder`), and else, for a name that
 * was already theirs, saying nothing, as the page is when opened. When it was not taken, as for a registration not
 * taken (`refusedAnswer`).
 */
export function renamingAnswer(
  outcome: Outcome<Records, NotRegistered>,
  asked: Registering,
  view: View,
  query: string,
): Response {
  return outcome.ok
    ? seeOther(renamedAddress(asked.code, renamedUnder(outcome.value.proposals, asked.id)))
    : refusedAnswer(outcome.refusal, asked, view, query);
}

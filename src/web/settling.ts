import { agreementsWith, settleWith } from "../core/agreements.ts";
import { appearancesOf } from "../core/appearances.ts";
import { everyone } from "../core/everyone.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Records } from "../store/rows.ts";
import { coded } from "./address-code.ts";
import { seeOther } from "./own-form.ts";
import { entryCoded, settledAddress } from "./people-query.ts";
import { type NotRegistered, type Registering, refusedAnswer } from "./registration.ts";
import type { Response, View } from "./respond.ts";

// A payment said to be of an agreement, from the person's page of Pessoas: a POST of the button under an agreement, `É
// deste combinado`, to the entry's own address, which holds the code of its key, never the key; the agreement and the
// payment are named in the form by the codes of their ids, never by the ids. It is read as a registration is
// (`registeringOf`), told apart by its `acao`, and taken with the same checks, under the id of the page's request, so the
// same form sent twice is one decision. This module only works out answers: the server reads the headers and the body,
// and runs `settled` in one transaction of the store.

/** What a form posted to an entry's address asks when it says a payment is of one of the person's agreements. */
export type SettlementPosted = Extract<Registering, { readonly action: "settle" }>;

/**
 * The records after the payment `asked` names is said, by the owner, to be of the agreement it names, with the person
 * recorded that the first entry of everyone, in its order, whose code is the one asked, is; or, changing nothing, why it
 * was not taken. Refused when no entry has the code; as `not-a-person` when the entry is not a person recorded; as
 * `may-not-settle` when none of the person's agreements (`agreementsWith`), in the ledger's order, has the code of the
 * agreement asked, or no payment of the ledger has the code of the payment asked, the first of each being taken, as
 * when either was undone meanwhile; and else as `settleWith` takes it, the same request again for the same payment and
 * agreement being nothing new to do.
 */
export function settled(records: Records, asked: SettlementPosted): Outcome<Records, NotRegistered> {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entry = entryCoded(everyone(records.people, appearances), asked.code);
  if (entry === undefined) {
    return refused({ records, reason: "unknown" });
  }
  if (entry.as !== "person") {
    return refused({ records, reason: "refused", entry, refusal: { reason: "not-a-person" } });
  }
  const obligation = coded(agreementsWith(records.ledger, entry.person.id), asked.agreement, ({ id }) => id);
  const payment = coded(records.ledger.payments, asked.payment, ({ id }) => id);
  if (obligation === undefined || payment === undefined) {
    return refused({ records, reason: "refused", entry, refusal: { reason: "may-not-settle" } });
  }
  const outcome = settleWith(records, { payment, obligation, request: asked.id, author: "owner", at: asked.at });
  return outcome.ok
    ? accepted({ ...records, ...outcome.value })
    : refused({ records, reason: "refused", entry, refusal: outcome.refusal });
}

/**
 * The answer to a payment said of an agreement: once taken, or when its request was taken already for the same payment
 * and agreement, `303 See Other` to the person's page, the address posted to, saying a payment was just said of one of
 * their agreements. When it was not taken, as for a registration not taken (`refusedAnswer`): the page not found for an
 * unknown entry, and `409` with the person's page as kept and the alert that says it changed meanwhile for anything else.
 */
export function settlementAnswer(
  outcome: Outcome<Records, NotRegistered>,
  asked: SettlementPosted,
  view: View,
  query: string,
): Response {
  return outcome.ok ? seeOther(settledAddress(asked.code)) : refusedAnswer(outcome.refusal, undefined, view, query);
}

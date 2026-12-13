import { agreeWith, type SettleRefusal } from "../core/agreements.ts";
import { appearancesOf } from "../core/appearances.ts";
import { recordCash } from "../core/cash.ts";
import { everyone } from "../core/everyone.ts";
import { knownJobs, spelledAsKnown } from "../core/item-corrections.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Books } from "../core/proposals.ts";
import type { Records } from "../store/rows.ts";
import { addressCode } from "./address-code.ts";
import { readAgreement } from "./agreement-fields.ts";
import { dayOf } from "./correction-fields.ts";
import { seeOther } from "./own-form.ts";
import { agreedAddress, cashAddress, entryCoded } from "./people-query.ts";
import { type NotRegistered, type Registering, refusedAnswer } from "./registration.ts";
import type { Response, View } from "./respond.ts";

// What was agreed with a person, said from their page of Pessoas: a POST of the form under `Novo combinado` to the
// entry's own address, which holds the code of its key, never the key. It is read as a registration is
// (`registeringOf`), told apart by its `acao`, and taken with the same checks, under the id of the page's request, so the
// same form sent twice is one agreement. This module only works out answers: the server reads the headers and the
// body, and runs `agreed` in one transaction of the store.

/** What a form posted to an entry's address asks when it records what was agreed with the person. */
export type AgreementAsked = Extract<Registering, { readonly action: "agree" | "cash" }>;

/**
 * The records after the agreement `asked`, by the owner, with the person recorded that the first entry of everyone, in
 * its order, whose code is the one asked, is; or, changing nothing, why it was not taken. Refused when no entry has the
 * code; as `not-a-person` when the entry is not a person recorded; and as not readable, with what was chosen and typed,
 * when a field cannot be taken (`readAgreement`). Else the job is spelled as the jobs known spell it (`spelledAsKnown`),
 * as a correction's is, and the agreement is taken as `agreeWith` takes it, the same request again with the same values
 * being nothing new to do.
 */
export function agreed(records: Records, asked: AgreementAsked): Outcome<Records, NotRegistered> {
  const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
  const entry = entryCoded(everyone(records.people, appearances), asked.code);
  if (entry === undefined) {
    return refused({ records, reason: "unknown" });
  }
  if (entry.as !== "person") {
    return refused({ records, reason: "refused", entry, refusal: { reason: "not-a-person" } });
  }
  const { typed, id, at } = asked;
  const taken = (outcome: Outcome<Books, SettleRefusal>): Outcome<Records, NotRegistered> =>
    outcome.ok
      ? accepted({ ...records, ...outcome.value })
      : refused({ records, reason: "refused", entry, refusal: outcome.refusal });

  const read = readAgreement(typed);
  const values = read.ok
    ? {
        ...read.value,
        job: spelledAsKnown(read.value.job, knownJobs(records.ledger, records.proposals)),
        person: entry.person,
        request: id,
        author: "owner",
        at,
      }
    : undefined;
  const faults = read.ok ? [] : read.refusal;
  if (asked.action === "cash") {
    const date = dayOf(asked.day);
    const day = date.ok ? date.value : undefined;
    if (values === undefined || day === undefined) {
      const cash = { day: asked.day, agreement: asked.agreement, badDay: day === undefined };
      return refused({ records, reason: "unreadable", entry, agreeing: { typed, faults, cash } });
    }
    const obligation = records.ledger.obligations.find((each) => addressCode(each.id) === asked.agreement);
    if (asked.agreement !== "" && obligation === undefined) {
      return refused({ records, reason: "refused", entry, refusal: { reason: "may-not-settle" } });
    }
    return taken(recordCash(records, { ...values, day, obligation }));
  }
  if (values === undefined) {
    return refused({ records, reason: "unreadable", entry, agreeing: { typed, faults } });
  }
  return taken(agreeWith(records, values));
}

/**
 * The answer to an agreement: once taken, or when its request was taken already with the same values, `303 See Other`
 * to the person's page, the address posted to, saying an agreement was just recorded. When it was not taken, as for a
 * registration not taken (`refusedAnswer`).
 */
export function agreementAnswer(
  outcome: Outcome<Records, NotRegistered>,
  asked: AgreementAsked,
  view: View,
  query: string,
): Response {
  return outcome.ok
    ? seeOther(asked.action === "cash" ? cashAddress(asked.code) : agreedAddress(asked.code))
    : refusedAnswer(outcome.refusal, undefined, view, query);
}

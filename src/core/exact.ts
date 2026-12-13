import { agreedParty, settlementProposalOf, settleWith } from "./agreements.ts";
import { bankConfirmation } from "./evidence.ts";
import { available, type Obligation, openBalance, ownSide, type Payment } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import type { Person } from "./people.ts";
import type { Books } from "./proposals.ts";

export type Match = {
  readonly amount: Centavos;
  readonly payment: Payment;
  readonly obligation: Obligation;
  readonly person: Person;
};

/** A match must be unique on both sides, even when two installments of a plan have the same price. */
export function exactMatches({ ledger, bank, people, proposals }: Books): Match[] {
  const groups = new Map<string, { payments: Payment[]; charges: Obligation[] }>();
  function group(from: string, to: string, job: string | undefined, value: number) {
    const key = JSON.stringify([from, to, job, value]);
    let entry = groups.get(key);
    if (!entry) {
      entry = { payments: [], charges: [] };
      groups.set(key, entry);
    }
    return entry;
  }
  for (const p of ledger.payments) {
    if (!confirmed({ ledger, bank }, p)) continue;
    group(p.payer, p.receiver, p.job, available(ledger, p)).payments.push(p);
  }
  for (const o of ledger.obligations) {
    if (o.debtor !== ownSide && o.creditor !== ownSide) continue;
    const open = openBalance(ledger, o);
    if (open > 0) group(o.debtor, o.creditor, o.job, open).charges.push(o);
  }
  return unique([...groups.values()], ledger, people, proposals);
}

function unique(
  groups: readonly { payments: Payment[]; charges: Obligation[] }[],
  ledger: Books["ledger"],
  people: Books["people"],
  proposals: Books["proposals"],
): Match[] {
  const matches: Match[] = [];
  for (const { payments, charges } of groups) {
    const payment = only(payments);
    const obligation = only(charges);
    if (!payment || !obligation) continue;
    const person = people.find((p) => p.id === agreedParty(obligation));
    if (person && !settlementProposalOf(proposals, payment.id, obligation.id))
      matches.push({ payment, obligation, person, amount: openBalance(ledger, obligation) });
  }
  return matches;
}

/** Confirm each match individually in the decision history, but return the entire set or none. */
export function settleMatches(
  books: Books,
  matches: readonly Match[],
  id: string,
  at: string,
): Outcome<Books, "conflict"> {
  let next = books;
  for (const [index, match] of matches.entries()) {
    const result = settleWith(next, { ...match, at, author: "owner", request: `exact:${id}:${index}` });
    if (!result.ok) return refused("conflict");
    next = result.value;
  }
  return accepted(next);
}

function confirmed({ ledger, bank }: Pick<Books, "ledger" | "bank">, payment: Payment) {
  if (payment.origin === "statement") return true;
  const confirmation = bankConfirmation(ledger, bank, payment.id);
  return confirmation === "confirmed" || confirmation === "re-linked";
}

function only<T>(entries: readonly T[]) {
  return entries.length === 1 ? entries[0] : undefined;
}

import { agreedParty, maySettle } from "./agreements.ts";
import { daysBetween, isDay } from "./days.ts";
import { available, type Ledger, type Obligation, openBalance, ownSide } from "./ledger.ts";
import { type Centavos, centavos, sum } from "./money.ts";
import type { Change } from "./proposals.ts";

export const directions = ["receber", "pagar"] as const;
export type Direction = (typeof directions)[number];
export const ages = ["late", "soon", "later", "undated"] as const;
export type Age = (typeof ages)[number];
export type Line = {
  readonly obligation: Obligation;
  readonly due: string | undefined;
  readonly age: Age;
  readonly waiting: Centavos;
  readonly open: Centavos;
};
export type Group = { readonly person: string; readonly lines: readonly Line[] };

function ageAt(end: string, due: string | undefined): Age {
  if (due === undefined) return "undated";
  const days = daysBetween(end, due);
  return days < 0 ? "late" : days <= 7 ? "soon" : "later";
}

/** Proposed uses of actual bank payments, capped by the available payment and remaining obligation in proposal order. */
function suggested(ledger: Ledger, changes: readonly Change[]): ReadonlyMap<string, Centavos> {
  const held = new Map<string, Centavos>();
  const left = new Map<string, Centavos>();
  for (const change of changes) {
    if (change.kind !== "allocate") continue;
    const share = change.allocation;
    const payment = ledger.payments.find((each) => each.id === share.payment);
    const obligation = ledger.obligations.find((each) => each.id === share.obligation);
    if (payment?.origin !== "bank" || !obligation || !maySettle(ledger, payment, obligation)) continue;
    const used = held.get(obligation.id) ?? 0;
    const free = left.get(payment.id) ?? available(ledger, payment);
    const part = Math.max(0, Math.min(share.amount, free, openBalance(ledger, obligation) - used));
    held.set(obligation.id, centavos(used + part));
    left.set(payment.id, centavos(free - part));
  }
  return held;
}

/** Current open balances grouped by counterparty. The chosen day is a reference for maturities only. */
export function aging(ledger: Ledger, changes: readonly Change[], end: string, direction: Direction): readonly Group[] {
  const held = suggested(ledger, changes);
  const groups = new Map<string, Line[]>();
  for (const obligation of ledger.obligations) {
    if ((direction === "receber" ? obligation.creditor : obligation.debtor) !== ownSide) continue;
    const open = openBalance(ledger, obligation);
    if (open === 0) continue;
    const person = agreedParty(obligation);
    const lines = groups.get(person) ?? [];

    const date = obligation.plan?.due;
    const due = date !== undefined && isDay(date) ? date : undefined;
    lines.push({ obligation, open, waiting: held.get(obligation.id) ?? centavos(0), age: ageAt(end, due), due });
    groups.set(person, lines);
  }
  return [...groups].map(([person, lines]) => ({ person, lines }));
}

/** A proposed share stays in the open total and appears once in its own column. */
export function totals(lines: readonly Line[]): Readonly<Record<Age | "waiting" | "total", Centavos>> {
  const at = (age: Age) =>
    sum(lines.filter((each) => each.age === age).map((each) => centavos(each.open - each.waiting)));
  return {
    waiting: sum(lines.map((each) => each.waiting)),
    late: at("late"),
    soon: at("soon"),
    later: at("later"),
    undated: at("undated"),
    total: sum(lines.map((each) => each.open)),
  };
}

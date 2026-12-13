import { agreementsWith } from "./agreements.ts";
import { type Ledger, type Obligation, ownSide } from "./ledger.ts";
import { type Line, linesOf, newSettlement, type Settlement } from "./settlements.ts";

/** Live lines for one side of one job, beside the versions already closed for that person. */
export type Statement = { readonly out: boolean; readonly settlement: Settlement; readonly lines: readonly Line[] };

/**
 * Agreements have no effective day. A snapshot covers all the person's agreements of the job in that direction,
 * in the order recorded. Dates chosen for their bank movements have no bearing on these lines.
 */
export function statementsFor(
  ledger: Ledger,
  settlements: readonly Settlement[],
  person: string,
): readonly Statement[] {
  const groups = new Map<string, { job: string; out: boolean; obligations: Obligation[] }>();
  for (const each of agreementsWith(ledger, person)) {
    const { job } = each;
    const out = each.debtor === ownSide;
    const id = `statement:${JSON.stringify([person, job, out])}`;
    const group = groups.get(id) ?? { job, out, obligations: [] };
    group.obligations.push(each);
    groups.set(id, group);
  }
  return [...groups].map(([id, { job, out, obligations }]) => ({
    out,
    settlement: settlements.find((each) => each.id === id) ?? newSettlement(id, job),
    lines: linesOf(ledger, obligations),
  }));
}

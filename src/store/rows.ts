import type { Allocation, Ledger, Purpose, Refund } from "../core/ledger.ts";
import { centavos } from "../core/money.ts";
import type { Action, Change, Command, Proposal, ProposalState } from "../core/proposals.ts";
import type { Line, Settlement, SettlementState } from "../core/settlements.ts";

/** Everything the application keeps: the ledger, the proposals about it, and the settlements. */
export type Records = {
  readonly ledger: Ledger;
  readonly proposals: readonly Proposal[];
  readonly settlements: readonly Settlement[];
};

export const emptyRecords: Records = {
  ledger: { payments: [], obligations: [], allocations: [], withdrawals: [], refunds: [] },
  proposals: [],
  settlements: [],
};

type PaymentRow = {
  readonly id: string;
  readonly payer: string;
  readonly receiver: string;
  readonly amount: number;
  readonly job: string | null;
  readonly origin: "bank" | "statement";
};

type ObligationRow = {
  readonly id: string;
  readonly debtor: string;
  readonly creditor: string;
  readonly amount: number;
  readonly job: string;
} & (
  | { readonly purpose: "reimbursement"; readonly item: string }
  | { readonly purpose: Exclude<Purpose["kind"], "reimbursement">; readonly item: null }
);

type ProposalRow = {
  readonly id: string;
  readonly state: ProposalState;
  readonly version: number;
  readonly changes: string;
};

type DecisionRow = {
  readonly proposal: string;
  readonly id: string;
  readonly expected_version: number;
  readonly author: string;
  readonly at: string;
} & (
  | { readonly action: "correct"; readonly changes: string }
  | { readonly action: Exclude<Action, "correct">; readonly changes: null }
);

type SettlementRow = {
  readonly id: string;
  readonly job: string;
  readonly state: SettlementState;
  readonly revision: number;
  readonly reason: string | null;
};

type ClosedRevisionRow = {
  readonly settlement: string;
  readonly number: number;
  readonly reason: string | null;
  readonly lines: string;
};

/** The records as rows, one list per table. The names are the tables' and the fields are their columns. */
export type Rows = {
  readonly payments: readonly PaymentRow[];
  readonly obligations: readonly ObligationRow[];
  readonly allocations: readonly Allocation[];
  readonly withdrawals: readonly { readonly allocation: string }[];
  readonly refunds: readonly Refund[];
  readonly proposals: readonly ProposalRow[];
  readonly decisions: readonly DecisionRow[];
  readonly settlements: readonly SettlementRow[];
  readonly closed_revisions: readonly ClosedRevisionRow[];
};

export function toRows({ ledger, proposals, settlements }: Records): Rows {
  return {
    payments: ledger.payments.map(({ job, ...payment }) => ({ ...payment, job: job ?? null })),
    obligations: ledger.obligations.map(({ purpose, ...obligation }) =>
      purpose.kind === "reimbursement"
        ? { ...obligation, purpose: purpose.kind, item: purpose.item }
        : { ...obligation, purpose: purpose.kind, item: null },
    ),
    allocations: ledger.allocations,
    withdrawals: ledger.withdrawals.map((allocation) => ({ allocation })),
    refunds: ledger.refunds,
    proposals: proposals.map(({ id, state, version, changes }) => ({
      id,
      state,
      version,
      changes: JSON.stringify(changes),
    })),
    decisions: proposals.flatMap((proposal) =>
      proposal.decisions.map((decision) => decisionRow(proposal.id, decision)),
    ),
    settlements: settlements.map(({ id, job, state, revision, reason }) => ({
      id,
      job,
      state,
      revision,
      reason: reason ?? null,
    })),
    closed_revisions: settlements.flatMap((settlement) =>
      settlement.closed.map(({ number, reason, lines }) => ({
        settlement: settlement.id,
        number,
        reason: reason ?? null,
        lines: JSON.stringify(lines),
      })),
    ),
  };
}

/**
 * The records the rows hold. The text of a JSON column was written by `toRows`, so it is read back as the type it was
 * written from. A field that was `undefined` when written comes back absent.
 */
export function fromRows(rows: Rows): Records {
  return {
    ledger: {
      payments: rows.payments.map(({ job, amount, ...payment }) => ({
        ...payment,
        amount: centavos(amount),
        job: job ?? undefined,
      })),
      obligations: rows.obligations.map(({ id, debtor, creditor, amount, job, ...row }) => ({
        id,
        debtor,
        creditor,
        amount: centavos(amount),
        job,
        purpose: row.purpose === "reimbursement" ? { kind: row.purpose, item: row.item } : { kind: row.purpose },
      })),
      allocations: rows.allocations.map((allocation) => ({ ...allocation, amount: centavos(allocation.amount) })),
      withdrawals: rows.withdrawals.map((withdrawal) => withdrawal.allocation),
      refunds: rows.refunds.map((refund) => ({ ...refund, amount: centavos(refund.amount) })),
    },
    proposals: rows.proposals.map(({ changes, ...proposal }) => ({
      ...proposal,
      changes: JSON.parse(changes) as readonly Change[],
      decisions: rows.decisions.filter((decision) => decision.proposal === proposal.id).map(command),
    })),
    settlements: rows.settlements.map(({ reason, ...settlement }) => ({
      ...settlement,
      reason: reason ?? undefined,
      closed: rows.closed_revisions
        .filter((revision) => revision.settlement === settlement.id)
        .map((revision) => ({
          number: revision.number,
          reason: revision.reason ?? undefined,
          lines: JSON.parse(revision.lines) as readonly Line[],
        })),
    })),
  };
}

function decisionRow(proposal: string, decision: Command): DecisionRow {
  const { id, expectedVersion, author, at } = decision;
  const row = { proposal, id, expected_version: expectedVersion, author, at };
  return decision.action === "correct"
    ? { ...row, action: decision.action, changes: JSON.stringify(decision.changes) }
    : { ...row, action: decision.action, changes: null };
}

function command(row: DecisionRow): Command {
  const { proposal, id, expected_version: expectedVersion, author, at } = row;
  const decision = { id, proposal, expectedVersion, author, at };
  return row.action === "correct"
    ? { ...decision, action: row.action, changes: JSON.parse(row.changes) as readonly Change[] }
    : { ...decision, action: row.action };
}

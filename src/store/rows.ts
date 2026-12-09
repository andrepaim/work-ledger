import { type Bank, type BankImport, emptyBank, type Movement, type Observation } from "../core/bank.ts";
import {
  type Allocation,
  type BankEvidence,
  emptyLedger,
  type Ledger,
  type Purpose,
  type Refund,
} from "../core/ledger.ts";
import { centavos } from "../core/money.ts";
import type { Action, Change, Command, Proposal, ProposalState } from "../core/proposals.ts";
import type { Line, Settlement, SettlementState } from "../core/settlements.ts";

/** Everything the application keeps: the ledger, the proposals about it, the settlements, and what bank reads brought. */
export type Records = {
  readonly ledger: Ledger;
  readonly proposals: readonly Proposal[];
  readonly settlements: readonly Settlement[];
  readonly bank: Bank;
};

export const emptyRecords: Records = {
  ledger: emptyLedger,
  proposals: [],
  settlements: [],
  bank: emptyBank,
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

type BankImportRow = {
  readonly id: string;
  readonly source: BankImport["source"];
  readonly from_day: string;
  readonly to_day: string;
  readonly accounts: string;
  readonly at: string;
  readonly available_up_to: string | null;
  readonly rows_read: number;
  readonly left_out_forecast: number;
  readonly left_out_pending: number;
  readonly left_out_other_currency: number;
  readonly added: number;
  readonly changed: number;
  readonly missing: number;
  readonly returned: number;
};

type BankObservationRow = {
  readonly source: Movement["source"];
  readonly transaction_id: string;
  readonly account: string;
  readonly date: string;
  readonly amount: number;
  readonly direction: Movement["direction"];
  readonly description: string;
  readonly bank_description: string;
  readonly counterparty: string | null;
  readonly first_import: string;
  readonly missing_since: string | null;
  readonly previous: string;
};

type BankEvidenceRow = Omit<BankEvidence, "transaction"> & { readonly transaction_id: string };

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
  readonly bank_imports: readonly BankImportRow[];
  readonly bank_observations: readonly BankObservationRow[];
  readonly bank_evidence: readonly BankEvidenceRow[];
};

export function toRows({ ledger, proposals, settlements, bank }: Records): Rows {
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
    bank_imports: bank.imports.map(importRow),
    bank_observations: bank.observations.map(observationRow),
    bank_evidence: ledger.bankEvidence.map(({ transaction, ...evidence }) => ({
      ...evidence,
      transaction_id: transaction,
    })),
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
      bankEvidence: rows.bank_evidence.map(({ id, payment, source, transaction_id }) => ({
        id,
        payment,
        source,
        transaction: transaction_id,
      })),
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
    bank: {
      imports: rows.bank_imports.map(bankImport),
      observations: rows.bank_observations.map(observation),
    },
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

function importRow(made: BankImport): BankImportRow {
  const { from, to, accounts, availableUpTo, rows, leftOut, result, ...rest } = made;
  return {
    ...rest,
    from_day: from,
    to_day: to,
    accounts: JSON.stringify(accounts),
    available_up_to: availableUpTo ?? null,
    rows_read: rows,
    left_out_forecast: leftOut.forecast,
    left_out_pending: leftOut.pending,
    left_out_other_currency: leftOut.otherCurrency,
    ...result,
  };
}

function bankImport(row: BankImportRow): BankImport {
  const { id, source, at, added, changed, missing, returned } = row;
  return {
    id,
    source,
    from: row.from_day,
    to: row.to_day,
    accounts: JSON.parse(row.accounts) as readonly string[],
    at,
    availableUpTo: row.available_up_to ?? undefined,
    rows: row.rows_read,
    leftOut: {
      forecast: row.left_out_forecast,
      pending: row.left_out_pending,
      otherCurrency: row.left_out_other_currency,
    },
    result: { added, changed, missing, returned },
  };
}

function observationRow({ movement, firstImport, missingSince, previous }: Observation): BankObservationRow {
  const { transaction, bankDescription, counterparty, ...rest } = movement;
  return {
    ...rest,
    transaction_id: transaction,
    bank_description: bankDescription,
    counterparty: counterparty ?? null,
    first_import: firstImport,
    missing_since: missingSince ?? null,
    previous: JSON.stringify(previous),
  };
}

function observation(row: BankObservationRow): Observation {
  const { source, account, date, direction, description } = row;
  return {
    movement: {
      source,
      transaction: row.transaction_id,
      account,
      date,
      amount: centavos(row.amount),
      direction,
      description,
      bankDescription: row.bank_description,
      counterparty: row.counterparty ?? undefined,
    },
    firstImport: row.first_import,
    missingSince: row.missing_since ?? undefined,
    previous: JSON.parse(row.previous) as readonly Movement[],
  };
}

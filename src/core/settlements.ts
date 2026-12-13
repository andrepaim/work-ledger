import { type Allocation, activeAllocations, type Ledger, type Obligation } from "./ledger.ts";
import type { Centavos } from "./money.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";

export type SettlementState = "open" | "closed";

export type SettlementAction = "close" | "reopen";

/** The lifecycle of a settlement: for each state, where each action leads. Reopening starts a new revision. */
export const settlementChart: Readonly<
  Record<SettlementState, Readonly<Partial<Record<SettlementAction, SettlementState>>>>
> = {
  open: { close: "closed" },
  closed: { reopen: "open" },
};

/** One obligation as a settlement closed it: what was owed, and the allocations in force for it at that moment. */
export type Line = {
  readonly obligation: string;
  readonly amount: Centavos;
  readonly allocations: readonly Allocation[];
};

/** A version of a settlement as it was closed. `reason` says why it was reopened into this version, if it was. */
export type ClosedRevision = {
  readonly number: number;
  readonly reason: string | undefined;
  readonly lines: readonly Line[];
};

/**
 * What was presented and paid for a job in one period. `revision` and `reason` describe the version in hand; `closed`
 * keeps every version that was closed, oldest first, including the one in hand while the state is closed.
 */
export type Settlement = {
  readonly id: string;
  readonly job: string;
  readonly state: SettlementState;
  readonly revision: number;
  readonly reason: string | undefined;
  readonly closed: readonly ClosedRevision[];
};

export type SettlementRefusal =
  | { readonly reason: "stale-revision"; readonly current: number }
  | { readonly reason: "not-allowed"; readonly state: SettlementState; readonly action: SettlementAction }
  | { readonly reason: "nothing-to-settle" }
  | { readonly reason: "duplicate-id"; readonly id: string }
  | { readonly reason: "not-in-job"; readonly id: string }
  | { readonly reason: "reason-missing" };

/** An obligation of a closed settlement whose allocations, as closed, are no longer all in force. */
export type Divergence = {
  readonly obligation: string;
  readonly withdrawn: readonly Allocation[];
};

export function newSettlement(id: string, job: string): Settlement {
  return { id, job, state: "open", revision: 1, reason: undefined, closed: [] };
}

/**
 * Closes the revision in hand over the obligations given, keeping what each was owed and had allocated at that
 * moment. `revision` is the one the person was looking at.
 */
export function close(
  ledger: Ledger,
  settlement: Settlement,
  request: { readonly revision: number; readonly obligations: readonly string[] },
): Outcome<Settlement, SettlementRefusal> {
  const state = next(settlement, "close", request.revision);
  if (!state.ok) {
    return state;
  }
  const ids = request.obligations;
  if (ids.length === 0) {
    return refused({ reason: "nothing-to-settle" });
  }
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
  if (repeated !== undefined) {
    return refused({ reason: "duplicate-id", id: repeated });
  }
  const inJob = ledger.obligations.filter((obligation) => obligation.job === settlement.job);
  const outside = ids.find((id) => !inJob.some((obligation) => obligation.id === id));
  if (outside !== undefined) {
    return refused({ reason: "not-in-job", id: outside });
  }
  const lines = linesOf(
    ledger,
    ids.flatMap((id) => inJob.filter((obligation) => obligation.id === id)),
  );
  const revision = { number: settlement.revision, reason: settlement.reason, lines };
  return accepted({ ...settlement, state: state.value, closed: [...settlement.closed, revision] });
}

/** A statement's lines as closing it now would keep them, with only the allocations in force. */
export function linesOf(ledger: Ledger, obligations: readonly Obligation[]): readonly Line[] {
  const allocations = activeAllocations(ledger);
  return obligations.map((obligation) => ({
    obligation: obligation.id,
    amount: obligation.amount,
    allocations: allocations.filter((allocation) => allocation.obligation === obligation.id),
  }));
}

/** Opens a new revision of a closed settlement, for the reason given. The closed versions stay as they were. */
export function reopen(
  settlement: Settlement,
  request: { readonly revision: number; readonly reason: string },
): Outcome<Settlement, SettlementRefusal> {
  const state = next(settlement, "reopen", request.revision);
  if (!state.ok) {
    return state;
  }
  if (request.reason.trim() === "") {
    return refused({ reason: "reason-missing" });
  }
  return accepted({ ...settlement, state: state.value, revision: settlement.revision + 1, reason: request.reason });
}

/**
 * Where a closed settlement no longer matches the ledger: the allocations it closed with that were since withdrawn,
 * as a refund requires. A settlement being revised has none, and neither has one that only gained allocations.
 */
export function divergences(ledger: Ledger, settlement: Settlement): readonly Divergence[] {
  return settlement.closed
    .filter((revision) => revision.number === settlement.revision)
    .flatMap((revision) => revision.lines)
    .map((line) => ({
      obligation: line.obligation,
      withdrawn: line.allocations.filter((allocation) => ledger.withdrawals.includes(allocation.id)),
    }))
    .filter((divergence) => divergence.withdrawn.length > 0);
}

function next(
  settlement: Settlement,
  action: SettlementAction,
  revision: number,
): Outcome<SettlementState, SettlementRefusal> {
  if (revision !== settlement.revision) {
    return refused({ reason: "stale-revision", current: settlement.revision });
  }
  const state = settlementChart[settlement.state][action];
  if (state === undefined) {
    return refused({ reason: "not-allowed", state: settlement.state, action });
  }
  return accepted(state);
}

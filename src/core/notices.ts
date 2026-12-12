import { type Allocation, allocate, assignJob, type Ledger, type Refusal } from "./ledger.ts";
import { accepted, type Outcome } from "./outcome.ts";
import type { Proposal } from "./proposals.ts";

// A payment the chat said covered several things, as the owner answers it in A conferir (`notice-asks.ts`): the ids its
// proposal and its allocations take, how a proposal is told to be one, what it records and whether it can be confirmed
// again. Nothing is decided here.

/** What the id of the proposal of a payment told in the chat begins with. */
const prefix = "told:";

/** The id of the proposal of a payment told in the chat, answered under the request `request`: `told:` and its id. */
export function toldId(request: string): string {
  return `${prefix}${request}`;
}

/** Whether `proposal` is the id of a payment told in the chat, of the form `toldId` gives, told from its start only. */
export function isTold(proposal: string): boolean {
  return proposal.startsWith(prefix);
}

/**
 * Which notice of a payment a day says: its day, and the id of the first message that says it, which tell one notice from
 * another.
 */
export type Notice = { readonly day: string; readonly message: string };

/**
 * The id of the allocation of the part at `position`, counted from 0 in the notice's order, of the payment told by
 * `notice`, answered under the request `request`: `told:` and the JSON of the four, so that the allocations a proposal
 * makes say which notice they came from and no two are the same.
 */
export function toldAllocationId(request: string, notice: Notice, position: number): string {
  return `${prefix}${JSON.stringify([request, notice.day, notice.message, position])}`;
}

/**
 * What a proposal of a payment told records: the payment it puts towards obligations, the job it confirms that payment
 * to first, if it does, and the allocations, one or more, in the notice's order.
 */
export type ToldAsked = {
  readonly payment: string;
  readonly job: string | undefined;
  readonly allocations: readonly [Allocation, ...Allocation[]];
};

/**
 * What `proposal` records, when it is the proposal of a payment told: its id of the form `toldId` gives (`isTold`), and
 * its changes, in order, maybe one that confirms the payment's job, then one or more that put that same payment towards
 * an obligation, and nothing else. Nothing for any other proposal.
 */
export function toldAsked(proposal: Proposal): ToldAsked | undefined {
  if (!isTold(proposal.id)) {
    return undefined;
  }
  const [first, ...rest] = proposal.changes;
  const assigning = first?.kind === "assign-job" ? first : undefined;
  const allocating = assigning === undefined ? proposal.changes : rest;
  const allocations = allocating.flatMap((change) => (change.kind === "allocate" ? [change.allocation] : []));
  const [one, ...more] = allocations;
  if (
    one === undefined ||
    allocations.length < allocating.length ||
    more.some(({ payment }) => payment !== one.payment) ||
    (assigning !== undefined && assigning.payment !== one.payment)
  ) {
    return undefined;
  }
  return { payment: one.payment, job: assigning?.job, allocations: [one, ...more] };
}

/**
 * The proposal of a payment told, in whatever state, that asks about the payment `payment` as the notice `notice`, of
 * `parts` parts, says it: the last such of `proposals`, in the order kept (`toldAsked`), whose first allocation has the
 * id `toldAllocationId` gives its request, that notice and a position of a part, as every allocation of one proposal
 * does, all of them coming from one notice; none when none is kept.
 */
export function toldProposalOf(
  proposals: readonly Proposal[],
  payment: string,
  notice: Notice,
  parts: number,
): Proposal | undefined {
  return proposals.findLast((proposal) => {
    const asked = toldAsked(proposal);
    const request = proposal.id.slice(prefix.length);
    const ids = Array.from({ length: parts }, (_, position) => toldAllocationId(request, notice, position));
    return asked?.payment === payment && ids.includes(asked.allocations[0].id);
  });
}

/**
 * Why confirming again what `asked` records, a payment told waiting after its decision was undone, would be refused on
 * `ledger` as it is: the ledger's refusal of its changes applied in order, the job confirmed first (`assignJob`) and
 * then each allocation (`allocate`), as when an obligation it would put the payment towards was paid by another since,
 * the payment was put towards something else, or one of the two is no longer kept. Nothing when every change would be
 * taken.
 */
export function tellAgainRefusal(ledger: Ledger, asked: ToldAsked): Refusal | undefined {
  const { payment, job, allocations } = asked;
  const applied = allocations.reduce<Outcome<Ledger, Refusal>>(
    (outcome, allocation) => (outcome.ok ? allocate(outcome.value, allocation) : outcome),
    job === undefined ? accepted(ledger) : assignJob(ledger, payment, job),
  );
  return applied.ok ? undefined : applied.refusal;
}

import type { Bank } from "./bank.ts";
import { type EvidenceRefusal, linkBankEvidence, relinkBankEvidence, unlinkBankEvidence } from "./evidence.ts";
import {
  type Allocation,
  allocate,
  assignJob,
  type BankEvidence,
  type Item,
  type Ledger,
  type Obligation,
  ownSide,
  type Payment,
  type Refund,
  type Refusal,
  recordItem,
  recordObligation,
  recordOfParty,
  recordPayment,
  recordRefund,
  removeAllocation,
  removeItem,
  removeObligation,
  removePayment,
  unassignJob,
  withdraw,
} from "./ledger.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import {
  addIdentifier,
  type Identifier,
  type People,
  type PeopleRefusal,
  type Person,
  recordPerson,
  removeIdentifier,
  removePerson,
  renameFrom,
} from "./people.ts";
import type { Settlement } from "./settlements.ts";

/** One change to the ledger that a proposal asks for. */
export type LedgerChange =
  | { readonly kind: "record-item"; readonly item: Item }
  | { readonly kind: "record-payment"; readonly payment: Payment }
  | { readonly kind: "record-obligation"; readonly obligation: Obligation }
  | { readonly kind: "allocate"; readonly allocation: Allocation }
  | { readonly kind: "assign-job"; readonly payment: string; readonly job: string }
  | { readonly kind: "withdraw"; readonly allocation: string }
  | { readonly kind: "refund"; readonly refund: Refund }
  | { readonly kind: "link-bank-evidence"; readonly evidence: BankEvidence }
  | { readonly kind: "relink-bank-evidence"; readonly evidence: BankEvidence; readonly replaces: string };

/**
 * One change to the people that a proposal asks for: each a function of `people.ts`, with its arguments, a rename
 * `renameFrom`, which keeps the name it replaces.
 */
export type PeopleChange =
  | { readonly kind: "record-person"; readonly person: Person }
  | { readonly kind: "add-identifier"; readonly person: string; readonly identifier: Identifier }
  | { readonly kind: "remove-identifier"; readonly person: string; readonly identifier: Identifier }
  | { readonly kind: "rename-person"; readonly person: string; readonly replaces: string; readonly name: string };

/** One change to the ledger or to the people that a proposal asks for. */
export type Change = LedgerChange | PeopleChange;

/** Why a change was refused: by the ledger, by the rules of its bank evidence, or by the people. */
type ChangeRefusal = Refusal | EvidenceRefusal | PeopleRefusal;

export type ProposalState = "suggested" | "pending" | "confirmed" | "corrected" | "rejected";

export type Action = "confirm" | "correct" | "reject" | "defer" | "undo";

/**
 * The lifecycle of a proposal: for each state, where each action leads. An action a state does not list is refused.
 * A decision is never erased: undoing the last one is itself a decision, kept in the history, which takes a proposal
 * decided or left for later back to waiting as suggested, to be decided again.
 */
export const proposalChart: Readonly<Record<ProposalState, Readonly<Partial<Record<Action, ProposalState>>>>> = {
  suggested: { confirm: "confirmed", correct: "corrected", reject: "rejected", defer: "pending" },
  pending: { confirm: "confirmed", correct: "corrected", reject: "rejected", undo: "suggested" },
  confirmed: { undo: "suggested" },
  corrected: { undo: "suggested" },
  rejected: { undo: "suggested" },
};

/** What a decision asks: an action, and for a correction the changes it applies in place of the proposal's. */
export type Asking =
  | { readonly action: "confirm" | "reject" | "defer" | "undo" }
  | { readonly action: "correct"; readonly changes: readonly Change[] };

/**
 * A person's decision on a proposal. `id` identifies the request, so that the same one arriving twice counts once.
 * `expectedVersion` is the version of the proposal the person was looking at.
 */
export type Command = {
  readonly id: string;
  readonly proposal: string;
  readonly expectedVersion: number;
  readonly author: string;
  readonly at: string;
} & Asking;

/**
 * Changes suggested for the ledger and the people, and what was decided about them. `changes` stays as suggested; a
 * correction carries its own changes in `decisions`, which lists every decision taken, oldest first.
 */
export type Proposal = {
  readonly id: string;
  readonly state: ProposalState;
  readonly version: number;
  readonly changes: readonly Change[];
  readonly decisions: readonly Command[];
};

/**
 * The ledger and the people together with the proposals about them, and the bank that a change linking evidence is
 * checked against. Only confirming or correcting a proposal, and undoing that, changes the ledger or the people, and no
 * decision changes the bank.
 */
export type Books = {
  readonly ledger: Ledger;
  readonly bank: Bank;
  readonly people: People;
  readonly proposals: readonly Proposal[];
  readonly settlements?: readonly Settlement[];
};

/** What a decision changes: the ledger and the people. */
type Changed = Pick<Books, "ledger" | "people">;

export type ProposalRefusal =
  | { readonly reason: "duplicate-id"; readonly id: string }
  | { readonly reason: "no-changes" }
  | { readonly reason: "unknown-proposal"; readonly id: string }
  | { readonly reason: "stale-version"; readonly current: number }
  | { readonly reason: "not-allowed"; readonly state: ProposalState; readonly action: Action }
  | { readonly reason: "change-refused"; readonly index: number; readonly refusal: ChangeRefusal }
  | { readonly reason: "no-reverse"; readonly index: number; readonly kind: Change["kind"] }
  | { readonly reason: "reverse-refused"; readonly index: number; readonly refusal: ReverseRefusal };

/**
 * Why what a change did cannot be taken back now: the ledger, the rules of its bank evidence or the people refuse it,
 * because what it recorded is not there, changed since or something rests on it; another proposal whose last decision
 * applied its changes names the person it would take out; or the ledger holds a payment or an obligation of which that
 * person is a party.
 */
export type ReverseRefusal =
  | Refusal
  | EvidenceRefusal
  | { readonly reason: "in-settlement" }
  | PeopleRefusal
  | { readonly reason: "person-referred-to"; readonly person: string; readonly proposal: string }
  | {
      readonly reason: "person-rested-on";
      readonly person: string;
      readonly record: "payment" | "obligation";
      readonly id: string;
    };

/** Adds a proposal for someone to decide on. The ledger and the people stay as they are. */
export function suggest(
  books: Books,
  suggestion: { readonly id: string; readonly changes: readonly Change[] },
): Outcome<Books, ProposalRefusal> {
  const { id, changes } = suggestion;
  if (books.proposals.some((proposal) => proposal.id === id)) {
    return refused({ reason: "duplicate-id", id });
  }
  if (changes.length === 0) {
    return refused({ reason: "no-changes" });
  }
  const proposal: Proposal = { id, state: "suggested", version: 1, changes, decisions: [] };
  return accepted({ ...books, proposals: [...books.proposals, proposal] });
}

/** What a decision names, besides its changes: its id, its proposal, the version it was made on and its action. */
export type Heading = Pick<Command, "id" | "proposal" | "expectedVersion" | "action">;

/**
 * What `decide` makes of a decision named by `heading` before it looks at any change: taken already, when the
 * proposal's history holds a decision of its id; else to be taken, with its proposal and the state the chart takes it
 * to. Refused, in this order, when no proposal has its id, when it was made on a version that is not the proposal's,
 * and when the chart allows its action in no state from the proposal's. It changes nothing.
 */
export function admission(
  books: Books,
  heading: Heading,
): Outcome<"taken" | { readonly proposal: Proposal; readonly state: ProposalState }, ProposalRefusal> {
  const proposal = books.proposals.find((each) => each.id === heading.proposal);
  if (proposal === undefined) {
    return refused({ reason: "unknown-proposal", id: heading.proposal });
  }
  if (proposal.decisions.some((decision) => decision.id === heading.id)) {
    return accepted("taken");
  }
  if (heading.expectedVersion !== proposal.version) {
    return refused({ reason: "stale-version", current: proposal.version });
  }
  const state = stateAfter(proposal, heading.action);
  return state.ok ? accepted({ proposal, state: state.value }) : state;
}

/**
 * Takes a decision on a proposal, once `admission` admits it. Confirming applies all of its changes, in order, to the
 * ledger and the people together, each seeing what those before it did, or none if one is refused; correcting applies
 * the command's changes instead. Undoing takes back what the proposal's last decision applied (`undone`). A command
 * already taken changes nothing, and one made on an outdated version is refused.
 */
export function decide(books: Books, command: Command): Outcome<Books, ProposalRefusal> {
  const admitted = admission(books, command);
  if (!admitted.ok) {
    return admitted;
  }
  if (admitted.value === "taken") {
    return accepted(books);
  }
  const { proposal, state } = admitted.value;
  const changed = changedBy(books, proposal, command);
  if (!changed.ok) {
    return changed;
  }
  const decided: Proposal = {
    ...proposal,
    state,
    version: proposal.version + 1,
    decisions: [...proposal.decisions, command],
  };
  return accepted({
    ...books,
    ...changed.value,
    proposals: books.proposals.map((each) => (each === proposal ? decided : each)),
  });
}

/**
 * Why the last decision on the proposal `id` cannot be undone on `books` now, as `decide` would refuse an undo made
 * against the proposal's version under an id not taken before; nothing when it can be. It changes nothing.
 */
export function undoRefusal(books: Books, id: string): ProposalRefusal | undefined {
  const proposal = books.proposals.find((each) => each.id === id);
  if (proposal === undefined) {
    return { reason: "unknown-proposal", id };
  }
  const state = stateAfter(proposal, "undo");
  if (!state.ok) {
    return state.refusal;
  }
  const changed = changedBy(books, proposal, { action: "undo" });
  return changed.ok ? undefined : changed.refusal;
}

/**
 * Why correcting the proposal `id` on `books` now with `changes` in place of its own would be refused, as `decide` would
 * refuse such a correction made against the proposal's version under an id not taken before, for its state, for having
 * no change or for a change refused; nothing when it would be taken. It changes nothing.
 */
export function correctionRefusal(books: Books, id: string, changes: readonly Change[]): ProposalRefusal | undefined {
  const proposal = books.proposals.find((each) => each.id === id);
  if (proposal === undefined) {
    return { reason: "unknown-proposal", id };
  }
  const state = stateAfter(proposal, "correct");
  if (!state.ok) {
    return state.refusal;
  }
  const changed = changedBy(books, proposal, { action: "correct", changes });
  return changed.ok ? undefined : changed.refusal;
}

/** The state the chart takes `proposal` to on `action`; refused when it allows that action in none. */
function stateAfter(proposal: Proposal, action: Action): Outcome<ProposalState, ProposalRefusal> {
  const state = proposalChart[proposal.state][action];
  return state === undefined ? refused({ reason: "not-allowed", state: proposal.state, action }) : accepted(state);
}

/** The ledger and the people as `asked` leaves them, deciding `proposal`; or why it is refused. */
function changedBy(books: Books, proposal: Proposal, asked: Asking): Outcome<Changed, ProposalRefusal> {
  return asked.action === "undo" ? undone(books, proposal) : apply(books, changesToApply(proposal, asked));
}

/** The changes a decision applies, or `undefined` for a correction that proposes nothing. */
function changesToApply(proposal: Proposal, asked: Asking): readonly Change[] | undefined {
  if (asked.action === "confirm") {
    return proposal.changes;
  }
  if (asked.action === "correct") {
    return asked.changes.length === 0 ? undefined : asked.changes;
  }
  return [];
}

/**
 * The changes the last decision on `proposal` applied and that are in force: the proposal's own for a confirmation,
 * the command's own for a correction, and none for a rejection, a leaving for later or an undo, or with no decision.
 */
export function lastApplied(proposal: Proposal): readonly Change[] {
  const last = proposal.decisions.at(-1);
  if (last?.action === "confirm") {
    return proposal.changes;
  }
  return last?.action === "correct" ? last.changes : [];
}

/** What takes back what a change did, given the ledger and the people as they are then. */
type Reverse = (changed: Changed) => Outcome<Changed, ReverseRefusal>;

/**
 * The ledger and the people with what the last decision on `proposal` applied taken back: the reverse of each of its
 * changes, from the last to the first, each seeing what those after it took back, or none. Refused, before anything is
 * taken back, when a change has no reverse, naming the first such by its place among the changes; else at the first
 * reverse refused, naming its change by its place, and why.
 */
function undone(books: Books, proposal: Proposal): Outcome<Changed, ProposalRefusal> {
  const others = books.proposals.filter((each) => each !== proposal);
  const changes = lastApplied(proposal);
  const reverses = changes.map((change) => reverseOf(change, others, books.settlements));
  const index = reverses.indexOf(undefined);
  const without = changes[index];
  if (without !== undefined) {
    return refused({ reason: "no-reverse", index, kind: without.kind });
  }
  return reverses.reduceRight<Outcome<Changed, ProposalRefusal>>(
    (outcome, reverse, at) => {
      if (!outcome.ok || reverse === undefined) {
        return outcome;
      }
      const reversed = reverse(outcome.value);
      return reversed.ok ? reversed : refused({ reason: "reverse-refused", index: at, refusal: reversed.refusal });
    },
    accepted({ ledger: books.ledger, people: books.people }),
  );
}

/**
 * What takes back what `change` did, or nothing for a change that has no reverse yet. Recording an item is taken back
 * by taking it out (`removeItem`); recording a payment by taking it out (`removePayment`); recording an obligation by
 * taking it out (`removeObligation`); putting a payment towards an obligation by taking that allocation out
 * (`removeAllocation`); confirming a payment's job by taking the confirmation back (`unassignJob`); linking a payment's bank
 * evidence by taking that evidence out (`unlinkBankEvidence`); giving an identifier by taking it away
 * (`removeIdentifier`); recording a person by taking them out (`removePerson`), unless `others`, the other proposals,
 * hold one whose last decision applied a change that names the person, or unless the ledger, as the reverses before it
 * left it, holds a payment or an obligation of which the person is a party. The ledger is asked, not the proposals, so
 * that a party is found however it was recorded, and a payment the same proposal recorded, taken out first, is not.
 * The business's own record (`ownSide`) is taken out whatever the ledger holds: a payment or an obligation names the
 * business's side, which is there with or without a record of it.
 * Renaming a person is taken back by the rename the other way (`renameFrom`), from the name it gave to the name it
 * replaced, refused when the person no longer has the name it gave. Every other kind of change has none.
 * An obligation or allocation used in any closed revision stays available as evidence even after reopening.
 */
function reverseOf(
  change: Change,
  others: readonly Proposal[],
  settlements: readonly Settlement[] = [],
): Reverse | undefined {
  switch (change.kind) {
    case "record-item":
      return (changed) => replaced(changed, "ledger", removeItem(changed.ledger, change.item.id));
    case "record-payment":
      return (changed) => replaced(changed, "ledger", removePayment(changed.ledger, change.payment));
    case "link-bank-evidence":
      return (changed) => replaced(changed, "ledger", unlinkBankEvidence(changed.ledger, change.evidence.id));
    case "add-identifier":
      return (changed) =>
        replaced(changed, "people", removeIdentifier(changed.people, change.person, change.identifier));
    case "rename-person":
      return (changed) =>
        replaced(changed, "people", renameFrom(changed.people, change.person, change.name, change.replaces));
    case "record-obligation":
      if (
        settlements.some((each) =>
          each.closed.some((version) => version.lines.some((line) => line.obligation === change.obligation.id)),
        )
      ) {
        return () => refused({ reason: "in-settlement" });
      }
      return (changed) => replaced(changed, "ledger", removeObligation(changed.ledger, change.obligation));
    case "allocate":
      if (
        settlements.some((each) =>
          each.closed.some((version) =>
            version.lines.some((line) => line.allocations.some((share) => share.id === change.allocation.id)),
          ),
        )
      ) {
        return () => refused({ reason: "in-settlement" });
      }
      return (changed) => replaced(changed, "ledger", removeAllocation(changed.ledger, change.allocation));
    case "assign-job":
      return (changed) => replaced(changed, "ledger", unassignJob(changed.ledger, change.payment, change.job));
    case "record-person": {
      const { person } = change;
      const naming = others.find((other) =>
        lastApplied(other).some((each) => "person" in each && each.person === person.id),
      );
      if (naming !== undefined) {
        return () => refused({ reason: "person-referred-to", person: person.id, proposal: naming.id });
      }
      return (changed) => {
        const party = person.id === ownSide ? undefined : recordOfParty(changed.ledger, person.id);
        return party === undefined
          ? replaced(changed, "people", removePerson(changed.people, person))
          : refused({ reason: "person-rested-on", person: person.id, ...party });
      };
    }
    case "withdraw":
    case "refund":
    case "relink-bank-evidence":
    case "remove-identifier":
      return undefined;
  }
}

/** The ledger and the people after each change in turn, or the first change refused, by its index, and why. */
function apply(books: Books, changes: readonly Change[] | undefined): Outcome<Changed, ProposalRefusal> {
  if (changes === undefined) {
    return refused({ reason: "no-changes" });
  }
  let current: Changed = { ledger: books.ledger, people: books.people };
  for (const [index, change] of changes.entries()) {
    const outcome = applyOne(current, books.bank, change);
    if (!outcome.ok) {
      return refused({ reason: "change-refused", index, refusal: outcome.refusal });
    }
    current = outcome.value;
  }
  return accepted(current);
}

function applyOne(changed: Changed, bank: Bank, change: Change): Outcome<Changed, ChangeRefusal> {
  const { ledger, people } = changed;
  switch (change.kind) {
    case "record-person":
      return replaced(changed, "people", recordPerson(people, change.person));
    case "add-identifier":
      return replaced(changed, "people", addIdentifier(people, change.person, change.identifier));
    case "remove-identifier":
      return replaced(changed, "people", removeIdentifier(people, change.person, change.identifier));
    case "rename-person":
      return replaced(changed, "people", renameFrom(people, change.person, change.replaces, change.name));
    default:
      return replaced(changed, "ledger", applyToLedger(ledger, bank, change));
  }
}

/** What was changed, with the part `key` as `outcome` gives it, or why that part was not changed. */
function replaced<Key extends keyof Changed, Why>(
  changed: Changed,
  key: Key,
  outcome: Outcome<Changed[Key], Why>,
): Outcome<Changed, Why> {
  return outcome.ok ? accepted({ ...changed, [key]: outcome.value }) : outcome;
}

function applyToLedger(ledger: Ledger, bank: Bank, change: LedgerChange): Outcome<Ledger, Refusal | EvidenceRefusal> {
  switch (change.kind) {
    case "record-item":
      return recordItem(ledger, change.item);
    case "record-payment":
      return recordPayment(ledger, change.payment);
    case "record-obligation":
      return recordObligation(ledger, change.obligation);
    case "allocate":
      return allocate(ledger, change.allocation);
    case "assign-job":
      return assignJob(ledger, change.payment, change.job);
    case "withdraw":
      return withdraw(ledger, change.allocation);
    case "refund":
      return recordRefund(ledger, change.refund);
    case "link-bank-evidence":
      return linkBankEvidence(ledger, bank, change.evidence);
    case "relink-bank-evidence":
      return relinkBankEvidence(ledger, bank, change.evidence, change.replaces);
  }
}

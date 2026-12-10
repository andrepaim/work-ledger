import type { Appearance } from "./appearances.ts";
import { touching } from "./entries.ts";
import type { Someone } from "./everyone.ts";
import { type Outcome, refused } from "./outcome.ts";
import type { Person } from "./people.ts";
import { type Books, decide, type Proposal, type ProposalRefusal, suggest } from "./proposals.ts";
import { type Waiting, waitingQuestions } from "./review.ts";
import { proposedPersonId, registrationId } from "./who-is-who.ts";

// The owner saying, from an entry's page of Pessoas, that an entry of nobody's is a person: a proposal the owner makes
// and confirms at once, kept with its decision like any other, and undone the same way.

/**
 * A registration: the entry of everyone to record as a person, the name to show them by, as it is given, and who asks
 * it, when, under the id of their request, which names its proposal and its decision.
 */
export type Registration = {
  readonly entry: Someone;
  readonly name: string;
  readonly request: string;
  readonly author: string;
  readonly at: string;
};

/**
 * Why a registration was refused: the entry is not one of nobody's, but a person or an appearance of more than one
 * person; a question of who is who that waits touches it, to be answered in A conferir instead; or the proposal could not
 * be made or confirmed, as `suggest` and `decide` say, such as a request taken already or a name the people refuse.
 */
export type RegistrationRefusal =
  | { readonly reason: "not-nobodys" }
  | { readonly reason: "asked-in-review"; readonly proposal: string }
  | ProposalRefusal;

/**
 * Records the entry of nobody's of `registration` as a person, on `books` and `appearances`, the list `appearancesOf`
 * gives, which the entry is one of `everyone`'s entries of: it suggests a proposal, under `registrationId`, with one
 * change that records a person under the id `proposedPersonId` gives the entry's first identifier, with the name as given
 * and the entry's identifiers in their order, then confirms it, against its first version, under the request's id; both,
 * or neither. Refused, changing nothing, when the entry is not nobody's; when a question of who is who that waits touches
 * it (`touching`), naming the first; and when `suggest` or `decide` refuses, such as for a request taken already, a blank
 * name or one longer than `longestName`.
 */
export function registerPerson(
  books: Books,
  appearances: readonly Appearance[],
  registration: Registration,
): Outcome<Books, RegistrationRefusal> {
  const { entry, name, request, author, at } = registration;
  if (entry.as !== "unknown") {
    return refused({ reason: "not-nobodys" });
  }
  const asked = askedAbout(books, appearances, entry);
  if (asked !== undefined) {
    return refused({ reason: "asked-in-review", proposal: asked.proposal.id });
  }
  const id = registrationId(request);
  const suggested = suggest(books, { id, changes: [{ kind: "record-person", person: personFor(entry, name) }] });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action: "confirm" })
    : suggested;
}

/** An entry of nobody's, which may be recorded as a person. */
export type NobodysEntry = Extract<Someone, { readonly as: "unknown" }>;

/**
 * The person recording the entry of nobody's `entry` under `name` gives: the id `proposedPersonId` gives the entry's
 * first identifier, the name as given, and the entry's identifiers in their order.
 */
export function personFor(entry: NobodysEntry, name: string): Person {
  return { id: proposedPersonId(entry.identifiers[0]), name, identifiers: entry.identifiers };
}

/**
 * The first question of who is who that waits on `books`, in the order kept, and touches `entry` (`touching`), given
 * `appearances`, the list `appearancesOf` gives; none when none does.
 */
function askedAbout(books: Books, appearances: readonly Appearance[], entry: Someone): Waiting | undefined {
  return touching(waitingQuestions(books.proposals, books.people, appearances), entry)[0];
}

/** The person the registration under the request `request` records, if `proposals` hold one. */
export function registrationUnder(proposals: readonly Proposal[], request: string): Person | undefined {
  const change = proposals.find(({ id }) => id === registrationId(request))?.changes[0];
  return change?.kind === "record-person" ? change.person : undefined;
}

/**
 * The proposal of `proposals` that recorded the person `person` and stands: the first confirmed one one of whose changes
 * records them, which, confirmed, its last decision applied; none when none is kept.
 */
export function recordingOf(proposals: readonly Proposal[], person: string): Proposal | undefined {
  return proposals.find(
    ({ state, changes }) =>
      state === "confirmed" && changes.some((change) => change.kind === "record-person" && change.person.id === person),
  );
}

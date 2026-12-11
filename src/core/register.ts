import type { Appearance } from "./appearances.ts";
import { touching } from "./entries.ts";
import type { Someone } from "./everyone.ts";
import { collapsed } from "./item-corrections.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import type { Person } from "./people.ts";
import { type Books, decide, type Proposal, type ProposalRefusal, suggest } from "./proposals.ts";
import { type Waiting, waitingQuestions } from "./review.ts";
import { isMine, isRenaming, mineId, ownChanges, proposedPersonId, registrationId, renamingId } from "./who-is-who.ts";

// The owner saying, from an entry's page of Pessoas, that an entry of nobody's is a person, or what a person recorded is
// called: a proposal the owner makes and confirms at once, kept with its decision like any other, and undone the same
// way.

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
 * change that records a person under the id `proposedPersonId` gives the entry's first identifier, with the name read as
 * a rename reads it, without the whitespace at its ends and each run of whitespace inside it one space (`collapsed`), and
 * the entry's identifiers in their order, then confirms it, against its first version, under the request's id; both,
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
  const person = personFor(entry, collapsed(name));
  const suggested = suggest(books, { id, changes: [{ kind: "record-person", person }] });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action: "confirm" })
    : suggested;
}

/**
 * The owner saying an entry is the business's own: the entry of everyone, and who says it, when, under the id of their
 * request, which names its proposal and its decision.
 */
export type Claiming = Omit<Registration, "name">;

/**
 * Says that the entry of nobody's of `claiming` is the business's own, on `books` and `appearances`, the list
 * `appearancesOf` gives, which the entry is one of `everyone`'s entries of: it suggests a proposal, under `mineId`, with
 * the changes `ownChanges` gives for the entry's name, read as registering reads a typed name (`collapsed`), and its
 * identifiers in their order: with no own record, one that records it under `ownSide` with that name and those
 * identifiers; with one, one that gives it each identifier; then confirms it, against its first version, under the
 * request's id; both, or neither. Refused, changing nothing, as `registerPerson` refuses: when the entry is not
 * nobody's; when a question of who is who that waits touches it (`touching`), naming the first; and when `suggest` or
 * `decide` refuses, such as for a request taken already, or an entry with no name when the business has no record yet.
 */
export function registerAsOwn(
  books: Books,
  appearances: readonly Appearance[],
  claiming: Claiming,
): Outcome<Books, RegistrationRefusal> {
  const { entry, request, author, at } = claiming;
  if (entry.as !== "unknown") {
    return refused({ reason: "not-nobodys" });
  }
  const asked = askedAbout(books, appearances, entry);
  if (asked !== undefined) {
    return refused({ reason: "asked-in-review", proposal: asked.proposal.id });
  }
  const id = mineId(request);
  const changes = ownChanges(books.people, collapsed(entry.name ?? ""), entry.identifiers);
  const suggested = suggest(books, { id, changes });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action: "confirm" })
    : suggested;
}

/**
 * The proposal by hand saying an entry is the business's own (`mineId`) that `proposals` hold confirmed, the last in
 * their order; none when none is.
 */
export function mineOf(proposals: readonly Proposal[]): Proposal | undefined {
  return proposals.findLast(({ id, state }) => isMine(id) && state === "confirmed");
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

/**
 * A rename by hand: the entry of everyone whose person to rename, the name typed for them, and who asks it, when, under
 * the id of their request, which names its proposal and its decision.
 */
export type Renaming = {
  readonly entry: Someone;
  readonly name: string;
  readonly request: string;
  readonly author: string;
  readonly at: string;
};

/**
 * Why a rename was refused: the entry is not a person recorded, but an entry of nobody's or an appearance of more than
 * one person; or the proposal could not be made or confirmed, as `suggest` and `decide` say, such as a request taken
 * already, a person renamed meanwhile or a name the people refuse.
 */
export type RenamingRefusal = { readonly reason: "not-a-person" } | ProposalRefusal;

/**
 * Renames the person recorded that the entry of `renaming` is, on `books`, to the name typed read as a name is read: without
 * the whitespace at its ends and each run of whitespace inside it one space (`collapsed`). It suggests a proposal,
 * under `renamingId`, with one change that renames the person from the name the entry shows them by to that one, then
 * confirms it, against its first version, under the request's id; both, or neither. The name the person has already,
 * once read, is no rename: `books` as they are, nothing suggested. Refused, changing nothing, when the entry is not a
 * person recorded; and when `suggest` or `decide` refuses, such as for a request taken already, a person whose name is
 * no longer the one the entry shows, a blank name or one longer than `longestName`.
 */
export function renameRecorded(books: Books, renaming: Renaming): Outcome<Books, RenamingRefusal> {
  const { entry, request, author, at } = renaming;
  if (entry.as !== "person") {
    return refused({ reason: "not-a-person" });
  }
  const { person } = entry;
  const name = collapsed(renaming.name);
  if (name === person.name) {
    return accepted(books);
  }
  const id = renamingId(request);
  const suggested = suggest(books, {
    id,
    changes: [{ kind: "rename-person", person: person.id, replaces: person.name, name }],
  });
  return suggested.ok
    ? decide(suggested.value, { id: request, proposal: id, expectedVersion: 1, author, at, action: "confirm" })
    : suggested;
}

/** Whether the rename by hand under the request `request` stands in `proposals`: its proposal is kept and confirmed. */
export function renamedUnder(proposals: readonly Proposal[], request: string): boolean {
  return proposals.some(({ id, state }) => id === renamingId(request) && state === "confirmed");
}

/**
 * The rename by hand of the person `person` that `proposals` hold confirmed, the last in their order; none when none
 * is. A rename by hand is a proposal under `renamingId` whose one change renames them.
 */
export function renameOf(proposals: readonly Proposal[], person: string): Proposal | undefined {
  return proposals.findLast(({ id, state, changes: [change] }) => {
    return isRenaming(id) && state === "confirmed" && change?.kind === "rename-person" && change.person === person;
  });
}

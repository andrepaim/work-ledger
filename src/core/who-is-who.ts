import type { Appearance } from "./appearances.ts";
import { everyone, type Someone } from "./everyone.ts";
import { ownSide } from "./ledger.ts";
import { type Identifier, ownRecord, type People, personOf, sameIdentifier } from "./people.ts";
import { type Asking, type Books, type Change, type PeopleChange, type Proposal, suggest } from "./proposals.ts";

/**
 * The two rules by which who is who is proposed: an identifier shown together with a person's, and one name inside
 * another.
 */
export type WhoIsWhoRule = "shown-together" | "name-inside";

/**
 * What proposing who is who came to, in counts only: how many entries of `everyone` it looked at; how many proposals it
 * made now, by rule; how many findings had been proposed already, in whatever state their proposal is, by rule; and how
 * many entries were left out because their name fits more than one other entry.
 */
export type WhoIsWhoReport = {
  readonly entries: number;
  readonly proposed: Readonly<Record<WhoIsWhoRule, number>>;
  readonly alreadyProposed: Readonly<Record<WhoIsWhoRule, number>>;
  readonly fitsMoreThanOne: number;
};

type PersonEntry = Extract<Someone, { readonly as: "person" }>;
type UnknownEntry = Extract<Someone, { readonly as: "unknown" }>;

/** What was found, by which rule, under the identifier of its proposal, with the changes it proposes. */
type Finding = { readonly rule: WhoIsWhoRule; readonly id: string; readonly changes: readonly PeopleChange[] };

/** Two entries of which a name key of one is inside a name key of the other, and what proposing that finds. */
type Match = { readonly between: readonly [Someone, Someone]; readonly finding: Finding };

/** The fields of an identifier, in the order they are written in the identifiers derived from it. */
export const identifierFields = ["kind", "source", "value"];

const none: Readonly<Record<WhoIsWhoRule, number>> = { "shown-together": 0, "name-inside": 0 };

/**
 * Proposes, for a person to decide, who is who among the entries `everyone` makes of the people and `appearances`, the
 * list `appearancesOf` gives. Two rules, in this order:
 *
 * - *Shown together.* An appearance of a person carries an identifier that nobody holds, such as a name read beside the
 *   person's tax number, or a tax number beside their name: giving it to that person is proposed, one proposal for each
 *   person and identifier, holding that single change, in the order of the people, of their appearances and of the
 *   identifiers each carries.
 * - *One name inside another.* A name key of one entry is inside a name key of another (`inside`): the shorter has two
 *   words or more and each of its words is a word of the longer, in the same order. The name keys of an entry are its
 *   identifiers of names, and for a person also those of their appearances. Only a person and an entry of nobody's, or
 *   two entries of nobody's, are compared: never two people, never an appearance more than one person's. An entry whose
 *   names match more than one other entry is left out with all its matches, since a name that fits two cannot say
 *   which, and counted apart. For a person and an entry of nobody's, giving the person every identifier of the entry, in
 *   order, is proposed; for two entries of nobody's, recording one person with every identifier of both, the earlier's
 *   first, named by the earlier's name, else the later's, else the earlier's key that matched, under the id
 *   `proposedPersonId` derives from the earlier's first identifier. One proposal each, in the order of `everyone`.
 *
 * Each proposal is named after what was found (`shownTogetherId`, `nameInsideId`), so a finding proposed already, in
 * whatever state its proposal is, is not proposed again and its proposal is left as it is: a rejected suggestion does not
 * come back. Nothing is recorded or joined here: the ledger, the bank and the people stay as they are. Confirming is
 * `decide`, which applies the changes, or refuses them when by then someone else holds an identifier, and then the
 * person rejects the proposal. Two people are never proposed as one: merging people is not built.
 *
 * The business's own record (`ownRecord`) is a person to both rules: an identifier its appearances carry, and the
 * identifiers of an entry of nobody's whose name matches its own, are proposed for it as for anyone. What it holds is
 * its own, so an appearance that carries one of its identifiers is never nobody's: it is never recorded as a new person
 * nor given to another.
 */
export function proposeWhoIsWho(
  books: Books,
  appearances: readonly Appearance[],
): { readonly books: Books; readonly report: WhoIsWhoReport } {
  const entries = everyone(books.people, appearances);
  const people = entries.flatMap((entry) => (entry.as === "person" ? [entry] : []));
  const matches = nameMatches(
    people,
    entries.flatMap((entry) => (entry.as === "unknown" ? [entry] : [])),
  );
  const fits = (entry: Someone) => matches.filter((match) => match.between.includes(entry)).length;
  const findings = [
    ...shownTogether(books.people, people),
    ...matches.filter((match) => match.between.every((entry) => fits(entry) === 1)).map((match) => match.finding),
  ];
  const report: WhoIsWhoReport = {
    entries: entries.length,
    proposed: none,
    alreadyProposed: none,
    fitsMoreThanOne: entries.filter((entry) => fits(entry) > 1).length,
  };
  return findings.reduce(
    ({ books: current, report: counts }, { rule, id, changes }) => {
      const outcome = suggest(current, { id, changes });
      return outcome.ok
        ? { books: outcome.value, report: counted(counts, "proposed", rule) }
        : { books: current, report: counted(counts, "alreadyProposed", rule) };
    },
    { books, report },
  );
}

/**
 * The identifier of the proposal to give the person `person` the identifier their appearance carries: `who-is-who:` and
 * the JSON of `["shown-together", person, identifier]`, the identifier's fields in the order kind, source, value, so
 * the same finding gets the same one whatever the run.
 */
export function shownTogetherId(person: string, identifier: Identifier): string {
  return `who-is-who:${JSON.stringify(["shown-together", person, identifier], identifierFields)}`;
}

/**
 * The identifier of the proposal found by two name keys, one inside the other: `who-is-who:` and the JSON of
 * `["name-inside", first, second]`, the two keys in the order of their UTF-16 code units, so the pair gets the same one
 * whichever entry is listed first.
 */
export function nameInsideId(left: string, right: string): string {
  return `who-is-who:${JSON.stringify(["name-inside", ...[left, right].toSorted()])}`;
}

/** What the id of a proposal that registers a person by hand begins with. */
const registered = "registered:";

/** The id of the proposal a registration under the request `request` makes: `registered:` and the request's id. */
export function registrationId(request: string): string {
  return `${registered}${request}`;
}

/** Whether `proposal` is the id of a registration of a person by hand, of the form `registrationId` gives. */
export function isRegistration(proposal: string): boolean {
  return proposal.startsWith(registered);
}

/** What the id of a proposal that renames a person by hand begins with. */
const renamed = "renamed:";

/** The id of the proposal a rename under the request `request` makes: `renamed:` and the request's id. */
export function renamingId(request: string): string {
  return `${renamed}${request}`;
}

/** Whether `proposal` is the id of a rename of a person by hand, of the form `renamingId` gives. */
export function isRenaming(proposal: string): boolean {
  return proposal.startsWith(renamed);
}

/** What the id of a proposal that says by hand that an entry is the business's own begins with. */
const mine = "mine:";

/** The id of the proposal saying an entry is the business's own under the request `request` makes: `mine:` and its id. */
export function mineId(request: string): string {
  return `${mine}${request}`;
}

/** Whether `proposal` is the id of a proposal saying by hand that an entry is the business's own, as `mineId` gives. */
export function isMine(proposal: string): boolean {
  return proposal.startsWith(mine);
}

/**
 * The changes that give the business, as its own record (`ownRecord`), `identifiers` and, when it has no record yet, the
 * name `name`: with no own record, one that records it under `ownSide` with that name and those identifiers in their
 * order; with one, one that gives it each of `identifiers` it does not hold yet, in their order, its name staying as it
 * is. None when it holds every one of them already.
 */
export function ownChanges(people: People, name: string, identifiers: readonly Identifier[]): readonly PeopleChange[] {
  const own = ownRecord(people);
  if (own === undefined) {
    return [{ kind: "record-person", person: { id: ownSide, name, identifiers } }];
  }
  return identifiers
    .filter((identifier) => !own.identifiers.some((held) => sameIdentifier(held, identifier)))
    .map((identifier) => ({ kind: "add-identifier", person: ownSide, identifier }));
}

/**
 * The correction that answers a question of who is who that would record a new person, `proposal`, with "this is me":
 * in place of recording that person, the changes `ownChanges` gives for the person's name and identifiers, on `people`;
 * none when they would change nothing, which `decide` refuses as a correction with no change. Nothing for any other
 * proposal: one that is not of one change recording a person, or that records the business's own record itself.
 */
export function thisIsMe(proposal: Proposal, people: People): Extract<Asking, { action: "correct" }> | undefined {
  const [first, ...rest] = proposal.changes;
  if (first?.kind !== "record-person" || rest.length > 0 || first.person.id === ownSide) {
    return undefined;
  }
  return { action: "correct", changes: ownChanges(people, first.person.name, first.person.identifiers) };
}

/** A change that gives the business's own record a name and identifiers, or one identifier, as `ownChanges` makes it. */
export type OwnChange = Extract<PeopleChange, { readonly kind: "record-person" | "add-identifier" }>;

/**
 * Whether `changes` give the business's own record a name and identifiers and do nothing else: there is at least one,
 * and each records the person `ownSide` or gives `ownSide` an identifier, as `ownChanges` makes them.
 */
export function givesOwn(changes: readonly Change[]): changes is readonly OwnChange[] {
  return (
    changes.length > 0 &&
    changes.every(
      (change) =>
        (change.kind === "record-person" && change.person.id === ownSide) ||
        (change.kind === "add-identifier" && change.person === ownSide),
    )
  );
}

/**
 * The id of the person proposed for two entries of nobody's, from the earlier entry's first identifier: `person:` and
 * the JSON of the identifier, its fields in the order kind, source, value. The same identifier always gives the same id
 * and different identifiers different ones, and the person recorded under it holds that identifier, which nobody else
 * can hold.
 */
export function proposedPersonId(identifier: Identifier): string {
  return `person:${JSON.stringify(identifier, identifierFields)}`;
}

/** Each identifier nobody holds that an appearance of a person carries, for that person, once. */
function shownTogether(people: People, entries: readonly PersonEntry[]): readonly Finding[] {
  const findings = entries.flatMap(({ person, appearances }) =>
    appearances
      .flatMap((appearance) => appearance.identifiers)
      .filter((identifier) => personOf(people, identifier) === undefined)
      .map(
        (identifier): Finding => ({
          rule: "shown-together",
          id: shownTogetherId(person.id, identifier),
          changes: [{ kind: "add-identifier", person: person.id, identifier }],
        }),
      ),
  );
  return findings.filter((finding, index) => findings.findIndex((other) => other.id === finding.id) === index);
}

/**
 * Every person and entry of nobody's, then every two entries of nobody's, of which a name key of one is inside a name key
 * of the other, in the order of `everyone`.
 */
function nameMatches(people: readonly PersonEntry[], unknown: readonly UnknownEntry[]): readonly Match[] {
  return [
    ...people.flatMap((person) => unknown.flatMap((other) => joining(person, other))),
    ...unknown.flatMap((earlier, index) => unknown.slice(index + 1).flatMap((later) => recording(earlier, later))),
  ];
}

/** The match of a person and an entry of nobody's, if any: giving the person every identifier of the entry. */
function joining(entry: PersonEntry, other: UnknownEntry): readonly Match[] {
  const { person, appearances } = entry;
  const keys = matchedKeys(
    namesOf([...person.identifiers, ...appearances.flatMap((appearance) => appearance.identifiers)]),
    namesOf(other.identifiers),
  );
  return keys === undefined
    ? []
    : [
        {
          between: [entry, other],
          finding: {
            rule: "name-inside",
            id: nameInsideId(...keys),
            changes: other.identifiers.map((identifier) => ({ kind: "add-identifier", person: person.id, identifier })),
          },
        },
      ];
}

/** The match of two entries of nobody's, if any: recording one person with the identifiers of both. */
function recording(earlier: UnknownEntry, later: UnknownEntry): readonly Match[] {
  const keys = matchedKeys(namesOf(earlier.identifiers), namesOf(later.identifiers));
  return keys === undefined
    ? []
    : [
        {
          between: [earlier, later],
          finding: {
            rule: "name-inside",
            id: nameInsideId(...keys),
            changes: [
              {
                kind: "record-person",
                person: {
                  id: proposedPersonId(earlier.identifiers[0]),
                  name: earlier.name ?? later.name ?? keys[0],
                  identifiers: [...earlier.identifiers, ...later.identifiers],
                },
              },
            ],
          },
        },
      ];
}

/** The first key of `left`, with the first key of `right`, of which one is inside the other, if any. */
function matchedKeys(left: readonly string[], right: readonly string[]): readonly [string, string] | undefined {
  return left.flatMap((one) =>
    right.filter((other) => inside(one, other) || inside(other, one)).map((other) => [one, other] as const),
  )[0];
}

/**
 * Whether the name key `inner` is inside `outer`: it has two words or more, and each is a word of `outer`, in the same
 * order, not necessarily side by side. `deposito central` is inside `deposito central materiais sul`; `central deposito`
 * is not, and a key of one word is inside nothing.
 */
export function inside(inner: string, outer: string): boolean {
  const words = inner.split(" ");
  let rest = outer.split(" ");
  return (
    words.length > 1 &&
    words.every((word) => {
      const at = rest.indexOf(word);
      rest = rest.slice(at + 1);
      return at !== -1;
    })
  );
}

/** The keys of the names among `identifiers`. */
function namesOf(identifiers: readonly Identifier[]): readonly string[] {
  return identifiers.flatMap((identifier) => (identifier.kind === "name" ? [identifier.value] : []));
}

/** The report with one more finding of `rule` counted under `field`. */
function counted(report: WhoIsWhoReport, field: "proposed" | "alreadyProposed", rule: WhoIsWhoRule): WhoIsWhoReport {
  return { ...report, [field]: { ...report[field], [rule]: report[field][rule] + 1 } };
}

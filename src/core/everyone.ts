import { type Appearance, knownAs } from "./appearances.ts";
import { type Identifier, type People, type Person, sameIdentifier } from "./people.ts";

/** At least one appearance. */
type Joined = readonly [Appearance, ...Appearance[]];

/**
 * One entry of everyone the business deals with: a person recorded, with the appearances that are theirs, maybe none;
 * an appearance whose identifiers more than one person holds, alone, with those people; or appearances that are
 * nobody's, joined by the identifiers they share, with all their identifiers, each once, in the order first met, and
 * the name to show for them, if any of them has one.
 */
export type Someone =
  | { readonly as: "person"; readonly person: Person; readonly appearances: readonly Appearance[] }
  | { readonly as: "ambiguous"; readonly people: readonly Person[]; readonly appearance: Appearance }
  | {
      readonly as: "unknown";
      readonly name: string | undefined;
      readonly identifiers: readonly [Identifier, ...Identifier[]];
      readonly appearances: Joined;
    };

/**
 * Everyone the business deals with, each of `appearances`, the list `appearancesOf` gives, in exactly one entry:
 *
 * - every person, in the order they were recorded, with the appearances `knownAs` gives them, in the order of the list;
 * - then each appearance `knownAs` finds ambiguous, alone with the people it names, in the order of the list;
 * - then the appearances that are nobody's, joined when they share an identifier, directly or through other appearances
 *   that are nobody's, each entry placed by its first appearance and its appearances in the order of the list. It is
 *   shown by the first name of its first appearance that has one: the chat, then the bank, then the documents, so the
 *   name the owner knows them by comes first.
 *
 * It decides nothing: an entry of nobody's is not a person until someone says so. Only appearances that are nobody's are
 * joined, so one is never joined to a person's through an identifier the person does not hold, such as the key of a
 * bank's name that a document read beside the person's tax number: saying they are the same is for a person to decide.
 */
export function everyone(people: People, appearances: readonly Appearance[]): readonly Someone[] {
  const known = appearances.map((appearance) => ({ appearance, ...knownAs(people, appearance) }));
  return [
    ...people.map(
      (person): Someone => ({
        as: "person",
        person,
        appearances: known.flatMap((each) => (each.as === "person" && each.person === person ? [each.appearance] : [])),
      }),
    ),
    ...known.flatMap((each): Someone[] =>
      each.as === "ambiguous" ? [{ as: "ambiguous", people: each.people, appearance: each.appearance }] : [],
    ),
    ...joined(known.flatMap((each) => (each.as === "nobody" ? [each.appearance] : []))).map(unknown),
  ];
}

/** The appearances joined by the identifiers they share, directly or through others, each by the first of them. */
function joined(appearances: readonly Appearance[]): readonly Joined[] {
  const entries: Joined[] = [];
  for (const [index, appearance] of appearances.entries()) {
    if (!entries.some((entry) => entry.includes(appearance))) {
      const reached = reachedFrom(appearances, appearance);
      entries.push([appearance, ...appearances.slice(index + 1).filter((other) => reached.has(other))]);
    }
  }
  return entries;
}

/** The appearances that share an identifier with `from`, directly or through others. */
function reachedFrom(appearances: readonly Appearance[], from: Appearance): ReadonlySet<Appearance> {
  const reached = new Set([from]);
  for (const one of reached) {
    for (const other of appearances) {
      if (shareIdentifier(one, other)) {
        reached.add(other);
      }
    }
  }
  return reached;
}

/** The entry of appearances that are nobody's. */
function unknown(appearances: Joined): Someone {
  return {
    as: "unknown",
    name: appearances.flatMap((appearance) => appearance.names)[0],
    identifiers: identifiersOf(appearances),
    appearances,
  };
}

/** The identifiers of the appearances, each once, in the order first met. */
function identifiersOf(appearances: Joined): readonly [Identifier, ...Identifier[]] {
  const identifiers: [Identifier, ...Identifier[]] = [appearances[0].identifiers[0]];
  for (const identifier of appearances.flatMap((appearance) => appearance.identifiers)) {
    if (!identifiers.some((each) => sameIdentifier(each, identifier))) {
      identifiers.push(identifier);
    }
  }
  return identifiers;
}

function shareIdentifier(left: Appearance, right: Appearance): boolean {
  return left.identifiers.some((one) => right.identifiers.some((other) => sameIdentifier(one, other)));
}

import type { Message } from "./conversation.ts";
import { ownSide } from "./ledger.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import { longestName } from "./reading.ts";

/**
 * One way a person or a company appears in what the product keeps: as the sender of chat messages, by the id its source
 * gives the sender, such as `5500000000001@s.whatsapp.net`; by the key of a name as a bank statement or a document
 * writes it (`nameKey`); or by a tax number, its 11 (CPF) or 14 (CNPJ) digits.
 */
export type Identifier =
  | { readonly kind: "chat-sender"; readonly source: Message["source"]; readonly value: string }
  | { readonly kind: "name" | "tax-number"; readonly value: string };

/**
 * A person or a company the business deals with: an id, the name shown for them, and the identifiers they appear under,
 * in the order they were given. Names alone cannot tell who is who, so an identifier is a person's only when someone
 * says so. The one record whose id is the business's own side, `ownSide`, is the business itself (`ownRecord`): its
 * name is what the business is called and its identifiers how the business appears in the bank and the documents; it is
 * recorded, given identifiers, renamed and taken out as any person is.
 */
export type Person = { readonly id: string; readonly name: string; readonly identifiers: readonly Identifier[] };

/** The people kept, in the order they were recorded. An identifier belongs to one of them at most. */
export type People = readonly Person[];

/**
 * Why a change to the people was refused: the person it names is not known, their id is a person's already, or their
 * name is blank or longer than `longestName`; an identifier is malformed; an
 * identifier given is held already, by the person named; an identifier to remove is not held by the person named; a
 * person to take out is no longer as they were recorded; or a person to rename no longer has the name the rename
 * replaces.
 */
export type PeopleRefusal =
  | {
      readonly reason: "unknown-person" | "repeated-person" | "malformed-name" | "person-changed" | "name-changed";
      readonly person: string;
    }
  | { readonly reason: "malformed-identifier"; readonly identifier: Identifier }
  | {
      readonly reason: "identifier-taken" | "identifier-not-held";
      readonly identifier: Identifier;
      readonly person: string;
    };

/** The words that only say what kind of company it is: limited, micro, individual micro, small, individual, anonymous. */
const companyKinds: readonly string[] = ["ltda", "me", "mei", "epp", "eireli", "sa"];

/**
 * `text` as names and jobs are compared whatever their case and accents: in lower case, as `toLowerCase` gives it with
 * no locale, decomposed (NFD) and without its combining marks, so without its accents.
 */
export function folded(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

/**
 * What stays the same across the ways a name is written. The name `folded`, so in lower case and without its accents;
 * cut into words at every character that is not a letter or a digit; without the words that close it to say what kind of company it is, `ltda`, `me`,
 * `mei`, `epp`, `eireli` and `sa`, and `s` followed by `a`, which is `S/A` or `S.A.` written apart, taken away from the
 * end for as long as one closes it (`ACME LTDA - ME` is `acme`); unless those are all its words, which are then kept;
 * and the words joined by one space. Such words at the start or in the middle stay: `Sá Carvalho Ltda` is `sa
 * carvalho`, and `João Sá Carvalho` is `joao sa carvalho`. A known limit: a name that ends in the surname Sá loses it,
 * `Maria Sá` is `maria`, because a bank statement writes it `MARIA SA` and that cannot be told from a company; a person,
 * not the key, decides who is who. A name with no letter or digit has no key. The key of a key is itself.
 */
export function nameKey(name: string): string | undefined {
  const words = folded(name)
    .split(/[^\p{L}\p{N}]/u)
    .filter((word) => word !== "");
  if (words.length === 0) {
    return undefined;
  }
  const kept = unclosed(words);
  return (kept.length === 0 ? words : kept).join(" ");
}

/** The words without those that close them to say what kind of company it is, taken away from the end. */
function unclosed(words: readonly string[]): readonly string[] {
  const last = words.at(-1);
  if (last !== undefined && companyKinds.includes(last)) {
    return unclosed(words.slice(0, -1));
  }
  if (last === "a" && words.at(-2) === "s") {
    return unclosed(words.slice(0, -2));
  }
  return words;
}

/**
 * Records a person with the identifiers given, in order, the business's own record (`ownSide`) as any other. Refused
 * when their id is a person's already; when their name is blank or longer than `longestName`; or when one of the
 * identifiers would be refused by `addIdentifier`, also when it comes twice.
 */
export function recordPerson(people: People, person: Person): Outcome<People, PeopleRefusal> {
  if (people.some((each) => each.id === person.id)) {
    return refused({ reason: "repeated-person", person: person.id });
  }
  if (!isName(person.name)) {
    return refused({ reason: "malformed-name", person: person.id });
  }
  return person.identifiers.reduce<Outcome<People, PeopleRefusal>>(
    (outcome, identifier) => (outcome.ok ? addIdentifier(outcome.value, person.id, identifier) : outcome),
    accepted([...people, { ...person, identifiers: [] }]),
  );
}

/**
 * Gives a person one more identifier, after those they have. Refused when the person is not known, when the identifier
 * is malformed, or when someone holds it already, that person too: a name's must be its own key, a tax number 11 or 14
 * digits, and a chat sender's id not blank.
 */
export function addIdentifier(people: People, id: string, identifier: Identifier): Outcome<People, PeopleRefusal> {
  return changed(people, id, (person) => {
    if (!isIdentifier(identifier)) {
      return refused({ reason: "malformed-identifier", identifier });
    }
    const holder = personOf(people, identifier);
    return holder === undefined
      ? accepted({ ...person, identifiers: [...person.identifiers, identifier] })
      : refused({ reason: "identifier-taken", identifier, person: holder.id });
  });
}

/**
 * Takes an identifier away from the person who was given it by mistake, so it can be given to another. Refused when the
 * person is not known or does not hold it.
 */
export function removeIdentifier(people: People, id: string, identifier: Identifier): Outcome<People, PeopleRefusal> {
  return changed(people, id, (person) =>
    person.identifiers.some((each) => sameIdentifier(each, identifier))
      ? accepted({ ...person, identifiers: person.identifiers.filter((each) => !sameIdentifier(each, identifier)) })
      : refused({ reason: "identifier-not-held", identifier, person: id }),
  );
}

/** Gives a person another name to be shown by. Refused when the person is not known or the name is malformed. */
export function renamePerson(people: People, id: string, name: string): Outcome<People, PeopleRefusal> {
  return changed(people, id, (person) =>
    isName(name) ? accepted({ ...person, name }) : refused({ reason: "malformed-name", person: id }),
  );
}

/**
 * Gives a person another name, `name`, in place of `replaces`, the name they have: as `renamePerson` does, but refused
 * first, whatever the new name, when the person kept no longer has exactly that name, since another rename came between.
 */
export function renameFrom(people: People, id: string, replaces: string, name: string): Outcome<People, PeopleRefusal> {
  const kept = people.find((each) => each.id === id);
  return kept !== undefined && kept.name !== replaces
    ? refused({ reason: "name-changed", person: id })
    : renamePerson(people, id, name);
}

/**
 * Takes out the person recorded as `person`, as undoing the decision that recorded them does. Refused when nobody has
 * their id, or when the person kept is no longer exactly `person`: renamed since, or holding other identifiers, fewer,
 * more or in another order.
 */
export function removePerson(people: People, person: Person): Outcome<People, PeopleRefusal> {
  const kept = people.find((each) => each.id === person.id);
  if (kept === undefined) {
    return refused({ reason: "unknown-person", person: person.id });
  }
  const same =
    kept.name === person.name &&
    kept.identifiers.length === person.identifiers.length &&
    kept.identifiers.every((identifier, index) => {
      const recorded = person.identifiers[index];
      return recorded !== undefined && sameIdentifier(identifier, recorded);
    });
  return same
    ? accepted(people.filter((each) => each !== kept))
    : refused({ reason: "person-changed", person: person.id });
}

/** The business's own record: the person of `people` whose id is the business's own side, `ownSide`, if one is kept. */
export function ownRecord(people: People): Person | undefined {
  return people.find(({ id }) => id === ownSide);
}

/** The person who holds `identifier`, if anyone does. */
export function personOf(people: People, identifier: Identifier): Person | undefined {
  return people.find((person) => person.identifiers.some((each) => sameIdentifier(each, identifier)));
}

/** Whether two identifiers are the same: of the same kind and value, and for a chat sender of the same source. */
export function sameIdentifier(left: Identifier, right: Identifier): boolean {
  return left.kind === right.kind && left.value === right.value && sourceOf(left) === sourceOf(right);
}

/** The people with the person `id` as `change` makes them, or why not. */
function changed(
  people: People,
  id: string,
  change: (person: Person) => Outcome<Person, PeopleRefusal>,
): Outcome<People, PeopleRefusal> {
  const person = people.find((each) => each.id === id);
  if (person === undefined) {
    return refused({ reason: "unknown-person", person: id });
  }
  const outcome = change(person);
  return outcome.ok ? accepted(people.map((each) => (each === person ? outcome.value : each))) : outcome;
}

function isName(name: string): boolean {
  return name.trim() !== "" && name.length <= longestName;
}

function isIdentifier(identifier: Identifier): boolean {
  switch (identifier.kind) {
    case "chat-sender":
      return identifier.value.trim() !== "";
    case "name":
      return nameKey(identifier.value) === identifier.value;
    case "tax-number":
      return /^(\d{11}|\d{14})$/.test(identifier.value);
  }
}

function sourceOf(identifier: Identifier): Message["source"] | undefined {
  return identifier.kind === "chat-sender" ? identifier.source : undefined;
}

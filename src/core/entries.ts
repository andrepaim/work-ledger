import { type Appearance, bankAppearances, partyIdentifier } from "./appearances.ts";
import type { Bank, Movement } from "./bank.ts";
import { dayIn, type Period } from "./days.ts";
import { everyone, type Someone } from "./everyone.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import { ownSide } from "./ledger.ts";
import { type Centavos, sum } from "./money.ts";
import { type MoneyMoved, moneyMoved, moneyOf, type OwnerSaid } from "./money-moved.ts";
import { type Identifier, nameKey, type People, sameIdentifier } from "./people.ts";
import type { Waiting } from "./review.ts";
import { identifierFields } from "./who-is-who.ts";

// The entries of `everyone` as the list of people and one entry's page use them: the key that is each one's identity,
// what each holds, where it appears and how often, the order of the list and its filters, an entry's money at the bank,
// its documents and the questions of who is who that touch it. Nothing here decides who is who.

/**
 * Where and how often an entry appears: in the chat, how many messages and the instants of the first and the last; at
 * the bank, how many movements, how much came in from them and went out to them, and the instant of the last; and the
 * files of the documents read in which they are a party, each once, in the order of their appearances. Each place is
 * `undefined`, or the files none, when the entry does not appear there.
 */
export type Seen = {
  readonly chat: { readonly messages: number; readonly first: string; readonly last: string } | undefined;
  readonly bank:
    | { readonly movements: number; readonly cameIn: Centavos; readonly wentOut: Centavos; readonly last: string }
    | undefined;
  readonly files: readonly string[];
};

/** What the list of people may be filtered by: the people recorded, or where entries appear. */
export const entryFilters = ["people", "chat", "documents", "bank"] as const;
export type EntryFilter = (typeof entryFilters)[number];

/** A file of the documents read in which an entry is a party, and as which. */
export type DocumentRole = { readonly file: string; readonly asReceiver: boolean; readonly asPayer: boolean };

/**
 * The key of an entry, its identity among the entries, which holds names and identifiers: `p:` and the id of a person
 * recorded; `n:` and the JSON of the first identifier of an entry of nobody's; `a:` and the JSON of the identifier an
 * ambiguous appearance is listed under; each identifier's fields in the order kind, source, value. Among the entries `everyone` makes of the appearances
 * `appearancesOf` gives, no two have the same key: two people have two ids, two entries of nobody's share no
 * identifier, and an ambiguous appearance is always of the documents, each listed under an identifier of its own.
 */
export function keyOf(entry: Someone): string {
  switch (entry.as) {
    case "person":
      return `p:${entry.person.id}`;
    case "unknown":
      return `n:${JSON.stringify(entry.identifiers[0], identifierFields)}`;
    case "ambiguous":
      return `a:${JSON.stringify(entry.appearance.identifiers[0], identifierFields)}`;
  }
}

/**
 * Whether `entry` is the business's own: the entry of its own record (`ownRecord`), a person's whose id is `ownSide`,
 * whose key is `p:` and that id, with the appearances its identifiers gather. It is not someone the business deals
 * with, so the list of people leaves it out.
 */
export function isOwnEntry(entry: Someone): boolean {
  return entry.as === "person" && entry.person.id === ownSide;
}

/** The appearances of an entry: a person's, maybe none; an ambiguous one alone; or those joined as nobody's. */
export function appearancesIn(entry: Someone): readonly Appearance[] {
  return entry.as === "ambiguous" ? [entry.appearance] : entry.appearances;
}

/**
 * The identifiers of an entry: those a person holds, those of an ambiguous appearance, or those of the appearances
 * joined as nobody's.
 */
export function identifiersIn(entry: Someone): readonly Identifier[] {
  switch (entry.as) {
    case "person":
      return entry.person.identifiers;
    case "ambiguous":
      return entry.appearance.identifiers;
    case "unknown":
      return entry.identifiers;
  }
}

/**
 * The name an entry is shown by: a person's; an ambiguous appearance's first name; or the name `everyone` gives an
 * entry of nobody's; `undefined` when it has none.
 */
export function nameOf(entry: Someone): string | undefined {
  switch (entry.as) {
    case "person":
      return entry.person.name;
    case "ambiguous":
      return entry.appearance.names[0];
    case "unknown":
      return entry.name;
  }
}

/**
 * The first of `entries` that holds `identifier`, among the identifiers `identifiersIn` gives, if any. A chat sender's
 * is held by a person or by an entry of nobody's, never by an ambiguous appearance, which is always of the documents.
 */
export function entryHolding(entries: readonly Someone[], identifier: Identifier): Someone | undefined {
  return entries.find((entry) => identifiersIn(entry).some((each) => sameIdentifier(each, identifier)));
}

/** Where and how often `entry` appears, adding up its appearances of each place. */
export function seenOf(entry: Someone): Seen {
  const appearances = appearancesIn(entry);
  const chat = appearances.flatMap((each) => (each.in === "chat" ? [each] : []));
  const bank = appearances.flatMap((each) => (each.in === "bank" ? [each] : []));
  const files = appearances.flatMap((each) => (each.in === "documents" ? each.files : []));
  return {
    chat:
      chat.length === 0
        ? undefined
        : {
            messages: chat.reduce((count, each) => count + each.messages, 0),
            first: earliest(chat.map((each) => each.first)),
            last: latest(chat.map((each) => each.last)),
          },
    bank:
      bank.length === 0
        ? undefined
        : {
            movements: bank.reduce((count, each) => count + each.movements, 0),
            cameIn: sum(bank.map((each) => each.cameIn)),
            wentOut: sum(bank.map((each) => each.wentOut)),
            last: latest(bank.map((each) => each.last)),
          },
    files: files.filter((file, index) => files.indexOf(file) === index),
  };
}

/**
 * The most recent day, in `zone`, on which `entry` appears in the chat or at the bank, `YYYY-MM-DD`, by the last instant
 * of each; `undefined` when it appears in neither.
 */
export function lastDay(entry: Someone, zone: string): string | undefined {
  const { chat, bank } = seenOf(entry);
  const days = [chat?.last, bank?.last].flatMap((instant) => (instant === undefined ? [] : [dayIn(instant, zone)]));
  return days.toSorted().at(-1);
}

/**
 * Whether the list filtered by `filter` lists `entry`: a person recorded; one that appears in the chat; one that appears
 * in the documents; or one that appears somewhere and only at the bank.
 */
export function listedIn(entry: Someone, filter: EntryFilter): boolean {
  const places = appearancesIn(entry).map((appearance) => appearance.in);
  switch (filter) {
    case "people":
      return entry.as === "person";
    case "chat":
    case "documents":
      return places.includes(filter);
    case "bank":
      return places.length > 0 && places.every((place) => place === "bank");
  }
}

/**
 * The entries in the order of the list of people: the people recorded first, in the order given; then the others,
 * those that appear in the chat first, then those that appear in the documents, then the rest, who appear only at the
 * bank; within each, the money that moved with them at the bank, in and out added, largest first, then by their name,
 * as `localeCompare` orders it for `pt-BR`, those with no name after those with one, then in the order given.
 */
export function inListOrder(entries: readonly Someone[]): readonly Someone[] {
  const moved = (entry: Someone) => {
    const { bank } = seenOf(entry);
    return bank === undefined ? 0 : bank.cameIn + bank.wentOut;
  };
  const byName = (left: string | undefined, right: string | undefined) =>
    Number(left === undefined) - Number(right === undefined) || String(left).localeCompare(String(right), "pt-BR");
  return [
    ...entries.filter((entry) => entry.as === "person"),
    ...entries
      .filter((entry) => entry.as !== "person")
      .toSorted(
        (left, right) =>
          placeOf(left) - placeOf(right) || moved(right) - moved(left) || byName(nameOf(left), nameOf(right)),
      ),
  ];
}

/** The group of the list an entry that is not a person falls in: the chat, the documents, or only the bank. */
function placeOf(entry: Someone): number {
  const groups = ["chat", "documents"] as const;
  const at = groups.findIndex((place) => listedIn(entry, place));
  return at === -1 ? groups.length : at;
}

/**
 * The money that moved with `entry` at the bank in `period`, or ever when there is none, as `moneyMoved` gives it for
 * `zone` and what the owner said (`ownerSaid`): the entry's movements (`movementOf`), newest first, with what they add
 * up to, what counts apart from what moved between the owner's own accounts.
 */
export function moneyWith(
  bank: Bank,
  entry: Someone,
  period: Period | undefined,
  zone: string,
  ownerSaid: OwnerSaid,
): MoneyMoved {
  const of = movementOf(entry);
  return moneyOf(moneyMoved(bank, period, zone, ownerSaid).rows.filter(({ movement }) => of(movement)));
}

/**
 * Whether a movement of the bank is one of `entry`'s: its counterparty's name has the key that one of the entry's
 * appearances at the bank is listed under. For a person and an entry of nobody's these are exactly the movements whose
 * counterparty's key is one of its identifiers; an ambiguous appearance, always of the documents, has none.
 */
function movementOf(entry: Someone): (movement: Movement) => boolean {
  const keys = appearancesIn(entry)
    .filter((appearance) => appearance.in === "bank")
    .map((appearance) => appearance.identifiers[0].value);
  return ({ counterparty }) => counterparty !== undefined && keys.some((key) => key === nameKey(counterparty));
}

/**
 * What the owner said of the movements of `bank`, given `people`: that a movement's other side is the business itself
 * when it is one of the movements (`movementOf`) of the entry of the business's own record (`isOwnEntry`) among
 * everyone; of none, when there is no own record. Only an entry's appearances at the bank tell its movements, so
 * everyone is worked out from those alone (`bankAppearances`).
 */
export function ownerSaid(people: People, bank: Bank): OwnerSaid {
  const own = everyone(people, bankAppearances(bank)).filter(isOwnEntry).map(movementOf);
  return (movement) => own.some((of) => of(movement));
}

/**
 * The files of the documents read in which `entry` is a party, in the order `seenOf` gives, each with whether it is the
 * receiver, the payer or both: a party is the entry when the identifier it appears under, `partyIdentifier`, is one that
 * an appearance of the entry is listed under, which for the appearances `appearancesOf` gives is one of the documents.
 * A file whose reading is not kept as read is left out.
 */
export function documentRoles(entry: Someone, readings: readonly ReadingRecord[]): readonly DocumentRole[] {
  const parties = appearancesIn(entry).map((appearance) => appearance.identifiers[0]);
  const isEntry = (party: Parameters<typeof partyIdentifier>[0]) => {
    const identifier = partyIdentifier(party);
    return identifier !== undefined && parties.some((each) => sameIdentifier(each, identifier));
  };
  return seenOf(entry).files.flatMap((file) => {
    const record = readings.find((each) => each.hash === file);
    return record?.state === "read"
      ? [{ file, asReceiver: isEntry(record.reading.receiver), asPayer: isEntry(record.reading.payer) }]
      : [];
  });
}

/**
 * The questions of who is who among `waiting` that touch `entry`, in their order: those one of whose appearances is one
 * of the entry's, the same place under the same identifier, and, for a person, those whose person is them, by their id:
 * a new person proposed under it, or someone an identifier is proposed for; for the business's own record, those that
 * say something is the business's own too.
 */
export function touching(waiting: readonly Waiting[], entry: Someone): readonly Waiting[] {
  const mine = appearancesIn(entry);
  const person = entry.as === "person" ? entry.person.id : undefined;
  const shared = (appearances: readonly Appearance[]) =>
    appearances.some((one) =>
      mine.some((other) => one.in === other.in && sameIdentifier(one.identifiers[0], other.identifiers[0])),
    );
  return waiting.filter(({ question }) => {
    switch (question.as) {
      case "new-person":
        return question.person.id === person || shared(question.appearances);
      case "identifiers":
        return question.person === person || shared(question.appearances);
      case "mine":
        return person === ownSide || shared(question.appearances);
      default:
        return false;
    }
  });
}

/**
 * The earliest of some instants, at least one, of the form the source writes them in, so that their order as text is
 * their order in time.
 */
function earliest(instants: readonly string[]): string {
  return String(instants.toSorted()[0]);
}

/** The latest of some instants, at least one, of one form. */
function latest(instants: readonly string[]): string {
  return String(instants.toSorted().at(-1));
}

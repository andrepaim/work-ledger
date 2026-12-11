import type { Bank, Movement } from "./bank.ts";
import type { Conversations, Message } from "./conversation.ts";
import type { ReadingRecord } from "./kept-readings.ts";
import { type Centavos, sum } from "./money.ts";
import { type Identifier, nameKey, type People, type Person, sameIdentifier } from "./people.ts";
import type { Field, Party as ReadParty } from "./reading.ts";

/** The identifiers of an appearance: the first is the one it is listed under. */
type Identifiers = readonly [Identifier, ...Identifier[]];

/**
 * Someone as they appear in one place, once per way of appearing there, with the identifiers they appear under:
 *
 * - in the chat, as a sender's id: the names the source showed for them, each once, the most recent first; how many of
 *   their messages are still in their conversations; the instants of the first and the last; and the conversations,
 *   in the order of their first message there;
 * - in the bank, as the key of a counterparty's name: the texts it was written as, each once, in the order of their
 *   dates; how many movements the bank still brings; how much came in from them and went out to them; and the dates of
 *   the first and the last, as the bank gives them;
 * - in the documents read, as the tax number of a receiver or a payer when it was read, else as the key of the name
 *   read: the names read, each once, in the order the readings were kept; the tax number, if any; how many times as the
 *   receiver and as the payer; and the files, by the SHA-256 of their content, each once. Under a tax number the key of
 *   each name read with it is one more identifier.
 */
export type Appearance =
  | {
      readonly in: "chat";
      readonly identifiers: Identifiers;
      readonly names: readonly string[];
      readonly messages: number;
      readonly first: string;
      readonly last: string;
      readonly conversations: readonly string[];
    }
  | {
      readonly in: "bank";
      readonly identifiers: Identifiers;
      readonly names: readonly string[];
      readonly movements: number;
      readonly cameIn: Centavos;
      readonly wentOut: Centavos;
      readonly first: string;
      readonly last: string;
    }
  | {
      readonly in: "documents";
      readonly identifiers: Identifiers;
      readonly names: readonly string[];
      readonly taxNumber: string | undefined;
      readonly asReceiver: number;
      readonly asPayer: number;
      readonly files: readonly string[];
    };

/**
 * Everyone who appears in what is kept, and what has no identity, counted apart: the messages of senders with no id;
 * the movements with no counterparty or one whose name has no key; and the receivers and payers of the documents read
 * with neither a tax number nor a name with a key read.
 */
export type Appearances = {
  readonly appearances: readonly Appearance[];
  readonly unidentified: { readonly messages: number; readonly movements: number; readonly parties: number };
};

/**
 * Whom an appearance belongs to: nobody, when no one holds any of its identifiers; the person who holds one or more of
 * them; or, when they are held by more than one person, those people, in the order they were recorded.
 */
export type KnownAs =
  | { readonly as: "nobody" }
  | { readonly as: "person"; readonly person: Person }
  | { readonly as: "ambiguous"; readonly people: readonly Person[] };

/** A party of a document read: the file, as which party, its name when it was read, and the identifier it is under. */
type Party = {
  readonly hash: string;
  readonly role: "receiver" | "payer";
  readonly name: string | undefined;
  readonly under: Identifier | undefined;
};

/** What was found under each identifier, in the order first found, and how many had none. */
type Groups<Entry> = {
  readonly groups: readonly { readonly under: Identifier; readonly entries: readonly [Entry, ...Entry[]] }[];
  readonly unidentified: number;
};

/**
 * Everyone who appears in the conversations, the bank and the readings kept: in the chat, the senders of the messages
 * still in their conversations that the owner did not send; in the bank, the counterparties of the movements it still
 * brings; and in the documents, the receivers and payers of the readings that were read. They come in a fixed order:
 * the chat, then the bank, then the documents; within each the most frequent first, by messages, movements, or times
 * as receiver and payer together; then by the value of the identifier they are listed under, as `localeCompare` orders
 * it; and those still alike in the order the records first show them. Nothing here says two appearances are the same
 * person: a person says that.
 */
export function appearancesOf(
  conversations: Conversations,
  bank: Bank,
  readings: readonly ReadingRecord[],
): Appearances {
  const chat = inChat(conversations);
  const banked = inBank(bank);
  const documents = inDocuments(readings);
  return {
    appearances: [...ordered(chat.appearances), ...ordered(banked.appearances), ...ordered(documents.appearances)],
    unidentified: { messages: chat.unidentified, movements: banked.unidentified, parties: documents.unidentified },
  };
}

/**
 * The appearances at the bank alone, those `appearancesOf` gives of `bank` whatever the conversations and the readings,
 * in the order first found: the bank's movements are told by them alone.
 */
export function bankAppearances(bank: Bank): readonly Appearance[] {
  return inBank(bank).appearances;
}

/** The person an appearance belongs to, by the people who hold its identifiers. */
export function knownAs(people: People, appearance: Pick<Appearance, "identifiers">): KnownAs {
  const holders = people.filter((person) =>
    person.identifiers.some((held) => appearance.identifiers.some((each) => sameIdentifier(held, each))),
  );
  const [person, ...others] = holders;
  if (person === undefined) {
    return { as: "nobody" };
  }
  return others.length === 0 ? { as: "person", person } : { as: "ambiguous", people: holders };
}

function inChat(conversations: Conversations) {
  const messages = conversations.observations
    .filter(({ message, missingSince }) => missingSince === undefined && !message.fromOwner)
    .map(({ message }) => message)
    .toSorted((left, right) => left.at.localeCompare(right.at));
  const { groups, unidentified } = grouped(messages, (message: Message): Identifier | undefined =>
    message.sender === undefined ? undefined : { kind: "chat-sender", source: message.source, value: message.sender },
  );
  return {
    unidentified,
    appearances: groups.map(({ under, entries }) => {
      const [first, last] = ends(entries);
      return {
        in: "chat",
        identifiers: [under],
        names: distinct(entries.toReversed().flatMap((message) => message.senderName ?? [])),
        messages: entries.length,
        first: first.at,
        last: last.at,
        conversations: distinct(entries.map((message) => message.conversation)),
      } as const;
    }),
  };
}

function inBank(bank: Bank) {
  const movements = bank.observations
    .filter(({ missingSince }) => missingSince === undefined)
    .map(({ movement }) => movement)
    .toSorted((left, right) => left.date.localeCompare(right.date));
  const { groups, unidentified } = grouped(movements, (movement: Movement) => underName(movement.counterparty));
  return {
    unidentified,
    appearances: groups.map(({ under, entries }) => {
      const [first, last] = ends(entries);
      const amounts = (direction: Movement["direction"]) =>
        sum(entries.filter((movement) => movement.direction === direction).map((movement) => movement.amount));
      return {
        in: "bank",
        identifiers: [under],
        names: distinct(entries.flatMap((movement) => movement.counterparty ?? [])),
        movements: entries.length,
        cameIn: amounts("in"),
        wentOut: amounts("out"),
        first: first.date,
        last: last.date,
      } as const;
    }),
  };
}

function inDocuments(readings: readonly ReadingRecord[]) {
  const parties = readings.flatMap((record) =>
    record.state === "read"
      ? (["receiver", "payer"] as const).map(
          (role): Party => ({
            hash: record.hash,
            role,
            name: whenRead(record.reading[role].name),
            under: partyIdentifier(record.reading[role]),
          }),
        )
      : [],
  );
  const { groups, unidentified } = grouped(parties, (party: Party) => party.under);
  return {
    unidentified,
    appearances: groups.map(({ under, entries }) => {
      const byTax = under.kind === "tax-number";
      const keys = byTax ? entries.flatMap((party) => underName(party.name) ?? []) : [];
      return {
        in: "documents",
        identifiers: [
          under,
          ...keys.filter((key, index) => keys.findIndex((other) => sameIdentifier(other, key)) === index),
        ],
        names: distinct(entries.flatMap((party) => party.name ?? [])),
        taxNumber: byTax ? under.value : undefined,
        asReceiver: entries.filter((party) => party.role === "receiver").length,
        asPayer: entries.filter((party) => party.role === "payer").length,
        files: distinct(entries.map((party) => party.hash)),
      } as const;
    }),
  };
}

/** The entries under each identifier `under` gives, in the order first found, and how many it gives none. */
function grouped<Entry>(entries: readonly Entry[], under: (entry: Entry) => Identifier | undefined): Groups<Entry> {
  const groups = new Map<string, { readonly under: Identifier; readonly entries: [Entry, ...Entry[]] }>();
  let unidentified = 0;
  for (const entry of entries) {
    const identifier = under(entry);
    if (identifier === undefined) {
      unidentified += 1;
    } else {
      const key = JSON.stringify(identifier);
      const group = groups.get(key);
      if (group === undefined) {
        groups.set(key, { under: identifier, entries: [entry] });
      } else {
        group.entries.push(entry);
      }
    }
  }
  return { groups: [...groups.values()], unidentified };
}

/** The appearances of one place in the order `appearancesOf` gives. */
function ordered<Kind extends Appearance>(appearances: readonly Kind[]): readonly Kind[] {
  return appearances.toSorted(
    (left, right) => often(right) - often(left) || left.identifiers[0].value.localeCompare(right.identifiers[0].value),
  );
}

/** How often someone appears in a place: by messages, movements, or times as receiver and payer together. */
function often(appearance: Appearance): number {
  switch (appearance.in) {
    case "chat":
      return appearance.messages;
    case "bank":
      return appearance.movements;
    case "documents":
      return appearance.asReceiver + appearance.asPayer;
  }
}

/**
 * The identifier a receiver or a payer of a reading appears under in the documents: its tax number when it was read,
 * else the key of its name when the name was read and has one, else none.
 */
export function partyIdentifier(party: ReadParty): Identifier | undefined {
  const taxNumber = whenRead(party.taxNumber);
  return taxNumber === undefined ? underName(whenRead(party.name)) : { kind: "tax-number", value: taxNumber };
}

/**
 * The identifier of a name as a statement or a document writes it, when it was written and has a key: a counterparty of
 * the bank appears under it.
 */
export function underName(name: string | undefined): Identifier | undefined {
  const key = name === undefined ? undefined : nameKey(name);
  return key === undefined ? undefined : { kind: "name", value: key };
}

function whenRead(field: Field<string>): string | undefined {
  return field.state === "read" ? field.value : undefined;
}

/** The first and the last of entries that hold at least one. */
function ends<Entry>(entries: readonly [Entry, ...Entry[]]): readonly [Entry, Entry] {
  return [entries[0], entries.reduce((_, entry) => entry)];
}

function distinct(values: readonly string[]): readonly string[] {
  return values.filter((value, index) => values.indexOf(value) === index);
}

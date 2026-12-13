import { entryFilters, keyOf } from "../core/entries.ts";
import type { Someone } from "../core/everyone.ts";
import type { Person } from "../core/people.ts";
import { addressCode, coded } from "./address-code.ts";

// The addresses of Pessoas, read and written: the list at `/pessoas`, what it lists in `mostrar`, read by its first
// value, a filter of the entries or `saldo`, the people with something open with the business, and, just after an entry was said to be the business's own, `feito=sou-eu`, nothing else in the address being
// read; and one entry at `/pessoas/` and the code of its key, and, for a
// person just registered, `feito=registrada`, just renamed, `feito=nome`, with an agreement just recorded,
// `feito=combinado`, or with a payment just said of one, `feito=ligado`. A key holds names and identifiers, and is never shown, not even in an address.

/**
 * What the list may list besides everyone: a filter of the entries (`EntryFilter`), or `balance`, the people recorded
 * with something open with the business, either way.
 */
export const peopleFilters = [...entryFilters, "balance"] as const;

/** One of `peopleFilters`. */
export type PeopleFilter = (typeof peopleFilters)[number];

/** Each filter of the list, as the address names it. */
const filterNames: Readonly<Record<PeopleFilter, string>> = {
  people: "registradas",
  chat: "conversa",
  documents: "documentos",
  bank: "banco",
  balance: "saldo",
};

/** What `search`, the query of the list's address, asks it to list: one of its filters, or everyone when it names none. */
export function peopleFilterOf(search: string): PeopleFilter | undefined {
  const asked = new URLSearchParams(search).get("mostrar");
  return peopleFilters.find((filter) => filterNames[filter] === asked);
}

/** The word of `feito` that says, on the list, that an entry was just said to be the business's own. */
const ownedWord = "sou-eu";

/** The address of the list of everyone saying that an entry was just said to be the business's own. */
export const ownedAddress = `/pessoas?feito=${ownedWord}`;

/** Whether `search`, the query of the list's address, says, by its first `feito`, that an entry was just said to be the business's own. */
export function ownedDoneOf(search: string): boolean {
  return new URLSearchParams(search).get("feito") === ownedWord;
}

/** The address of the list under `filter`, or of everyone when there is none. */
export function peopleAddress(filter: PeopleFilter | undefined): string {
  return filter === undefined ? "/pessoas" : `/pessoas?mostrar=${filterNames[filter]}`;
}

/** The address of the page of `entry`: `/pessoas/` and the code of its key. */
export function entryPath(entry: Someone): string {
  return `/pessoas/${addressCode(keyOf(entry))}`;
}

/** The first of `entries`, in their order, whose code, the code of its key, is `code`, if any. */
export function entryCoded(entries: readonly Someone[], code: string): Someone | undefined {
  return coded(entries, code, keyOf);
}

/**
 * What an entry's page may say was just done from it: the person registered, renamed, an agreement recorded, or a
 * payment said of one.
 */
const entryDones = ["registered", "renamed", "agreed", "settled", "cash"] as const;

/** One of `entryDones`. */
export type EntryDone = (typeof entryDones)[number];

/** The word of `feito` that says what was just done from an entry's page. */
const doneWords: Readonly<Record<EntryDone, string>> = {
  registered: "registrada",
  renamed: "nome",
  agreed: "combinado",
  settled: "ligado",
  cash: "dinheiro",
};

/** The address of the page of `person`, recorded: the address of their entry. */
export function personPath(person: Person): string {
  return entryPath({ as: "person", person, appearances: [] });
}

/** The address of the page of `person`, recorded, saying they were just registered: `feito=registrada`. */
export function registeredAddress(person: Person): string {
  return `${personPath(person)}?feito=${doneWords.registered}`;
}

/**
 * The address of the entry whose code is `code`, `/pessoas/` and the code, saying the person was just renamed,
 * `feito=nome`, when `renamed` says so.
 */
export function renamedAddress(code: string, renamed: boolean): string {
  return `/pessoas/${code}${renamed ? `?feito=${doneWords.renamed}` : ""}`;
}

/** The address of the entry whose code is `code`, `/pessoas/` and the code, saying an agreement was just recorded. */
export function agreedAddress(code: string): string {
  return `/pessoas/${code}?feito=${doneWords.agreed}`;
}

/**
 * The address of the entry whose code is `code`, `/pessoas/` and the code, saying a payment was just said of one of the
 * person's agreements.
 */
export function settledAddress(code: string): string {
  return `/pessoas/${code}?feito=${doneWords.settled}`;
}

/** The person after recording cash, with the undo link for that decision. */
export function cashAddress(code: string): string {
  return `/pessoas/${code}?feito=${doneWords.cash}`;
}

/** What `search`, the query of an entry's address, says, by its first `feito`, was just done from it; nothing else. */
export function entryDoneOf(search: string): EntryDone | undefined {
  const asked = new URLSearchParams(search).get("feito");
  return entryDones.find((done) => doneWords[done] === asked);
}

/** A person's statement uses the same code as their entry. */
export function statementPath(entry: Someone): string {
  return `/extrato/${addressCode(keyOf(entry))}`;
}

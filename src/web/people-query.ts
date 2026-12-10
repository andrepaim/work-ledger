import { type EntryFilter, entryFilters, keyOf } from "../core/entries.ts";
import type { Someone } from "../core/everyone.ts";

// The addresses of Pessoas, read and written: the list at `/pessoas`, what it lists in `mostrar`, read by its first
// value, nothing else in the address being read; and one entry at `/pessoas/` and its key. A key is an address only,
// never shown as text.

/** What the list may list besides everyone, as the address names it. */
const filterNames: Readonly<Record<EntryFilter, string>> = {
  people: "registradas",
  chat: "conversa",
  documents: "documentos",
  bank: "banco",
};

/** What `search`, the query of the list's address, asks it to list: one of its filters, or everyone when it names none. */
export function peopleFilterOf(search: string): EntryFilter | undefined {
  const asked = new URLSearchParams(search).get("mostrar");
  return entryFilters.find((filter) => filterNames[filter] === asked);
}

/** The address of the list under `filter`, or of everyone when there is none. */
export function peopleAddress(filter: EntryFilter | undefined): string {
  return filter === undefined ? "/pessoas" : `/pessoas?mostrar=${filterNames[filter]}`;
}

/** The address of the page of `entry`: `/pessoas/` and its key through `encodeURIComponent`, to be escaped as any. */
export function entryPath(entry: Someone): string {
  return `/pessoas/${encodeURIComponent(keyOf(entry))}`;
}

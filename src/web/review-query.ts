import { type WaitingKind, waitingKinds } from "../core/waiting.ts";

// The address of A conferir, read and written: the queue at `/conferir`, one proposal of it at `/conferir/<id>`, what
// it lists in `tipo` and the proposal just decided in `feito`, each read by its first value. Nothing else in the address
// is read.

/** What A conferir may list besides every kind that waits: one kind of decision that waits, or what was decided. */
export type ReviewFilter = WaitingKind | "decided";

/** What A conferir lists, as the address names it. */
const filterNames: Readonly<Record<ReviewFilter, string>> = {
  items: "itens",
  people: "pessoas",
  relinks: "religar",
  others: "outras",
  decided: "decididas",
};

/**
 * What `search`, the query of the page's address, asks A conferir to list: a kind of decision that waits, what was
 * decided, or every kind that waits when it names none.
 */
export function reviewFilterOf(search: string): ReviewFilter | undefined {
  const asked = new URLSearchParams(search).get("tipo");
  return [...waitingKinds, "decided" as const].find((filter) => filterNames[filter] === asked);
}

/** The id of the proposal `search`, the query of the page's address, says was just decided, if it names one. */
export function reviewDoneOf(search: string): string | undefined {
  return new URLSearchParams(search).get("feito") ?? undefined;
}

/**
 * The address of A conferir listing `filter`, every kind that waits when it is none, showing the proposal `id` when one is given,
 * and saying that the proposal `done` was just decided when one is given: each id goes through `encodeURIComponent`,
 * since ids hold `:` and, for who is who, JSON.
 */
export function reviewAddress(filter: ReviewFilter | undefined, id?: string, done?: string): string {
  const path = id === undefined ? "/conferir" : `/conferir/${encodeURIComponent(id)}`;
  const query = [
    filter === undefined ? undefined : `tipo=${filterNames[filter]}`,
    done === undefined ? undefined : `feito=${encodeURIComponent(done)}`,
  ].filter((part) => part !== undefined);
  return query.length === 0 ? path : `${path}?${query.join("&")}`;
}

import { type WaitingKind, waitingKinds } from "../core/waiting.ts";

// The address of A conferir, read and written: the queue at `/conferir`, one proposal of it at `/conferir/<id>`, the
// kind of decision it lists in `tipo` and the proposal just decided in `feito`, each read by its first value. Nothing
// else in the address is read.

/** The kinds of decision as the address names them. */
const kindNames: Readonly<Record<WaitingKind, string>> = {
  items: "itens",
  people: "pessoas",
  relinks: "religar",
  others: "outras",
};

/** The kind of decision `search`, the query of the page's address, lists: a kind, or every kind when it names none. */
export function reviewFilterOf(search: string): WaitingKind | undefined {
  const asked = new URLSearchParams(search).get("tipo");
  return waitingKinds.find((kind) => kindNames[kind] === asked);
}

/** The id of the proposal `search`, the query of the page's address, says was just decided, if it names one. */
export function reviewDoneOf(search: string): string | undefined {
  return new URLSearchParams(search).get("feito") ?? undefined;
}

/**
 * The address of A conferir listing `filter`, every kind when it is none, showing the proposal `id` when one is given,
 * and saying that the proposal `done` was just decided when one is given: each id goes through `encodeURIComponent`,
 * since ids hold `:` and, for who is who, JSON.
 */
export function reviewAddress(filter: WaitingKind | undefined, id?: string, done?: string): string {
  const path = id === undefined ? "/conferir" : `/conferir/${encodeURIComponent(id)}`;
  const query = [
    filter === undefined ? undefined : `tipo=${kindNames[filter]}`,
    done === undefined ? undefined : `feito=${encodeURIComponent(done)}`,
  ].filter((part) => part !== undefined);
  return query.length === 0 ? path : `${path}?${query.join("&")}`;
}

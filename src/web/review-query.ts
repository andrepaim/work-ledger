import type { Proposal } from "../core/proposals.ts";
import { type WaitingKind, waitingKinds } from "../core/waiting.ts";
import { addressCode, coded } from "./address-code.ts";

// The address of A conferir, read and written: the queue at `/conferir`, one proposal of it at `/conferir/` and the code
// of its id, one pair at `/conferir/par/` and its code, one reimbursement asked at `/conferir/pedido/` and its code, one
// payment told at `/conferir/aviso/` and its code, one agreement told at `/conferir/acordo/` and its code, what it lists
// in `tipo` and the code of the proposal just decided in `feito`, each read by its first value. Nothing else in the
// address is read. An id holds names and identifiers, so no address holds one.

/** What A conferir may list besides every kind that waits: one kind of decision that waits, or what was decided. */
export type ReviewFilter = WaitingKind | "decided";

/** What A conferir lists, as the address names it. */
const filterNames: Readonly<Record<ReviewFilter, string>> = {
  items: "itens",
  payments: "pagamentos",
  asks: "pedidos",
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

/** The code of the proposal `search`, the query of the page's address, says was just decided, if it names one. */
export function reviewDoneOf(search: string): string | undefined {
  return new URLSearchParams(search).get("feito") ?? undefined;
}

/** The code of `proposal`, which names it in an address: the code of its id. */
export function proposalCode(proposal: Proposal): string {
  return addressCode(proposal.id);
}

/** The first of `proposals`, in the order kept, whose code is `code`, if any. */
export function proposalCoded(proposals: readonly Proposal[], code: string): Proposal | undefined {
  return coded(proposals, code, ({ id }) => id);
}

/**
 * The address of A conferir listing `filter`, every kind that waits when it is none, showing the proposal whose code is
 * `shown` when one is given, and saying that the proposal whose code is `done` was just decided when one is given. A
 * code is hexadecimal, and is written as it is.
 */
export function reviewAddress(filter: ReviewFilter | undefined, shown?: string, done?: string): string {
  const query = [
    filter === undefined ? undefined : `tipo=${filterNames[filter]}`,
    done === undefined ? undefined : `feito=${done}`,
  ].filter((part) => part !== undefined);
  const path = shown === undefined ? "/conferir" : `/conferir/${shown}`;
  return query.length === 0 ? path : `${path}?${query.join("&")}`;
}

/** The place of A conferir's addresses where a pair is shown, before its code. */
export const pairPlace = "par/";

/** The address of A conferir listing `filter`, every kind that waits when it is none, showing the pair whose code is `code`. */
export function pairAddress(filter: ReviewFilter | undefined, code: string): string {
  return reviewAddress(filter, `${pairPlace}${code}`);
}

/** The place of A conferir's addresses where a reimbursement asked in the chat is shown, before its code. */
export const reimbursementPlace = "pedido/";

/**
 * The address of A conferir listing `filter`, every kind that waits when it is none, showing the reimbursement asked
 * whose code is `code`.
 */
export function reimbursementAddress(filter: ReviewFilter | undefined, code: string): string {
  return reviewAddress(filter, `${reimbursementPlace}${code}`);
}

/** The place of A conferir's addresses where a payment told in the chat is shown, before its code. */
export const toldPlace = "aviso/";

/**
 * The address of A conferir listing `filter`, every kind that waits when it is none, showing the payment told whose code
 * is `code`.
 */
export function toldAddress(filter: ReviewFilter | undefined, code: string): string {
  return reviewAddress(filter, `${toldPlace}${code}`);
}

/** The place of A conferir's addresses where an agreement told in the chat is shown, before its code. */
export const agreementPlace = "acordo/";

/**
 * The address of A conferir listing `filter`, every kind that waits when it is none, showing the agreement told whose
 * code is `code`.
 */
export function agreementAddress(filter: ReviewFilter | undefined, code: string): string {
  return reviewAddress(filter, `${agreementPlace}${code}`);
}

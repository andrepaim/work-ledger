import { bankEvidenceId } from "../core/document-payments.ts";
import { currentLinkTo, type Key } from "../core/evidence.ts";
import type { MoneyRow } from "../core/money-moved.ts";
import { correctionRefusal } from "../core/proposals.ts";
import type { Records } from "../store/rows.ts";
import { pairCode, pairsOf } from "./pairs.ts";
import { pairAddress, proposalCode, reviewAddress } from "./review-query.ts";

export type MovementStatus =
  | { readonly kind: "sem-explicacao" }
  | { readonly kind: "sugeridos"; readonly links: readonly string[] };

/** Index the questions in A conferir once across the whole bank. A narrower period cannot resolve an ambiguous pair. */
export function movementStatus(records: Records): (row: MoneyRow) => MovementStatus | undefined {
  const reviews = new Map<string, string[]>();
  function add(key: Key, address: string) {
    const id = bankEvidenceId(key);
    const existing = reviews.get(id);
    if (existing === undefined) reviews.set(id, [address]);
    else existing.push(address);
  }
  for (const pair of pairsOf(records)) {
    add(pair.candidate.row.movement, pairAddress(undefined, pairCode(pair)));
  }
  for (const proposal of records.proposals) {
    const { id, changes } = proposal;
    // Checking the original changes as a correction verifies that the decision is open and that
    // every change still holds, including the evidence being replaced in a re-link.
    for (const change of changes) {
      if (change.kind !== "link-bank-evidence" && change.kind !== "relink-bank-evidence") continue;
      if (correctionRefusal(records, id, changes) !== undefined) break;
      add(change.evidence, reviewAddress(undefined, proposalCode(proposal)));
    }
  }
  return ({ movement, own }) => {
    if (own !== undefined || currentLinkTo(records.ledger, movement) !== undefined) return undefined;
    const links = reviews.get(bankEvidenceId(movement));
    return links === undefined ? { kind: "sem-explicacao" } : { kind: "sugeridos", links };
  };
}

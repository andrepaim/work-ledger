import type { Range } from "../connectors/wacli.ts";
import { type ItemProposalReport, proposeItems } from "../core/item-proposals.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Store } from "../store/store.ts";

/**
 * What to propose items for: the conversation's range whose readings to propose, and the job the items are for, which
 * the operator names, since nothing ties a conversation to a job yet.
 */
export type ItemProposalRequest = Range & { readonly job: string };

/** Why nothing was proposed: the job is blank. */
export type ItemProposalRefusal = { readonly reason: "malformed"; readonly field: "job" };

/** Proposes the items of a range and says, in counts only, what it did. */
export type ProposeItems = (request: ItemProposalRequest) => Outcome<ItemProposalReport, ItemProposalRefusal>;

/**
 * The proposing of items in `store`: in one change, it works out from what the store holds which receipts read in the
 * range to propose as items of the job, and suggests each of them, or nothing when the change fails. A content already
 * proposed is not proposed again, so running it again right after proposes nothing. It records nothing in the ledger:
 * a person confirms each proposal.
 */
export function itemProposer(store: Store): ProposeItems {
  return (request) => {
    if (request.job.trim() === "") {
      return refused({ reason: "malformed", field: "job" });
    }
    let report: ItemProposalReport | undefined;
    store.change((records) => {
      const proposed = proposeItems(records, records.conversations, records.readings, { source: "wacli", ...request });
      report = proposed.report;
      return accepted({ ...records, ...proposed.books });
    });
    // `change` runs its function before it returns, or throws.
    return accepted(report as ItemProposalReport);
  };
}

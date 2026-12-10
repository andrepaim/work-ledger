import { appearancesOf } from "../core/appearances.ts";
import { accepted } from "../core/outcome.ts";
import { proposeWhoIsWho, type WhoIsWhoReport } from "../core/who-is-who.ts";
import type { Store } from "../store/store.ts";

/** Proposes who is who from everything kept and says, in counts only, what that came to. It cannot be refused. */
export type ProposeWhoIsWho = () => WhoIsWhoReport;

/**
 * The proposing of who is who in `store`: in one change, it lists the appearances of the conversations, the bank and the
 * readings kept, proposes who is who among them and the people recorded, and keeps the new proposals, or nothing when
 * the change fails. A finding proposed already is not proposed again, so running it again with nothing new kept
 * proposes nothing. It records no person: a person confirms each proposal.
 */
export function whoIsWhoProposer(store: Store): ProposeWhoIsWho {
  return () => {
    let report: WhoIsWhoReport | undefined;
    store.change((records) => {
      const { appearances } = appearancesOf(records.conversations, records.bank, records.readings);
      const proposed = proposeWhoIsWho(records, appearances);
      report = proposed.report;
      return accepted({ ...records, ...proposed.books });
    });
    // `change` runs its function before it returns, or throws.
    return report as WhoIsWhoReport;
  };
}

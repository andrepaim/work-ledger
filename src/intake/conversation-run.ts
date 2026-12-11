import type { Range } from "../connectors/wacli.ts";
import type { ConversationImport } from "../core/conversation.ts";
import type { ItemProposalReport } from "../core/item-proposals.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { WhoIsWhoReport } from "../core/who-is-who.ts";
import type { AttachmentFetchRefusal, AttachmentFetchReport, FetchAttachments } from "./attachments.ts";
import type { ConversationIntakeRefusal, ImportConversation } from "./conversations.ts";
import type { DayReadingRefusal, DayReadingReport, ReadDays } from "./day-readings.ts";
import { type ItemProposalRefusal, jobRefusal, type ProposeItems } from "./item-proposals.ts";
import type { AttachmentReadingRefusal, AttachmentReadingReport, ReadAttachments } from "./readings.ts";
import type { ProposeWhoIsWho } from "./who-is-who.ts";

/** The six operations a run joins, each already made on the same store. */
export type ConversationRunSteps = {
  readonly importConversation: ImportConversation;
  readonly fetchAttachments: FetchAttachments;
  readonly readAttachments: ReadAttachments;
  readonly proposeItems: ProposeItems;
  readonly proposeWhoIsWho: ProposeWhoIsWho;
  readonly readDays: ReadDays;
};

/**
 * A run to make: the conversation's range, the id to record its import under, the job to propose its items for, when
 * it is made, and a signal that interrupts its reading.
 */
export type ConversationRunRequest = Range & {
  readonly id: string;
  readonly job: string;
  readonly at: string;
  readonly signal?: AbortSignal;
};

/** What each step of a run reported, as the step gave it: the import as recorded, and the other five in counts. */
export type ConversationRunReports = {
  readonly imported: ConversationImport;
  readonly fetched: AttachmentFetchReport;
  readonly read: AttachmentReadingReport;
  readonly proposed: ItemProposalReport;
  readonly whoIsWho: WhoIsWhoReport;
  readonly days: DayReadingReport;
};

/**
 * Why a run stopped, by the step that refused, with what that step said and the reports of the steps that ran before
 * it: `start` when the job is blank, before anything ran.
 */
export type ConversationRunRefusal =
  | { readonly step: "start"; readonly refusal: ItemProposalRefusal }
  | { readonly step: "import"; readonly refusal: ConversationIntakeRefusal }
  | {
      readonly step: "fetch";
      readonly refusal: AttachmentFetchRefusal;
      readonly reports: Pick<ConversationRunReports, "imported">;
    }
  | {
      readonly step: "read";
      readonly refusal: AttachmentReadingRefusal;
      readonly reports: Pick<ConversationRunReports, "imported" | "fetched">;
    }
  | {
      readonly step: "propose";
      readonly refusal: ItemProposalRefusal;
      readonly reports: Pick<ConversationRunReports, "imported" | "fetched" | "read">;
    }
  | {
      readonly step: "days";
      readonly refusal: DayReadingRefusal;
      readonly reports: Omit<ConversationRunReports, "days">;
    };

/** Makes a run and says what each step did, or at which step it stopped. */
export type RunConversation = (
  request: ConversationRunRequest,
) => Promise<Outcome<ConversationRunReports, ConversationRunRefusal>>;

/**
 * A run from a conversation to its proposals, through `steps`: it imports the conversation's range, fetches the
 * attachments of the range, reads the files fetched there, passing the signal on, proposes the items of the range for
 * the job, proposes who is who from everything kept, and last reads what the days of the range ask, passing the signal
 * on, once their files are read, since a day's text says what was read of them; each step once the one before it has
 * ended, and none with a limit. A step that refuses stops the run, and proposing who is who cannot refuse. A fetch or a
 * reading that stopped part-way, as its report says, does not: the next step runs on what there is, so what was read
 * is proposed, and a later run picks up the rest. A blank job is refused before anything runs.
 */
export function conversationRun(steps: ConversationRunSteps): RunConversation {
  return async (request) => {
    const blank = jobRefusal(request.job);
    if (blank !== undefined) {
      return refused({ step: "start", refusal: blank });
    }
    const imported = await steps.importConversation(request);
    if (!imported.ok) {
      return refused({ step: "import", refusal: imported.refusal });
    }
    const fetched = await steps.fetchAttachments(request);
    if (!fetched.ok) {
      return refused({ step: "fetch", refusal: fetched.refusal, reports: { imported: imported.value } });
    }
    const before = { imported: imported.value, fetched: fetched.value };
    const read = await steps.readAttachments(request);
    if (!read.ok) {
      return refused({ step: "read", refusal: read.refusal, reports: before });
    }
    const reports = { ...before, read: read.value };
    const proposed = steps.proposeItems(request);
    if (!proposed.ok) {
      return refused({ step: "propose", refusal: proposed.refusal, reports });
    }
    const proposals = { ...reports, proposed: proposed.value, whoIsWho: steps.proposeWhoIsWho() };
    const days = await steps.readDays(request);
    if (!days.ok) {
      return refused({ step: "days", refusal: days.refusal, reports: proposals });
    }
    return accepted({ ...proposals, days: days.value });
  };
}

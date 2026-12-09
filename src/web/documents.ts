import { attachmentRecordOf, type MessageObservation } from "../core/conversation.ts";
import { itemProposalId } from "../core/item-proposals.ts";
import type { ReadingRecord } from "../core/kept-readings.ts";
import type { Proposal } from "../core/proposals.ts";
import type { Records } from "../store/rows.ts";

/**
 * A file that was read or tried: what reading it gave, every message the records hold that brought it, oldest first,
 * and the proposal of an item made from it, if one was made.
 */
export type KeptDocument = {
  readonly record: ReadingRecord;
  readonly messages: readonly [MessageObservation, ...MessageObservation[]];
  readonly proposal: Proposal | undefined;
};

/**
 * Every file of the records that was read or tried, once each, in the order of the oldest message that brought it,
 * oldest first; messages of the same instant keep the order they were kept in. A message no longer in the conversation
 * still brought its file. A file fetched and never tried is not a document yet.
 */
export function documentsOf({ conversations, readings, proposals }: Records): readonly KeptDocument[] {
  const brought = conversations.observations
    .toSorted((left, right) => left.message.at.localeCompare(right.message.at))
    .flatMap((observation) => {
      const file = attachmentRecordOf(conversations, observation.message);
      return file?.state === "fetched" ? [{ hash: file.hash, observation }] : [];
    });
  return brought.flatMap(({ hash, observation }, index) => {
    const record = readings.find((each) => each.hash === hash);
    if (record === undefined || brought.findIndex((other) => other.hash === hash) !== index) {
      return [];
    }
    const later = brought.filter((other, position) => position > index && other.hash === hash);
    return [
      {
        record,
        messages: [observation, ...later.map((other) => other.observation)],
        proposal: proposals.find((each) => each.id === itemProposalId(hash)),
      },
    ];
  });
}

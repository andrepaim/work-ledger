import type { DayReading } from "../../src/core/asks.ts";
import type { Day } from "../../src/core/conversation-day.ts";
import type { Outcome } from "../../src/core/outcome.ts";
import type { ConversationReader, DayProblem } from "../../src/extraction/reader.ts";

// A reader of days that stands in for the model in the tests of whatever uses extraction: it gives the outcomes it was
// given, one per day, and the last one again for any day after.

/** A scripted reader of days, with the days it was asked to read and whether each was asked after an interruption. */
export type ScriptedConversationReader = ConversationReader & {
  readonly asked: { readonly day: Day; readonly aborted: boolean }[];
};

/** A reader of days that answers with `outcomes` in turn, the last one again once they run out. */
export function scriptedConversationReader(
  ...outcomes: readonly Outcome<DayReading, DayProblem>[]
): ScriptedConversationReader {
  const asked: { readonly day: Day; readonly aborted: boolean }[] = [];
  return {
    asked,
    read: async (day, signal) => {
      asked.push({ day, aborted: signal.aborted });
      const outcome = outcomes[Math.min(asked.length, outcomes.length) - 1];
      if (outcome === undefined) {
        throw new Error("a scripted reader of days needs at least one outcome");
      }
      return outcome;
    },
  };
}

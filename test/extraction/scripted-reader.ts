import type { Outcome } from "../../src/core/outcome.ts";
import type { Reading } from "../../src/core/reading.ts";
import type { Reader, ReadingProblem } from "../../src/extraction/reader.ts";

// A reader that stands in for the model in the tests of whatever uses extraction: it gives the outcomes it was given,
// one per document, and the last one again for any document after.

/** A scripted reader, with the documents it was asked to read and whether each was asked after an interruption. */
export type ScriptedReader = Reader & {
  readonly asked: { readonly document: Uint8Array; readonly aborted: boolean }[];
};

/** A reader that answers with `outcomes` in turn, the last one again once they run out. */
export function scriptedReader(...outcomes: readonly Outcome<Reading, ReadingProblem>[]): ScriptedReader {
  const asked: { readonly document: Uint8Array; readonly aborted: boolean }[] = [];
  return {
    asked,
    read: async (document, signal) => {
      asked.push({ document, aborted: signal.aborted });
      const outcome = outcomes[Math.min(asked.length, outcomes.length) - 1];
      if (outcome === undefined) {
        throw new Error("a scripted reader needs at least one outcome");
      }
      return outcome;
    },
  };
}

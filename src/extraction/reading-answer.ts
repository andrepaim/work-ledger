import { parsed } from "../core/fields.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { type Draft, draftSchema } from "../core/reading.ts";
import { mismatchOf } from "../core/shape.ts";

// The check of the model's answer about one document against the schema sent with the request, the core's
// `draftSchema`. The shape is the core's `Draft` written as JSON, each field an object whose `state` says whether it was
// read, so the answer that passes the check is the draft the core then checks for content.

/** Why an answer is not a draft: it is not JSON, or the field at that path is not of the schema's shape. */
export type AnswerProblem =
  | { readonly problem: "answer-not-json" }
  | { readonly problem: "answer-of-another-shape"; readonly field: string };

/** The draft an answer holds, when it is JSON of the schema's shape; its content is for the core to check. */
export function draftFrom(text: string): Outcome<Draft, AnswerProblem> {
  const answer = parsed(text);
  if (!answer.ok) {
    return refused({ problem: "answer-not-json" });
  }
  const field = mismatchOf(draftSchema(), answer.value, "");
  return field === undefined ? accepted(answer.value as Draft) : refused({ problem: "answer-of-another-shape", field });
}

import type { DayDraft } from "../core/asks.ts";
import { asksSchema } from "../core/asks-check.ts";
import { parsed } from "../core/fields.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { mismatchOf } from "../core/shape.ts";
import type { AnswerProblem } from "./reading-answer.ts";

// The check of the model's answer about one day of a conversation against the schema sent with the request, the core's
// `asksSchema`. An ask's amount and what it is for are written as a document's fields are, `{ state: "read", ...,
// excerpt }` or `{ state: "absent" }`, with the number of the message the excerpt is copied from.

/** The draft an answer holds, when it is JSON of the schema's shape; its content is for the core's checks against the day. */
export function asksFrom(text: string): Outcome<DayDraft, AnswerProblem> {
  const answer = parsed(text);
  if (!answer.ok) {
    return refused({ problem: "answer-not-json" });
  }
  const field = mismatchOf(asksSchema(), answer.value, "");
  return field === undefined
    ? accepted(answer.value as DayDraft)
    : refused({ problem: "answer-of-another-shape", field });
}

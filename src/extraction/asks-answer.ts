import type { AskKind, DayDraft } from "../core/asks.ts";
import { parsed } from "../core/fields.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { mismatchOf, objectSchema, type Schema } from "../core/shape.ts";
import type { AnswerProblem } from "./reading-answer.ts";

// The schema the model answers in about one day of a conversation, and the check of an answer against it. An ask's
// amount and what it is for are written as a document's fields are, `{ state: "read", ..., excerpt }` or
// `{ state: "absent" }`, with the number of the message the excerpt is copied from.

const kinds: readonly AskKind[] = ["reimbursement", "payment-request", "payment-notice", "agreed-amount"];

/**
 * The shape of an answer: `{ asks }`, each ask with its kind, the numbers of the messages that say it (`saidIn`) and
 * of those whose attachment it is about (`about`), its amount, `{ state: "read", value, message, excerpt }` or
 * `{ state: "absent" }`, what it is for, `{ state: "read", message, excerpt }` or `{ state: "absent" }`, and its
 * parts, each `{ amount, message, excerpt }`. Strict, as OpenAI takes it: every property required and no other.
 */
export function asksSchema(): Schema {
  const integer: Schema = { type: "integer" };
  const text: Schema = { type: "string" };
  const read: Schema = { type: "string", enum: ["read"] };
  const absent = objectSchema({ state: { type: "string", enum: ["absent"] } });
  return objectSchema({
    asks: {
      type: "array",
      items: objectSchema({
        kind: { type: "string", enum: kinds },
        saidIn: { type: "array", items: integer },
        about: { type: "array", items: integer },
        amount: { anyOf: [objectSchema({ state: read, value: integer, message: integer, excerpt: text }), absent] },
        what: { anyOf: [objectSchema({ state: read, message: integer, excerpt: text }), absent] },
        parts: { type: "array", items: objectSchema({ amount: integer, message: integer, excerpt: text }) },
      }),
    },
  });
}

/** The draft an answer holds, when it is JSON of the schema's shape; its content is for the checks against the day. */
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

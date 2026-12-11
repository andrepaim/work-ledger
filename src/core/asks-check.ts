import type { Ask, AskKind, Cited, DayDraft, DayReading } from "./asks.ts";
import type { Day, DayMessage } from "./conversation-day.ts";
import { collapsed } from "./item-corrections.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import { largestAmount, type OfAnotherShape } from "./reading.ts";
import { mismatchOf, objectSchema, type Schema } from "./shape.ts";
import { amountsWrittenIn } from "./written-amounts.ts";

// The shape of what is read about one day of a conversation, and the checks of it against the day sent: every number
// cites a message of the day, every excerpt is in the message it cites and every amount is written in its excerpt. An
// answer that breaks one is refused whole, by the name of the check and the path of the field at fault, never with any
// of its text. They are the core's, so that a reading kept is checked again, against the day, when it is read back.

const kinds: readonly AskKind[] = ["reimbursement", "payment-request", "payment-notice", "agreed-amount"];

/**
 * A check an answer's asks must pass: parts are only a payment notice's; every number cited is a message of the day,
 * not one of the context; an ask is said in at least one message, each once, in order; an attachment an ask is about
 * is one; the message an amount, what it is for or a part is cited from is one of those that say the ask; an excerpt
 * is in its message; an amount is above zero and at most the largest a reading allows, and written in its excerpt; a
 * notice's parts come to no more than its amount; and no two asks are of the same kind said in the same messages.
 */
export type AskCheck =
  | "parts-not-of-a-notice"
  | "said-in-none"
  | "not-a-message-of-the-day"
  | "said-in-out-of-order"
  | "said-in-repeats"
  | "about-no-attachment"
  | "not-one-of-said-in"
  | "excerpt-not-in-message"
  | "amount-out-of-bounds"
  | "amount-not-in-excerpt"
  | "parts-exceed-amount"
  | "same-ask";

/** Every check, in the order `checkedAsks` applies them to one ask. */
export const askChecks: readonly AskCheck[] = [
  "parts-not-of-a-notice",
  "said-in-none",
  "not-a-message-of-the-day",
  "said-in-out-of-order",
  "said-in-repeats",
  "about-no-attachment",
  "not-one-of-said-in",
  "excerpt-not-in-message",
  "amount-out-of-bounds",
  "amount-not-in-excerpt",
  "parts-exceed-amount",
  "same-ask",
];

/** Why an answer about a day was refused: the check it failed, and the path of the field at fault. */
export type AskRefusal = { readonly problem: "ask-refused"; readonly check: AskCheck; readonly field: string };

/**
 * The shape of an answer, and of what is kept of a day read: `{ asks }`, each ask with its kind, the numbers of the
 * messages that say it (`saidIn`) and of those whose attachment it is about (`about`), its amount,
 * `{ state: "read", value, message, excerpt }` or `{ state: "absent" }`, what it is for,
 * `{ state: "read", message, excerpt }` or `{ state: "absent" }`, and its parts, each `{ amount, message, excerpt }`.
 * Strict, as OpenAI takes it: every property required and no other. A reader asks the model for its answer in it.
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

/**
 * What `value` holds as what a day asks, as `JSON.parse` gives back a day's reading kept as JSON: refused by the first
 * field that is not of the answer's shape. Only the day it is about can check its content, with `checkedAsks`.
 */
export function asksOf(value: unknown): Outcome<DayReading, OfAnotherShape> {
  const field = mismatchOf(asksSchema(), value, "");
  // Every number of that shape is a whole one that JavaScript holds exactly, as centavos are.
  return field === undefined ? accepted(value as DayReading) : refused({ problem: "of-another-shape", field });
}

/** A rule of an answer: the field it is about, the check, and whether the field passes it. */
type Rule = readonly [field: string, check: AskCheck, holds: boolean];

/**
 * What `draft` says `day` asks, when every ask passes every check, in the order of its asks and, within one, of its
 * fields; else refused whole, by the first rule it breaks, and nothing in it is repaired. An excerpt is compared with
 * the text and the caption of its message with the whitespace at its ends left out and each run of whitespace inside
 * it as one space, as `collapsed` writes text, and in no other way.
 */
export function checkedAsks(day: Day, draft: DayDraft): Outcome<DayReading, AskRefusal> {
  const fault = draft.asks.flatMap((ask, index) => askRules(day, draft.asks, ask, index)).find(([, , holds]) => !holds);
  if (fault !== undefined) {
    return refused({ problem: "ask-refused", check: fault[1], field: fault[0] });
  }
  // Every amount is now a whole number of centavos above zero and at most the largest amount, which is exact.
  return accepted(draft as DayReading);
}

/** Every rule of the ask at `index` of `asks`, in the order of its fields. */
function askRules(day: Day, asks: readonly Ask<number>[], ask: Ask<number>, index: number): readonly Rule[] {
  const at = `asks[${index}]`;
  const parts = ask.parts.reduce((total, part) => total + part.amount, 0);
  return [
    [`${at}.parts`, "parts-not-of-a-notice", ask.kind === "payment-notice" || ask.parts.length === 0],
    [`${at}.saidIn`, "said-in-none", ask.saidIn.length > 0],
    ...ask.saidIn.flatMap((number, place): readonly Rule[] => [
      [`${at}.saidIn[${place}]`, "not-a-message-of-the-day", messageOf(day, number) !== undefined],
      [`${at}.saidIn[${place}]`, "said-in-out-of-order", number >= (ask.saidIn[place - 1] ?? number)],
      [`${at}.saidIn[${place}]`, "said-in-repeats", ask.saidIn.indexOf(number) === place],
    ]),
    ...ask.about.flatMap((number, place): readonly Rule[] => [
      [`${at}.about[${place}]`, "not-a-message-of-the-day", messageOf(day, number) !== undefined],
      [`${at}.about[${place}]`, "about-no-attachment", messageOf(day, number)?.attachment !== undefined],
    ]),
    ...(ask.amount.state === "read"
      ? amountRules(day, ask, `${at}.amount`, "value", ask.amount.value, ask.amount)
      : []),
    ...(ask.what.state === "read" ? citedRules(day, ask, `${at}.what`, ask.what) : []),
    ...ask.parts.flatMap((part, place) => amountRules(day, ask, `${at}.parts[${place}]`, "amount", part.amount, part)),
    [`${at}.parts`, "parts-exceed-amount", ask.amount.state === "absent" || parts <= ask.amount.value],
    [at, "same-ask", asks.findIndex((other) => sameAsk(other, ask)) === index],
  ];
}

/**
 * The rules of an amount `value` cited as `cited`, under `path`, its value named `name`: those of its citation, and
 * that it is within bounds and written in its excerpt.
 */
function amountRules(
  day: Day,
  ask: Ask<number>,
  path: string,
  name: string,
  value: number,
  cited: Cited,
): readonly Rule[] {
  return [
    ...citedRules(day, ask, path, cited),
    [`${path}.${name}`, "amount-out-of-bounds", value > 0 && value <= largestAmount],
    [`${path}.${name}`, "amount-not-in-excerpt", amountsWrittenIn(cited.excerpt).includes(value)],
  ];
}

/** The rules of words cited, under `path`: from a message of the day that says the ask, and in that message. */
function citedRules(day: Day, ask: Ask<number>, path: string, cited: Cited): readonly Rule[] {
  const message = messageOf(day, cited.message);
  return [
    [`${path}.message`, "not-a-message-of-the-day", message !== undefined],
    [`${path}.message`, "not-one-of-said-in", ask.saidIn.includes(cited.message)],
    [`${path}.excerpt`, "excerpt-not-in-message", saysIt(message, cited.excerpt)],
  ];
}

/** The message of the day numbered `number`; none for a number of the context or of no message. */
function messageOf(day: Day, number: number): DayMessage | undefined {
  return day.messages.find((message) => message.number === number);
}

/** Whether `excerpt`, not blank, is in the text or the caption of `message`, once both are `collapsed`. */
function saysIt(message: DayMessage | undefined, excerpt: string): boolean {
  const words = collapsed(excerpt);
  return (
    words !== "" &&
    [message?.text, message?.attachment?.caption].some((each) => each !== undefined && collapsed(each).includes(words))
  );
}

/** Whether two asks are of the same kind and said in the same messages. */
function sameAsk(left: Ask<number>, right: Ask<number>): boolean {
  return left.kind === right.kind && JSON.stringify(left.saidIn) === JSON.stringify(right.saidIn);
}

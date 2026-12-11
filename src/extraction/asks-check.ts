import type { Ask, Cited, DayDraft, DayReading } from "../core/asks.ts";
import type { Day, DayMessage } from "../core/conversation-day.ts";
import { collapsed } from "../core/item-corrections.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import { largestAmount } from "../core/reading.ts";
import { amountsWrittenIn } from "../core/written-amounts.ts";

// The checks of what the model answered about one day against the day sent: every number cites a message of the day,
// every excerpt is in the message it cites and every amount is written in its excerpt. An answer that breaks one is
// refused whole, by the name of the check and the path of the field at fault, never with any of its text.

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

/** Why an answer about a day was refused: the check it failed, and the path of the field at fault. */
export type AskRefusal = { readonly problem: "ask-refused"; readonly check: AskCheck; readonly field: string };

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

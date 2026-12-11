import type { Ask, DayReading } from "../core/asks.ts";
import type { Attachment } from "../core/conversation.ts";
import { type Day, dayFrom, daySent, type SaidMessage } from "../core/conversation-day.ts";
import { isDay, jobTimeZone } from "../core/days.ts";
import { type Check, fieldOf, invalidRow, isText, oneOf, parsed } from "../core/fields.ts";
import { accepted, type Outcome, refused } from "../core/outcome.ts";
import type { Client } from "./chatgpt/client.ts";
import type { Session } from "./chatgpt/session.ts";
import { explained, keptSignIn, modelToUse } from "./probe.ts";
import type { ConversationReader, DayProblem } from "./reader.ts";

// The live check of `npm run check:asks`: on the sign-in kept by `npm run sign-in`, it reads what each invented day of
// test/extraction/fixtures/days/ asks with the reader of days, and prints the text sent and the asks read, or the
// problem by its name. Everything it prints of a day is invented. It prints no token, code or account detail.

/** What the check runs with. `model` is the slug asked for, or else the first listed; `signal` interrupts it. */
export type AsksCheck = {
  readonly session: Pick<Session, "token">;
  readonly client: Pick<Client, "models">;
  /** The reader of days that asks the model chosen. */
  readonly reader: (model: string) => ConversationReader;
  /** The text of an invented day, by its file name. */
  readonly load: (name: string) => string;
  readonly model: string | undefined;
  readonly print: (line: string) => void;
  readonly signal: AbortSignal;
};

/** The invented days the check reads, by file name, in the order it reads them. */
export function inventedDays(): readonly string[] {
  return ["contractor.json", "baker.json", "greetings.json"];
}

/**
 * Reads every invented day on the kept sign-in, one after the other until interrupted, printing for each the text sent
 * and the asks read or the problem, and says whether every day was read. It opens no browser and does not sign out.
 */
export async function checkAsks(options: AsksCheck): Promise<boolean> {
  const { print } = options;
  print(
    "Reading what the invented days of conversation ask, on the kept sign-in, without a browser. It is not signed out at the end.",
  );
  if (!(await keptSignIn(options.session, print))) {
    return false;
  }
  const model = await modelToUse(options.client, options.model, print);
  if (model === undefined) {
    return false;
  }
  print("each day is invented; test/extraction/fixtures/README.md says what each holds");
  const reader = options.reader(model);
  let everyDay = true;
  for (const name of inventedDays()) {
    print(`${name}:`);
    const day = inventedDayOf(options.load(name));
    if (!day.ok) {
      print(`  not an invented day: ${day.refusal}`);
      everyDay = false;
      continue;
    }
    for (const line of daySent(day.value).split("\n")) {
      print(`  | ${line}`);
    }
    const outcome = await reader.read(day.value, options.signal);
    if (options.signal.aborted) {
      print("  interrupted: the days not yet read are left out");
      return false;
    }
    for (const line of outcome.ok ? asksLines(outcome.value) : [problemLine(outcome.refusal)]) {
      print(`  ${line}`);
    }
    everyDay &&= outcome.ok;
  }
  return everyDay;
}

/** Whether a value is an object, whose fields can be read. */
const isRecord = (value: unknown) => typeof value === "object" && value !== null;

/** A check that passes a field left out, and checks one given with `valid`. */
const optional = (valid: (value: unknown) => boolean) => (value: unknown) => value === undefined || valid(value);

const attachmentKinds: readonly Attachment["kind"][] = ["image", "document", "audio", "video", "other"];

/** The checks of each message of an invented day, in the order they are made. */
const messageChecks: readonly Check[] = [
  ["id", (value) => isText(value) && value !== ""],
  ["at", (value) => isText(value) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)],
  ["owner", oneOf(true, false)],
  ["name", optional(isText)],
  ["text", optional(isText)],
  ["quotes", optional(isText)],
  ["forwarded", optional(oneOf(true, false))],
  ["attachment", optional((value) => oneOf(...attachmentKinds)(fieldOf(value, "kind")))],
  ["attachment.caption", optional(isText)],
  ["attachment.document", optional(isRecord)],
  ["attachment.document.kind", optional(oneOf("receipt", "quote", "payment-proof", "other"))],
  ["attachment.document.total", optional((value) => Number.isSafeInteger(value) && Number(value) > 0)],
];

/** One message of an invented day, as its file writes it. */
type InventedMessage = {
  readonly id: string;
  readonly at: string;
  readonly owner: boolean;
  readonly name?: string;
  readonly text?: string;
  readonly quotes?: string;
  readonly forwarded?: boolean;
  /** Its caption and its document left out are read as none, and its document's kind and total as not read. */
  readonly attachment?: SaidMessage["attachment"];
};

/**
 * The day an invented day's file describes, in São Paulo's time: a JSON object with the `day`, `YYYY-MM-DD`, and its
 * `messages`, each with its `id`, its instant `at` in whole UTC seconds, whether the `owner` sent it, and maybe the
 * sender's `name`, its `text`, the id of the message it `quotes`, whether it was `forwarded`, and its `attachment`, with
 * its `kind`, maybe its `caption` and the `document` read from its file, with maybe its `kind` and its `total` in
 * centavos. Refused, by what is wrong, when it is not JSON, when a field is not as described, by its path, or when the
 * day has no message.
 */
export function inventedDayOf(text: string): Outcome<Day, string> {
  const file = parsed(text);
  if (!file.ok) {
    return refused("not JSON");
  }
  const day = fieldOf(file.value, "day");
  const messages = fieldOf(file.value, "messages");
  if (!(isText(day) && isDay(day))) {
    return refused("day");
  }
  if (!Array.isArray(messages)) {
    return refused("messages");
  }
  const fault = invalidRow(messages, messageChecks, "messages", 0);
  if (fault !== undefined) {
    return refused(fault);
  }
  const made = dayFrom((messages as readonly InventedMessage[]).map(saidOf), { day, zone: jobTimeZone });
  return made === undefined ? refused("no message on the day") : accepted(made);
}

/** A message of an invented day as a day is made of it. */
function saidOf(message: InventedMessage): SaidMessage {
  return {
    message: message.id,
    at: message.at,
    fromOwner: message.owner,
    senderName: message.name,
    text: message.text,
    quotes: message.quotes,
    forwarded: message.forwarded ?? false,
    attachment: message.attachment,
  };
}

/** The asks read, each on its lines, with the messages that say it and the excerpts of what was read. */
function asksLines({ asks }: DayReading): readonly string[] {
  return [`asks: ${asks.length === 0 ? "none" : asks.length}`, ...asks.flatMap(askLines)];
}

function askLines(ask: Ask): readonly string[] {
  const cited = (message: number, excerpt: string) => `from [${message}] ${JSON.stringify(excerpt)}`;
  return [
    `  ${ask.kind}, said in ${JSON.stringify(ask.saidIn)}, about ${JSON.stringify(ask.about)}`,
    `    amount: ${ask.amount.state === "read" ? `${ask.amount.value} centavos, ${cited(ask.amount.message, ask.amount.excerpt)}` : "absent"}`,
    `    what: ${ask.what.state === "read" ? cited(ask.what.message, ask.what.excerpt) : "absent"}`,
    ...ask.parts.map((part) => `    part: ${part.amount} centavos, ${cited(part.message, part.excerpt)}`),
  ];
}

/** The problem by its name, with the field and the check it names, or the model access's problem in words. */
function problemLine(problem: DayProblem): string {
  switch (problem.problem) {
    case "answer-incomplete":
      return `problem: answer-incomplete (${problem.reason ?? "no reason given"})`;
    case "answer-empty":
    case "answer-not-json":
      return `problem: ${problem.problem}`;
    case "answer-of-another-shape":
      return `problem: answer-of-another-shape, at ${problem.field}`;
    case "ask-refused":
      return `problem: ask-refused, ${problem.check}, at ${problem.field}`;
    default:
      return `problem: ${problem.problem} (${explained(problem)})`;
  }
}

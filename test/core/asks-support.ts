import fc from "fast-check";
import type { Ask, AskKind, DayDraft, DayReading } from "../../src/core/asks.ts";
import { checkedAsks } from "../../src/core/asks-check.ts";
import type { Day, DayMessage } from "../../src/core/conversation-day.ts";
import { largestAmount } from "../../src/core/reading.ts";
import { dayMessage, dayWith } from "./day-support.ts";

// An invented day of a conversation and what it asks, and generators of days and of the answers that cite them
// truly. Every name, text and amount is invented.

const attachment = (caption: string | undefined) => ({ kind: "image" as const, caption, document: undefined });

/** An invented day: a receipt to be paid back, a payment for three things, a greeting and an amount settled. */
export function inventedDay(): Day {
  return dayWith(
    [
      dayMessage(1, "Comprei a brita, segue a nota", { attachment: attachment("Nota brita R$ 480,00") }),
      dayMessage(2, "São 480,00 da brita.\nMe devolve quando der"),
      dayMessage(3, "Fiz o pix de 1.250,00: areia 300, cimento 500 e frete 450", { sender: { side: "owner" } }),
      dayMessage(4, "Bom dia"),
      dayMessage(5, "Fechado em 6000 pela segunda etapa"),
    ],
    [dayMessage(-1, "Amanhã compro a brita de 480,00")],
  );
}

/** What the invented day asks, as a model that reads it rightly answers. */
export function inventedAsks(): DayDraft {
  return {
    asks: [
      {
        kind: "reimbursement",
        saidIn: [1, 2],
        about: [1],
        amount: { state: "read", value: 48000, message: 2, excerpt: "480,00" },
        what: { state: "read", message: 1, excerpt: "a brita" },
        parts: [],
      },
      {
        kind: "payment-notice",
        saidIn: [3],
        about: [],
        amount: { state: "read", value: 125000, message: 3, excerpt: "pix de 1.250,00" },
        what: { state: "absent" },
        parts: [
          { amount: 30000, message: 3, excerpt: "areia 300" },
          { amount: 50000, message: 3, excerpt: "cimento 500" },
          { amount: 45000, message: 3, excerpt: "frete 450" },
        ],
      },
      {
        kind: "agreed-amount",
        saidIn: [5],
        about: [],
        amount: { state: "read", value: 600000, message: 5, excerpt: "6000" },
        what: { state: "read", message: 5, excerpt: "pela  segunda\netapa" },
        parts: [],
      },
    ],
  };
}

/** What the invented day asks, checked against it. */
export function inventedReading(): DayReading {
  const checked = checkedAsks(inventedDay(), inventedAsks());
  if (!checked.ok) {
    throw new Error(`the invented answer is what the invented day asks: ${checked.refusal.check}`);
  }
  return checked.value;
}

/** One word or one amount of a message, and how it is written. */
type Token = { readonly words: string; readonly amount: number | undefined };

const someWord = fc.constantFrom("paguei", "nota", "areia", "pix", "etapa", "bolo", "sinal", "frete", "ok", "da");

/** An amount written in one of the ways people write it: `1.234,56`, `1234,56`, `R$ 1234`, `1.234`. */
const someAmount: fc.Arbitrary<Token> = fc
  .record({
    value: fc.oneof(fc.integer({ min: 1, max: largestAmount }), fc.integer({ min: 1, max: 100_000 })),
    dotted: fc.boolean(),
    sign: fc.constantFrom("", "R$ ", "R$"),
  })
  .map(({ value, dotted, sign }) => {
    const reais = String(Math.floor(value / 100));
    const written = dotted ? reais.replace(/\B(?=(\d{3})+(?!\d))/g, ".") : reais;
    const cents = value % 100 === 0 && dotted ? "" : `,${String(value % 100).padStart(2, "0")}`;
    return { words: `${sign}${written}${cents}`, amount: value };
  });

const someTokens = fc.array(
  fc.oneof(
    someWord.map((words): Token => ({ words, amount: undefined })),
    someAmount,
  ),
  { minLength: 1, maxLength: 6 },
);

/** A text written from tokens, apart by a space, a line break or more than one space. */
const written = (tokens: readonly Token[], apart: readonly string[]) =>
  tokens.map(({ words }, index) => `${index === 0 ? "" : (apart[index % apart.length] ?? " ")}${words}`).join("");

const someApart = fc.array(fc.constantFrom(" ", "\n", "  ", " \n "), { minLength: 1, maxLength: 3 });

/** A generated message: its tokens, and those of its attachment's caption when it has an attachment. */
type Generated = {
  readonly text: readonly Token[] | undefined;
  readonly attachment: { readonly caption: readonly Token[] | undefined } | undefined;
};

const someGenerated: fc.Arbitrary<Generated> = fc.record({
  text: fc.option(someTokens, { nil: undefined }),
  attachment: fc.option(fc.record({ caption: fc.option(someTokens, { nil: undefined }) }), { nil: undefined }),
});

/** A generated day, with the tokens of each of its messages' texts and captions, by number. */
export type GeneratedDay = { readonly day: Day; readonly tokens: ReadonlyMap<number, readonly Token[]> };

/** A day of one to six messages after up to three of context, their texts and captions words and amounts. */
export const someDay: fc.Arbitrary<GeneratedDay> = fc
  .record({
    messages: fc.array(someGenerated, { minLength: 1, maxLength: 6 }),
    context: fc.array(someGenerated, { maxLength: 3 }),
    apart: someApart,
  })
  .map(({ messages, context, apart }) => {
    const tokens = new Map<number, readonly Token[]>();
    const made = (each: Generated, number: number): DayMessage => {
      tokens.set(number, [...(each.text ?? []), ...(each.attachment?.caption ?? [])]);
      return dayMessage(number, each.text && written(each.text, apart), {
        attachment: each.attachment && attachment(each.attachment.caption && written(each.attachment.caption, apart)),
      });
    };
    return {
      day: dayWith(
        messages.map((each, index) => made(each, index + 1)),
        context.map((each, index) => made(each, index - context.length)),
      ),
      tokens,
    };
  });

/** What an ask is made of, picked from a day: positions taken modulo what there is to pick from. */
const someChoice = fc.record({
  kind: fc.constantFrom<AskKind>("reimbursement", "payment-request", "payment-notice", "agreed-amount"),
  saidIn: fc.uniqueArray(fc.nat(20), { minLength: 1, maxLength: 4 }),
  about: fc.uniqueArray(fc.nat(20), { maxLength: 3 }),
  amount: fc.option(fc.nat(50), { nil: undefined }),
  what: fc.option(fc.nat(50), { nil: undefined }),
  parts: fc.array(fc.nat(50), { maxLength: 4 }),
});

type Citation = { readonly message: number; readonly token: Token };

/** An answer about a day: asks that cite messages of the day, excerpts copied from them and the amounts they write. */
export function trueAnswer({ day, tokens }: GeneratedDay, choices: readonly ChoiceOf[]): DayDraft {
  const numbers = day.messages.map(({ number }) => number);
  const attached = day.messages.filter(({ attachment }) => attachment !== undefined).map(({ number }) => number);
  const asks = choices.map((choice): Ask<number> => {
    const saidIn = [...new Set(choice.saidIn.map((n) => numbers[n % numbers.length] as number))].toSorted(
      (left, right) => left - right,
    );
    const cited = saidIn.flatMap((message) => (tokens.get(message) ?? []).map((token) => ({ message, token })));
    const amounts = cited.filter(({ token }) => token.amount !== undefined);
    const words = cited.filter(({ token }) => token.amount === undefined);
    const pick = <Each>(from: readonly Each[], n: number | undefined) =>
      n === undefined || from.length === 0 ? undefined : from[n % from.length];
    const amount = pick(amounts, choice.amount);
    const what = pick(words, choice.what);
    const parts =
      choice.kind === "payment-notice"
        ? choice.parts.flatMap((n) => {
            const part = pick(amounts, n);
            return part === undefined ? [] : [part];
          })
        : [];
    return {
      kind: choice.kind,
      saidIn,
      about: [
        ...new Set(
          choice.about.flatMap((n) => (attached.length === 0 ? [] : [attached[n % attached.length] as number])),
        ),
      ],
      amount:
        amount === undefined
          ? { state: "absent" }
          : { state: "read", value: amountCited(amount), ...excerptOf(amount) },
      what: what === undefined ? { state: "absent" } : { state: "read", ...excerptOf(what) },
      parts: withinAmount(
        parts.map((part) => ({ amount: amountCited(part), ...excerptOf(part) })),
        amount === undefined ? undefined : amountCited(amount),
      ),
    };
  });
  return {
    asks: asks.filter(
      (ask, index) =>
        asks.findIndex((other) => other.kind === ask.kind && String(other.saidIn) === String(ask.saidIn)) === index,
    ),
  };
}

export type ChoiceOf = typeof someChoice extends fc.Arbitrary<infer Choice> ? Choice : never;

/** The choices of up to four asks. */
export const someChoices = fc.array(someChoice, { maxLength: 4 });

const amountCited = ({ token }: Citation) => token.amount as number;
const excerptOf = ({ message, token }: Citation) => ({ message, excerpt: token.words });

/** The first of `parts` that come to no more than `amount`, all of them when there is no amount. */
function withinAmount<Each extends { readonly amount: number }>(parts: readonly Each[], amount: number | undefined) {
  let total = 0;
  return parts.filter((part) => {
    total += part.amount;
    return amount === undefined || total <= amount;
  });
}

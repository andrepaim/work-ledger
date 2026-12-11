import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { Ask, DayDraft } from "../../src/core/asks.ts";
import { type AskCheck, askChecks, asksOf, checkedAsks } from "../../src/core/asks-check.ts";
import { largestAmount } from "../../src/core/reading.ts";
import { amountsWrittenIn } from "../../src/core/written-amounts.ts";
import {
  type GeneratedDay,
  inventedAsks,
  inventedDay,
  inventedReading,
  someChoices,
  someDay,
  trueAnswer,
} from "./asks-support.ts";
import { dayMessage, dayWith } from "./day-support.ts";

// The checks of what a model answered about an invented day against the day sent. Every text and amount is invented.

type Draft = Ask<number>;

/** The invented answer with its ask at `index` changed by `change`. */
const changed = (index: number, change: (ask: Draft) => Draft): DayDraft => {
  const { asks } = inventedAsks();
  return { asks: asks.map((ask, at) => (at === index ? change(ask) : ask)) };
};

const [reimbursement, notice, agreed] = inventedAsks().asks as [Draft, Draft, Draft];
const readAmount = (ask: Draft) => {
  if (ask.amount.state !== "read") {
    throw new Error("the invented ask has an amount");
  }
  return ask.amount;
};

const refusal = (check: AskCheck, field: string) => ({ ok: false, refusal: { problem: "ask-refused", check, field } });

describe("accept-asks-checked: an answer whose asks cite the day truly is what the day asks", () => {
  it("takes the invented answer, an excerpt matching across a line break and runs of whitespace, as it is", () => {
    expect(checkedAsks(inventedDay(), inventedAsks())).toEqual({ ok: true, value: inventedAsks() });
  });

  it("takes an answer with no ask", () => {
    expect(checkedAsks(inventedDay(), { asks: [] })).toEqual({ ok: true, value: { asks: [] } });
  });

  it("takes an excerpt from a caption, a notice's parts that come to its amount exactly, and a notice with no amount", () => {
    const fromCaption = { ...readAmount(reimbursement), message: 1, excerpt: "R$ 480,00" };
    const exact = { ...readAmount(notice), value: 125000 };
    const parts = [{ amount: 125000, message: 3, excerpt: "1.250,00" }];
    const answer = {
      asks: [
        { ...reimbursement, amount: fromCaption },
        { ...notice, amount: exact, parts },
        { ...notice, saidIn: [3, 5], amount: { state: "absent" } as const },
      ],
    };

    expect(checkedAsks(inventedDay(), answer)).toEqual({ ok: true, value: answer });
  });

  it("takes an amount of exactly the largest a reading allows, R$ 1 billion", () => {
    const day = dayWith([dayMessage(1, "Fechado em R$ 1.000.000.000,00")]);
    const answer = {
      asks: [
        {
          ...agreed,
          saidIn: [1],
          amount: { state: "read", value: largestAmount, message: 1, excerpt: "1.000.000.000,00" } as const,
          what: { state: "absent" } as const,
        },
      ],
    };

    expect(checkedAsks(day, answer)).toEqual({ ok: true, value: answer });
  });

  it("takes an amount written with mil, and refuses the number before mil taken alone", () => {
    const day = dayWith([dayMessage(1, "Fechado em 10 mil pela etapa, e 2 mil e 500 do material")]);
    const ask = (value: number, excerpt: string) => ({
      ...agreed,
      saidIn: [1],
      amount: { state: "read", value, message: 1, excerpt } as const,
      what: { state: "absent" } as const,
    });
    const answer = {
      asks: [ask(1_000_000, "10 mil"), { ...ask(250_000, "2 mil e 500"), kind: "payment-request" as const }],
    };

    expect(checkedAsks(day, answer)).toEqual({ ok: true, value: answer });
    expect(checkedAsks(day, { asks: [ask(1_000, "10 mil")] })).toEqual(
      refusal("amount-not-in-excerpt", "asks[0].amount.value"),
    );
  });

  it("takes two asks said in the same messages when they are of different kinds, and of one kind in different messages", () => {
    const answer = {
      asks: [agreed, { ...agreed, kind: "payment-request" as const }, { ...agreed, saidIn: [4, 5] }],
    };

    expect(checkedAsks(inventedDay(), answer)).toEqual({ ok: true, value: answer });
  });
});

describe("accept-asks-checked: an answer that breaks a check is refused whole, by the check and the field, never with its text", () => {
  it.each([
    [
      "parts on a reimbursement",
      changed(0, (ask) => ({ ...ask, parts: notice.parts.slice(0, 1) })),
      "parts-not-of-a-notice",
      "asks[0].parts",
    ],
    ["an ask said in no message", changed(2, (ask) => ({ ...ask, saidIn: [] })), "said-in-none", "asks[2].saidIn"],
    [
      "an ask said in a message of the context",
      changed(0, (ask) => ({ ...ask, saidIn: [-1, 1, 2] })),
      "not-a-message-of-the-day",
      "asks[0].saidIn[0]",
    ],
    [
      "an ask said in a message after the last",
      changed(2, (ask) => ({ ...ask, saidIn: [5, 6] })),
      "not-a-message-of-the-day",
      "asks[2].saidIn[1]",
    ],
    [
      "an ask said in message 0",
      changed(2, (ask) => ({ ...ask, saidIn: [0, 5] })),
      "not-a-message-of-the-day",
      "asks[2].saidIn[0]",
    ],
    [
      "a message said twice in a row",
      changed(0, (ask) => ({ ...ask, saidIn: [1, 1, 2] })),
      "said-in-repeats",
      "asks[0].saidIn[1]",
    ],
    [
      "messages out of order",
      changed(0, (ask) => ({ ...ask, saidIn: [2, 1] })),
      "said-in-out-of-order",
      "asks[0].saidIn[1]",
    ],
    [
      "a message said twice, out of order",
      changed(0, (ask) => ({ ...ask, saidIn: [1, 2, 1] })),
      "said-in-out-of-order",
      "asks[0].saidIn[2]",
    ],
    [
      "an attachment of the context",
      changed(0, (ask) => ({ ...ask, about: [1, -1] })),
      "not-a-message-of-the-day",
      "asks[0].about[1]",
    ],
    [
      "an attachment that is a message without one",
      changed(0, (ask) => ({ ...ask, about: [2] })),
      "about-no-attachment",
      "asks[0].about[0]",
    ],
    [
      "an amount cited from the context",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), message: -1 } })),
      "not-a-message-of-the-day",
      "asks[0].amount.message",
    ],
    [
      "an amount cited from a message that does not say the ask",
      changed(2, (ask) => ({ ...ask, amount: { ...readAmount(ask), message: 3, excerpt: "300" } })),
      "not-one-of-said-in",
      "asks[2].amount.message",
    ],
    [
      "an amount whose excerpt is not in its message",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), excerpt: "R$ 480,00" } })),
      "excerpt-not-in-message",
      "asks[0].amount.excerpt",
    ],
    [
      "an amount whose excerpt is in another message that says the ask",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), excerpt: "Nota brita" } })),
      "excerpt-not-in-message",
      "asks[0].amount.excerpt",
    ],
    [
      "an amount whose excerpt differs in case",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), excerpt: "são 480,00" } })),
      "excerpt-not-in-message",
      "asks[0].amount.excerpt",
    ],
    [
      "a blank excerpt",
      changed(0, (ask) => ({ ...ask, what: { state: "read", message: 1, excerpt: " \n" } })),
      "excerpt-not-in-message",
      "asks[0].what.excerpt",
    ],
    [
      "an amount of zero",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), value: 0, excerpt: "480,00" } })),
      "amount-out-of-bounds",
      "asks[0].amount.value",
    ],
    [
      "an amount below zero",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), value: -48000 } })),
      "amount-out-of-bounds",
      "asks[0].amount.value",
    ],
    [
      "an amount above the largest",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), value: largestAmount + 1 } })),
      "amount-out-of-bounds",
      "asks[0].amount.value",
    ],
    [
      "an amount not written in its excerpt",
      changed(0, (ask) => ({ ...ask, amount: { ...readAmount(ask), value: 480 } })),
      "amount-not-in-excerpt",
      "asks[0].amount.value",
    ],
    [
      "what it is for cited from the context",
      changed(0, (ask) => ({ ...ask, what: { state: "read", message: -1, excerpt: "a brita" } })),
      "not-a-message-of-the-day",
      "asks[0].what.message",
    ],
    [
      "what it is for cited from a message that does not say the ask",
      changed(0, (ask) => ({ ...ask, what: { state: "read", message: 5, excerpt: "etapa" } })),
      "not-one-of-said-in",
      "asks[0].what.message",
    ],
    [
      "what it is for not in its message",
      changed(2, (ask) => ({ ...ask, what: { state: "read", message: 5, excerpt: "pela terceira etapa" } })),
      "excerpt-not-in-message",
      "asks[2].what.excerpt",
    ],
    [
      "a part cited from a message after the last",
      changed(1, (ask) => ({ ...ask, parts: [...ask.parts, { amount: 30000, message: 9, excerpt: "300" }] })),
      "not-a-message-of-the-day",
      "asks[1].parts[3].message",
    ],
    [
      "a part cited from a message that does not say the ask",
      changed(1, (ask) => ({ ...ask, parts: [{ amount: 48000, message: 2, excerpt: "480,00" }] })),
      "not-one-of-said-in",
      "asks[1].parts[0].message",
    ],
    [
      "a part whose excerpt is not in its message",
      changed(1, (ask) => ({ ...ask, parts: [{ amount: 30000, message: 3, excerpt: "brita 300" }] })),
      "excerpt-not-in-message",
      "asks[1].parts[0].excerpt",
    ],
    [
      "a part of zero",
      changed(1, (ask) => ({ ...ask, parts: [{ amount: 0, message: 3, excerpt: "areia 300" }] })),
      "amount-out-of-bounds",
      "asks[1].parts[0].amount",
    ],
    [
      "a part not written in its excerpt",
      changed(1, (ask) => ({
        ...ask,
        parts: [...ask.parts.slice(0, 2), { amount: 4500, message: 3, excerpt: "frete 450" }],
      })),
      "amount-not-in-excerpt",
      "asks[1].parts[2].amount",
    ],
    [
      "parts that come to more than the notice's amount",
      changed(1, (ask) => ({ ...ask, parts: [...ask.parts, { amount: 30000, message: 3, excerpt: "areia 300" }] })),
      "parts-exceed-amount",
      "asks[1].parts",
    ],
    [
      "the same ask twice, the second refused",
      { asks: [...inventedAsks().asks, { ...agreed, about: [1], what: { state: "absent" } as const }] },
      "same-ask",
      "asks[3]",
    ],
  ])("refuses an answer with %s", (_what, answer, check, field) => {
    const outcome = checkedAsks(inventedDay(), answer);

    expect(outcome).toEqual(refusal(check as AskCheck, field));
  });

  it("refuses parts above the amount by the parts, the amount cited from an excerpt that writes both", () => {
    const day = dayWith([dayMessage(1, "Paguei 100 e 200, total 250")]);
    const answer = {
      asks: [
        {
          ...notice,
          saidIn: [1],
          amount: { state: "read", value: 25000, message: 1, excerpt: "total 250" } as const,
          parts: [
            { amount: 10000, message: 1, excerpt: "100" },
            { amount: 20000, message: 1, excerpt: "200" },
          ],
        },
      ],
    };

    expect(checkedAsks(day, answer)).toEqual(refusal("parts-exceed-amount", "asks[0].parts"));
  });

  it("checks the asks in order, and the fields of each in order, naming the first at fault", () => {
    const answer = {
      asks: [
        { ...reimbursement, about: [2], amount: { ...readAmount(reimbursement), value: 0 } },
        { ...agreed, saidIn: [] },
      ],
    };

    expect(checkedAsks(inventedDay(), answer)).toEqual(refusal("about-no-attachment", "asks[0].about[0]"));
  });
});

/** A generated day and a true answer about it. */
const someAnswered = fc
  .tuple(someDay, someChoices)
  .map(([generated, choices]) => ({ generated, answer: trueAnswer(generated, choices) }));

/** The day's numbers that are not those of `saidIn`. */
const outside = ({ day }: GeneratedDay, saidIn: readonly number[]) =>
  day.messages.map(({ number }) => number).filter((number) => !saidIn.includes(number));

/** Each way of changing one thing of the ask at `index` so that it breaks one check, with that check and its field. */
function breakings(generated: GeneratedDay, ask: Draft, index: number) {
  const at = `asks[${index}]`;
  const [first = 0, second] = ask.saidIn;
  const last = generated.day.messages.length;
  const bare = generated.day.messages.find(({ attachment }) => attachment === undefined)?.number;
  const other = outside(generated, ask.saidIn)[0];
  const changes: [AskCheck, string, Draft][] = [
    ["said-in-none", `${at}.saidIn`, { ...ask, saidIn: [] }],
    ["not-a-message-of-the-day", `${at}.saidIn[0]`, { ...ask, saidIn: [-1 - (first % 5), ...ask.saidIn.slice(1)] }],
    ["not-a-message-of-the-day", `${at}.saidIn[${ask.saidIn.length}]`, { ...ask, saidIn: [...ask.saidIn, last + 1] }],
    ["said-in-repeats", `${at}.saidIn[1]`, { ...ask, saidIn: [first, ...ask.saidIn] }],
    ["not-a-message-of-the-day", `${at}.about[${ask.about.length}]`, { ...ask, about: [...ask.about, 0] }],
  ];
  if (second !== undefined) {
    changes.push([
      "said-in-out-of-order",
      `${at}.saidIn[1]`,
      { ...ask, saidIn: [second, first, ...ask.saidIn.slice(2)] },
    ]);
  }
  if (bare !== undefined) {
    changes.push(["about-no-attachment", `${at}.about[0]`, { ...ask, about: [bare, ...ask.about] }]);
  }
  if (ask.kind !== "payment-notice") {
    const part = { amount: 1, message: first, excerpt: "0,01" };
    changes.push(["parts-not-of-a-notice", `${at}.parts`, { ...ask, parts: [part] }]);
  }
  const cited = (
    path: string,
    words: { readonly message: number; readonly excerpt: string },
    with_: (changed: typeof words) => Draft,
  ) => {
    changes.push(["not-a-message-of-the-day", `${path}.message`, with_({ ...words, message: -1 })]);
    changes.push(["excerpt-not-in-message", `${path}.excerpt`, with_({ ...words, excerpt: `${words.excerpt}§` })]);
    if (other !== undefined) {
      changes.push(["not-one-of-said-in", `${path}.message`, with_({ ...words, message: other })]);
    }
  };
  const amount = (path: string, value: number, excerpt: string, with_: (value: number) => Draft) => {
    const unwritten = value === largestAmount ? value - 1 : value + 1;
    changes.push(["amount-out-of-bounds", path, with_(0)]);
    changes.push(["amount-out-of-bounds", path, with_(largestAmount + 1)]);
    if (!amountsWrittenIn(excerpt).includes(unwritten)) {
      changes.push(["amount-not-in-excerpt", path, with_(unwritten)]);
    }
  };
  const { amount: stated, what } = ask;
  if (stated.state === "read") {
    cited(`${at}.amount`, stated, (words) => ({ ...ask, amount: { ...stated, ...words } }));
    amount(`${at}.amount.value`, stated.value, stated.excerpt, (value) => ({ ...ask, amount: { ...stated, value } }));
  }
  if (what.state === "read") {
    cited(`${at}.what`, what, (words) => ({ ...ask, what: { ...what, ...words } }));
  }
  ask.parts.forEach((part, place) => {
    const withPart = (changed: typeof part) => ({
      ...ask,
      parts: ask.parts.map((each, n) => (n === place ? changed : each)),
    });
    cited(`${at}.parts[${place}]`, part, (words) => withPart({ ...part, ...words }));
    amount(`${at}.parts[${place}].amount`, part.amount, part.excerpt, (value) => withPart({ ...part, amount: value }));
  });
  return changes;
}

describe("accept-asks-checked: any true answer about any day is taken, and breaking it in any one way is refused by that check", () => {
  it("takes an answer whose asks cite messages of the day, excerpts copied from them and the amounts they write", () => {
    fc.assert(
      fc.property(someAnswered, ({ generated, answer }) => {
        expect(checkedAsks(generated.day, answer)).toEqual({ ok: true, value: answer });
      }),
    );
  });

  it("refuses a true answer with one number, excerpt or amount changed to break a check, by that check and its field", () => {
    fc.assert(
      fc.property(
        someAnswered.filter(({ answer }) => answer.asks.length > 0),
        fc.nat(),
        fc.nat(),
        ({ generated, answer }, which, how) => {
          const index = which % answer.asks.length;
          const changes = breakings(generated, answer.asks[index] as Draft, index);
          const [check, field, ask] = changes[how % changes.length] as (typeof changes)[number];
          const broken = { asks: answer.asks.map((each, at) => (at === index ? ask : each)) };

          expect(checkedAsks(generated.day, broken)).toEqual(refusal(check, field));
        },
      ),
      { numRuns: 500 },
    );
  });

  it("refuses a true answer with one of its asks given again, by the second", () => {
    fc.assert(
      fc.property(
        someAnswered.filter(({ answer }) => answer.asks.length > 0),
        fc.nat(),
        ({ generated, answer }, which) => {
          const again = answer.asks[which % answer.asks.length] as Draft;

          expect(checkedAsks(generated.day, { asks: [...answer.asks, again] })).toEqual(
            refusal("same-ask", `asks[${answer.asks.length}]`),
          );
        },
      ),
    );
  });
});

describe("accept-asks-in-core: the checks and the shape of an answer are the core's, so that a kept reading is checked again", () => {
  it("names the twelve checks, in the order they are applied to an ask", () => {
    expect(askChecks).toEqual([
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
    ]);
  });

  it("takes back what a day asks as JSON gives it back, an empty list included, as it was", () => {
    expect(asksOf(JSON.parse(JSON.stringify(inventedReading())))).toEqual({ ok: true, value: inventedReading() });
    expect(asksOf({ asks: [] })).toEqual({ ok: true, value: { asks: [] } });
  });

  it("does not check the content of what it takes back, which only the day can check", () => {
    const [first, ...rest] = inventedAsks().asks;
    const broken = { asks: [...rest, { ...first, saidIn: [-1], parts: [{ amount: 0, message: 9, excerpt: "" }] }] };

    expect(asksOf(broken)).toEqual({ ok: true, value: broken });
  });

  const [ask] = inventedAsks().asks;
  it.each<[string, unknown, string]>([
    ["not an object", [], "asks"],
    ["without asks", {}, "asks"],
    ["with an ask of a kind not in the list", { asks: [{ ...ask, kind: "invoice" }] }, "asks[0].kind"],
    [
      "with an amount that is not a whole number",
      { asks: [{ ...ask, amount: { ...ask?.amount, value: 1.5 } }] },
      "asks[0].amount",
    ],
    ["with a field beside the asks", { asks: [], model: "invented" }, "model"],
  ])("refuses what is kept %s, by the field of another shape", (_what, value, field) => {
    expect(asksOf(value)).toEqual({ ok: false, refusal: { problem: "of-another-shape", field } });
  });
});

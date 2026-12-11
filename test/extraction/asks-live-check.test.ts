import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DayReading } from "../../src/core/asks.ts";
import { checkedAsks } from "../../src/core/asks-check.ts";
import { daySent } from "../../src/core/conversation-day.ts";
import { accepted, type Outcome } from "../../src/core/outcome.ts";
import { checkAsks, inventedDayOf, inventedDays } from "../../src/extraction/asks-live-check.ts";
import type { Problem } from "../../src/extraction/chatgpt/protocol.ts";
import type { ConversationReader, DayProblem } from "../../src/extraction/reader.ts";
import { inventedAsks, inventedDay } from "../core/asks-support.ts";
import { dayMessage, dayWith } from "../core/day-support.ts";
import { scriptedConversationReader } from "./scripted-conversation-reader.ts";

// The live check of the reader of days, with scripted readers, on the invented days of fixtures/days/. Every name, text
// and amount is invented.

const fixture = (name: string) => readFileSync(new URL(`./fixtures/days/${name}`, import.meta.url), "utf8");
const intro =
  "Reading what the invented days of conversation ask, on the kept sign-in, without a browser. It is not signed out at the end.";
const header = [
  intro,
  "models listed: invented-model-a, invented-model-b",
  "using invented-model-a",
  "each day is invented; test/extraction/fixtures/README.md says what each holds",
];

/** The invented answer, checked against the invented day. */
function inventedReading(): Outcome<DayReading, DayProblem> {
  return checkedAsks(inventedDay(), inventedAsks());
}

type Options = {
  readonly reader?: ConversationReader;
  readonly model?: string;
  readonly token?: Outcome<string, Problem>;
  readonly load?: (name: string) => string;
  readonly interruptAt?: number;
};

/** Runs the check with a scripted session, client and reader, and gives what it printed and what was asked. */
async function run(options: Options = {}) {
  const lines: string[] = [];
  const loaded: string[] = [];
  const models: string[] = [];
  const interrupt = new AbortController();
  const reader = options.reader ?? scriptedConversationReader(accepted({ asks: [] }));
  const passed = await checkAsks({
    session: { token: async () => options.token ?? accepted("invented-access-token") },
    client: { models: async () => accepted(["invented-model-a", "invented-model-b"]) },
    reader: (model) => {
      models.push(model);
      return {
        read: (day, signal) => {
          if (loaded.length === options.interruptAt) {
            interrupt.abort();
          }
          return reader.read(day, signal);
        },
      };
    },
    load: (name) => {
      loaded.push(name);
      return (options.load ?? fixture)(name);
    },
    model: options.model,
    print: (line) => lines.push(line),
    signal: interrupt.signal,
  });
  return { passed, lines, loaded, models };
}

/** The file of an invented day of one message, with `fields` in place of the message's. */
const oneMessage = (fields: Record<string, unknown>, day: unknown = "2026-01-14") =>
  JSON.stringify({
    day,
    messages: [{ id: "invented-1", at: "2026-01-14T12:00:00Z", owner: false, text: "Oi", ...fields }],
  });

describe("accept-check-asks: the invented days are read from their files into the days sent", () => {
  it("knows the three invented days, in the order it reads them", () => {
    expect(inventedDays()).toEqual(["contractor.json", "baker.json", "greetings.json"]);
  });

  it("reads the contractor's day, its context, its attachments, the documents read and what it quotes", () => {
    const day = inventedDayOf(fixture("contractor.json"));

    expect(day.ok && day.value.context.map(({ number, id }) => [number, id])).toEqual([
      [-2, "contractor-01"],
      [-1, "contractor-02"],
    ]);
    expect(day.ok && day.value.messages).toHaveLength(11);
    expect(day.ok && day.value.messages[1]).toEqual(
      dayMessage(2, "Nota da brita", {
        id: "contractor-04",
        sender: { side: "other", name: "Empreiteiro Inventado" },
        time: "08:11",
        attachment: { kind: "image", caption: undefined, document: { kind: "receipt", total: 48000 } },
      } as Parameters<typeof dayMessage>[2]),
    );
    expect(day.ok && day.value.messages.map(({ forwarded, quotes }) => [forwarded, quotes]).slice(4)).toEqual([
      [true, undefined],
      [true, undefined],
      [false, undefined],
      [false, undefined],
      [false, undefined],
      [false, undefined],
      [false, 10],
    ]);
  });

  it("reads every invented day into a day of São Paulo with messages to read", () => {
    const days = inventedDays().map((name) => inventedDayOf(fixture(name)));

    expect(days.map((day) => day.ok && [day.value.day, day.value.context.length, day.value.messages.length])).toEqual([
      ["2026-01-14", 2, 11],
      ["2026-02-05", 2, 6],
      ["2026-03-10", 0, 6],
    ]);
  });

  it("reads a message's sender, text, quote, forwarding and attachment as the file writes them, with nothing more", () => {
    const file = JSON.stringify({
      day: "2026-01-14",
      messages: [
        { id: "a", at: "2026-01-14T12:00:00Z", owner: true },
        {
          id: "b",
          at: "2026-01-14T12:01:00Z",
          owner: false,
          name: "Ana",
          text: "Segue",
          quotes: "a",
          forwarded: false,
          attachment: { kind: "audio" },
        },
        {
          id: "c",
          at: "2026-01-14T12:02:00Z",
          owner: false,
          attachment: { kind: "document", caption: "Recibo", document: { kind: "receipt", total: 1 } },
        },
        { id: "d", at: "2026-01-14T12:03:00Z", owner: false, attachment: { kind: "image", document: {} } },
        {
          id: "e",
          at: "2026-01-14T12:04:00Z",
          owner: false,
          attachment: { kind: "other", document: { kind: "other" } },
        },
      ],
    });

    expect(inventedDayOf(file)).toEqual({
      ok: true,
      value: dayWith([
        dayMessage(1, undefined, { id: "a", sender: { side: "owner" }, time: "09:00" }),
        dayMessage(2, "Segue", {
          id: "b",
          sender: { side: "other", name: "Ana" },
          time: "09:01",
          quotes: 1,
          attachment: { kind: "audio", caption: undefined, document: undefined },
        }),
        dayMessage(3, undefined, {
          id: "c",
          sender: { side: "other", name: undefined },
          time: "09:02",
          attachment: { kind: "document", caption: "Recibo", document: { kind: "receipt", total: 1 } },
        } as Parameters<typeof dayMessage>[2]),
        dayMessage(4, undefined, {
          id: "d",
          sender: { side: "other", name: undefined },
          time: "09:03",
          attachment: { kind: "image", caption: undefined, document: { kind: undefined, total: undefined } },
        }),
        dayMessage(5, undefined, {
          id: "e",
          sender: { side: "other", name: undefined },
          time: "09:04",
          attachment: { kind: "other", caption: undefined, document: { kind: "other", total: undefined } },
        }),
      ]),
    });
  });

  it.each([
    ["not JSON", "{", "not JSON"],
    ["no day", JSON.stringify({ messages: [] }), "day"],
    ["a day that is not one", oneMessage({}, "2026-02-30"), "day"],
    ["a day that is a number", oneMessage({}, 20260114), "day"],
    ["messages that are not a list", JSON.stringify({ day: "2026-01-14", messages: {} }), "messages"],
    ["a message without an id", oneMessage({ id: undefined }), "messages[0].id"],
    ["a blank id", oneMessage({ id: "" }), "messages[0].id"],
    ["an instant with milliseconds", oneMessage({ at: "2026-01-14T12:00:00.000Z" }), "messages[0].at"],
    ["an instant that is a number", oneMessage({ at: 1 }), "messages[0].at"],
    ["an instant after other words", oneMessage({ at: "em 2026-01-14T12:00:00Z" }), "messages[0].at"],
    ["an instant before other words", oneMessage({ at: "2026-01-14T12:00:00Z mais" }), "messages[0].at"],
    ["no word of who sent it", oneMessage({ owner: undefined }), "messages[0].owner"],
    ["a name that is not text", oneMessage({ name: 1 }), "messages[0].name"],
    ["a text that is not text", oneMessage({ text: ["Oi"] }), "messages[0].text"],
    ["a quote that is not an id", oneMessage({ quotes: 1 }), "messages[0].quotes"],
    ["forwarded as text", oneMessage({ forwarded: "yes" }), "messages[0].forwarded"],
    ["an attachment without a kind", oneMessage({ attachment: {} }), "messages[0].attachment"],
    ["an attachment of another kind", oneMessage({ attachment: { kind: "sticker" } }), "messages[0].attachment"],
    [
      "a caption that is not text",
      oneMessage({ attachment: { kind: "image", caption: 1 } }),
      "messages[0].attachment.caption",
    ],
    [
      "a document that is text",
      oneMessage({ attachment: { kind: "image", document: "receipt" } }),
      "messages[0].attachment.document",
    ],
    [
      "a document that is null",
      oneMessage({ attachment: { kind: "image", document: null } }),
      "messages[0].attachment.document",
    ],
    [
      "a document of another kind",
      oneMessage({ attachment: { kind: "image", document: { kind: "invoice" } } }),
      "messages[0].attachment.document.kind",
    ],
    [
      "a document's total of zero",
      oneMessage({ attachment: { kind: "image", document: { total: 0 } } }),
      "messages[0].attachment.document.total",
    ],
    [
      "a document's total with a fraction",
      oneMessage({ attachment: { kind: "image", document: { total: 1.5 } } }),
      "messages[0].attachment.document.total",
    ],
    ["no message on the day", oneMessage({ at: "2026-01-14T02:59:59Z" }), "no message on the day"],
  ])("refuses a file with %s, saying what is wrong", (_what, file, fault) => {
    expect(inventedDayOf(file)).toEqual({ ok: false, refusal: fault });
  });
});

describe("accept-check-asks: the live check reads each invented day on the kept sign-in and prints the text sent and the asks read or the problem", () => {
  it("prints each day as sent and the asks read, with the model asked for, and passes when every day was read", async () => {
    const reader = scriptedConversationReader(inventedReading(), accepted({ asks: [] }));
    const { passed, lines, loaded, models } = await run({ reader, model: "invented-model-a" });
    const sent = (name: string) => {
      const day = inventedDayOf(fixture(name));
      return day.ok
        ? daySent(day.value)
            .split("\n")
            .map((line) => `  | ${line}`)
        : [];
    };

    expect(passed).toBe(true);
    expect(lines).toEqual([
      ...header,
      "contractor.json:",
      ...sent("contractor.json"),
      "  asks: 3",
      "    reimbursement, said in [1,2], about [1]",
      '      amount: 48000 centavos, from [2] "480,00"',
      '      what: from [1] "a brita"',
      "    payment-notice, said in [3], about []",
      '      amount: 125000 centavos, from [3] "pix de 1.250,00"',
      "      what: absent",
      '      part: 30000 centavos, from [3] "areia 300"',
      '      part: 50000 centavos, from [3] "cimento 500"',
      '      part: 45000 centavos, from [3] "frete 450"',
      "    agreed-amount, said in [5], about []",
      '      amount: 600000 centavos, from [5] "6000"',
      '      what: from [5] "pela  segunda\\netapa"',
      "baker.json:",
      ...sent("baker.json"),
      "  asks: none",
      "greetings.json:",
      ...sent("greetings.json"),
      "  asks: none",
    ]);
    expect(sent("contractor.json")).toContain('  | [2] 08:11, from the other side, "Empreiteiro Inventado"');
    expect(loaded).toEqual(["contractor.json", "baker.json", "greetings.json"]);
    expect(models).toEqual(["invented-model-a"]);
    expect(reader.asked.map(({ day }) => day.day)).toEqual(["2026-01-14", "2026-02-05", "2026-03-10"]);
  });

  it("prints an ask with no amount and nothing it is for as absent", async () => {
    const [, , agreed] = inventedAsks().asks;
    const absent = { state: "absent" } as const;
    const answer = { asks: agreed === undefined ? [] : [{ ...agreed, amount: absent, what: absent }] };
    const reader = scriptedConversationReader(checkedAsks(inventedDay(), answer));
    const { lines } = await run({ reader });

    expect(lines.slice(header.length + 2 + sentLength(), header.length + 5 + sentLength())).toEqual([
      "    agreed-amount, said in [5], about []",
      "      amount: absent",
      "      what: absent",
    ]);
  });

  it("uses the model named", async () => {
    const { lines, models } = await run({ model: "invented-model-b" });

    expect(lines).toContain("using invented-model-b");
    expect(models).toEqual(["invented-model-b"]);
  });

  it.each([
    [{ problem: "answer-incomplete", reason: "max_output_tokens" }, "problem: answer-incomplete (max_output_tokens)"],
    [{ problem: "answer-incomplete", reason: undefined }, "problem: answer-incomplete (no reason given)"],
    [{ problem: "answer-empty" }, "problem: answer-empty"],
    [{ problem: "answer-not-json" }, "problem: answer-not-json"],
    [
      { problem: "answer-of-another-shape", field: "asks[0].kind" },
      "problem: answer-of-another-shape, at asks[0].kind",
    ],
    [
      { problem: "ask-refused", check: "amount-not-in-excerpt", field: "asks[1].amount.value" },
      "problem: ask-refused, amount-not-in-excerpt, at asks[1].amount.value",
    ],
    [{ problem: "no-answer" }, "problem: no-answer (OpenAI could not be reached, or answered with a redirect)"],
    [
      { problem: "usage-limit", status: 429, code: "subscription_sharing_usage_limit_exceeded", param: undefined },
      "problem: usage-limit (the plan's usage limit is reached (status 429, code subscription_sharing_usage_limit_exceeded, param -))",
    ],
  ] as const)("prints a day whose reading stopped with %o by the problem's name, and fails", async (problem, words) => {
    const reader = scriptedConversationReader({ ok: false, refusal: problem }, accepted({ asks: [] }));
    const { passed, lines } = await run({ reader });

    expect(passed).toBe(false);
    expect(lines[header.length + 1 + sentLength()]).toBe(`  ${words}`);
    expect(lines.filter((line) => line.startsWith("  asks"))).toEqual(["  asks: none", "  asks: none"]);
  });

  it("says a file is not an invented day, reads the others, and fails", async () => {
    const load = (name: string) => (name === "baker.json" ? "{" : fixture(name));
    const { passed, lines } = await run({ load });

    expect(passed).toBe(false);
    expect(lines).toContain("  not an invented day: not JSON");
    expect(lines.filter((line) => line.startsWith("  asks"))).toEqual(["  asks: none", "  asks: none"]);
  });

  it("stops after the day being read when interrupted, and fails", async () => {
    const { passed, lines, loaded } = await run({ interruptAt: 2 });

    expect(passed).toBe(false);
    expect(lines.at(-1)).toBe("  interrupted: the days not yet read are left out");
    expect(lines.filter((line) => line.startsWith("  asks"))).toEqual(["  asks: none"]);
    expect(loaded).toEqual(["contractor.json", "baker.json"]);
  });

  it("says to sign in first when no sign-in is kept, and reads nothing", async () => {
    const { passed, lines, loaded, models } = await run({
      token: { ok: false, refusal: { problem: "signed-out", status: undefined, code: undefined, param: undefined } },
    });

    expect(passed).toBe(false);
    expect(lines).toEqual([
      intro,
      "kept sign-in: signed out or revoked: sign in again (status -, code -, param -)",
      "run npm run sign-in first, then try again",
    ]);
    expect([loaded, models]).toEqual([[], []]);
  });

  it("reads nothing when no model can be used", async () => {
    const { passed, lines, loaded } = await run({ model: "invented-model-z" });

    expect(passed).toBe(false);
    expect(lines).toEqual([
      intro,
      "models listed: invented-model-a, invented-model-b",
      "no model to use: invented-model-z is not listed for this account",
    ]);
    expect(loaded).toEqual([]);
  });
});

/** How many lines the text sent for the contractor's day takes. */
function sentLength(): number {
  const day = inventedDayOf(fixture("contractor.json"));
  return day.ok ? daySent(day.value).split("\n").length : 0;
}

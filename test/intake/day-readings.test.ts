import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { DayReading } from "../../src/core/asks.ts";
import { type Message, recordAttachment, recordConversationImport, type Scope } from "../../src/core/conversation.ts";
import { type Day, daySent } from "../../src/core/conversation-day.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import { type DayRecord, daysIn } from "../../src/core/kept-days.ts";
import { recordReading } from "../../src/core/kept-readings.ts";
import { centavos } from "../../src/core/money.ts";
import { accepted, type Outcome, refused } from "../../src/core/outcome.ts";
import { checkedReading } from "../../src/core/reading.ts";
import type { ConversationReader, DayProblem } from "../../src/extraction/reader.ts";
import { type DayReadingReport, type DayReadingRequest, dayReader } from "../../src/intake/day-readings.ts";
import { dayHash } from "../../src/store/day-hash.ts";
import { openStore, type Store } from "../../src/store/store.ts";
import { chatReading, fetchedFile, hashOf } from "../core/conversation-support.ts";
import { chat, chatMessage, dayReadAt } from "../core/day-support.ts";
import { model, readFile, receipt } from "../core/reading-support.ts";
import { scriptedConversationReader } from "../extraction/scripted-conversation-reader.ts";

// Every database here is in memory and holds an invented conversation; every reading of a day comes from a scripted
// reader: nothing here reaches a model.

/** The invented week the conversation is read over, 12 to 17 January 2026 in São Paulo, as a range of instants. */
const week = { conversation: chat, from: "2026-01-12T03:00:00Z", to: "2026-01-18T03:00:00Z" } as const;
const scope: Scope = { source: "wacli", ...week };

/** The week's messages: two on Monday, one on Tuesday, two on Thursday and one on Saturday. */
const weekMessages = (): readonly Message[] => [
  chatMessage("m1", "2026-01-12T12:00:00Z", { text: "Paguei 480,00 da brita, me devolve?" }),
  chatMessage("m2", "2026-01-12T13:00:00Z", { text: "Fechado em 6000 pela etapa", fromOwner: true }),
  chatMessage("m3", "2026-01-13T12:00:00Z", { text: "Bom dia" }),
  chatMessage("m4", "2026-01-15T12:00:00Z", { text: "Chego às 8" }),
  chatMessage("m5", "2026-01-15T14:00:00Z", { text: "Ok" }),
  chatMessage("m6", "2026-01-17T12:00:00Z", { text: "Até segunda" }),
];
const weekDays = ["2026-01-12", "2026-01-13", "2026-01-15", "2026-01-17"];

/** What Monday asks: the brita paid, to be paid back, and the stage settled. */
const mondayAsks = (): DayReading => ({
  asks: [
    {
      kind: "reimbursement",
      saidIn: [1],
      about: [],
      amount: { state: "read", value: centavos(48000), message: 1, excerpt: "480,00" },
      what: { state: "read", message: 1, excerpt: "da brita" },
      parts: [],
    },
    {
      kind: "agreed-amount",
      saidIn: [2],
      about: [],
      amount: { state: "read", value: centavos(600000), message: 2, excerpt: "6000" },
      what: { state: "read", message: 2, excerpt: "pela etapa" },
      parts: [],
    },
  ],
});

const read = (reading: DayReading = { asks: [] }): Outcome<DayReading, DayProblem> => accepted(reading);
const problem = (refusal: DayProblem): Outcome<DayReading, DayProblem> => refused(refusal);
const usageLimit = problem({ problem: "usage-limit", status: 429, code: undefined, param: undefined });

/** Imports `messages` into `store` under `id`, as the week's import of the conversation. */
function imported(store: Store, messages: readonly Message[], id = "import-1"): Store {
  const changed = store.change((records) => {
    const conversations = recordConversationImport(
      records.conversations,
      chatReading(id, messages, { ...week, at: "2026-01-18T12:00:00.000Z" }),
    );
    return conversations.ok ? accepted({ ...records, conversations: conversations.value }) : conversations;
  });
  if (!changed.ok) {
    throw new Error(`not imported: ${JSON.stringify(changed.refusal)}`);
  }
  return store;
}

/** A store in memory holding the week's messages, or `messages`. */
const holding = (messages = weekMessages()) => imported(openStore(":memory:"), messages);

const request = (fields: Partial<DayReadingRequest> = {}): DayReadingRequest => ({ ...week, at: dayReadAt, ...fields });

/** What a run reports over the week, with nothing done unless `fields` says otherwise. */
const report = (fields: Partial<DayReadingReport>): DayReadingReport => ({
  days: 4,
  read: 0,
  asks: {},
  current: 0,
  failed: {},
  refused: {},
  notRead: {},
  notRecorded: 0,
  left: 0,
  stopped: undefined,
  again: undefined,
  ...fields,
});

/** The days of the week as `store` makes them now, oldest first. */
const daysNow = (store: Store) => {
  const { conversations, readings } = store.read();
  return daysIn(conversations, readings, scope, jobTimeZone);
};

/** The record of `day` read now into `reading`, under the hash of its text. */
const readRecord = (day: Day, reading: DayReading = { asks: [] }): DayRecord => ({
  source: "wacli",
  conversation: chat,
  day: day.day,
  hash: dayHash(day),
  model,
  at: dayReadAt,
  state: "read",
  reading,
});

/** Reads the week's days in `store` with `reader`, with `fields` in the request. */
const readDays = (store: Store, reader: ConversationReader, fields: Partial<DayReadingRequest> = {}) =>
  dayReader(store, reader, model, jobTimeZone)(request(fields));

const askedDays = (reader: ReturnType<typeof scriptedConversationReader>) => reader.asked.map(({ day }) => day.day);

describe("accept-days-read: the days of a conversation's range with a message are read oldest first, each recorded as it is read", () => {
  it("reads each day of the range that has a message, oldest first, as it is sent, and records what it asks", async () => {
    const store = holding();
    const reader = scriptedConversationReader(read(mondayAsks()), read());

    expect(await readDays(store, reader)).toEqual({
      ok: true,
      value: report({ read: 4, asks: { reimbursement: 1, "agreed-amount": 1 } }),
    });
    const days = daysNow(store);

    expect(days.map((each) => each.day)).toEqual(weekDays);
    expect(reader.asked.map(({ day }) => day)).toEqual(days);
    expect(store.read().days).toEqual([
      readRecord(days[0] as Day, mondayAsks()),
      ...days.slice(1).map((each) => readRecord(each)),
    ]);
  });

  it("reads nothing of a range, of another conversation or with no message, and records nothing", async () => {
    const store = holding();
    const reader = scriptedConversationReader(read());

    expect(await readDays(store, reader, { conversation: "5500000000002@s.whatsapp.net" })).toEqual({
      ok: true,
      value: report({ days: 0 }),
    });
    expect(await readDays(store, reader, { from: "2026-01-14T03:00:00Z", to: "2026-01-15T03:00:00Z" })).toEqual({
      ok: true,
      value: report({ days: 0 }),
    });
    expect(reader.asked).toEqual([]);
    expect(store.read().days).toEqual([]);
  });

  it("records each outcome before reading the next day, and asks for the next only once the one before has ended", async () => {
    const store = holding();
    const seen: number[] = [];
    let running = 0;
    let most = 0;
    const scripted = scriptedConversationReader(read(mondayAsks()), problem({ problem: "answer-empty" }), read());
    const reader: ConversationReader = {
      read: async (day, signal) => {
        seen.push(store.read().days.length);
        running += 1;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, 1));
        running -= 1;
        return scripted.read(day, signal);
      },
    };
    await readDays(store, reader);

    expect(seen).toEqual([0, 1, 2, 3]);
    expect(most).toBe(1);
  });

  it("records an answer that is not what the day asks as failed, by its problem, its check and its field, and goes on", async () => {
    const store = holding();
    const reader = scriptedConversationReader(
      problem({ problem: "answer-of-another-shape", field: "asks[0].kind" }),
      problem({ problem: "ask-refused", check: "excerpt-not-in-message", field: "asks[0].what.excerpt" }),
      problem({ problem: "answer-incomplete", reason: "max_output_tokens" }),
      read(),
    );

    expect(await readDays(store, reader)).toEqual({
      ok: true,
      value: report({
        read: 1,
        failed: { "answer-of-another-shape": 1, "ask-refused": 1, "answer-incomplete": 1 },
        refused: { "excerpt-not-in-message": 1 },
      }),
    });
    const [monday, tuesday, thursday, saturday] = daysNow(store) as [Day, Day, Day, Day];
    const failed = (
      day: Day,
      fields: Pick<Extract<DayRecord, { readonly state: "failed" }>, "problem" | "check" | "field">,
    ) => ({
      source: "wacli",
      conversation: chat,
      day: day.day,
      hash: dayHash(day),
      model,
      at: dayReadAt,
      state: "failed",
      ...fields,
    });

    expect(store.read().days).toEqual([
      failed(monday, { problem: "answer-of-another-shape", check: undefined, field: "asks[0].kind" }),
      failed(tuesday, { problem: "ask-refused", check: "excerpt-not-in-message", field: "asks[0].what.excerpt" }),
      failed(thursday, { problem: "answer-incomplete", check: undefined, field: undefined }),
      readRecord(saturday),
    ]);
  });

  it("counts a problem that may pass by its name, records nothing for that day and goes on", async () => {
    const store = holding();
    const noAnswer = problem({ problem: "no-answer" });
    const reader = scriptedConversationReader(noAnswer, problem({ problem: "timed-out" }), noAnswer, read());

    expect(await readDays(store, reader)).toEqual({
      ok: true,
      value: report({ read: 1, notRead: { "no-answer": 2, "timed-out": 1 } }),
    });
    expect(store.read().days.map((each) => each.day)).toEqual(weekDays.slice(3));
  });

  it("counts an outcome it cannot record, as one by a model whose name is not a slug, and records nothing", async () => {
    const store = holding();

    expect(
      await dayReader(store, scriptedConversationReader(read()), "invented model", jobTimeZone)(request()),
    ).toEqual({
      ok: true,
      value: report({ notRecorded: 4 }),
    });
    expect(store.read().days).toEqual([]);
  });
});

describe("accept-days-read: a run stops when the model access cannot be used or it is interrupted, keeping what it read", () => {
  it("stops at a problem of the access, keeping the days read before it, and a later run reads the rest", async () => {
    const store = holding();
    const first = scriptedConversationReader(read(mondayAsks()), usageLimit);

    expect(await readDays(store, first)).toEqual({
      ok: true,
      value: report({ read: 1, asks: { reimbursement: 1, "agreed-amount": 1 }, left: 3, stopped: "usage-limit" }),
    });
    expect(askedDays(first)).toEqual(weekDays.slice(0, 2));
    expect(store.read().days.map((each) => each.day)).toEqual(weekDays.slice(0, 1));

    const later = scriptedConversationReader(read());
    expect(await readDays(store, later)).toEqual({ ok: true, value: report({ read: 3, current: 1 }) });
    expect(askedDays(later)).toEqual(weekDays.slice(1));
  });

  it.each<[string, DayProblem]>([
    ["not signed in", { problem: "signed-out", status: 401, code: undefined, param: undefined }],
    ["the model refusing the plan", { problem: "not-entitled", status: 403, code: undefined, param: undefined }],
    ["the sign-in kept unreadable", { problem: "kept-sign-in", path: "/invented/sign-in.json", why: "unreadable" }],
  ])("stops at once when %s, reading nothing more", async (_what, refusal) => {
    const store = holding();
    const reader = scriptedConversationReader(problem(refusal));

    expect(await readDays(store, reader)).toEqual({
      ok: true,
      value: report({ left: 4, stopped: refusal.problem as DayReadingReport["stopped"] }),
    });
    expect(reader.asked).toHaveLength(1);
    expect(store.read().days).toEqual([]);
  });

  it("reads nothing once interrupted before it starts", async () => {
    const store = holding();
    const reader = scriptedConversationReader(read());
    const interrupt = new AbortController();
    interrupt.abort();

    expect(await readDays(store, reader, { signal: interrupt.signal })).toEqual({
      ok: true,
      value: report({ left: 4, stopped: "cancelled" }),
    });
    expect(reader.asked).toEqual([]);
  });

  it("stops between two days when interrupted, keeping the day read meanwhile, and gives the reader the request's signal", async () => {
    const store = holding();
    const interrupt = new AbortController();
    const signals: AbortSignal[] = [];
    const reader: ConversationReader = {
      read: async (_day, signal) => {
        signals.push(signal);
        interrupt.abort();
        return read();
      },
    };

    expect(await readDays(store, reader, { signal: interrupt.signal })).toEqual({
      ok: true,
      value: report({ read: 1, left: 3, stopped: "cancelled" }),
    });
    expect(signals).toEqual([interrupt.signal]);
    expect(store.read().days.map((each) => each.day)).toEqual(weekDays.slice(0, 1));
  });

  it("takes a problem that may pass once interrupted for the interruption's, counting nothing", async () => {
    const store = holding();
    const interrupt = new AbortController();
    const reader: ConversationReader = {
      read: async () => {
        interrupt.abort();
        return problem({ problem: "interrupted" });
      },
    };

    expect(await readDays(store, reader, { signal: interrupt.signal })).toEqual({
      ok: true,
      value: report({ left: 4, stopped: "cancelled" }),
    });
  });

  it("gives the reader a signal never interrupted when the request has none", async () => {
    const signals: AbortSignal[] = [];
    const reader: ConversationReader = {
      read: async (_day, signal) => {
        signals.push(signal);
        return read();
      },
    };
    await readDays(holding(), reader);

    expect(signals.map((signal) => signal.aborted)).toEqual([false, false, false, false]);
  });

  it("refuses a run while another is going, at once and reading nothing, and lets the next run once it ends", async () => {
    const store = holding();
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = () => resolve();
    });
    const scripted = scriptedConversationReader(read());
    const held: ConversationReader = {
      read: async (day, signal) => {
        await released;
        return scripted.read(day, signal);
      },
    };
    const run = dayReader(store, held, model, jobTimeZone);
    const first = run(request());

    expect(await run(request())).toEqual({ ok: false, refusal: { reason: "another-day-reading-running" } });
    release();
    expect(await first).toEqual({ ok: true, value: report({ read: 4 }) });
    expect(await run(request())).toEqual({ ok: true, value: report({ current: 4 }) });
    expect(scripted.asked).toHaveLength(4);
  });
});

describe("accept-days-read: a day is read again only when it is to be read", () => {
  it("reads nothing the second time, every day being current", async () => {
    const store = holding();
    await readDays(store, scriptedConversationReader(read(mondayAsks()), read()));
    const kept = store.read().days;
    const again = scriptedConversationReader(read());

    expect(await readDays(store, again)).toEqual({ ok: true, value: report({ current: 4 }) });
    expect(again.asked).toEqual([]);
    expect(store.read().days).toEqual(kept);
  });

  it("reads again a day whose answer failed and may not fail again, not one a check refused, until the day changes", async () => {
    const store = holding();
    const refusal = problem({ problem: "ask-refused", check: "same-ask", field: "asks[1]" });
    await readDays(store, scriptedConversationReader(problem({ problem: "answer-empty" }), refusal, read()));
    const again = scriptedConversationReader(read(mondayAsks()));

    expect(await readDays(store, again)).toEqual({
      ok: true,
      value: report({ read: 1, current: 3, asks: { reimbursement: 1, "agreed-amount": 1 } }),
    });
    expect(askedDays(again)).toEqual(weekDays.slice(0, 1));

    imported(
      store,
      weekMessages().map((each) => (each.message === "m3" ? { ...each, text: "Bom dia!" } : each)),
      "import-2",
    );
    const changed = scriptedConversationReader(read());
    await readDays(store, changed);

    expect(askedDays(changed)).toEqual(weekDays.slice(1));
  });

  it("reads again a day whose file was read since, its text now saying the document's kind and total", async () => {
    const photo = chatMessage("m7", "2026-01-16T12:00:00Z", {
      text: undefined,
      attachment: { kind: "image", mimeType: "image/jpeg", fileName: undefined, caption: undefined, onMachine: true },
    });
    const store = holding([...weekMessages(), photo]);
    await readDays(store, scriptedConversationReader(read()));
    store.change<unknown>((records) => {
      const conversations = recordAttachment(records.conversations, fetchedFile(photo, hashOf(1)));
      if (!conversations.ok) {
        return conversations;
      }
      const reading = checkedReading(receipt);
      const readings = reading.ok
        ? recordReading(records.readings, conversations.value, readFile(hashOf(1), reading.value))
        : reading;
      return readings.ok
        ? accepted({ ...records, conversations: conversations.value, readings: readings.value })
        : readings;
    });
    const again = scriptedConversationReader(read());

    expect(await readDays(store, again)).toEqual({ ok: true, value: report({ days: 5, read: 2, current: 3 }) });
    expect(askedDays(again)).toEqual(["2026-01-16", "2026-01-17"]);
    expect(daySent(again.asked[0]?.day as Day)).toContain("document read: receipt; total 48000 centavos");
  });

  it("refuses the run, reading nothing, when a day's record on the text it sends now no longer passes the checks", async () => {
    const store = holding();
    await readDays(store, scriptedConversationReader(read(mondayAsks()), read()));
    store.change((records) =>
      accepted({
        ...records,
        days: records.days.map((each, index) =>
          index === 0 && each.state === "read"
            ? { ...each, reading: { asks: each.reading.asks.map((ask) => ({ ...ask, saidIn: [2, 1] })) } }
            : each,
        ),
      }),
    );
    const again = scriptedConversationReader(read());

    expect(await readDays(store, again)).toEqual({
      ok: false,
      refusal: {
        reason: "kept-asks-refused",
        day: "2026-01-12",
        check: "said-in-out-of-order",
        field: "asks[0].saidIn[1]",
      },
    });
    expect(again.asked).toEqual([]);
  });
});

/** A message of a generated conversation: its day of the week, its minute of that day, and its text. */
const someMessage = fc.record({
  day: fc.nat(5),
  minute: fc.nat(1439),
  text: fc.constantFrom("Bom dia", "Paguei 480,00", "Ok", "Fechado em 6000", "Chego às 8", "Obrigado"),
});

/** A generated conversation over the week: up to fifteen messages, each with its own id, oldest by its instant. */
const someWeek = fc.array(someMessage, { minLength: 1, maxLength: 15 }).map((drawn) =>
  drawn.map(({ day, minute, text }, index) => {
    const at = new Date(Date.parse(week.from) + (day * 1440 + minute) * 60_000).toISOString().replace(".000Z", "Z");
    return chatMessage(`g${index}`, at, { text });
  }),
);

/** The outcomes a scripted reader can give: what a day asks, an answer that failed, a refusal, or a problem that may pass. */
const someOutcome = fc.constantFrom<Outcome<DayReading, DayProblem>>(
  read(),
  problem({ problem: "answer-empty" }),
  problem({ problem: "ask-refused", check: "same-ask", field: "asks[1]" }),
  problem({ problem: "no-answer" }),
);

describe("accept-read-days-again: asked to, a run also reads again the days a check refused, and nothing read", () => {
  /** The week read once: Monday and Tuesday refused by a check, Thursday read, Saturday's answer empty. */
  async function readOnce(store: Store) {
    const refusal = problem({ problem: "ask-refused", check: "amount-not-in-excerpt", field: "asks[0].amount.value" });
    await readDays(store, scriptedConversationReader(refusal, refusal, read(), problem({ problem: "answer-empty" })));
    return store.read().days;
  }

  it("reads again the days a check refused, besides those to read, each record replaced by the new reading", async () => {
    const store = holding();
    const first = await readOnce(store);
    const reader = scriptedConversationReader(
      read(mondayAsks()),
      problem({ problem: "ask-refused", check: "same-ask", field: "asks[1]" }),
      read(),
    );

    expect(await readDays(store, reader, { again: true })).toEqual({
      ok: true,
      value: report({
        read: 2,
        asks: { reimbursement: 1, "agreed-amount": 1 },
        current: 1,
        failed: { "ask-refused": 1 },
        refused: { "same-ask": 1 },
        again: 2,
      }),
    });
    expect(askedDays(reader)).toEqual(["2026-01-12", "2026-01-13", "2026-01-17"]);
    const [monday, , , saturday] = daysNow(store) as [Day, Day, Day, Day];
    expect(store.read().days).toEqual([
      readRecord(monday, mondayAsks()),
      { ...first[1], check: "same-ask", field: "asks[1]" },
      first[2],
      readRecord(saturday),
    ]);
  });

  it("without the flag reads no day a check refused, its record as it was, and counts nothing read again", async () => {
    const store = holding();
    const first = await readOnce(store);
    const reader = scriptedConversationReader(read());

    expect(await readDays(store, reader, { again: false })).toEqual({
      ok: true,
      value: report({ read: 1, current: 3 }),
    });
    expect(askedDays(reader)).toEqual(["2026-01-17"]);
    expect(store.read().days.slice(0, 3)).toEqual(first.slice(0, 3));
  });

  it("never reads again a day read on the text it sends now, and with none refused counts none read again", async () => {
    const store = holding();
    await readDays(store, scriptedConversationReader(read(mondayAsks()), read()));
    const kept = store.read().days;
    const reader = scriptedConversationReader(read());

    expect(await readDays(store, reader, { again: true })).toEqual({
      ok: true,
      value: report({ current: 4, again: 0 }),
    });
    expect(reader.asked).toEqual([]);
    expect(store.read().days).toEqual(kept);
  });

  it("counts a refused day not read for now as not read, not as read again, and reads it the next time", async () => {
    const store = holding();
    await readOnce(store);
    const reader = scriptedConversationReader(problem({ problem: "no-answer" }), read(), read());

    expect(await readDays(store, reader, { again: true })).toEqual({
      ok: true,
      value: report({ read: 2, current: 1, notRead: { "no-answer": 1 }, again: 1 }),
    });
  });
});

// Each run of these opens a database, imports a week of up to fifteen messages and reads it twice. Twenty-five weeks,
// each read with up to eight outcomes of four kinds, draw each kind many times over, in under a second.
describe("accept-days-read: for any conversation and reader, a second run reads only what the first left to read", () => {
  it("reads again, the second time, exactly the days whose answer failed in a way that may pass, and its counts add up", async () => {
    await fc.assert(
      fc.asyncProperty(someWeek, fc.array(someOutcome, { minLength: 1, maxLength: 8 }), async (messages, outcomes) => {
        const store = holding(messages);
        const first = scriptedConversationReader(...outcomes);
        const firstRun = await readDays(store, first);
        const again = scriptedConversationReader(read());
        const secondRun = await readDays(store, again);
        const days = daysNow(store).map((each) => each.day);
        const outcomeOf = (index: number) => outcomes[Math.min(index, outcomes.length - 1)];
        const triedAgain = days.filter((_, index) => {
          const outcome = outcomeOf(index);
          return !outcome?.ok && outcome?.refusal.problem !== "ask-refused";
        });

        expect(askedDays(first)).toEqual(days);
        expect(askedDays(again)).toEqual(triedAgain);
        for (const run of [firstRun, secondRun]) {
          const counted = run.ok ? run.value : report({});
          const sum = (counts: Readonly<Record<string, number>>) => Object.values(counts).reduce((a, b) => a + b, 0);

          expect(
            counted.read +
              counted.current +
              sum(counted.failed) +
              sum(counted.notRead) +
              counted.notRecorded +
              counted.left,
          ).toBe(days.length);
          expect(counted.days).toBe(days.length);
        }
      }),
      { numRuns: 25 },
    );
  });

  it("reads again, after one message changed, exactly the days that send it: its own, and those whose context holds it", async () => {
    await fc.assert(
      fc.asyncProperty(someWeek, fc.nat(), async (messages, which) => {
        const store = holding(messages);
        await readDays(store, scriptedConversationReader(read()));
        const changed = messages[which % messages.length] as Message;
        imported(
          store,
          messages.map((each) => (each === changed ? { ...each, text: `${each.text} (editado)` } : each)),
          "import-2",
        );
        const again = scriptedConversationReader(read());
        const second = await readDays(store, again);
        const sending = daysNow(store)
          .filter((day) => [...day.context, ...day.messages].some(({ id }) => id === changed.message))
          .map((day) => day.day);

        expect(askedDays(again)).toEqual(sending);
        expect(second).toMatchObject({ ok: true, value: { read: sending.length } });
      }),
      { numRuns: 25 },
    );
  });
});

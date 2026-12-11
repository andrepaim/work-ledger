import { describe, expect, it } from "vitest";
import type { DayReading } from "../../src/core/asks.ts";
import { askChecks } from "../../src/core/asks-check.ts";
import { dayOf } from "../../src/core/conversation-day.ts";
import { jobTimeZone } from "../../src/core/days.ts";
import { type DayFailedProblem, type DayRecord, dayStatusOf, daysIn, recordDay } from "../../src/core/kept-days.ts";
import { checkedReading } from "../../src/core/reading.ts";
import { inventedAsks, inventedDay, inventedReading } from "./asks-support.ts";
import { hashOf } from "./conversation-support.ts";
import { chat, chatMessage, failedDay, keeping, readDay } from "./day-support.ts";
import { readFile, receipt } from "./reading-support.ts";

// The records of reading the days of an invented conversation. Every id, name, text, amount and hash is invented.

const day = "2026-01-14";
const of = { source: "wacli", conversation: chat } as const;
/** The reading of the invented receipt, checked. */
function receiptRead() {
  const reading = checkedReading(receipt);
  if (!reading.ok) {
    throw new Error("the invented receipt is a reading");
  }
  return reading.value;
}

const malformed = (field: string) => ({ ok: false, refusal: { reason: "malformed", field } });

describe("accept-day-record: the reading of a day is kept by its conversation and day, a later one taking its place", () => {
  it("adds the first record of a day, and keeps those of other days, conversations and sources apart", () => {
    const first = readDay(day, hashOf(1), inventedReading());
    const others = [
      readDay("2026-01-15", hashOf(2), { asks: [] }),
      failedDay(day, hashOf(3), "answer-empty", { conversation: "5500000000002@s.whatsapp.net" }),
    ];

    expect(recordDay([], first)).toEqual({ ok: true, value: [first] });
    expect(recordDay(others, first)).toEqual({ ok: true, value: [...others, first] });
  });

  it("puts a later reading of the same day in the place of the one kept, whatever either holds", () => {
    const before = readDay("2026-01-13", hashOf(9), { asks: [] });
    const after = readDay("2026-01-15", hashOf(8), { asks: [] });
    const read = readDay(day, hashOf(1), inventedReading());
    const failed = failedDay(day, hashOf(2), "ask-refused", { at: "2026-01-15T09:00:00.000Z" });
    const readAgain = readDay(day, hashOf(2), { asks: [] }, { model: "invented-model-b" });

    expect(recordDay([before, read, after], failed)).toEqual({ ok: true, value: [before, failed, after] });
    expect(recordDay([before, failed, after], readAgain)).toEqual({ ok: true, value: [before, readAgain, after] });
    expect(recordDay([read], read)).toEqual({ ok: true, value: [read] });
  });

  it.each<[string, Partial<DayRecord>, DayFailedProblem | undefined]>([
    ["a model of 100 printable characters", { model: "m".repeat(100) }, undefined],
    ["an answer cut short", {}, "answer-incomplete"],
    ["an answer not JSON", {}, "answer-not-json"],
    ["an answer of another shape, with its field", {}, "answer-of-another-shape"],
    ["a refusal by each check, with its field", {}, "ask-refused"],
    ["a field of 200 characters", { field: "f".repeat(200) }, "answer-of-another-shape"],
  ])("records %s", (_what, fields, problem) => {
    const records =
      problem === "ask-refused"
        ? askChecks.map((check) => failedDay(day, hashOf(1), problem, { check, ...fields }))
        : [
            problem === undefined
              ? readDay(day, hashOf(1), { asks: [] }, fields)
              : failedDay(day, hashOf(1), problem, fields),
          ];

    for (const record of records) {
      expect(recordDay([], record)).toEqual({ ok: true, value: [record] });
    }
  });

  it.each<[string, DayRecord, string]>([
    ["a blank conversation", readDay(day, hashOf(1), { asks: [] }, { conversation: " \t" }), "conversation"],
    ["a day that is not a real one", readDay("2026-02-30", hashOf(1), { asks: [] }), "day"],
    ["a day written otherwise", readDay("14/01/2026", hashOf(1), { asks: [] }), "day"],
    ["a hash in capitals", readDay(day, "F".repeat(64), { asks: [] }), "hash"],
    ["a hash of 63 characters", readDay(day, hashOf(1).slice(1), { asks: [] }), "hash"],
    ["an empty model", readDay(day, hashOf(1), { asks: [] }, { model: "" }), "model"],
    ["a model with a space", readDay(day, hashOf(1), { asks: [] }, { model: "invented model" }), "model"],
    ["a model of 101 characters", failedDay(day, hashOf(1), "answer-empty", { model: "m".repeat(101) }), "model"],
    ["a time not as the clock writes it", readDay(day, hashOf(1), { asks: [] }, { at: "2026-01-14T22:00:00Z" }), "at"],
    ["a problem of a document", failedDay(day, hashOf(1), "not-well-formed" as DayFailedProblem), "problem"],
    ["a check on an answer cut short", failedDay(day, hashOf(1), "answer-incomplete", { check: "same-ask" }), "check"],
    [
      "a check on an answer of another shape",
      failedDay(day, hashOf(1), "answer-of-another-shape", { check: "same-ask" }),
      "check",
    ],
    ["a refusal without its check", failedDay(day, hashOf(1), "ask-refused", { check: undefined }), "check"],
    [
      "a refusal by a check that is not one",
      failedDay(day, hashOf(1), "ask-refused", { check: "same" as "same-ask" }),
      "check",
    ],
    ["a field on an answer not JSON", failedDay(day, hashOf(1), "answer-not-json", { field: "asks" }), "field"],
    [
      "an answer of another shape without its field",
      failedDay(day, hashOf(1), "answer-of-another-shape", { field: undefined }),
      "field",
    ],
    ["a refusal without its field", failedDay(day, hashOf(1), "ask-refused", { field: undefined }), "field"],
    ["a blank field", failedDay(day, hashOf(1), "ask-refused", { field: " " }), "field"],
    [
      "a field of 201 characters",
      failedDay(day, hashOf(1), "answer-of-another-shape", { field: "f".repeat(201) }),
      "field",
    ],
  ])("refuses a record with %s, naming the field, and changes nothing", (_what, record, field) => {
    const kept = [readDay(day, hashOf(2), inventedReading())];

    expect(recordDay(kept, record)).toEqual(malformed(field));
  });
});

describe("accept-day-record: a day is read when it has no record, a stale one or one that failed in a way that may pass", () => {
  const status = (records: readonly DayRecord[], hash = hashOf(1)) => dayStatusOf(records, of, inventedDay(), hash);
  const toRead = (value: string) => ({ ok: true, value: { toRead: true, status: value } });
  const notToRead = (value: string) => ({ ok: true, value: { toRead: false, status: value } });

  it("reads a day with no record, those of other days, conversations and sources not being its own", () => {
    expect(status([])).toEqual(toRead("unread"));
    expect(
      status([
        readDay("2026-01-13", hashOf(1), { asks: [] }),
        readDay(day, hashOf(1), { asks: [] }, { conversation: "5500000000002@s.whatsapp.net" }),
        readDay(day, hashOf(1), { asks: [] }, { source: "another" as "wacli" }),
      ]),
    ).toEqual(toRead("unread"));
  });

  it("does not read again a day read on the text it sends now, its asks passing the checks against the day", () => {
    expect(status([readDay(day, hashOf(1), inventedReading())])).toEqual(notToRead("current"));
    expect(status([readDay(day, hashOf(1), { asks: [] })])).toEqual(notToRead("current"));
  });

  it("reads again a day whose record, read or failed, is of another text: it is stale, and not checked against the day", () => {
    const broken = { asks: [{ ...inventedReading().asks[0], saidIn: [-1] }] } as DayReading;

    expect(status([readDay(day, hashOf(2), inventedReading())])).toEqual(toRead("stale"));
    expect(status([readDay(day, hashOf(2), broken)])).toEqual(toRead("stale"));
    expect(status([failedDay(day, hashOf(2), "ask-refused")])).toEqual(toRead("stale"));
    expect(status([failedDay(day, hashOf(2), "answer-empty")])).toEqual(toRead("stale"));
  });

  it.each<DayFailedProblem>(["answer-incomplete", "answer-empty", "answer-not-json", "answer-of-another-shape"])(
    "reads again a day whose answer on the same text was %s",
    (problem) => {
      expect(status([failedDay(day, hashOf(1), problem)])).toEqual(toRead("failed"));
    },
  );

  it("does not read again a day whose answer on the same text failed a check, which that text would fail again", () => {
    expect(status([failedDay(day, hashOf(1), "ask-refused")])).toEqual(notToRead("refused"));
  });

  it("refuses a record read on the text the day sends now whose asks no longer pass a check against it, by the check and the field", () => {
    const [first, ...rest] = inventedAsks().asks;
    const tampered = { asks: [...rest, { ...first, what: { state: "read", message: 1, excerpt: "a areia" } }] };

    expect(status([readDay(day, hashOf(1), tampered as unknown as DayReading)])).toEqual({
      ok: false,
      refusal: { reason: "kept-asks-refused", day, check: "excerpt-not-in-message", field: "asks[2].what.excerpt" },
    });
  });
});

describe("accept-day-record: the days of a conversation's range are those with a message, oldest first, each whole", () => {
  const scope = (from: string, to: string) => ({ source: "wacli", conversation: chat, from, to }) as const;

  it("gives each day of the zone that has a message in the range once, oldest first, as the day is made", () => {
    const messages = [
      chatMessage("c", "2026-01-15T12:00:00Z"),
      chatMessage("a", "2026-01-14T02:59:59Z"),
      chatMessage("b", "2026-01-14T15:00:00Z"),
      chatMessage("d", "2026-01-15T13:00:00Z"),
      chatMessage("e", "2026-01-17T12:00:00Z"),
    ];
    const conversations = keeping(messages, { fetched: ["b"] });
    const readings = [readFile(hashOf(1), receiptRead())];
    const days = daysIn(conversations, readings, scope("2026-01-13T03:00:00Z", "2026-01-16T03:00:00Z"), jobTimeZone);

    expect(days.map((each) => each.day)).toEqual(["2026-01-13", "2026-01-14", "2026-01-15"]);
    expect(days).toEqual(
      ["2026-01-13", "2026-01-14", "2026-01-15"].map((each) =>
        dayOf(conversations, readings, { conversation: chat, day: each, zone: jobTimeZone }),
      ),
    );
  });

  it("leaves out the days of messages outside the range, marked missing or of another conversation, and a range with none", () => {
    const messages = [
      chatMessage("before", "2026-01-14T02:59:59Z"),
      chatMessage("gone", "2026-01-14T12:00:00Z"),
      chatMessage("other", "2026-01-15T12:00:00Z", { conversation: "5500000000002@s.whatsapp.net" }),
      chatMessage("in", "2026-01-16T12:00:00Z"),
      chatMessage("after", "2026-01-17T03:00:00Z"),
    ];
    const conversations = keeping(messages, { missing: ["gone"] });

    const days = daysIn(conversations, [], scope("2026-01-14T03:00:00Z", "2026-01-17T03:00:00Z"), jobTimeZone);

    expect(days.map((each) => [each.day, each.context.map(({ id }) => id), each.messages.map(({ id }) => id)])).toEqual(
      [["2026-01-16", ["before"], ["in"]]],
    );
    expect(daysIn(conversations, [], scope("2026-01-18T03:00:00Z", "2026-01-19T03:00:00Z"), jobTimeZone)).toEqual([]);
  });
});

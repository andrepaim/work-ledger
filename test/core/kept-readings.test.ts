import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Attachment,
  type AttachmentRecord,
  type ConversationImportRequest,
  type Conversations,
  emptyConversations,
  type Message,
  type MessageObservation,
  recordAttachment,
  recordConversationImport,
  type Scope,
} from "../../src/core/conversation.ts";
import {
  type FailedProblem,
  filesToRead,
  type ReadingEvent,
  type ReadingRecord,
  type ReadingState,
  readingChart,
  readingCounts,
  readingStateOf,
  recordReading,
  type UnsupportedProblem,
} from "../../src/core/kept-readings.ts";
import { checkedReading } from "../../src/core/reading.ts";
import { fridayMessages, fridayRange } from "../connectors/wacli-support.ts";
import { perTest } from "../per-test.ts";
import { chatReading, fetchedFile, hashOf, supplier, unavailableFile } from "./conversation-support.ts";
import { failedFile, model, readAt, readFile, receipt, unsupportedFile } from "./reading-support.ts";
import { accepted } from "./support.ts";

// The invented Friday in the kitchen group, kept by Saturday's import, the files of its attachments as fetches found
// them, and what reading those files gave. Every id, name, text, hash, model and reading is invented.

const [gravel, sand, , , voice, budget, proof] = fridayMessages as readonly [
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  ...Message[],
];

const imported = (conversations: Conversations, read: ConversationImportRequest) =>
  accepted(recordConversationImport(conversations, read));
const fetched = (conversations: Conversations, ...records: readonly AttachmentRecord[]) =>
  records.reduce((each, record) => accepted(recordAttachment(each, record)), conversations);

/** The hash of the invented content of each message's file: the gravel receipt's photo is 1, the sand's 2, and so on. */
const contentOf = (message: Message) => hashOf(fridayMessages.indexOf(message) + 1);
const fileOf = (message: Message, bytes = 27) => ({ hash: contentOf(message), bytes });

const saturday = perTest(() => imported(emptyConversations, chatReading("saturday", fridayMessages)));

/** Saturday's import with the file of every attachment fetched, each of its own content, of 27 bytes. */
const allFetched = perTest(() =>
  fetched(saturday(), ...[gravel, sand, voice, budget, proof].map((each) => fetchedFile(each, contentOf(each)))),
);

const receiptReading = perTest(() => accepted(checkedReading(receipt)));
const quoteReading = perTest(() =>
  accepted(checkedReading({ ...receipt, kind: { state: "read", value: "quote", excerpt: "ORÇAMENTO" } })),
);

const kept = (readings: readonly ReadingRecord[], ...records: readonly ReadingRecord[]) =>
  records.reduce((each, record) => accepted(recordReading(each, allFetched(), record)), readings);

/** Something only another conversation source would carry. The connector knows one source, so it takes a cast. */
const elsewhere = "elsewhere" as string as Message["source"];

const friday = { source: "wacli", ...fridayRange } as const;

const unsupportedProblems: readonly UnsupportedProblem[] = [
  "empty-document",
  "document-too-large",
  "unsupported-document",
];

describe("accept-reading-kept-lifecycle: a file is not yet tried, failed, unsupported or read", () => {
  const states = Object.keys(readingChart()) as ReadingState[];
  const events: readonly ReadingEvent[] = ["read", "answer-failed", "found-unsupported"];
  const hash = contentOf(gravel);

  type World = { readonly readings: readonly ReadingRecord[]; readonly step: number };
  type Step = {
    readonly event: ReadingEvent;
    readonly record: ReadingRecord;
    readonly before: World;
    readonly after: World;
    readonly refused: boolean;
    readonly from: ReadingState;
    readonly to: ReadingState;
  };

  /**
   * One event for the gravel receipt's photo, through the real function, at a time of its own and unlike any outcome
   * before it: a reading by a model not seen before, a failure, or a problem of the document other than the one kept.
   */
  function happen(world: World, event: ReadingEvent): { readonly record: ReadingRecord; readonly world: World } {
    const at = `2026-01-10T14:${String(world.step).padStart(2, "0")}:00.000Z`;
    const current = world.readings.find((each) => each.hash === hash);
    const records: Readonly<Record<ReadingEvent, () => ReadingRecord>> = {
      read: () => readFile(hash, receiptReading(), { model: `invented-model-${world.step}`, at }),
      "answer-failed": () => failedFile(hash, "not-well-formed", "total.value", at),
      "found-unsupported": () =>
        unsupportedFile(
          hash,
          unsupportedProblems.find((each) => current?.state !== "unsupported" || each !== current.problem),
          at,
        ),
    };
    const record = records[event]();
    const outcome = recordReading(world.readings, allFetched(), record);
    return { record, world: { readings: outcome.ok ? outcome.value : world.readings, step: world.step + 1 } };
  }

  /** Where the chart takes a file on an event. One it does not list is refused and leaves it where it is. */
  const move = (state: ReadingState, event: ReadingEvent) => readingChart()[state][event] ?? state;

  /** Each event of `path` in turn, from a file fetched and not yet tried, with where the chart says it leads. */
  function walk(path: readonly ReadingEvent[]): readonly Step[] {
    let world: World = { readings: [], step: 0 };
    let state: ReadingState = "none";
    const steps: Step[] = [];
    for (const event of path) {
      const happened = happen(world, event);
      steps.push({
        event,
        record: happened.record,
        before: world,
        after: happened.world,
        refused: happened.world.readings === world.readings,
        from: state,
        to: move(state, event),
      });
      world = happened.world;
      state = move(state, event);
    }
    return steps;
  }

  /** Whether the step went where the chart says, holding the outcome given, and was refused exactly where it says nothing. */
  function expectAsCharted(step: Step): void {
    expect(readingStateOf(step.after.readings, hash)).toBe(step.to);
    expect(step.refused).toBe(readingChart()[step.from][step.event] === undefined);
    if (step.refused) {
      expect(recordReading(step.before.readings, allFetched(), step.record)).toEqual({
        ok: false,
        refusal: { reason: "already-final" },
      });
    } else {
      expect(step.after.readings).toEqual([step.record]);
    }
  }

  /** The events that take a file not yet tried to each state, found by walking the chart from "none". */
  function paths(): Map<ReadingState, readonly ReadingEvent[]> {
    const found = new Map<ReadingState, readonly ReadingEvent[]>([["none", []]]);
    const queue: ReadingState[] = ["none"];
    for (const state of queue) {
      for (const event of events) {
        const next = readingChart()[state][event];
        if (next !== undefined && !found.has(next)) {
          found.set(next, [...(found.get(state) ?? []), event]);
          queue.push(next);
        }
      }
    }
    return found;
  }

  it("is the one of the design document", () => {
    const tried = { read: "read", "answer-failed": "failed", "found-unsupported": "unsupported" };

    expect(readingChart()).toEqual({ none: tried, failed: tried, unsupported: {}, read: {} });
  });

  it("starts with no record, every fetched file not yet tried", () => {
    expect(filesToRead(allFetched(), [], friday).map(({ hash: each }) => readingStateOf([], each))).toEqual([
      "none",
      "none",
      "none",
      "none",
    ]);
  });

  it("reaches every state from a file not yet tried, through the real function", () => {
    expect([...paths().keys()].sort()).toEqual([...states].sort());
    for (const [state, path] of paths()) {
      expect(readingStateOf(walk(path).at(-1)?.after.readings ?? [], hash)).toBe(state);
    }
  });

  it.each(states.flatMap((state) => events.map((event) => [state, event] as const)))(
    "from %s, %s goes where the chart says, or is refused and changes nothing",
    (state, event) => {
      const path = paths().get(state) ?? [];
      const step = walk([...path, event]).at(-1);

      expect(step?.event).toBe(event);
      expectAsCharted(step as Step);
    },
  );

  it("goes where the chart says after any sequence of outcomes", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...events), { maxLength: 12 }), (path) => {
        for (const step of walk(path)) {
          expectAsCharted(step);
        }
      }),
    );
  });

  it("takes the problem, field, model and time of a later failure, and the reading of a read after one", () => {
    const later = { ...failedFile(hash, "answer-of-another-shape", "items[0].unit", "2026-01-17T13:30:00.000Z") };
    const other = { ...later, model: "invented-model-b" };
    const failed = kept([], failedFile(hash), other);
    const read = readFile(hash, receiptReading(), { at: "2026-01-24T13:30:00.000Z" });

    expect(failed).toEqual([other]);
    expect(kept(failed, read)).toEqual([read]);
    expect(kept(kept([], failedFile(hash)), unsupportedFile(hash, "document-too-large"))).toEqual([
      unsupportedFile(hash, "document-too-large"),
    ]);
  });

  it("accepts the same final outcome again and keeps the record as it was: a read by the same model, the same problem", () => {
    const read = kept([], readFile(hash, receiptReading()));
    const unsupported = kept([], unsupportedFile(hash, "empty-document"));

    expect(
      accepted(recordReading(read, allFetched(), readFile(hash, quoteReading(), { at: "2026-01-17T13:30:00.000Z" }))),
    ).toBe(read);
    expect(
      accepted(
        recordReading(unsupported, allFetched(), unsupportedFile(hash, "empty-document", "2026-01-17T13:30:00.000Z")),
      ),
    ).toBe(unsupported);
  });

  it.each<[string, () => ReadingRecord, () => ReadingRecord]>([
    [
      "a read file read by another model",
      () => readFile(hash, receiptReading()),
      () => readFile(hash, receiptReading(), { model: "invented-model-b" }),
    ],
    ["a read file found unsupported", () => readFile(hash, receiptReading()), () => unsupportedFile(hash)],
    ["a read file whose answer failed", () => readFile(hash, receiptReading()), () => failedFile(hash)],
    [
      "an unsupported file with another problem",
      () => unsupportedFile(hash),
      () => unsupportedFile(hash, "empty-document"),
    ],
    ["an unsupported file read", () => unsupportedFile(hash), () => readFile(hash, receiptReading())],
    ["an unsupported file whose answer failed", () => unsupportedFile(hash), () => failedFile(hash)],
  ])("refuses another outcome for %s, changing nothing", (_what, first, then) => {
    expect(recordReading(kept([], first()), allFetched(), then())).toEqual({
      ok: false,
      refusal: { reason: "already-final" },
    });
  });

  it("never changes a read or unsupported record, whatever outcome comes after", () => {
    const outcome = fc.oneof(
      fc
        .constantFrom("invented-model-a", "invented-model-b")
        .map((slug) => readFile(hash, quoteReading(), { model: slug })),
      fc.constantFrom(...unsupportedProblems).map((problem) => unsupportedFile(hash, problem)),
      fc.constant(failedFile(hash)),
    );
    fc.assert(
      fc.property(fc.boolean(), fc.array(outcome, { maxLength: 6 }), (read, outcomes) => {
        const final = kept([], read ? readFile(hash, receiptReading()) : unsupportedFile(hash));
        const after = outcomes.reduce((each, record) => {
          const next = recordReading(each, allFetched(), record);
          return next.ok ? next.value : each;
        }, final);

        expect(after).toBe(final);
      }),
    );
  });

  it("keeps one record for each content, in the order first recorded, each moving on its own", () => {
    const readings = kept(
      [],
      failedFile(contentOf(gravel)),
      unsupportedFile(contentOf(sand)),
      readFile(contentOf(budget), quoteReading()),
      readFile(contentOf(gravel), receiptReading()),
    );

    expect(readings).toEqual([
      readFile(contentOf(gravel), receiptReading()),
      unsupportedFile(contentOf(sand)),
      readFile(contentOf(budget), quoteReading()),
    ]);
    expect([gravel, sand, budget, proof].map((each) => readingStateOf(readings, contentOf(each)))).toEqual([
      "read",
      "unsupported",
      "read",
      "none",
    ]);
  });
});

describe("accept-reading-kept-consistent: an outcome is recorded only for a fetched file, well formed, never against a final record", () => {
  const hash = contentOf(gravel);
  const refusal = (record: ReadingRecord, conversations = allFetched()) => recordReading([], conversations, record);
  const malformed = (field: string) => ({ ok: false, refusal: { reason: "malformed", field } });
  /** A problem of another state, or of none. The type names every one, so it takes a cast. */
  const anyFailure = (value: string) => value as FailedProblem;
  const anyUnsupported = (value: string) => value as UnsupportedProblem;

  it.each<[string, () => Conversations]>([
    ["no attachment's file was fetched", () => saturday()],
    ["the attachment was found unavailable", () => fetched(saturday(), unavailableFile(gravel))],
    ["the files fetched are of other contents", () => fetched(saturday(), fetchedFile(sand, hashOf(9)))],
  ])("refuses an outcome for a content when %s", (_what, conversations) => {
    for (const record of [readFile(hash, receiptReading()), unsupportedFile(hash), failedFile(hash)]) {
      expect(refusal(record, conversations())).toEqual({ ok: false, refusal: { reason: "not-fetched" } });
    }
  });

  it("records an outcome for a content fetched for any message the product holds, also one later found missing", () => {
    const record = readFile(hash, receiptReading());
    const missing = imported(
      fetched(saturday(), fetchedFile(gravel, hash)),
      chatReading("monday", fridayMessages.slice(1)),
    );
    const forAudio = fetched(saturday(), fetchedFile(voice, hash));

    expect(missing.observations[0]?.missingSince).toBe("monday");
    expect(accepted(refusal(record, missing))).toEqual([record]);
    expect(accepted(refusal(record, forAudio))).toEqual([record]);
  });

  it.each<[string, () => ReadingRecord, string]>([
    ["a hash one character short", () => unsupportedFile(hash.slice(1)), "hash"],
    ["a hash one character long", () => failedFile(`${hash}0`), "hash"],
    ["a hash in capitals", () => readFile(`${"A".repeat(63)}1`, receiptReading()), "hash"],
    ["a hash with a letter beyond f", () => unsupportedFile(`g${hash.slice(1)}`), "hash"],
    ["a hash with something before it", () => unsupportedFile(` ${hash}`), "hash"],
    ["a hash with something after it", () => unsupportedFile(`${hash}\n`), "hash"],
    ["an empty hash", () => failedFile(""), "hash"],
    ["a time that is a day", () => unsupportedFile(hash, "empty-document", "2026-01-10"), "at"],
    ["a time in whole seconds", () => readFile(hash, receiptReading(), { at: "2026-01-10T13:30:00Z" }), "at"],
    ["a time with an offset", () => failedFile(hash, "answer-empty", undefined, "2026-01-10T10:30:00.000-03:00"), "at"],
    ["a time with something before it", () => unsupportedFile(hash, "empty-document", `x${readAt}`), "at"],
    ["a time with something after it", () => unsupportedFile(hash, "empty-document", `${readAt}x`), "at"],
    ["an empty model", () => readFile(hash, receiptReading(), { model: "" }), "model"],
    ["a model with a space", () => readFile(hash, receiptReading(), { model: "invented model" }), "model"],
    ["a model with something after it", () => readFile(hash, receiptReading(), { model: `${model}\n` }), "model"],
    [
      "a model of a letter not in ASCII",
      () => readFile(hash, receiptReading(), { model: "invented-modelo-ç" }),
      "model",
    ],
    ["a model longer than 100", () => readFile(hash, receiptReading(), { model: "m".repeat(101) }), "model"],
    ["a failure with an empty model", () => ({ ...failedFile(hash), model: "" }), "model"],
    ["a failure of a problem of the document", () => failedFile(hash, anyFailure("empty-document")), "problem"],
    ["a failure of a problem unknown", () => failedFile(hash, anyFailure("answer-guessed")), "problem"],
    ["a document of a problem of the answer", () => unsupportedFile(hash, anyUnsupported("answer-empty")), "problem"],
    ["a document of a problem unknown", () => unsupportedFile(hash, anyUnsupported("document-blurred")), "problem"],
    ["a failure without the field at fault", () => failedFile(hash, "not-well-formed"), "field"],
    ["a failure of another shape without its field", () => failedFile(hash, "answer-of-another-shape"), "field"],
    ["a failure with a field it does not name", () => failedFile(hash, "answer-incomplete", "total"), "field"],
    ["a failure with a blank field", () => failedFile(hash, "not-well-formed", " "), "field"],
    ["a failure with an empty field", () => failedFile(hash, "not-well-formed", ""), "field"],
    ["a failure with a field longer than 200", () => failedFile(hash, "not-well-formed", "f".repeat(201)), "field"],
  ])("refuses an outcome with %s", (_what, record, field) => {
    expect(refusal(record())).toEqual(malformed(field));
  });

  it("names a malformed field before anything else, and the hash before the time", () => {
    const nowhere = { ...unsupportedFile("x"), at: "x" };

    expect(refusal(nowhere, saturday())).toEqual(malformed("hash"));
    expect(refusal({ ...unsupportedFile(hashOf(9)), at: "x" }, saturday())).toEqual(malformed("at"));
    expect(
      recordReading(kept([], readFile(hash, receiptReading())), allFetched(), failedFile(hash, "answer-empty", "x")),
    ).toEqual(malformed("field"));
  });

  it.each<[string, () => ReadingRecord]>([
    ["a model of 100 characters", () => readFile(hash, receiptReading(), { model: "m".repeat(100) })],
    ["a model of one character", () => readFile(hash, receiptReading(), { model: "m" })],
    ["a model with dots, digits and capitals", () => readFile(hash, receiptReading(), { model: "GPT-6.2_sol:2026" })],
    ["a field of 200 characters", () => failedFile(hash, "not-well-formed", "f".repeat(200))],
    ["a field with spaces around it", () => failedFile(hash, "answer-of-another-shape", " items[0].unit ")],
    ...(["answer-incomplete", "answer-empty", "answer-not-json"] as const).map(
      (problem): [string, () => ReadingRecord] => [`a failure ${problem}`, () => failedFile(hash, problem)],
    ),
    ...(["answer-of-another-shape", "not-well-formed"] as const).map((problem): [string, () => ReadingRecord] => [
      `a failure ${problem}`,
      () => failedFile(hash, problem, "total"),
    ]),
    ...unsupportedProblems.map((problem): [string, () => ReadingRecord] => [
      `a document ${problem}`,
      () => unsupportedFile(hash, problem),
    ]),
  ])("records an outcome with %s", (_what, record) => {
    expect(accepted(refusal(record()))).toEqual([record()]);
  });

  it("keeps every reading record as it was through later imports and fetches", () => {
    const readings = kept([], readFile(contentOf(gravel), receiptReading()), failedFile(contentOf(sand)));
    const later = imported(allFetched(), chatReading("monday", fridayMessages.slice(1)));

    expect(filesToRead(later, readings, friday)).toEqual([fileOf(budget), fileOf(proof), fileOf(sand)]);
    expect(readings).toEqual([readFile(contentOf(gravel), receiptReading()), failedFile(contentOf(sand))]);
  });
});

describe("accept-readings-to-read: the fetched images and documents of a range, once per content, the never tried first", () => {
  it("are the Friday's fetched images and documents, oldest first, with the hash and size their record holds", () => {
    const sizes = fetched(
      saturday(),
      fetchedFile(gravel, contentOf(gravel), { bytes: 0 }),
      fetchedFile(budget, contentOf(budget), { bytes: 15_728_641 }),
    );

    expect(filesToRead(allFetched(), [], friday)).toEqual([gravel, sand, budget, proof].map((each) => fileOf(each)));
    expect(filesToRead(sizes, [], friday)).toEqual([fileOf(gravel, 0), fileOf(budget, 15_728_641)]);
  });

  it("leave out audio, videos and attachments of other kinds, though their files were fetched", () => {
    const file = budget.attachment as Attachment;
    const video: Message = { ...budget, message: "3EB000000000000000F1", attachment: { ...file, kind: "video" } };
    const other: Message = { ...budget, message: "3EB000000000000000F2", attachment: { ...file, kind: "other" } };
    const conversations = fetched(
      imported(emptyConversations, chatReading("saturday", [voice, video, other, budget])),
      fetchedFile(voice, hashOf(1)),
      fetchedFile(video, hashOf(2)),
      fetchedFile(other, hashOf(3)),
      fetchedFile(budget, hashOf(4)),
    );

    expect(filesToRead(conversations, [], friday)).toEqual([{ hash: hashOf(4), bytes: 27 }]);
  });

  it("leave out an attachment not yet tried and one found unavailable", () => {
    const conversations = fetched(saturday(), unavailableFile(gravel), fetchedFile(sand, contentOf(sand)));

    expect(filesToRead(conversations, [], friday)).toEqual([fileOf(sand)]);
  });

  it("leave out a message marked missing, and take it again once a read brings it back", () => {
    const monday = imported(allFetched(), chatReading("monday", fridayMessages.slice(1)));
    const tuesday = imported(monday, chatReading("tuesday", fridayMessages));

    expect(filesToRead(monday, [], friday)).toEqual([sand, budget, proof].map((each) => fileOf(each)));
    expect(filesToRead(tuesday, [], friday)).toEqual([gravel, sand, budget, proof].map((each) => fileOf(each)));
  });

  it("take each content once, where its oldest message is, with the size of the first record", () => {
    const conversations = fetched(
      saturday(),
      fetchedFile(proof, hashOf(1), { bytes: 30 }),
      fetchedFile(sand, hashOf(2)),
      fetchedFile(gravel, hashOf(2)),
      fetchedFile(budget, hashOf(1)),
    );

    expect(filesToRead(conversations, [], friday)).toEqual([
      { hash: hashOf(2), bytes: 27 },
      { hash: hashOf(1), bytes: 27 },
    ]);
  });

  it("leave out what was read or found unsupported, and put what failed after what was not tried yet", () => {
    const readings = kept(
      [],
      failedFile(contentOf(gravel)),
      readFile(contentOf(sand), receiptReading()),
      unsupportedFile(contentOf(proof)),
    );

    expect(filesToRead(allFetched(), readings, friday)).toEqual([fileOf(budget), fileOf(gravel)]);
  });

  it("put those failed least recently tried first, and those tried at the same time oldest first", () => {
    const readings = kept(
      [],
      failedFile(contentOf(proof), "answer-empty", undefined, "2026-01-17T13:30:00.000Z"),
      failedFile(contentOf(budget), "answer-empty", undefined, "2026-01-10T13:30:00.000Z"),
      failedFile(contentOf(gravel), "answer-empty", undefined, "2026-01-17T13:30:00.000Z"),
    );

    expect(filesToRead(allFetched(), readings, friday)).toEqual(
      [sand, budget, gravel, proof].map((each) => fileOf(each)),
    );
  });

  it("take a message at the very start of the range and none at its end", () => {
    expect(filesToRead(allFetched(), [], { ...friday, from: gravel.at, to: sand.at })).toEqual([fileOf(gravel)]);
    expect(filesToRead(allFetched(), [], { ...friday, from: "2026-01-09T15:05:11Z", to: proof.at })).toEqual([
      fileOf(sand),
      fileOf(budget),
    ]);
  });

  it("are none of another conversation or from another source", () => {
    expect(filesToRead(allFetched(), [], { ...friday, conversation: supplier })).toEqual([]);
    expect(filesToRead(allFetched(), [], { ...friday, source: elsewhere })).toEqual([]);
  });

  it("come oldest first whatever order the imports kept them in", () => {
    const evening = { ...friday, from: "2026-01-09T16:00:00Z" };
    const first = imported(emptyConversations, chatReading("evening", [proof], evening));
    const conversations = fetched(
      imported(first, chatReading("saturday", fridayMessages)),
      ...[proof, gravel, budget].map((each) => fetchedFile(each, contentOf(each))),
    );

    expect(conversations.observations[0]?.message).toBe(proof);
    expect(filesToRead(conversations, [], friday)).toEqual([gravel, budget, proof].map((each) => fileOf(each)));
  });

  it("come in the order kept when two are of the same second", () => {
    const one = { ...gravel, message: "3EB000000000000000F1", at: sand.at };
    const other = { ...gravel, message: "3EB000000000000000F0", at: sand.at };

    for (const pair of [
      [one, other],
      [other, one],
    ]) {
      const conversations = fetched(
        imported(emptyConversations, chatReading("saturday", pair)),
        fetchedFile(one, hashOf(1)),
        fetchedFile(other, hashOf(2)),
      );

      expect(filesToRead(conversations, [], friday).map(({ hash }) => hash)).toEqual(
        pair.map((each) => (each === one ? hashOf(1) : hashOf(2))),
      );
    }
  });

  type Outcome = { readonly index: number; readonly hash: number; readonly kind: number; readonly day: number };

  /** The records after an outcome for the file of the kept message at `index`, among them all, where one is allowed. */
  function afterOutcome(
    world: { readonly conversations: Conversations; readonly readings: readonly ReadingRecord[] },
    { index, hash, kind, day }: Outcome,
  ) {
    const observation = world.conversations.observations[index % Math.max(world.conversations.observations.length, 1)];
    if (observation === undefined) {
      return world;
    }
    const at = `2026-01-1${day}T12:30:00.000Z`;
    const content = hashOf(hash);
    const records: readonly (() => AttachmentRecord | ReadingRecord)[] = [
      () => fetchedFile(observation.message, content, { at, bytes: hash }),
      () => unavailableFile(observation.message, 403, at),
      () => readFile(content, receiptReading(), { at }),
      () => failedFile(content, "answer-empty", undefined, at),
      () => unsupportedFile(content, "empty-document", at),
    ];
    const record = (records[kind] as () => AttachmentRecord | ReadingRecord)();
    if ("source" in record) {
      const next = recordAttachment(world.conversations, record);
      return next.ok ? { ...world, conversations: next.value } : world;
    }
    const next = recordReading(world.readings, world.conversations, record);
    return next.ok ? { ...world, readings: next.value } : world;
  }

  /** Whether a kept message's file is one to read for the scope, as the claim says it, with its record. */
  function fetchedInScope(conversations: Conversations, scope: Scope, { message, missingSince }: MessageObservation) {
    const kind = message.attachment?.kind;
    const record = conversations.attachments.find(
      (each) => each.conversation === message.conversation && each.message === message.message,
    );
    const inRange = message.conversation === scope.conversation && scope.from <= message.at && message.at < scope.to;
    return inRange && (kind === "image" || kind === "document") && !missingSince && record?.state === "fetched"
      ? [{ at: message.at, file: { hash: record.hash, bytes: record.bytes } }]
      : [];
  }

  it("are the fetched images and documents of the range, once per content, not read or unsupported, after any imports and outcomes", () => {
    const outcome = fc.record({ index: fc.nat(7), hash: fc.nat(3), kind: fc.nat(4), day: fc.nat(9) });
    const reads = fc.array(fc.subarray([...fridayMessages]), { minLength: 1, maxLength: 4 });
    const scopes = fc.constantFrom(
      friday,
      { ...friday, from: sand.at },
      { ...friday, to: proof.at },
      { ...friday, conversation: supplier },
    );
    const byTime = <Item extends { readonly at: string }>(left: Item, right: Item) =>
      left.at < right.at ? -1 : left.at > right.at ? 1 : 0;
    fc.assert(
      fc.property(reads, fc.array(outcome, { maxLength: 16 }), scopes, (readings, outcomes, scope) => {
        const start = {
          conversations: readings.reduce(
            (each, read, index) => imported(each, chatReading(`i${index}`, read)),
            emptyConversations,
          ),
          readings: [] as readonly ReadingRecord[],
        };
        const world = outcomes.reduce(afterOutcome, start);
        const files = world.conversations.observations
          .flatMap((observation) => fetchedInScope(world.conversations, scope, observation))
          .sort(byTime)
          .map(({ file }) => file)
          .filter((file, index, all) => all.findIndex((other) => other.hash === file.hash) === index);
        const recordOf = (hash: string) => world.readings.find((each) => each.hash === hash);
        const untried = files.filter((file) => recordOf(file.hash) === undefined);
        const failed = files
          .flatMap((file) => {
            const record = recordOf(file.hash);
            return record?.state === "failed" ? [{ file, at: record.at }] : [];
          })
          .sort(byTime)
          .map(({ file }) => file);

        expect(filesToRead(world.conversations, world.readings, scope)).toEqual([...untried, ...failed]);
      }),
    );
  });
});

describe("accept-home-sources: how many files were read, and how many have no reading", () => {
  it("counts none of each outcome when nothing was tried", () => {
    expect(readingCounts([])).toEqual({ read: 0, failed: 0, unsupported: 0 });
  });

  it("counts the files kept as read, as failed and as unsupported", () => {
    const readings = kept(
      [],
      readFile(contentOf(gravel), receiptReading()),
      readFile(contentOf(budget), quoteReading()),
      failedFile(contentOf(sand)),
      unsupportedFile(contentOf(proof)),
      failedFile(contentOf(voice), "answer-empty"),
    );

    expect(readingCounts(readings)).toEqual({ read: 2, failed: 2, unsupported: 1 });
  });

  it("counts a failed file once it is read as read, and no longer as failed", () => {
    const failed = kept([], failedFile(contentOf(gravel)));

    expect(readingCounts(failed)).toEqual({ read: 0, failed: 1, unsupported: 0 });
    expect(readingCounts(kept(failed, readFile(contentOf(gravel), receiptReading())))).toEqual({
      read: 1,
      failed: 0,
      unsupported: 0,
    });
  });
});

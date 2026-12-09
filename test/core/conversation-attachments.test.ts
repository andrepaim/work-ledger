import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Attachment,
  type AttachmentEvent,
  type AttachmentRecord,
  type AttachmentState,
  attachmentChart,
  attachmentStateOf,
  attachmentsToFetch,
  type ConversationImportRequest,
  type Conversations,
  emptyConversations,
  type Message,
  type MessageObservation,
  recordAttachment,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import { fridayMessages, fridayRange } from "../connectors/wacli-support.ts";
import { perTest } from "../per-test.ts";
import { chatReading, fetchedAt, fetchedFile, hashOf, supplier, unavailableFile } from "./conversation-support.ts";
import { accepted } from "./support.ts";

// The invented Friday in the kitchen group, kept by Saturday's import, and the files of its attachments as fetches
// found them. Every id, name, text and hash is invented.

const [gravel, sand, request, answer, voice, budget, proof, thanks] = fridayMessages as readonly [
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
  Message,
];

const imported = (conversations: Conversations, read: ConversationImportRequest) =>
  accepted(recordConversationImport(conversations, read));
const recorded = (conversations: Conversations, ...records: readonly AttachmentRecord[]) =>
  records.reduce((each, record) => accepted(recordAttachment(each, record)), conversations);

const saturday = perTest(() => imported(emptyConversations, chatReading("saturday", fridayMessages)));
const monday = perTest(() => imported(saturday(), chatReading("monday", fridayMessages.slice(1))));

/** Something only another conversation source would carry. The connector knows one source, so it takes a cast. */
const elsewhere = "elsewhere" as string as Message["source"];

const friday = { source: "wacli", ...fridayRange } as const;

type Scope = Pick<ConversationImportRequest, "source" | "conversation" | "from" | "to">;

/** The messages of the Friday with an image, a document or an audio, oldest first. */
const withFiles = [gravel, sand, voice, budget, proof];

describe("accept-chat-attachment-lifecycle: an attachment is not yet tried, unavailable or fetched", () => {
  const states = Object.keys(attachmentChart) as AttachmentState[];
  const events: readonly AttachmentEvent[] = ["file-brought", "not-served"];

  type World = { readonly conversations: Conversations; readonly step: number };
  type Step = {
    readonly event: AttachmentEvent;
    readonly record: AttachmentRecord;
    readonly before: World;
    readonly after: World;
    readonly refused: boolean;
    readonly from: AttachmentState;
    readonly to: AttachmentState;
  };

  /**
   * One event for the gravel receipt's photo, through the real function, at a time of its own: the fetch brings a file
   * of content not seen before, or the source answers that it no longer serves it.
   */
  function happen(world: World, event: AttachmentEvent): { readonly record: AttachmentRecord; readonly world: World } {
    const at = `2026-01-10T13:${String(world.step).padStart(2, "0")}:00.000Z`;
    const record =
      event === "file-brought"
        ? fetchedFile(gravel, hashOf(world.step), { at })
        : unavailableFile(gravel, [403, 404, 410][world.step % 3], at);
    const outcome = recordAttachment(world.conversations, record);
    return { record, world: { conversations: outcome.ok ? outcome.value : world.conversations, step: world.step + 1 } };
  }

  /** Where the chart takes an attachment on an event. One it does not list is refused and leaves it where it is. */
  const move = (state: AttachmentState, event: AttachmentEvent) => attachmentChart[state][event] ?? state;

  /** Each event of `path` in turn, from Saturday's import, with where the chart says it leads. */
  function walk(path: readonly AttachmentEvent[]): readonly Step[] {
    let world: World = { conversations: saturday(), step: 0 };
    let state: AttachmentState = "none";
    const steps: Step[] = [];
    for (const event of path) {
      const happened = happen(world, event);
      const refused = happened.world.conversations === world.conversations;
      steps.push({
        event,
        record: happened.record,
        before: world,
        after: happened.world,
        refused,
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
    expect(attachmentStateOf(step.after.conversations, gravel)).toBe(step.to);
    expect(step.refused).toBe(attachmentChart[step.from][step.event] === undefined);
    if (step.refused) {
      expect(recordAttachment(step.before.conversations, step.record)).toEqual({
        ok: false,
        refusal: { reason: "already-fetched" },
      });
    } else {
      expect(step.after.conversations.attachments.filter((each) => each.message === gravel.message)).toEqual([
        step.record,
      ]);
    }
  }

  /** The events that take an attachment not yet tried to each state, found by walking the chart from "none". */
  function paths(): Map<AttachmentState, readonly AttachmentEvent[]> {
    const found = new Map<AttachmentState, readonly AttachmentEvent[]>([["none", []]]);
    const queue: AttachmentState[] = ["none"];
    for (const state of queue) {
      for (const event of events) {
        const next = attachmentChart[state][event];
        if (next !== undefined && !found.has(next)) {
          found.set(next, [...(found.get(state) ?? []), event]);
          queue.push(next);
        }
      }
    }
    return found;
  }

  it("is the one of the design document", () => {
    expect(attachmentChart).toEqual({
      none: { "file-brought": "fetched", "not-served": "unavailable" },
      unavailable: { "file-brought": "fetched", "not-served": "unavailable" },
      fetched: {},
    });
  });

  it("starts with no record of any attachment, and every attachment of an import not yet tried", () => {
    expect(emptyConversations.attachments).toEqual([]);
    expect(saturday().attachments).toEqual([]);
    expect(fridayMessages.map((each) => attachmentStateOf(saturday(), each))).toEqual(fridayMessages.map(() => "none"));
  });

  it("reaches every state from an attachment not yet tried, through the real function", () => {
    expect([...paths().keys()].sort()).toEqual([...states].sort());
    for (const [state, path] of paths()) {
      expect(attachmentStateOf(walk(path).at(-1)?.after.conversations ?? saturday(), gravel)).toBe(state);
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

  it("takes the status and time of a later unavailable outcome, and the file of a fetch after one", () => {
    const later = unavailableFile(gravel, 410, "2026-01-17T12:30:00.000Z");
    const back = fetchedFile(gravel, hashOf(1), { at: "2026-01-24T12:30:00.000Z" });
    const unavailable = recorded(saturday(), unavailableFile(gravel), later);

    expect(unavailable.attachments).toEqual([later]);
    expect(recorded(unavailable, back).attachments).toEqual([back]);
  });

  it("accepts the same file fetched again and keeps the record as it was", () => {
    const first = recorded(saturday(), fetchedFile(gravel, hashOf(1)));
    const again = fetchedFile(gravel, hashOf(1), { at: "2026-01-17T12:30:00.000Z", mimeType: undefined });

    expect(accepted(recordAttachment(first, again))).toBe(first);
  });

  it("never changes a fetched record, whatever outcome comes after", () => {
    const outcome = fc.oneof(
      fc.nat(2).map((n) => fetchedFile(gravel, hashOf(n), { at: "2026-01-17T12:30:00.000Z" })),
      fc.constantFrom(403, 404, 410).map((status) => unavailableFile(gravel, status, "2026-01-17T12:30:00.000Z")),
    );
    fc.assert(
      fc.property(fc.array(outcome, { maxLength: 6 }), (outcomes) => {
        const fetched = recorded(saturday(), fetchedFile(gravel, hashOf(0)));
        const after = outcomes.reduce((each, record) => {
          const next = recordAttachment(each, record);
          return next.ok ? next.value : each;
        }, fetched);

        expect(after).toBe(fetched);
      }),
    );
  });

  it("keeps one record for each message, in the order first recorded, each moving on its own", () => {
    const conversations = recorded(
      saturday(),
      unavailableFile(gravel),
      unavailableFile(sand),
      fetchedFile(budget, hashOf(2), { mimeType: "application/pdf" }),
      fetchedFile(gravel, hashOf(1)),
    );

    expect(conversations.attachments).toEqual([
      fetchedFile(gravel, hashOf(1)),
      unavailableFile(sand),
      fetchedFile(budget, hashOf(2), { mimeType: "application/pdf" }),
    ]);
    expect([gravel, sand, voice, budget].map((each) => attachmentStateOf(conversations, each))).toEqual([
      "fetched",
      "unavailable",
      "none",
      "fetched",
    ]);
  });

  it("tells apart the same message id in another conversation or from another source", () => {
    const inSupplier = { ...gravel, conversation: supplier };
    const fromElsewhere = { ...gravel, source: elsewhere };
    const conversations = recorded(
      imported(
        imported(saturday(), chatReading("supplier", [inSupplier], { conversation: supplier })),
        chatReading("other", [fromElsewhere], { source: elsewhere }),
      ),
      fetchedFile(inSupplier, hashOf(1)),
      unavailableFile(fromElsewhere),
    );

    expect([gravel, inSupplier, fromElsewhere].map((each) => attachmentStateOf(conversations, each))).toEqual([
      "none",
      "fetched",
      "unavailable",
    ]);
  });
});

describe("accept-chat-attachment-record-consistent: an outcome is recorded only where it holds together", () => {
  const refusal = (record: AttachmentRecord) => recordAttachment(saturday(), record);
  const malformed = (field: string) => ({ ok: false, refusal: { reason: "malformed", field } });

  it.each<[string, () => AttachmentRecord, unknown]>([
    [
      "a message the product does not hold",
      () => fetchedFile({ ...gravel, message: "3EB000000000000000FF" }, hashOf(1)),
      { reason: "unknown-message" },
    ],
    [
      "a message id held only in another conversation",
      () => unavailableFile({ ...gravel, conversation: supplier }),
      { reason: "unknown-message" },
    ],
    [
      "a message id held only from another source",
      () => unavailableFile({ ...gravel, source: elsewhere }),
      { reason: "unknown-message" },
    ],
    ["a message without an attachment", () => fetchedFile(request, hashOf(1)), { reason: "no-attachment" }],
    ["an unavailable answer for a message without one", () => unavailableFile(thanks), { reason: "no-attachment" }],
  ])("refuses an outcome for %s", (_what, record, reason) => {
    expect(refusal(record())).toEqual({ ok: false, refusal: reason });
  });

  it.each<[string, () => AttachmentRecord, string]>([
    ["a hash one character short", () => fetchedFile(gravel, hashOf(1).slice(1)), "hash"],
    ["a hash one character long", () => fetchedFile(gravel, `${hashOf(1)}0`), "hash"],
    ["a hash in capitals", () => fetchedFile(gravel, `${"A".repeat(63)}0`), "hash"],
    ["a hash with a letter beyond f", () => fetchedFile(gravel, `g${hashOf(1).slice(1)}`), "hash"],
    ["a hash with something before it", () => fetchedFile(gravel, ` ${hashOf(1)}`), "hash"],
    ["a hash with something after it", () => fetchedFile(gravel, `${hashOf(1)}\n`), "hash"],
    ["an empty hash", () => fetchedFile(gravel, ""), "hash"],
    ["a negative size", () => fetchedFile(gravel, hashOf(1), { bytes: -1 }), "bytes"],
    ["a size with a fraction", () => fetchedFile(gravel, hashOf(1), { bytes: 26.5 }), "bytes"],
    ["a size that is not a number", () => fetchedFile(gravel, hashOf(1), { bytes: Number.NaN }), "bytes"],
    ["a status below a status's", () => unavailableFile(gravel, 99), "status"],
    ["a status above a status's", () => unavailableFile(gravel, 600), "status"],
    ["a status with a fraction", () => unavailableFile(gravel, 403.5), "status"],
    ["a time that is a day", () => unavailableFile(gravel, 403, "2026-01-10"), "at"],
    ["a time in whole seconds", () => fetchedFile(gravel, hashOf(1), { at: "2026-01-10T12:30:00Z" }), "at"],
    ["a time with an offset", () => unavailableFile(gravel, 403, "2026-01-10T09:30:00.000-03:00"), "at"],
    ["a time with something before it", () => unavailableFile(gravel, 403, `x${fetchedAt}`), "at"],
    ["a time with something after it", () => unavailableFile(gravel, 403, `${fetchedAt}x`), "at"],
  ])("refuses an outcome with %s", (_what, record, field) => {
    expect(refusal(record())).toEqual(malformed(field));
  });

  it("accepts a file of no bytes and with no mime type, and the lowest and highest statuses", () => {
    const empty = fetchedFile(gravel, hashOf(1), { bytes: 0, mimeType: undefined });

    expect(accepted(refusal(empty)).attachments).toEqual([empty]);
    expect(accepted(refusal(unavailableFile(sand, 100))).attachments).toEqual([unavailableFile(sand, 100)]);
    expect(accepted(refusal(unavailableFile(sand, 599))).attachments).toEqual([unavailableFile(sand, 599)]);
  });

  it("records an outcome for a message the product holds although a later read no longer brought it", () => {
    const record = fetchedFile(gravel, hashOf(1));

    expect(accepted(recordAttachment(monday(), record)).attachments).toEqual([record]);
  });

  it("refuses an unavailable answer, or another file, for a message whose file was fetched", () => {
    const fetched = recorded(saturday(), fetchedFile(gravel, hashOf(1)));

    expect(recordAttachment(fetched, unavailableFile(gravel, 404))).toEqual({
      ok: false,
      refusal: { reason: "already-fetched" },
    });
    expect(recordAttachment(fetched, fetchedFile(gravel, hashOf(2)))).toEqual({
      ok: false,
      refusal: { reason: "already-fetched" },
    });
  });

  it("keeps every attachment record as it was through later imports, also for a message that goes missing", () => {
    const records = [fetchedFile(gravel, hashOf(1)), unavailableFile(sand), fetchedFile(voice, hashOf(2))];
    const before = recorded(saturday(), ...records);
    const withoutGravel = imported(before, chatReading("monday", fridayMessages.slice(1)));
    const withGravel = imported(withoutGravel, chatReading("tuesday", fridayMessages));

    expect(withoutGravel.observations[0]?.missingSince).toBe("monday");
    expect(withoutGravel.attachments).toBe(before.attachments);
    expect(withGravel.attachments).toBe(before.attachments);
  });
});

describe("accept-chat-attachments-to-fetch: the images, documents and audio of a range not yet fetched", () => {
  it("are those of the Friday's messages with an image, a document or an audio, oldest first", () => {
    expect(attachmentsToFetch(saturday(), friday)).toEqual(withFiles);
  });

  it("leave out videos and attachments of other kinds", () => {
    const file = budget.attachment as Attachment;
    const video: Message = { ...budget, message: "3EB000000000000000F1", attachment: { ...file, kind: "video" } };
    const location: Message = { ...answer, message: "3EB000000000000000F2", attachment: { ...file, kind: "other" } };
    const conversations = imported(emptyConversations, chatReading("saturday", [...fridayMessages, video, location]));

    expect(attachmentsToFetch(conversations, friday)).toEqual(withFiles);
  });

  it("leave out a message marked missing, and take it again once a read brings it back", () => {
    expect(attachmentsToFetch(monday(), friday)).toEqual(withFiles.slice(1));
    expect(attachmentsToFetch(imported(monday(), chatReading("tuesday", fridayMessages)), friday)).toEqual(withFiles);
  });

  it("leave out what was fetched, and put what was unavailable after what was not tried yet", () => {
    const conversations = recorded(
      saturday(),
      fetchedFile(sand, hashOf(1)),
      unavailableFile(voice),
      unavailableFile(proof),
    );

    expect(attachmentsToFetch(conversations, friday)).toEqual([gravel, budget, voice, proof]);
  });

  it("put those unavailable least recently tried first, and those tried at the same time oldest first", () => {
    const conversations = recorded(
      saturday(),
      unavailableFile(gravel, 403, "2026-01-17T12:30:00.000Z"),
      unavailableFile(voice, 410, "2026-01-10T12:30:00.000Z"),
      unavailableFile(sand, 410, "2026-01-17T12:30:00.000Z"),
    );

    expect(attachmentsToFetch(conversations, friday)).toEqual([budget, proof, voice, gravel, sand]);
  });

  it("take a message at the very start of the range and none at its end", () => {
    expect(attachmentsToFetch(saturday(), { ...friday, from: gravel.at, to: sand.at })).toEqual([gravel]);
    expect(attachmentsToFetch(saturday(), { ...friday, from: "2026-01-09T15:05:11Z", to: proof.at })).toEqual([
      sand,
      voice,
      budget,
    ]);
  });

  it("are none of another conversation or from another source", () => {
    expect(attachmentsToFetch(saturday(), { ...friday, conversation: supplier })).toEqual([]);
    expect(attachmentsToFetch(saturday(), { ...friday, source: elsewhere })).toEqual([]);
  });

  it("come oldest first whatever order the imports kept them in", () => {
    const evening = { ...friday, from: "2026-01-09T16:00:00Z" };
    const first = imported(emptyConversations, chatReading("evening", [proof, thanks], evening));
    const conversations = imported(first, chatReading("saturday", fridayMessages));

    expect(conversations.observations[0]?.message).toBe(proof);
    expect(attachmentsToFetch(conversations, friday)).toEqual(withFiles);
  });

  it("come in the order kept when two are of the same second", () => {
    const one = { ...gravel, message: "3EB000000000000000F1", at: sand.at };
    const other = { ...gravel, message: "3EB000000000000000F0", at: sand.at };

    for (const pair of [
      [one, other],
      [other, one],
    ]) {
      const conversations = imported(emptyConversations, chatReading("saturday", [gravel, ...pair, sand]));

      expect(attachmentsToFetch(conversations, friday)).toEqual([gravel, ...pair, sand]);
    }
  });

  type Outcome = { readonly index: number; readonly fetched: boolean; readonly hash: number; readonly day: number };

  /** The conversations after an outcome for the kept message at `index`, among them all, where one is allowed. */
  function afterOutcome(conversations: Conversations, { index, fetched, hash, day }: Outcome): Conversations {
    const observation = conversations.observations[index % Math.max(conversations.observations.length, 1)];
    if (observation === undefined) {
      return conversations;
    }
    const at = `2026-01-1${day}T12:30:00.000Z`;
    const record = fetched
      ? fetchedFile(observation.message, hashOf(hash), { at })
      : unavailableFile(observation.message, 403, at);
    const next = recordAttachment(conversations, record);
    return next.ok ? next.value : conversations;
  }

  /** Whether a kept message's file should be fetched for the scope, as the claim says it. */
  function toFetch(conversations: Conversations, scope: Scope, { message, missingSince }: MessageObservation): boolean {
    const kind = message.attachment?.kind;
    const fetched = conversations.attachments.some(
      (each) =>
        each.conversation === message.conversation && each.message === message.message && each.state === "fetched",
    );
    const inRange = message.conversation === scope.conversation && scope.from <= message.at && message.at < scope.to;
    return inRange && (kind === "image" || kind === "document" || kind === "audio") && !missingSince && !fetched;
  }

  it("are the kept messages of the range with such a file, not missing and not fetched, after any imports and outcomes", () => {
    const outcome = fc.record({ index: fc.nat(7), fetched: fc.boolean(), hash: fc.nat(1), day: fc.nat(9) });
    // Reads of the Friday that each bring some of its messages, so some go missing and come back.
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
      fc.property(reads, fc.array(outcome, { maxLength: 10 }), scopes, (readings, outcomes, scope) => {
        const conversations = outcomes.reduce(
          afterOutcome,
          readings.reduce((each, read, index) => imported(each, chatReading(`i${index}`, read)), emptyConversations),
        );
        const due = conversations.observations
          .filter((observation) => toFetch(conversations, scope, observation))
          .map(({ message }) => message)
          .sort(byTime);
        const tried = (message: Message) =>
          conversations.attachments.find(
            (each) => each.conversation === message.conversation && each.message === message.message,
          );
        const untried = due.filter((message) => tried(message) === undefined);
        const unavailable = due
          .flatMap((message) => {
            const record = tried(message);
            return record === undefined ? [] : [{ message, at: record.at }];
          })
          .sort(byTime)
          .map(({ message }) => message);

        expect(attachmentsToFetch(conversations, scope)).toEqual([...untried, ...unavailable]);
      }),
    );
  });
});

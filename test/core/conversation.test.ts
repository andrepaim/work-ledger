import { isDeepStrictEqual } from "node:util";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Attachment,
  type ConversationImportRequest,
  type Conversations,
  conversationsReach,
  emptyConversations,
  type Message,
  type MessageObservation,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import { fridayLeftOut, fridayMessages, kitchen } from "../connectors/wacli-support.ts";
import { perTest } from "../per-test.ts";
import { asksFor, chatReading, nothingLeftOut, someChatReading, supplier } from "./conversation-support.ts";
import { accepted } from "./support.ts";

// The invented Friday in the kitchen group as wacli brings it: read on Saturday, re-read on Monday after the contractor
// deleted the photo of the gravel receipt for everyone, and re-read on Tuesday with it again. Every id, name and text
// is invented.

const [gravel, sand, request] = fridayMessages as readonly [Message, Message, Message, ...Message[]];
const photo = gravel.attachment as Attachment;

/** The gravel receipt's photo with some of its fields changed. */
const photoWith = (fields: Partial<Attachment>): Partial<Message> => ({ attachment: { ...photo, ...fields } });

const saturdayRead = () => chatReading("saturday", fridayMessages, { rows: 12, leftOut: fridayLeftOut });
const mondayRead = () =>
  chatReading("monday", fridayMessages.slice(1), { at: "2026-01-12T12:00:00.000Z", syncedAt: "2026-01-12T11:30:00Z" });
const tuesdayRead = () =>
  chatReading("tuesday", fridayMessages, { at: "2026-01-13T12:00:00.000Z", syncedAt: undefined });

const imported = (conversations: Conversations, read: ConversationImportRequest) =>
  accepted(recordConversationImport(conversations, read));
const run = (reads: readonly ConversationImportRequest[], conversations = emptyConversations) =>
  reads.reduce(imported, conversations);

const saturday = perTest(() => run([saturdayRead()]));
const monday = perTest(() => run([mondayRead()], saturday()));
const tuesday = perTest(() => run([tuesdayRead()], monday()));

const kept = (message: Message, fields: Partial<MessageObservation> = {}): MessageObservation => ({
  message,
  firstImport: "saturday",
  missingSince: undefined,
  previous: [],
  ...fields,
});

const counts = (fields: Partial<Record<"added" | "changed" | "missing" | "returned", number>>) => ({
  added: 0,
  changed: 0,
  missing: 0,
  returned: 0,
  ...fields,
});

const resultOf = (conversations: Conversations) => conversations.imports.at(-1)?.result;

/** The Friday's messages after the first, as Saturday's import keeps them. */
const restKept = () => fridayMessages.slice(1).map((each) => kept(each));

/** Something only another conversation source would carry. The connector knows one source, so it takes a cast. */
const elsewhere = "elsewhere" as string as Message["source"];

/** What a message says, leaving aside the two facts that change while it stays the same message. */
const contentOf = ({ senderName: _, attachment, ...rest }: Message) => ({
  ...rest,
  attachment: attachment === undefined ? undefined : { ...attachment, onMachine: undefined },
});

describe("keeping a conversation read", () => {
  it("starts with no import, no observation and no record of an attachment", () => {
    expect(emptyConversations).toEqual({ imports: [], observations: [], attachments: [] });
  });

  it("keeps each of the Friday's messages as an observation, in the order read, first brought by the import", () => {
    expect(saturday().observations).toEqual(fridayMessages.map((each) => kept(each)));
  });

  it("records the import with its conversation, range, time, synchronisation, rows read and left out, and result", () => {
    expect(saturday().imports).toEqual([
      {
        id: "saturday",
        source: "wacli",
        conversation: kitchen,
        from: "2026-01-09T03:00:00Z",
        to: "2026-01-10T03:00:00Z",
        at: "2026-01-10T12:00:00.000Z",
        syncedAt: "2026-01-10T11:58:41Z",
        rows: 12,
        leftOut: { reaction: 1, revoked: 1, deletedForMe: 0, sticker: 1, empty: 1 },
        result: counts({ added: 8 }),
      },
    ]);
  });

  it("appends each later import, with its own result, and keeps the earlier ones as they were", () => {
    expect(tuesday().imports.map((each) => [each.id, each.syncedAt, each.result])).toEqual([
      ["saturday", "2026-01-10T11:58:41Z", counts({ added: 8 })],
      ["monday", "2026-01-12T11:30:00Z", counts({ missing: 1 })],
      ["tuesday", undefined, counts({ returned: 1 })],
    ]);
  });

  it("appends a message not seen before after those already kept, first brought by the import that read it", () => {
    const extra = { ...request, message: "3EB000000000000000FF", at: "2026-01-09T18:00:00Z" };
    const conversations = imported(saturday(), chatReading("sunday", [...fridayMessages, extra]));

    expect(conversations.observations).toEqual([
      ...fridayMessages.map((each) => kept(each)),
      kept(extra, { firstImport: "sunday" }),
    ]);
    expect(resultOf(conversations)).toEqual(counts({ added: 1 }));
  });

  it("keeps an import that reads nothing, marking what it no longer brings", () => {
    const conversations = imported(saturday(), chatReading("empty", [], { rows: 0, leftOut: nothingLeftOut }));

    expect(conversations.observations.map((each) => each.missingSince)).toEqual(fridayMessages.map(() => "empty"));
    expect(resultOf(conversations)).toEqual(counts({ missing: 8 }));
  });
});

describe("accept-chat-import-idempotent: recording the same conversation import again changes nothing", () => {
  it("returns the conversations as they were when the same import comes again", () => {
    expect(recordConversationImport(saturday(), saturdayRead())).toEqual({ ok: true, value: saturday() });
    expect(accepted(recordConversationImport(tuesday(), mondayRead()))).toBe(tuesday());
  });

  it("returns the conversations as they were for an import already recorded, whatever the request now holds", () => {
    const changed = { ...mondayRead(), from: "not an instant", messages: [{ ...sand, conversation: supplier }] };

    expect(accepted(recordConversationImport(monday(), changed))).toBe(monday());
  });

  it("leaves every observation as it was when the same reading is imported again, and counts nothing", () => {
    const again = imported(saturday(), { ...saturdayRead(), id: "saturday-again" });

    expect(again.observations).toEqual(saturday().observations);
    expect(again.imports).toHaveLength(2);
    expect(resultOf(again)).toEqual(counts({}));
  });

  it("keeps the same message id of another conversation, or from another source, as another observation", () => {
    const inSupplier = { ...gravel, conversation: supplier };
    const fromElsewhere = { ...gravel, source: elsewhere };
    const conversations = run(
      [
        chatReading("supplier", [inSupplier], { conversation: supplier }),
        chatReading("other", [fromElsewhere], { source: elsewhere }),
      ],
      saturday(),
    );

    expect(conversations.observations).toEqual([
      ...saturday().observations,
      kept(inSupplier, { firstImport: "supplier" }),
      kept(fromElsewhere, { firstImport: "other" }),
    ]);
  });

  it("leaves a second import of the same reading with nothing to count and the observations as the first left them", () => {
    fc.assert(
      fc.property(fc.array(someChatReading, { maxLength: 6 }), someChatReading, (earlier, read) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const first = imported(before, { ...read, id: "first" });
        const second = imported(first, { ...read, id: "second" });

        expect(second.observations).toEqual(first.observations);
        expect(resultOf(second)).toEqual(counts({}));
      }),
    );
  });

  it("holds exactly one observation for each message ever read, and never removes one", () => {
    const keyOf = (message: Message) => `${message.conversation} ${message.message}`;
    fc.assert(
      fc.property(fc.array(someChatReading, { maxLength: 10 }), (reads) => {
        let conversations = emptyConversations;
        const read = new Set<string>();
        for (const [index, each] of reads.entries()) {
          const before = conversations.observations.map((observation) => keyOf(observation.message));
          conversations = imported(conversations, { ...each, id: `i${index}` });
          for (const message of each.messages) {
            read.add(keyOf(message));
          }
          const after = conversations.observations.map((observation) => keyOf(observation.message));

          expect(after.slice(0, before.length)).toEqual(before);
          expect(new Set(after).size).toBe(after.length);
          expect(new Set(after)).toEqual(read);
        }
      }),
    );
  });
});

describe("accept-chat-absence-is-marked: a message a re-read no longer brings is marked missing, never removed", () => {
  it("marks the gravel receipt missing since Monday's re-read of the Friday, and keeps it with its content", () => {
    expect(monday().observations).toEqual([kept(gravel, { missingSince: "monday" }), ...restKept()]);
    expect(resultOf(monday())).toEqual(counts({ missing: 1 }));
  });

  it("no longer marks it missing when Tuesday's re-read brings it again, and keeps the import that first brought it", () => {
    expect(tuesday().observations).toEqual(saturday().observations);
    expect(resultOf(tuesday())).toEqual(counts({ returned: 1 }));
  });

  it("keeps the import that first found it gone, however many later re-reads also miss it", () => {
    const conversations = run(
      [
        { ...mondayRead(), id: "monday-again" },
        { ...mondayRead(), id: "monday-once-more" },
      ],
      monday(),
    );

    expect(conversations.observations[0]).toEqual(kept(gravel, { missingSince: "monday" }));
    expect(conversations.imports.slice(1).map((each) => each.result)).toEqual([
      counts({ missing: 1 }),
      counts({}),
      counts({}),
    ]);
  });

  it("counts one that returns with different content both as returned and as changed", () => {
    const corrected = { ...gravel, text: "Nota da brita: R$ 490,00", edited: true };
    const conversations = imported(monday(), chatReading("tuesday", [corrected, ...fridayMessages.slice(1)]));

    expect(conversations.observations[0]).toEqual(kept(corrected, { previous: [gravel] }));
    expect(resultOf(conversations)).toEqual(counts({ changed: 1, returned: 1 }));
  });

  it("leaves untouched a message before the range, at its end, of another conversation, or from another source", () => {
    const untouched = [
      ["before the range", { from: "2026-01-09T15:05:11Z" }, [undefined, "narrow", "narrow"]],
      ["at the end of the range", { to: "2026-01-09T15:05:42Z" }, ["narrow", undefined, undefined]],
      ["of another conversation", { conversation: supplier }, [undefined, undefined, undefined]],
      ["from another source", { source: elsewhere }, [undefined, undefined, undefined]],
    ] as const;

    for (const [, scope, marked] of untouched) {
      const after = imported(saturday(), chatReading("narrow", [], scope));

      expect(after.observations.slice(0, 3).map((each) => each.missingSince)).toEqual(marked);
    }
  });

  it("marks what is in the range at its very start and in its last second", () => {
    const first = { ...request, message: "first-second", at: "2026-01-09T03:00:00Z" };
    const last = { ...request, message: "last-second", at: "2026-01-10T02:59:59Z" };
    const conversations = imported(emptyConversations, chatReading("friday", [first, last]));
    const after = imported(conversations, chatReading("again", []));

    expect(after.observations.map((each) => each.missingSince)).toEqual(["again", "again"]);
  });

  it("marks an observation in the range of an import missing exactly when the reading did not bring it", () => {
    fc.assert(
      fc.property(fc.array(someChatReading, { maxLength: 6 }), someChatReading, (earlier, read) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const after = imported(before, { ...read, id: "last" });
        const brought = new Set(read.messages.map((message) => message.message));

        for (const [index, observation] of after.observations.entries()) {
          const was = before.observations[index];
          if (asksFor(read, observation.message) && brought.has(observation.message.message)) {
            expect(observation.missingSince).toBeUndefined();
          } else if (asksFor(read, observation.message)) {
            expect(observation).toEqual({ ...was, missingSince: was?.missingSince ?? "last" });
          } else {
            expect(observation).toEqual(was);
          }
        }
      }),
    );
  });

  it("counts what each import did from how the observations moved", () => {
    fc.assert(
      fc.property(fc.array(someChatReading, { maxLength: 6 }), someChatReading, (earlier, read) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const after = imported(before, { ...read, id: "last" });
        const pairs = before.observations.map((was, index) => [was, after.observations[index]] as const);

        expect(resultOf(after)).toEqual({
          added: after.observations.length - before.observations.length,
          changed: pairs.filter(([was, now]) => now?.previous.length !== was.previous.length).length,
          missing: pairs.filter(([was, now]) => was.missingSince === undefined && now?.missingSince === "last").length,
          returned: pairs.filter(([was, now]) => was.missingSince !== undefined && now?.missingSince === undefined)
            .length,
        });
      }),
    );
  });
});

describe("accept-chat-change-keeps-history: a message that comes again with other content keeps the earlier", () => {
  it.each<[string, () => Partial<Message>]>([
    ["time", () => ({ at: "2026-01-09T15:05:11Z" })],
    ["sender", () => ({ sender: "5500000000003@s.whatsapp.net" })],
    ["author", () => ({ fromOwner: true })],
    ["text", () => ({ text: "Nota da brita: R$ 490,00" })],
    ["quoted message", () => ({ quotes: "3EB00000000000000002" })],
    ["forwarding", () => ({ forwarded: true })],
    ["edit mark", () => ({ edited: true })],
    ["kind of attachment", () => photoWith({ kind: "document" })],
    ["attachment's type", () => photoWith({ mimeType: "image/png" })],
    ["attachment's file name", () => photoWith({ fileName: "brita.jpg" })],
    ["attachment's caption", () => photoWith({ caption: undefined })],
    ["presence of an attachment", () => ({ attachment: undefined })],
  ])("takes the new content when the %s differs, and keeps the earlier one", (_field, change) => {
    const changed = { ...gravel, ...change() };
    const conversations = imported(saturday(), chatReading("sunday", [changed, ...fridayMessages.slice(1)]));

    expect(conversations.observations).toEqual([kept(changed, { previous: [gravel] }), ...restKept()]);
    expect(resultOf(conversations)).toEqual(counts({ changed: 1 }));
  });

  it("takes the new content when a message without an attachment comes with one", () => {
    const changed = { ...request, attachment: photo };
    const conversations = imported(
      saturday(),
      chatReading("sunday", [gravel, sand, changed, ...fridayMessages.slice(3)]),
    );

    expect(conversations.observations[2]).toEqual(kept(changed, { previous: [request] }));
    expect(resultOf(conversations)).toEqual(counts({ changed: 1 }));
  });

  it.each<[string, () => Partial<Message>]>([
    ["the sender's display name changed", () => ({ senderName: "Empreiteiro" })],
    ["the sender's display name is gone", () => ({ senderName: undefined })],
    ["the attachment's file came to this machine", () => photoWith({ onMachine: true })],
    ["both changed", () => ({ senderName: "Seu Inventado", ...photoWith({ onMachine: true }) })],
  ])("takes the new values, keeps no earlier version and counts no change when %s", (_what, change) => {
    const renamed = { ...gravel, ...change() };
    const conversations = imported(saturday(), chatReading("sunday", [renamed, ...fridayMessages.slice(1)]));

    expect(conversations.observations).toEqual([kept(renamed), ...restKept()]);
    expect(resultOf(conversations)).toEqual(counts({}));
  });

  it("counts as unchanged a message read again as an equal copy, attachment included", () => {
    const copies = fridayMessages.map((each) => ({
      ...each,
      attachment: each.attachment === undefined ? undefined : { ...each.attachment },
    }));
    const conversations = imported(saturday(), chatReading("sunday", copies));

    expect(conversations.observations).toEqual(saturday().observations);
    expect(resultOf(conversations)).toEqual(counts({}));
  });

  it("keeps every earlier content, oldest first, and leaves alone the observations whose content is the same", () => {
    const corrected = { ...sand, text: "Nota da areia: R$ 330,00", edited: true };
    const restored = { ...sand, text: "Nota da areia: R$ 320,00", edited: true };
    const conversations = run(
      [
        chatReading("sunday", [gravel, corrected, ...fridayMessages.slice(2)]),
        chatReading("monday", [gravel, restored, ...fridayMessages.slice(2)]),
      ],
      saturday(),
    );

    expect(conversations.observations.slice(0, 3)).toEqual([
      kept(gravel),
      kept(restored, { previous: [sand, corrected] }),
      kept(request),
    ]);
  });

  it("keeps an earlier version exactly when a message comes again with other content", () => {
    fc.assert(
      fc.property(fc.array(someChatReading, { maxLength: 6 }), someChatReading, (earlier, read) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const after = imported(before, { ...read, id: "last" });

        for (const [index, was] of before.observations.entries()) {
          const now = after.observations[index] as MessageObservation;
          const again = read.messages.find(
            (each) => each.conversation === was.message.conversation && each.message === was.message.message,
          );
          const differs = again !== undefined && !isDeepStrictEqual(contentOf(again), contentOf(was.message));

          expect(now.message).toEqual(again ?? was.message);
          expect(now.previous).toEqual(differs ? [...was.previous, was.message] : was.previous);
        }
      }),
    );
  });
});

describe("accept-chat-import-consistent: an import that does not hold together is refused and changes nothing", () => {
  const refusal = (fields: Partial<ConversationImportRequest>) =>
    recordConversationImport(saturday(), { ...chatReading("sunday", fridayMessages), ...fields });
  const only = (message: Partial<Message>) => ({ messages: [{ ...gravel, ...message }] });
  const atFault = (reason: string) => ({ reason, message: gravel.message });

  it.each<[string, () => Partial<ConversationImportRequest>, unknown]>([
    ["a start that is a day", () => ({ from: "2026-01-09" }), { reason: "malformed-instant", field: "from" }],
    [
      "a start with a fraction of a second",
      () => ({ from: "2026-01-09T03:00:00.000Z" }),
      { reason: "malformed-instant", field: "from" },
    ],
    [
      "a start with an offset",
      () => ({ from: "2026-01-09T00:00:00-03:00" }),
      { reason: "malformed-instant", field: "from" },
    ],
    [
      "a start with something before it",
      () => ({ from: "x2026-01-09T03:00:00Z" }),
      { reason: "malformed-instant", field: "from" },
    ],
    [
      "a start with something after it",
      () => ({ from: "2026-01-09T03:00:00Zx" }),
      { reason: "malformed-instant", field: "from" },
    ],
    ["an end that is not an instant", () => ({ to: "10/01/2026 03:00" }), { reason: "malformed-instant", field: "to" }],
    [
      "an end with something before it",
      () => ({ to: " 2026-01-10T03:00:00Z" }),
      { reason: "malformed-instant", field: "to" },
    ],
    [
      "an end with something after it",
      () => ({ to: "2026-01-10T03:00:00Z " }),
      { reason: "malformed-instant", field: "to" },
    ],
    [
      "a range that ends where it starts",
      () => ({ from: "2026-01-09T03:00:00Z", to: "2026-01-09T03:00:00Z" }),
      { reason: "range-empty" },
    ],
    ["a range that ends before it starts", () => ({ from: "2026-01-10T03:00:01Z" }), { reason: "range-reversed" }],
    ["a message from another source", () => only({ source: elsewhere }), atFault("other-source")],
    ["a message of another conversation", () => only({ conversation: supplier }), atFault("other-conversation")],
    ["a message whose time is a day", () => only({ at: "2026-01-09" }), atFault("malformed-time")],
    ["a message whose time has a fraction", () => only({ at: "2026-01-09T15:05:10.000Z" }), atFault("malformed-time")],
    [
      "a message whose time has something before it",
      () => only({ at: "x2026-01-09T15:05:10Z" }),
      atFault("malformed-time"),
    ],
    [
      "a message whose time has something after it",
      () => only({ at: "2026-01-09T15:05:10Zx" }),
      atFault("malformed-time"),
    ],
    ["a message a second before the range", () => only({ at: "2026-01-09T02:59:59Z" }), atFault("outside-range")],
    ["a message at the end of the range", () => only({ at: "2026-01-10T03:00:00Z" }), atFault("outside-range")],
    [
      "the same message twice",
      () => ({ messages: [gravel, sand, { ...gravel, text: "Nota da brita: R$ 490,00" }] }),
      atFault("repeated-message"),
    ],
  ])("refuses %s", (_what, fields, reason) => {
    expect(refusal(fields())).toEqual({ ok: false, refusal: reason });
  });

  it("names the first message at fault, after the ones that hold", () => {
    const late = { ...request, at: "2026-01-10T09:00:00Z" };

    expect(refusal({ messages: [gravel, sand, late] })).toEqual({
      ok: false,
      refusal: { reason: "outside-range", message: request.message },
    });
  });

  it("accepts a range of one second, and messages at its very start and in its last second", () => {
    const first = { ...request, message: "first-second", at: "2026-01-09T03:00:00Z" };
    const last = { ...request, message: "last-second", at: "2026-01-10T02:59:59Z" };

    expect(refusal({ from: "2026-01-09T15:05:10Z", to: "2026-01-09T15:05:11Z", messages: [gravel] }).ok).toBe(true);
    expect(refusal({ messages: [first, last] }).ok).toBe(true);
  });

  it("refuses a reading with one message out of place, whatever the rest holds", () => {
    fc.assert(
      fc.property(someChatReading, fc.nat(), (read, at) => {
        const misplaced = {
          ...gravel,
          conversation: read.conversation,
          message: "misplaced",
          at: "2027-01-01T00:00:00Z",
        };
        const messages = [...read.messages];
        messages.splice(at % (messages.length + 1), 0, misplaced);

        expect(recordConversationImport(saturday(), { ...read, id: "bad", messages })).toEqual({
          ok: false,
          refusal: { reason: "outside-range", message: "misplaced" },
        });
      }),
    );
  });
});

describe("accept-home-sources: how far the kept conversations reach", () => {
  it("is unknown when no conversation was ever imported", () => {
    expect(conversationsReach(emptyConversations)).toBeUndefined();
  });

  it("counts one conversation read once, and gives the end of its range as it was written", () => {
    expect(conversationsReach(saturday())).toEqual({ conversations: 1, readTo: "2026-01-10T03:00:00Z" });
  });

  it("counts a conversation read many times once, and takes the latest end among its imports, in whatever order they were made", () => {
    const later = chatReading("later", [], { from: "2026-01-10T03:00:00Z", to: "2026-01-12T03:00:00Z" });
    const earlier = chatReading("earlier", [], { from: "2026-01-01T03:00:00Z", to: "2026-01-02T03:00:00Z" });

    expect(conversationsReach(run([later, saturdayRead(), earlier]))).toEqual({
      conversations: 1,
      readTo: "2026-01-12T03:00:00Z",
    });
  });

  it("counts each conversation by its source and id, a direct one beside the group and one of the same id from another source", () => {
    const elsewhere = "elsewhere" as string as Message["source"];
    const reads = [
      saturdayRead(),
      chatReading("direct", [], { conversation: supplier, to: "2026-01-09T15:00:00Z" }),
      chatReading("other-source", [], { source: elsewhere, to: "2026-01-09T16:00:00Z" }),
    ];

    expect(conversationsReach(run(reads))).toEqual({ conversations: 3, readTo: "2026-01-10T03:00:00Z" });
  });

  it("counts the distinct conversations imported and gives the latest end of any range, for any imports", () => {
    fc.assert(
      fc.property(fc.array(someChatReading, { minLength: 1, maxLength: 6 }), (reads) => {
        const conversations = run(reads.map((read, index) => ({ ...read, id: `read-${index}`, messages: [] })));
        const ends = conversations.imports.map((each) => Date.parse(each.to));

        expect(conversationsReach(conversations)).toEqual({
          conversations: new Set(conversations.imports.map((each) => each.conversation)).size,
          readTo: new Date(Math.max(...ends)).toISOString().replace(".000Z", "Z"),
        });
      }),
    );
  });
});

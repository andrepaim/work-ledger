import { rmSync } from "node:fs";
import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { fetchAttachment, listConversations, preflight, readConversation } from "../../src/connectors/wacli.ts";
import { temporaryFolder } from "../temp.ts";
import { failed, type Json, printed, type Reply, scripted, unanswered } from "./support.ts";
import {
  answered,
  asksDoctor,
  chats,
  commandOf,
  doctor,
  doctorWith,
  flagValue,
  friday,
  fridayLeftOut,
  fridayMessages,
  fridayRange,
  fridayRow,
  fridayRows,
  holding,
  invented,
  kitchen,
  manyRows,
  page,
  reading,
  recorded,
  refusing,
  secondsInto,
  serving,
  store,
} from "./wacli-support.ts";

// The only files written here are the invented attachments a scripted wacli serves, in a temporary folder.

const attachments = temporaryFolder("wacli");
afterAll(() => rmSync(attachments, { recursive: true, force: true }));

const theFriday = () => holding(fridayRows);
const read = (rows: readonly unknown[], size?: number) =>
  readConversation(scripted(holding(rows, size)).run, fridayRange);
const incomplete = (reason: string) => ({ ok: false, refusal: { problem: "incomplete", reason } });
const unexpected = (field: string) => ({ ok: false, refusal: { problem: "unexpected-answer", field } });
const noReadOnlyMode = { ok: false, refusal: { problem: "no-read-only-mode" } };
const listing = ["--json", "--read-only", "chats", "list", "--limit", "8"];

/** A wacli that answers `doctor` with the next of `doctors` each time, and everything else as `answer` does. */
const asking = (doctors: readonly Reply[], answer: (args: readonly string[]) => Reply = theFriday()) => {
  let asked = 0;
  return scripted((args) => {
    if (commandOf(args) !== "doctor") {
      return answer(args);
    }
    asked += 1;
    return doctors[asked - 1] ?? unanswered("no-answer");
  });
};

describe("accept-chat-read-only: every call to wacli is made in its read-only mode, for four commands only", () => {
  it("checks wacli's state with doctor, in read-only mode, with JSON output", async () => {
    const wacli = scripted(theFriday());
    await preflight(wacli.run);

    expect(wacli.calls).toEqual([asksDoctor]);
  });

  it("lists conversations after checking how many the archive holds, asking for one more than that", async () => {
    const wacli = scripted(theFriday());
    await listConversations(wacli.run);

    expect(wacli.calls).toEqual([asksDoctor, listing]);
  });

  it("reads one conversation's range oldest first, 500 messages a page, between two checks of wacli's state", async () => {
    const wacli = scripted(theFriday());
    await readConversation(wacli.run, fridayRange);

    expect(wacli.calls).toEqual([asksDoctor, reading(), asksDoctor]);
  });

  it("starts every call with --json --read-only and asks only for doctor, chats list, messages list or media download", async () => {
    /** How the last page and the download end: as they should, garbled, refused, not as JSON, or with no answer. */
    const endings = fc.constantFrom<(() => Reply) | undefined>(
      undefined,
      () => answered({ messages: "none" }),
      () => refusing("archive changed since cursor; restart the read"),
      () => printed(undefined),
      () => unanswered("no-answer"),
    );
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 1100 }), endings, async (count, ending) => {
        const rows = manyRows(count);
        const isLast = (args: readonly string[]) =>
          commandOf(args) === "messages" && Number(flagValue(args, "--cursor")?.slice(6) ?? 0) + 500 >= count;
        const isDownload = (args: readonly string[]) => commandOf(args) === "media";
        const wacli = scripted((args) =>
          ending !== undefined && (isLast(args) || isDownload(args))
            ? ending()
            : (isDownload(args) ? serving("invented receipt for gravel") : holding(rows))(args),
        );
        await preflight(wacli.run);
        await listConversations(wacli.run);
        await readConversation(wacli.run, fridayRange);
        await fetchAttachment(wacli.run, { conversation: kitchen, message: invented(count) }, attachments);

        expect(wacli.calls.at(-1)?.slice(2, 4)).toEqual(["media", "download"]);
        for (const call of wacli.calls) {
          expect(call.slice(0, 2)).toEqual(["--json", "--read-only"]);
          expect([["doctor"], ["chats", "list"], ["messages", "list"], ["media", "download"]]).toContainEqual(
            call.slice(2, call[2] === "doctor" ? 3 : 4),
          );
          expect(call).not.toContain("--connect");
          expect(call).not.toContain("--retry-on-phone");
        }
      }),
      { numRuns: 30 },
    );
  });

  it("refuses a wacli too old to have the read-only mode, before asking anything else", async () => {
    const tooOld = () => scripted(() => failed(1, recorded("error-unknown-flag.json")));
    const lister = tooOld();
    const reader = tooOld();

    expect(await preflight(tooOld().run)).toEqual(noReadOnlyMode);
    expect(await listConversations(lister.run)).toEqual(noReadOnlyMode);
    expect(await readConversation(reader.run, fridayRange)).toEqual(noReadOnlyMode);
    expect(lister.calls).toEqual([asksDoctor]);
    expect(reader.calls).toEqual([asksDoctor]);
  });

  it("does not take another unknown flag for the lack of the read-only mode", async () => {
    expect(await preflight(scripted(() => refusing("unknown flag: --jid")).run)).toEqual({
      ok: false,
      refusal: { problem: "refused", message: "unknown flag: --jid" },
    });
  });
});

describe("accept-chat-preflight: the preflight says when the archive was last synchronised, or what is wrong", () => {
  const sees = async (reply: () => Reply) => preflight(scripted(reply).run);

  it("says when the archive was last synchronised, as wacli wrote it", async () => {
    expect(await sees(() => answered(doctor))).toEqual({ ok: true, value: { syncedAt: "2026-01-10T11:58:41Z" } });
  });

  it("says the archive was never synchronised when wacli gives Go's zero time", async () => {
    expect(await sees(() => answered(doctorWith({}, { last_sync_at: "0001-01-01T00:00:00Z" })))).toEqual({
      ok: true,
      value: { syncedAt: undefined },
    });
  });

  it("does not mind whether wacli is connected or syncing at the time", async () => {
    const syncing = doctorWith({ lock_held: true, connected: true, connection_state: "connected" });

    expect(await sees(() => answered(syncing))).toEqual({ ok: true, value: { syncedAt: "2026-01-10T11:58:41Z" } });
  });

  it("names a wacli that is not signed in, and one whose session was revoked", async () => {
    const notSignedIn = { ok: false, refusal: { problem: "not-signed-in" } };

    expect(await sees(() => answered(doctorWith({ authenticated: false })))).toEqual(notSignedIn);
    expect(await sees(() => answered(doctorWith({ session_revoked: true })))).toEqual(notSignedIn);
    expect(await sees(() => answered(doctorWith({ authenticated: false, session_revoked: true })))).toEqual(
      notSignedIn,
    );
  });

  it("names a wacli that is not installed, and one that did not answer", async () => {
    expect(await sees(() => unanswered("not-installed"))).toEqual({ ok: false, refusal: { problem: "not-installed" } });
    expect(await sees(() => unanswered("no-answer"))).toEqual({ ok: false, refusal: { problem: "no-answer" } });
  });

  it.each([
    ["no sign-in state", { authenticated: undefined }, "authenticated"],
    ["a sign-in state that is text", { authenticated: "true" }, "authenticated"],
    ["no revocation state", { session_revoked: undefined }, "session_revoked"],
    ["a revocation state that is a number", { session_revoked: 0 }, "session_revoked"],
    ["no store", { store: undefined }, "store.messages"],
    ["a store that is not a record", { store: 12 }, "store.messages"],
    ["no count of messages", { store: { ...store, messages: undefined } }, "store.messages"],
    ["a negative count of messages", { store: { ...store, messages: -1 } }, "store.messages"],
    ["a fractional count of messages", { store: { ...store, messages: 1.5 } }, "store.messages"],
    ["a count of conversations that is text", { store: { ...store, chats: "7" } }, "store.chats"],
    ["no time of synchronisation", { store: { ...store, last_sync_at: undefined } }, "store.last_sync_at"],
    [
      "a time of synchronisation with a fraction",
      { store: { ...store, last_sync_at: "2026-01-10T11:58:41.507Z" } },
      "store.last_sync_at",
    ],
    [
      "a time of synchronisation that is not one",
      { store: { ...store, last_sync_at: "yesterday" } },
      "store.last_sync_at",
    ],
  ])("names the field when doctor gives %s", async (_what, changes, field) => {
    expect(await sees(() => answered({ ...doctor, ...changes }))).toEqual(unexpected(field));
  });

  it("names the field when doctor gives no record at all", async () => {
    expect(await sees(() => answered(null))).toEqual(unexpected("authenticated"));
    expect(await sees(() => answered([doctor]))).toEqual(unexpected("authenticated"));
  });

  it("reads the answer only from an envelope that says it succeeded", async () => {
    expect(await sees(() => printed({ success: false, data: doctor, error: null }))).toEqual(unexpected("success"));
    expect(await sees(() => printed({ success: "true", data: doctor, error: null }))).toEqual(unexpected("success"));
    expect(await sees(() => printed(doctor))).toEqual(unexpected("success"));
  });

  it("passes on any other refusal with wacli's own message", async () => {
    expect(await sees(() => failed(1, recorded("error-time-format.json")))).toEqual({
      ok: false,
      refusal: { problem: "refused", message: 'unsupported time format "2026-13-01" (use RFC3339 or YYYY-MM-DD)' },
    });
  });

  it.each([
    ["no error", { success: false, data: null }],
    ["an error that is not text", { success: false, data: null, error: { message: "broken" } }],
    ["something other than a record", "unknown flag: --read-only"],
  ])("names the error of a failure with %s", async (_what, envelope) => {
    expect(await sees(() => failed(1, JSON.stringify(envelope)))).toEqual(unexpected("error"));
  });

  it("names an answer that is not JSON, whether wacli ended well or not", async () => {
    const notJson = { ok: false, refusal: { problem: "not-json" } };

    expect(await sees(() => ({ ok: true, value: { exitCode: 0, stdout: "wacli 0.26.0\n", stderr: "" } }))).toEqual(
      notJson,
    );
    expect(await sees(() => failed(1, "panic: runtime error\n"))).toEqual(notJson);
    expect(await sees(() => failed(1, ""))).toEqual(notJson);
  });

  it("reads a failure from stderr only, as wacli prints it", async () => {
    const onStdout = {
      ok: true,
      value: { exitCode: 1, stdout: recorded("error-unknown-flag.json"), stderr: "" },
    } as const;

    expect(await sees(() => onStdout)).toEqual({ ok: false, refusal: { problem: "not-json" } });
  });
});

describe("accept-chat-list-complete: the list holds every direct and group conversation, or is refused", () => {
  const list = (reply: (args: readonly string[]) => Reply) => listConversations(scripted(reply).run);

  it("lists the direct and group conversations most recent first, and counts the others by kind", async () => {
    expect(await list(theFriday())).toEqual({
      ok: true,
      value: {
        conversations: [
          { id: kitchen, kind: "group", name: "Reforma da cozinha (inventada)", lastMessageAt: "2026-01-09T16:03:10Z" },
          {
            id: "5500000000001@s.whatsapp.net",
            kind: "dm",
            name: "Empreiteiro Inventado",
            lastMessageAt: "2026-01-08T22:41:05Z",
          },
          { id: "5500000000003@s.whatsapp.net", kind: "dm", name: "Fornecedor Inventado", lastMessageAt: undefined },
          { id: "550000000000-1700000001@g.us", kind: "group", name: undefined, lastMessageAt: undefined },
        ],
        leftOut: { newsletter: 1, broadcast: 1, unknown: 1 },
      },
    });
  });

  it("asks for one conversation more than the archive holds, however many it holds", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 0, max: 100_000 }), async (count) => {
        const wacli = scripted((args) =>
          commandOf(args) === "doctor" ? answered(doctorWith({}, { chats: count })) : answered(chats),
        );
        await listConversations(wacli.run);

        expect(wacli.calls[1]).toEqual(["--json", "--read-only", "chats", "list", "--limit", String(count + 1)]);
      }),
      { numRuns: 20 },
    );
  });

  it.each([
    ["fewer", chats.slice(1)],
    ["more", [...chats, { ...(chats[1] as Json), jid: "5500000000004@s.whatsapp.net" }]],
  ])("refuses a list that holds %s conversations than the archive says it has", async (_what, held) => {
    const reply = (args: readonly string[]) => (commandOf(args) === "doctor" ? answered(doctor) : answered(held));

    expect(await list(reply)).toEqual(incomplete("chats-differ-from-archive"));
  });

  it("lists nothing when the archive holds no conversation", async () => {
    const reply = (args: readonly string[]) =>
      commandOf(args) === "doctor" ? answered(doctorWith({}, { chats: 0 })) : answered([]);

    expect(await list(reply)).toEqual({
      ok: true,
      value: { conversations: [], leftOut: { newsletter: 0, broadcast: 0, unknown: 0 } },
    });
  });

  it("lists nothing when wacli cannot be read or is not signed in", async () => {
    const notSignedIn = scripted(() => answered(doctorWith({ authenticated: false })));

    expect(await listConversations(notSignedIn.run)).toEqual({ ok: false, refusal: { problem: "not-signed-in" } });
    expect(notSignedIn.calls).toEqual([asksDoctor]);
    expect(await list(() => unanswered("not-installed"))).toEqual({ ok: false, refusal: { problem: "not-installed" } });
  });

  it("passes on a refusal of the list", async () => {
    const reply = (args: readonly string[]) =>
      commandOf(args) === "doctor" ? answered(doctor) : unanswered("no-answer");

    expect(await list(reply)).toEqual({ ok: false, refusal: { problem: "no-answer" } });
  });
});

describe("accept-chat-read-complete: a read covers the whole range of one conversation, or is refused", () => {
  it("passes the range as wacli reads it: from one second before the start, to the end, both excluded", async () => {
    const wacli = scripted(theFriday());
    await readConversation(wacli.run, {
      conversation: kitchen,
      from: "2026-01-01T00:00:00Z",
      to: "2026-02-01T00:00:00Z",
    });

    expect(wacli.calls[1]).toEqual([
      "--json",
      "--read-only",
      "messages",
      "list",
      "--chat",
      kitchen,
      "--after",
      "2025-12-31T23:59:59Z",
      "--before",
      "2026-02-01T00:00:00Z",
      "--asc",
      "--limit",
      "500",
    ]);
  });

  it("says when the archive was last synchronised, and how the read went", async () => {
    expect(await readConversation(scripted(theFriday()).run, fridayRange)).toEqual({
      ok: true,
      value: { messages: fridayMessages, leftOut: fridayLeftOut, pages: 1, rows: 12, syncedAt: "2026-01-10T11:58:41Z" },
    });
  });

  it.each([
    [0, []],
    [1, []],
    [499, []],
    [500, []],
    [501, ["after-500"]],
    [1000, ["after-500"]],
    [1201, ["after-500", "after-1000"]],
  ])("reads %s messages following the cursors %j", async (count, cursors) => {
    const rows = manyRows(count);
    const wacli = scripted(holding(rows));
    const outcome = await readConversation(wacli.run, fridayRange);

    expect(wacli.calls).toEqual([asksDoctor, reading(), ...cursors.map(reading), asksDoctor]);
    expect(outcome).toMatchObject({ ok: true, value: { pages: cursors.length + 1, rows: count } });
    expect(outcome.ok && outcome.value.messages.map((message) => message.message)).toEqual(
      rows.map((row) => row["MsgID"]),
    );
  });

  it("follows the cursor wacli gives, whatever it looks like, and repeats the same filters", async () => {
    const first = JSON.parse(recorded("messages-friday-first-two.json")) as Json;
    const cursor = (first["data"] as Json)["page"] as Json;
    const wacli = scripted((args) => {
      if (commandOf(args) === "doctor") {
        return answered(doctor);
      }
      return flagValue(args, "--cursor") === undefined ? printed(first) : answered(page(fridayRows.slice(2), null));
    });

    expect(await readConversation(wacli.run, fridayRange)).toMatchObject({
      ok: true,
      value: { messages: fridayMessages, pages: 2, rows: 12 },
    });
    expect(wacli.calls[2]).toEqual(reading(cursor["next_cursor"] as string));
  });

  it("keeps a message at the very start of the range, and messages in the same second", async () => {
    const rows = [
      fridayRow(2, { MsgID: invented(1), Timestamp: fridayRange.from }),
      fridayRow(2, { MsgID: invented(2), Timestamp: fridayRange.from }),
      fridayRow(2, { MsgID: invented(3), Timestamp: "2026-01-10T02:59:59Z" }),
    ];

    expect(await read(rows)).toMatchObject({ ok: true, value: { rows: 3 } });
  });

  it.each([
    ["before the start", "2026-01-09T02:59:59Z"],
    ["at the end", "2026-01-10T03:00:00Z"],
    ["after the end", "2026-01-12T10:00:00Z"],
  ])("refuses a read with a message %s of the range", async (_what, at) => {
    const rows = [fridayRow(2), fridayRow(3, { Timestamp: at })];

    expect(await read(at < fridayRange.from ? rows.reverse() : rows)).toEqual(incomplete("outside-range"));
  });

  it("refuses a read with a message of another conversation", async () => {
    const rows = [fridayRow(2), fridayRow(3, { ChatJID: "5500000000001@s.whatsapp.net" })];

    expect(await read(rows)).toEqual(incomplete("other-conversation"));
  });

  it("refuses a read whose messages do not come oldest first", async () => {
    const rows = [fridayRow(3), fridayRow(2)];

    expect(await read(rows)).toEqual(incomplete("out-of-order"));
  });

  it("refuses a read with the same message twice, in one page or across pages", async () => {
    const rows = manyRows(501);

    expect(await read([fridayRow(2), fridayRow(3), fridayRow(3)])).toEqual(incomplete("repeated-message"));
    expect(await read([...rows.slice(0, 500), { ...(rows[0] as Json), Timestamp: secondsInto(600) }])).toEqual(
      incomplete("repeated-message"),
    );
  });

  it("reports what a message breaks first: its conversation, then its range, then its order, then its id", async () => {
    const elsewhere = { ChatJID: "5500000000001@s.whatsapp.net" };
    const late = { Timestamp: "2026-01-11T00:00:00Z" };

    expect(await read([fridayRow(3), fridayRow(3, { ...elsewhere, ...late })])).toEqual(
      incomplete("other-conversation"),
    );
    expect(await read([fridayRow(3), fridayRow(2, { Timestamp: "2026-01-09T02:00:00Z" })])).toEqual(
      incomplete("outside-range"),
    );
    expect(await read([fridayRow(3), fridayRow(3, { Timestamp: "2026-01-09T15:00:00Z" })])).toEqual(
      incomplete("out-of-order"),
    );
  });

  it("refuses a page that says more follows but gives no cursor, or no message", async () => {
    const noCursor = answered({ ...friday, page: { has_more: true, next_cursor: null } });
    const noMessage = answered(page([], "after-0"));

    expect(await readConversation(asking([answered(doctor)], () => noCursor).run, fridayRange)).toEqual(
      incomplete("paging-broken"),
    );
    expect(await readConversation(asking([answered(doctor)], () => noMessage).run, fridayRange)).toEqual(
      incomplete("paging-broken"),
    );
  });

  it("stops a cursor that never ends once it has brought more messages than the archive holds", async () => {
    let next = 0;
    const endless = asking([answered(doctorWith({}, { messages: 1000 }))], () => {
      next += 400;
      return answered(page(manyRows(next).slice(next - 400), `after-${next}`));
    });

    expect(await readConversation(endless.run, fridayRange)).toEqual(incomplete("more-than-archive"));
    expect(endless.calls.length).toBe(1 + 3);
  });

  it("reads exactly as many messages as the archive holds", async () => {
    const rows = manyRows(1000);
    const archive = answered(doctorWith({}, { messages: 1000 }));
    const wacli = asking([archive, archive], holding(rows));

    expect(await readConversation(wacli.run, fridayRange)).toMatchObject({ ok: true, value: { rows: 1000 } });
  });

  it("refuses a page read from a different synchronisation than the archive's", async () => {
    const other = answered({
      ...friday,
      source: { ...(friday["source"] as Json), last_sync_at: "2026-01-10T12:30:00Z" },
    });

    expect(await readConversation(asking([answered(doctor)], () => other).run, fridayRange)).toEqual(
      incomplete("changed-during-read"),
    );
  });

  it.each([
    ["a message was added", {}, { messages: 13 }],
    ["a synchronisation completed", {}, { last_sync_at: "2026-01-10T12:30:40Z" }],
    ["a conversation was added", {}, { chats: 8 }],
    ["something happened in the archive", {}, { last_activity_at: "2026-01-10T12:30:40Z" }],
    ["a synchronisation started", { lock_held: true, connected: true, connection_state: "connected" }, {}],
  ])("refuses the read when %s while it was made", async (_what, changes, storeChanges) => {
    const wacli = asking([answered(doctor), answered(doctorWith(changes, storeChanges))]);

    expect(await readConversation(wacli.run, fridayRange)).toEqual(incomplete("changed-during-read"));
  });

  it("refuses the read when wacli says the archive changed since the cursor it gave", async () => {
    const rows = manyRows(600);
    const wacli = scripted((args) =>
      flagValue(args, "--cursor") === undefined
        ? holding(rows)(args)
        : failed(1, recorded("error-archive-changed.json")),
    );

    expect(await readConversation(wacli.run, fridayRange)).toEqual(incomplete("changed-during-read"));
  });

  it("refuses the whole read when a later page fails, without asking how the archive stands again", async () => {
    const rows = manyRows(900);
    const wacli = scripted((args) =>
      flagValue(args, "--cursor") === undefined ? holding(rows)(args) : unanswered("no-answer"),
    );

    expect(await readConversation(wacli.run, fridayRange)).toEqual({ ok: false, refusal: { problem: "no-answer" } });
    expect(wacli.calls).toEqual([asksDoctor, reading(), reading("after-500")]);
  });

  it("passes on a refused read without asking how the archive stands again", async () => {
    const wacli = scripted(holding([fridayRow(3), fridayRow(2)]));

    expect(await readConversation(wacli.run, fridayRange)).toEqual(incomplete("out-of-order"));
    expect(wacli.calls).toEqual([asksDoctor, reading()]);
  });

  it("reads nothing when wacli cannot be read, is not signed in, or cannot say how it stands after the read", async () => {
    const absent = scripted(() => unanswered("not-installed"));
    const revoked = scripted(() => answered(doctorWith({ session_revoked: true })));
    const silentAfter = asking([answered(doctor)]);

    expect(await readConversation(absent.run, fridayRange)).toEqual({
      ok: false,
      refusal: { problem: "not-installed" },
    });
    expect(await readConversation(revoked.run, fridayRange)).toEqual({
      ok: false,
      refusal: { problem: "not-signed-in" },
    });
    expect(await readConversation(silentAfter.run, fridayRange)).toEqual({
      ok: false,
      refusal: { problem: "no-answer" },
    });
    expect(absent.calls).toEqual([asksDoctor]);
    expect(revoked.calls).toEqual([asksDoctor]);
  });

  it.each([
    ["from", { from: "2026-01-09" }],
    ["from", { from: "2026-01-09T03:00:00.000Z" }],
    ["from", { from: "2026-01-09T00:00:00-03:00" }],
    ["from", { from: "2026-02-30T03:00:00Z" }],
    ["to", { to: "friday" }],
    ["to", { to: "2026-01-09T03:00:00Z" }],
    ["to", { to: "2026-01-09T02:00:00Z" }],
  ])(
    "refuses a range whose %s is not a whole-second UTC instant after the start, asking nothing",
    async (field, changes) => {
      const wacli = scripted(theFriday());

      expect(await readConversation(wacli.run, { ...fridayRange, ...changes })).toEqual({
        ok: false,
        refusal: { problem: "invalid-range", field },
      });
      expect(wacli.calls).toEqual([]);
    },
  );
});

describe("accept-chat-messages: ordinary messages are kept with their attachment, the rest counted by reason", () => {
  const zero = { reaction: 0, revoked: 0, deletedForMe: 0, sticker: 0, empty: 0 };

  it("keeps the Friday's photos, request, answer, voice message, PDF, proof and thanks, and counts the rest", async () => {
    expect(await read(fridayRows)).toMatchObject({
      ok: true,
      value: { messages: fridayMessages, leftOut: fridayLeftOut },
    });
  });

  it("reads a range with no message, which wacli gives as null", async () => {
    const wacli = asking([answered(doctor), answered(doctor)], () =>
      printed(JSON.parse(recorded("messages-none.json"))),
    );

    expect(await readConversation(wacli.run, fridayRange)).toEqual({
      ok: true,
      value: {
        messages: [],
        leftOut: zero,
        pages: 1,
        rows: 0,
        syncedAt: "2026-01-10T11:58:41Z",
      },
    });
  });

  it.each([
    ["a reaction", { ReactionToID: "3EB00000000000000001", ReactionEmoji: "👍" }, "reaction"],
    ["a reaction with no emoji left", { ReactionToID: "3EB00000000000000001" }, "reaction"],
    ["a revoked message", { Revoked: true }, "revoked"],
    ["a message deleted for the owner", { DeletedForMe: true }, "deletedForMe"],
    ["a sticker", { MediaType: "sticker", MimeType: "image/webp", Text: "" }, "sticker"],
    ["a row with neither text nor media", { Text: "", DisplayText: "(message)" }, "empty"],
  ])("leaves out %s and counts it", async (_what, changes, reason) => {
    const outcome = await read([fridayRow(2, changes), fridayRow(3)]);

    expect(outcome).toMatchObject({
      ok: true,
      value: { messages: [fridayMessages[3]], leftOut: { ...zero, [reason]: 1 }, rows: 2 },
    });
  });

  it("counts each row left out once: as a reaction, then revoked, deleted for the owner, a sticker, empty", async () => {
    const all = { ReactionToID: "x", Revoked: true, DeletedForMe: true, MediaType: "sticker", Text: "" };
    const rows = [
      fridayRow(2, { ...all, MsgID: invented(1) }),
      fridayRow(2, { ...all, ReactionToID: "", MsgID: invented(2) }),
      fridayRow(2, { ...all, ReactionToID: "", Revoked: false, MsgID: invented(3) }),
      fridayRow(2, { ...all, ReactionToID: "", Revoked: false, DeletedForMe: false, MsgID: invented(4) }),
      fridayRow(2, {
        ...all,
        ReactionToID: "",
        Revoked: false,
        DeletedForMe: false,
        MediaType: "",
        MsgID: invented(5),
      }),
    ];

    expect(await read(rows)).toMatchObject({
      ok: true,
      value: { messages: [], leftOut: { reaction: 1, revoked: 1, deletedForMe: 1, sticker: 1, empty: 1 } },
    });
  });

  it.each(["gif", "location", "live_location", "poll", "something-new"])(
    "keeps media of a kind it does not know, %s, as an attachment of another kind",
    async (mediaType) => {
      const outcome = await read([fridayRow(0, { MediaType: mediaType, MimeType: "", Text: "", MediaCaption: "" })]);

      expect(outcome).toMatchObject({
        ok: true,
        value: {
          messages: [
            {
              text: undefined,
              attachment: {
                kind: "other",
                mimeType: undefined,
                fileName: undefined,
                caption: undefined,
                onMachine: false,
              },
            },
          ],
        },
      });
    },
  );

  it.each(["image", "document", "audio", "video"])("keeps a %s as an attachment of that kind", async (mediaType) => {
    const outcome = await read([fridayRow(7, { MediaType: mediaType })]);

    expect(outcome.ok && outcome.value.messages[0]?.attachment?.kind).toBe(mediaType);
  });

  it("keeps a video with its caption, mime type and file name, and says it is on this machine", async () => {
    const video = {
      MediaType: "video",
      MimeType: "video/mp4",
      Filename: "entrega.mp4",
      Text: "Chegou a areia",
      MediaCaption: "Chegou a areia",
      LocalPath: "/home/inventado/.local/state/wacli/media/entrega.mp4",
    };

    expect(await read([fridayRow(0, video)])).toMatchObject({
      ok: true,
      value: {
        messages: [
          {
            text: "Chegou a areia",
            attachment: {
              kind: "video",
              mimeType: "video/mp4",
              fileName: "entrega.mp4",
              caption: "Chegou a areia",
              onMachine: true,
            },
          },
        ],
      },
    });
  });

  it("takes wacli's [Audio] for no one's words in an audio message, and keeps it anywhere else", async () => {
    const audio = { MediaType: "audio", Text: "[Audio]", MediaCaption: "" };
    const worded = { MediaType: "audio", Text: "Ouça o recado", MediaCaption: "Ouça o recado" };
    const typed = { MediaType: "", Text: "[Audio]" };
    const captioned = { MediaType: "image", Text: "[Audio]", MediaCaption: "[Audio]" };
    const outcome = await read([
      fridayRow(6, { ...audio, MsgID: invented(1) }),
      fridayRow(6, { ...worded, MsgID: invented(2) }),
      fridayRow(6, { ...typed, MsgID: invented(3) }),
      fridayRow(6, { ...captioned, MsgID: invented(4) }),
    ]);

    expect(outcome.ok && outcome.value.messages.map(({ text, attachment }) => [text, attachment?.caption])).toEqual([
      [undefined, undefined],
      ["Ouça o recado", "Ouça o recado"],
      ["[Audio]", undefined],
      ["[Audio]", "[Audio]"],
    ]);
  });

  it("keeps the sender's id and name only when wacli gives them, and the quoted message only when there is one", async () => {
    const outcome = await read([fridayRow(2, { SenderJID: "", SenderName: "" }), fridayRow(3, { quoted_msg_id: "" })]);

    expect(outcome).toMatchObject({
      ok: true,
      value: {
        messages: [
          { sender: undefined, senderName: undefined, quotes: undefined },
          { sender: "5500000000009@s.whatsapp.net", senderName: "Cliente Inventada", quotes: undefined },
        ],
      },
    });
  });

  it("keeps exactly the ordinary messages, in order, however the rows are paged, and counts every other row", async () => {
    const kinds = fc.record({
      MediaType: fc.constantFrom("", "", "image", "audio", "document", "video", "sticker", "gif"),
      Text: fc.constantFrom("", "Texto inventado", "[Audio]"),
      ReactionToID: fc.constantFrom("", "", "", "3EB00000000000000001"),
      Revoked: fc.constantFrom(false, false, false, true),
      DeletedForMe: fc.constantFrom(false, false, false, true),
      FromMe: fc.boolean(),
      LocalPath: fc.constantFrom("", "/home/inventado/arquivo"),
    });
    const rows = fc
      .array(kinds, { maxLength: 60 })
      .map((each) =>
        each.map((fields, index) => fridayRow(2, { ...fields, MsgID: invented(index), Timestamp: secondsInto(index) })),
      );
    await fc.assert(
      fc.asyncProperty(rows, fc.integer({ min: 1, max: 70 }), async (generated, size) => {
        const ordinary = generated.filter(
          (row) =>
            row["ReactionToID"] === "" &&
            !row["Revoked"] &&
            !row["DeletedForMe"] &&
            row["MediaType"] !== "sticker" &&
            (row["MediaType"] !== "" || row["Text"] !== ""),
        );
        const outcome = await read(generated, size);

        expect(outcome.ok).toBe(true);
        if (outcome.ok) {
          const { messages, leftOut, pages, rows } = outcome.value;
          expect(messages.map((message) => message.message)).toEqual(ordinary.map((row) => row["MsgID"]));
          expect(messages.map((message) => message.attachment === undefined)).toEqual(
            ordinary.map((row) => row["MediaType"] === ""),
          );
          expect(messages.map((message) => message.attachment?.onMachine ?? false)).toEqual(
            ordinary.map((row) => row["MediaType"] !== "" && row["LocalPath"] !== ""),
          );
          expect(messages.map((message) => message.fromOwner)).toEqual(ordinary.map((row) => row["FromMe"]));
          expect(Object.values(leftOut).reduce((sum, count) => sum + count, 0)).toBe(
            generated.length - ordinary.length,
          );
          expect(leftOut.reaction).toBe(generated.filter((row) => row["ReactionToID"] !== "").length);
          expect(rows).toBe(generated.length);
          expect(pages).toBe(Math.max(1, Math.ceil(generated.length / size)));
        }
      }),
      { numRuns: 40 },
    );
  });
});

describe("accept-chat-contract-pinned: a change in a field the connector reads is named, not read wrongly", () => {
  const rowFields = [
    "ChatJID",
    "MsgID",
    "SenderJID",
    "SenderName",
    "Timestamp",
    "FromMe",
    "Text",
    "IsForwarded",
    "ReactionToID",
    "MediaType",
    "MediaCaption",
    "Filename",
    "MimeType",
    "LocalPath",
    "Edited",
    "Revoked",
    "DeletedForMe",
  ];

  it.each(rowFields)("names %s when a message lacks it", async (field) => {
    const { [field]: _, ...row } = fridayRow(3);

    expect(await read([fridayRow(2), row])).toEqual(unexpected(`messages[1].${field}`));
  });

  it.each([
    ["ChatJID", null],
    ["MsgID", 3],
    ["MsgID", ""],
    ["SenderJID", null],
    ["SenderName", 0],
    ["Timestamp", 1767971110],
    ["FromMe", "false"],
    ["Text", null],
    ["quoted_msg_id", null],
    ["quoted_msg_id", 3],
    ["IsForwarded", 0],
    ["ReactionToID", null],
    ["MediaType", null],
    ["MediaCaption", false],
    ["Filename", null],
    ["MimeType", ["image/jpeg"]],
    ["LocalPath", null],
    ["Edited", "true"],
    ["Revoked", 1],
    ["DeletedForMe", null],
  ])("names %s when it holds %j", async (field, value) => {
    expect(await read([fridayRow(3, { [field]: value })])).toEqual(unexpected(`messages[0].${field}`));
  });

  it.each([
    "2026-01-09T15:31:15.000Z",
    "2026-01-09T12:31:15-03:00",
    "2026-01-09",
    "2026-01-09 15:31:15",
    "2026-02-30T15:31:15Z",
    "not a time",
  ])("names Timestamp when it holds %j", async (value) => {
    expect(await read([fridayRow(3, { Timestamp: value })])).toEqual(unexpected("messages[0].Timestamp"));
  });

  it("reads a message that quotes nothing, for which wacli leaves out the quoted fields", async () => {
    expect(fridayRow(2)).not.toHaveProperty("quoted_msg_id");
    expect(await read([fridayRow(2)])).toMatchObject({ ok: true, value: { messages: [{ quotes: undefined }] } });
  });

  it("names the message by its position in the whole read", async () => {
    const rows = manyRows(600);
    rows[502] = { ...(rows[502] as Json), FromMe: null };

    expect(await read(rows)).toEqual(unexpected("messages[502].FromMe"));
  });

  it("names a message that is not a record", async () => {
    expect(await read([fridayRow(2), null])).toEqual(unexpected("messages[1].ChatJID"));
  });

  const answering = (data: unknown) => asking([answered(doctor)], () => answered(data)).run;

  it.each([
    ["no messages", { ...friday, messages: undefined }, "messages"],
    ["messages that are not a list", { ...friday, messages: { 0: fridayRows[2] } }, "messages"],
    ["no page", { ...friday, page: undefined }, "page.has_more"],
    [
      "a page that says more follows as text",
      { ...friday, page: { has_more: "false", next_cursor: null } },
      "page.has_more",
    ],
    ["no cursor", { ...friday, page: { has_more: false } }, "page.next_cursor"],
    ["a cursor that is a number", { ...friday, page: { has_more: true, next_cursor: 500 } }, "page.next_cursor"],
    ["no source", { ...friday, source: undefined }, "source.last_sync_at"],
    ["a source synchronised at no time", { ...friday, source: { scope: "local_archive" } }, "source.last_sync_at"],
    ["something other than a record", [friday], "messages"],
    ["nothing", null, "messages"],
  ])("names the field of a page with %s", async (_what, data, field) => {
    expect(await readConversation(answering(data), fridayRange)).toEqual(unexpected(field));
  });

  it("reads the same messages whatever the fields it does not read hold, or when they are absent", async () => {
    const readFields = new Set([...rowFields, "quoted_msg_id"]);
    const garble = (row: Json, value: unknown) =>
      Object.fromEntries(
        Object.entries(row).flatMap(([field, held]) =>
          readFields.has(field) ? [[field, held]] : value === "drop" ? [] : [[field, value]],
        ),
      );

    for (const value of ["drop", null, -1, "anything", { nested: [1] }]) {
      expect(await read(fridayRows.map((row) => garble(row, value)))).toMatchObject({
        ok: true,
        value: { messages: fridayMessages, leftOut: fridayLeftOut },
      });
    }
  });

  const listed = (held: unknown) =>
    listConversations(scripted((args) => (commandOf(args) === "doctor" ? answered(doctor) : answered(held))).run);
  const chatFields = ["jid", "kind", "name", "last_message_ts"];

  it.each(chatFields)("names %s when a conversation lacks it", async (field) => {
    const { [field]: _, ...chat } = chats[1] as Json;

    expect(await listed([chats[0], chat, ...chats.slice(2)])).toEqual(unexpected(`chats[1].${field}`));
  });

  it.each([
    ["jid", 5500000000001],
    ["jid", ""],
    ["kind", "community"],
    ["kind", "DM"],
    ["name", null],
    ["last_message_ts", "2026-01-08T22:41:05.000Z"],
    ["last_message_ts", 1767912065],
  ])("names %s of a conversation when it holds %j", async (field, value) => {
    const changed = { ...(chats[1] as Json), [field]: value };

    expect(await listed([chats[0], changed, ...chats.slice(2)])).toEqual(unexpected(`chats[1].${field}`));
  });

  it("names a list of conversations that is not a list, and a conversation that is not a record", async () => {
    expect(await listed({ 0: chats[0] })).toEqual(unexpected("chats"));
    expect(await listed(null)).toEqual(unexpected("chats"));
    expect(await listed([chats[0], "chat"])).toEqual(unexpected("chats[1].jid"));
  });

  it("lists the same conversations whatever the fields it does not read hold, or when they are absent", async () => {
    const expected = await listed(chats);
    for (const value of ["drop", null, "anything"]) {
      const garbled = chats.map((chat) =>
        Object.fromEntries(
          Object.entries(chat).flatMap(([field, held]) =>
            chatFields.includes(field) ? [[field, held]] : value === "drop" ? [] : [[field, value]],
          ),
        ),
      );

      expect(await listed(garbled)).toEqual(expected);
    }
  });

  it("names an answer that is not JSON", async () => {
    const broken = asking([answered(doctor)], () => ({
      ok: true,
      value: { exitCode: 0, stdout: '{"success": true, "data": {"messages": [', stderr: "" },
    }));

    expect(await readConversation(broken.run, fridayRange)).toEqual({ ok: false, refusal: { problem: "not-json" } });
  });
});

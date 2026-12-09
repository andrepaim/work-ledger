import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { Run } from "../../src/connectors/run.ts";
import type { Message } from "../../src/core/conversation.ts";
import { type ConversationIntakeRequest, conversationImporter } from "../../src/intake/conversations.ts";
import { openStore } from "../../src/store/store.ts";
import { failed, type Json, scripted, unanswered } from "../connectors/support.ts";
import {
  answered,
  asksDoctor,
  commandOf,
  doctorWith,
  fridayLeftOut,
  fridayMessages,
  fridayRange,
  fridayRow,
  fridayRows,
  holding,
  reading,
  recorded,
} from "../connectors/wacli-support.ts";
import { temporaryFolder } from "../temp.ts";
import { type Answering, heldBack, refusingRows } from "./support.ts";

// Every database here is created for the test, in memory or in a temporary folder, and holds invented data only. Every
// answer of wacli is a recorded answer with invented content, or built from one.

const folder = temporaryFolder("conversation-intake");
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `conversations-${files++}.sqlite`);

const readsFriday = [asksDoctor, reading(), asksDoctor];

/** The invented Friday in the kitchen group as wacli holds it after Saturday's synchronisation. */
const fridayWacli = holding(fridayRows);

/** A wacli whose archive holds the Friday's rows, and answers each call to `doctor` with the next of `doctors`. */
const standing = (...doctors: readonly Json[]): Answering => {
  let asked = 0;
  return (args) => {
    if (commandOf(args) !== "doctor") {
      return fridayWacli(args);
    }
    asked += 1;
    return answered(doctors[asked - 1]);
  };
};

/** The request to import the Friday in the kitchen group under `id`, asked on the Saturday, unless `fields` says otherwise. */
const request = (id: string, fields: Partial<ConversationIntakeRequest> = {}): ConversationIntakeRequest => ({
  id,
  ...fridayRange,
  at: "2026-01-10T12:00:00.000Z",
  ...fields,
});

/** What the Saturday import of the Friday records: eight ordinary messages, four rows left out. */
const saturday = {
  id: "saturday",
  source: "wacli",
  conversation: "550000000000-1700000000@g.us",
  from: "2026-01-09T03:00:00Z",
  to: "2026-01-10T03:00:00Z",
  at: "2026-01-10T12:00:00.000Z",
  syncedAt: "2026-01-10T11:58:41Z",
  rows: 12,
  leftOut: fridayLeftOut,
  result: { added: 8, changed: 0, missing: 0, returned: 0 },
};

const nothingDone = { added: 0, changed: 0, missing: 0, returned: 0 };

/** The observation the Saturday import keeps of `message`, unless `fields` says otherwise. */
const kept = (message: Message, fields: Json = {}) => ({
  message,
  firstImport: "saturday",
  missingSince: undefined,
  previous: [],
  ...fields,
});

/** A store, by default in memory, that already holds the Saturday import, made through the operation itself. */
async function afterSaturday(path = ":memory:") {
  const store = openStore(path);
  await conversationImporter(store, scripted(fridayWacli).run)(request("saturday"));
  return { store, before: store.read() };
}

/**
 * A range the connector accepts and the core refuses: a day in the year 10000, whose instants are written with six
 * digits and a sign, and so no longer compare as their text does with those of the years the core knows.
 */
const beyondTheCalendar = { from: "+010000-01-01T03:00:00Z", to: "+010000-01-02T03:00:00Z" };

describe("accept-chat-intake-whole: an import reads the range and records it whole, or writes nothing", () => {
  it("reads the range while wacli stands still and records the import with every message it kept", async () => {
    const file = newFile();
    const store = openStore(file);
    const wacli = scripted(fridayWacli);

    expect(await conversationImporter(store, wacli.run)(request("saturday"))).toEqual({ ok: true, value: saturday });
    expect(wacli.calls).toEqual(readsFriday);
    store.close();
    const reopened = openStore(file);
    expect(reopened.read().conversations).toEqual({
      imports: [saturday],
      observations: fridayMessages.map((each) => kept(each)),
      attachments: [],
    });
    reopened.close();
  });

  it.each<[string, () => Answering, Partial<ConversationIntakeRequest>, unknown, readonly (readonly string[])[]]>([
    ["wacli is not installed", () => () => unanswered("not-installed"), {}, { problem: "not-installed" }, [asksDoctor]],
    [
      "wacli has no read-only mode",
      () => () => failed(1, recorded("error-unknown-flag.json")),
      {},
      { problem: "no-read-only-mode" },
      [asksDoctor],
    ],
    [
      "a row is of another conversation",
      () =>
        holding([
          ...fridayRows,
          fridayRow(2, { MsgID: "3EB000000000000000FF", ChatJID: "5500000000002@s.whatsapp.net" }),
        ]),
      {},
      { problem: "incomplete", reason: "other-conversation" },
      [asksDoctor, reading()],
    ],
    [
      "wacli synchronised during the read",
      () => standing(doctorWith({}, { messages: 12 }), doctorWith({}, { messages: 13 })),
      {},
      { problem: "incomplete", reason: "changed-during-read" },
      readsFriday,
    ],
    [
      "the range has a fraction of a second",
      () => fridayWacli,
      { from: "2026-01-09T03:00:00.500Z" },
      { problem: "invalid-range", field: "from" },
      [],
    ],
  ])("writes nothing and says the read failed when %s", async (_what, answering, fields, problem, calls) => {
    const { store, before } = await afterSaturday();
    const wacli = scripted(answering());

    expect(await conversationImporter(store, wacli.run)(request("sunday", fields))).toEqual({
      ok: false,
      refusal: { step: "read", problem },
    });
    expect(wacli.calls).toEqual(calls);
    expect(store.read()).toEqual(before);
  });

  it("writes nothing and says what was read does not hold together when the core cannot order its range", async () => {
    const { store, before } = await afterSaturday();
    const wacli = scripted(holding([]));

    expect(await conversationImporter(store, wacli.run)(request("sunday", beyondTheCalendar))).toEqual({
      ok: false,
      refusal: { step: "record", refusal: { reason: "malformed-instant", field: "from" } },
    });
    expect(wacli.calls).toHaveLength(3);
    expect(store.read()).toEqual(before);
  });

  it("writes neither the import nor any observation when the database fails part way, and passes the error on", async () => {
    const file = newFile();
    const { store, before } = await afterSaturday(file);
    const allowObservations = refusingRows(file, "message_observations", "NEW.message_id = '3EB0000000000000000B'");
    const lastRow = fridayRow(10, { Text: "Recebido, obrigado! Segunda começo o piso e o rodapé." });
    const corrected = holding([...fridayRows.slice(0, 10), lastRow, ...fridayRows.slice(11)]);

    await expect(conversationImporter(store, scripted(corrected).run)(request("sunday"))).rejects.toThrow(
      "the disk is full",
    );
    expect(store.read()).toEqual(before);
    allowObservations();
    store.close();
  });
});

describe("accept-chat-intake-repeatable: an import is made once, and the same reading again changes nothing", () => {
  it("returns an import already recorded without asking wacli anything, whatever else the request says", async () => {
    const { store, before } = await afterSaturday();
    const wacli = scripted(fridayWacli);
    const again = request("saturday", { from: "2026-01-10T03:00:00Z", to: "2026-01-11T03:00:00Z", at: "later" });

    expect(await conversationImporter(store, wacli.run)(again)).toEqual({ ok: true, value: saturday });
    expect(wacli.calls).toEqual([]);
    expect(store.read()).toEqual(before);
  });

  it("adds, changes and marks nothing when the same reading is imported again under a new id", async () => {
    const { store, before } = await afterSaturday();
    const sunday = { ...saturday, id: "sunday", at: "2026-01-11T12:00:00.000Z", result: nothingDone };

    expect(
      await conversationImporter(
        store,
        scripted(fridayWacli).run,
      )(request("sunday", { at: "2026-01-11T12:00:00.000Z" })),
    ).toEqual({ ok: true, value: sunday });
    expect(store.read().conversations).toEqual({
      imports: [saturday, sunday],
      observations: before.conversations.observations,
      attachments: [],
    });
  });

  it("marks as missing in the database a message that a later read of the range no longer brings", async () => {
    const { store } = await afterSaturday();
    const withoutGravel = holding(fridayRows.slice(1));

    expect(await conversationImporter(store, scripted(withoutGravel).run)(request("monday"))).toMatchObject({
      ok: true,
      value: { id: "monday", rows: 11, result: { ...nothingDone, missing: 1 } },
    });
    const [first, ...others] = fridayMessages;
    expect(store.read().conversations.observations).toEqual([
      kept(first as Message, { missingSince: "monday" }),
      ...others.map((each) => kept(each)),
    ]);
  });

  it("counts no change when only the sender's name and the attachment's presence on this machine changed", async () => {
    const { store } = await afterSaturday();
    const renamed = fridayRow(0, { SenderName: "Seu Inventado", LocalPath: "/home/inventado/brita.jpg" });
    const [first, ...others] = fridayMessages as readonly [Message, ...Message[]];

    expect(
      await conversationImporter(store, scripted(holding([renamed, ...fridayRows.slice(1)])).run)(request("monday")),
    ).toMatchObject({ ok: true, value: { result: nothingDone } });
    expect(store.read().conversations.observations).toEqual([
      kept({
        ...first,
        senderName: "Seu Inventado",
        attachment: { ...(first.attachment as NonNullable<Message["attachment"]>), onMachine: true },
      }),
      ...others.map((each) => kept(each)),
    ]);
  });
});

describe("accept-chat-intake-one-at-a-time: one import runs at a time, and the next runs once it ends", () => {
  it("refuses another import at once while one is running, without asking wacli or writing anything", async () => {
    const store = openStore(":memory:");
    const wacli = heldBack(fridayWacli);
    const importConversation = conversationImporter(store, wacli.run);
    const before = store.read();

    const first = importConversation(request("saturday"));
    expect(await importConversation(request("sunday"))).toEqual({
      ok: false,
      refusal: { step: "start", reason: "another-import-running" },
    });
    expect(await importConversation(request("saturday"))).toEqual({
      ok: false,
      refusal: { step: "start", reason: "another-import-running" },
    });
    expect(wacli.calls).toEqual([asksDoctor]);
    expect(store.read()).toEqual(before);

    wacli.release();
    expect(await first).toEqual({ ok: true, value: saturday });
    expect(wacli.calls).toEqual(readsFriday);
  });

  const notInstalled: Run = () => Promise.resolve(unanswered("not-installed"));
  const broken: Run = () => Promise.reject(new Error("the runner broke"));

  it.each([
    ["was recorded", scripted(fridayWacli).run, {}, { ok: true, value: saturday }],
    [
      "was refused because wacli could not be read",
      notInstalled,
      {},
      { ok: false, refusal: { step: "read", problem: { problem: "not-installed" } } },
    ],
    [
      "was refused because what was read did not hold together",
      scripted(holding([])).run,
      beyondTheCalendar,
      { ok: false, refusal: { step: "record", refusal: { reason: "malformed-instant", field: "from" } } },
    ],
    ["failed because its runner threw an error", broken, {}, { message: "the runner broke" }],
  ])("lets the next import run once the one before it %s", async (_what, first: Run, fields, ended) => {
    const store = openStore(":memory:");
    const wacli = { run: first };
    const importConversation = conversationImporter(store, (args) => wacli.run(args));

    expect(await importConversation(request("saturday", fields)).catch((error: unknown) => error)).toMatchObject(ended);
    wacli.run = scripted(fridayWacli).run;
    expect(await importConversation(request("sunday"))).toMatchObject({ ok: true, value: { id: "sunday" } });
  });

  it("lets the next import run once the one before it failed because the database threw an error", async () => {
    const file = newFile();
    const store = openStore(file);
    const importConversation = conversationImporter(store, scripted(fridayWacli).run);
    const allowObservations = refusingRows(file, "message_observations");

    await expect(importConversation(request("saturday"))).rejects.toThrow("the disk is full");
    allowObservations();
    expect(await importConversation(request("saturday"))).toEqual({ ok: true, value: saturday });
    store.close();
  });
});

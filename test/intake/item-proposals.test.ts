import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  type Conversations,
  type Message,
  recordAttachment,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import type { ItemProposalReport } from "../../src/core/item-proposals.ts";
import { type ReadingRecord, recordReading } from "../../src/core/kept-readings.ts";
import { emptyLedger, type Item } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { accepted, type Outcome } from "../../src/core/outcome.ts";
import { type Command, decide, type Proposal } from "../../src/core/proposals.ts";
import { checkedReading, type Draft, type Reading } from "../../src/core/reading.ts";
import { type ItemProposalRequest, itemProposer } from "../../src/intake/item-proposals.ts";
import { openStore, type Records, type Store } from "../../src/store/store.ts";
import { fridayMessages, fridayRange } from "../connectors/wacli-support.ts";
import { chatReading, fetchedFile, hashOf } from "../core/conversation-support.ts";
import { absent, failedFile, readFile, receipt } from "../core/reading-support.ts";
import { temporaryFolder } from "../temp.ts";
import { refusingRows } from "./support.ts";

// Every database here is created for the test, in memory or in a temporary folder, and holds invented data only: the
// invented Friday in the kitchen group, the files of its attachments fetched, and what reading them gave.

const folder = temporaryFolder("item-proposals");
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `items-${files++}.sqlite`);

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

/** The hash of the invented content of each message's file: the gravel receipt's photo is 1, the sand's 2, and so on. */
const contentOf = (message: Message) => hashOf(fridayMessages.indexOf(message) + 1);

function readingOf(draft: Draft): Reading {
  const reading = checkedReading(draft);
  if (!reading.ok) {
    throw new Error(`not a reading: ${reading.refusal.field}`);
  }
  return reading.value;
}

/** What reading the Friday's files gave: the gravel and sand receipts, a quote, and a proof with no kind read. */
const fridayReadings = (): readonly ReadingRecord[] => [
  readFile(contentOf(gravel), readingOf(receipt)),
  readFile(
    contentOf(sand),
    readingOf({
      ...receipt,
      total: { state: "read", value: 32000, excerpt: "TOTAL R$ 320,00" },
      date: absent,
      items: [{ description: "Areia média 2 m³", amount: 32000, excerpt: "Areia média 2 m³ 320,00" }],
    }),
  ),
  readFile(contentOf(budget), readingOf({ ...receipt, kind: { state: "read", value: "quote", excerpt: "ORÇAMENTO" } })),
  readFile(contentOf(proof), readingOf({ ...receipt, kind: absent })),
];

/**
 * A store, by default in memory, that holds Saturday's import of the Friday, the file of every attachment fetched,
 * each of its own content, and `readings` kept.
 */
function afterReading(path = ":memory:", readings = fridayReadings()): Store {
  const store = openStore(path);
  store.change((held) => {
    const imported = recordConversationImport(held.conversations, chatReading("saturday", fridayMessages));
    const fetched = [gravel, sand, voice, budget, proof].reduce<Outcome<Conversations, unknown>>(
      (each, message) => (each.ok ? recordAttachment(each.value, fetchedFile(message, contentOf(message))) : each),
      imported,
    );
    if (!fetched.ok) {
      return fetched;
    }
    const kept = readings.reduce<Outcome<readonly ReadingRecord[], unknown>>(
      (each, record) => (each.ok ? recordReading(each.value, fetched.value, record) : each),
      accepted([]),
    );
    return kept.ok ? accepted({ ...held, conversations: fetched.value, readings: kept.value }) : kept;
  });
  return store;
}

const request = (fields: Partial<ItemProposalRequest> = {}): ItemProposalRequest => ({
  ...fridayRange,
  job: "kitchen",
  ...fields,
});

/** What proposing the Friday's readings reports, with nothing proposed unless `fields` says otherwise. */
const report = (fields: Partial<ItemProposalReport> = {}): ItemProposalReport => ({
  readings: 4,
  proposed: 0,
  alreadyProposed: 0,
  notProposed: { quote: 1, "kind-not-read": 1 },
  ...fields,
});

/** The item reading the gravel receipt gives, for the kitchen job. */
const gravelItem = (): Item => ({
  id: `item:${contentOf(gravel)}`,
  job: "kitchen",
  amount: centavos(480_00),
  description: "Brita 2 m³",
  day: "2026-01-14",
  supplierName: "Depósito Exemplo Ltda",
  supplierTaxNumber: "00000000000000",
  evidence: [contentOf(gravel)],
});

/** The item reading the sand receipt gives, for the kitchen job. */
const sandItem = (): Item => ({
  id: `item:${contentOf(sand)}`,
  job: "kitchen",
  amount: centavos(320_00),
  description: "Areia média 2 m³",
  day: undefined,
  supplierName: "Depósito Exemplo Ltda",
  supplierTaxNumber: "00000000000000",
  evidence: [contentOf(sand)],
});

/** The proposal to record `item`, as it is first suggested. */
const proposing = (item: Item): Proposal => ({
  id: `item-proposal:${item.evidence[0]}`,
  state: "suggested",
  version: 1,
  changes: [{ kind: "record-item", item }],
  decisions: [],
});

/** The operator's decision to `action` the proposal `id`, first seen at version 1. */
const decision = (id: string, action: "confirm" | "reject"): Command => ({
  id: `${action}-${id}`,
  proposal: id,
  expectedVersion: 1,
  author: "operator",
  at: "2026-01-12T18:00:00-03:00",
  action,
});

/** Takes the operator's decision on the proposal `id` in `store`. */
const decided = (store: Store, id: string, action: "confirm" | "reject") =>
  store.change((records): Outcome<Records, unknown> => {
    const books = decide(records, decision(id, action));
    return books.ok ? accepted({ ...records, ...books.value }) : books;
  });

describe("accept-item-proposed-from-receipt: each receipt read in a range is proposed, in one change, as an item of the job asked for", () => {
  it("proposes an item from each receipt read with its total, oldest first, and reports counts only", () => {
    const store = afterReading();

    expect(itemProposer(store)(request())).toEqual({
      ok: true,
      value: report({ proposed: 2 }),
    });
    expect(store.read().proposals).toEqual([proposing(gravelItem()), proposing(sandItem())]);
    expect(store.read().ledger).toEqual(emptyLedger);
  });

  it("proposes for the job asked for, and only from the readings of the range asked for", () => {
    const store = afterReading();

    expect(itemProposer(store)(request({ from: sand.at, job: "bathroom" }))).toEqual({
      ok: true,
      value: report({ readings: 3, proposed: 1 }),
    });
    expect(store.read().proposals).toEqual([proposing({ ...sandItem(), job: "bathroom" })]);
  });

  it("keeps the proposals when the database is closed and opened again", () => {
    const file = newFile();
    const store = afterReading(file);
    itemProposer(store)(request());
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().proposals).toEqual([proposing(gravelItem()), proposing(sandItem())]);
    reopened.close();
  });

  it("writes no proposal when the database fails part way, passes the error on, and proposes them all once it works", () => {
    const file = newFile();
    const store = afterReading(file);
    const before = store.read();
    const allow = refusingRows(file, "proposals", `NEW.id = 'item-proposal:${contentOf(sand)}'`);

    expect(() => itemProposer(store)(request())).toThrow("the disk is full");
    expect(store.read()).toEqual(before);
    allow();
    expect(itemProposer(store)(request())).toEqual({ ok: true, value: report({ proposed: 2 }) });
    expect(store.read().proposals).toHaveLength(2);
    store.close();
  });

  it.each(["", " ", "\t\n"])("refuses a job that is blank (%j) by name, and writes nothing", (job) => {
    const store = afterReading();
    const before = store.read();

    expect(itemProposer(store)(request({ job }))).toEqual({
      ok: false,
      refusal: { reason: "malformed", field: "job" },
    });
    expect(store.read()).toEqual(before);
  });
});

describe("accept-item-proposal-only-receipts: what is not a receipt with its total is not proposed, and is counted by why", () => {
  it("counts a quote, a document of no kind read and a receipt with no total, and proposes none of them", () => {
    const store = afterReading(":memory:", [
      readFile(contentOf(gravel), readingOf({ ...receipt, total: absent })),
      ...fridayReadings().slice(2),
      failedFile(contentOf(sand)),
    ]);

    expect(itemProposer(store)(request())).toEqual({
      ok: true,
      value: report({ readings: 3, notProposed: { "no-total": 1, quote: 1, "kind-not-read": 1 } }),
    });
    expect(store.read().proposals).toEqual([]);
  });
});

describe("accept-item-proposed-once: running again proposes nothing, and a rejected proposal is not made again", () => {
  it("proposes nothing when run again right after, nor after the database is opened again, for any job", () => {
    const file = newFile();
    const store = afterReading(file);
    itemProposer(store)(request());
    const proposed = store.read();

    expect(itemProposer(store)(request())).toEqual({ ok: true, value: report({ alreadyProposed: 2 }) });
    expect(store.read()).toEqual(proposed);
    store.close();
    const reopened = openStore(file);
    expect(itemProposer(reopened)(request({ job: "bathroom" }))).toEqual({
      ok: true,
      value: report({ alreadyProposed: 2 }),
    });
    expect(reopened.read()).toEqual(proposed);
    reopened.close();
  });

  it("does not make again a proposal the operator rejected", () => {
    const store = afterReading();
    itemProposer(store)(request());
    decided(store, `item-proposal:${contentOf(gravel)}`, "reject");
    const rejected = store.read();

    expect(itemProposer(store)(request())).toEqual({ ok: true, value: report({ alreadyProposed: 2 }) });
    expect(store.read()).toEqual(rejected);
    expect(rejected.proposals.map((each) => each.state)).toEqual(["rejected", "suggested"]);
  });
});

describe("accept-item-proposal-confirms: a proposal made from a reading is one a person can confirm", () => {
  it("records nothing before a person confirms, and the item, kept with its evidence, once they do", () => {
    const file = newFile();
    const store = afterReading(file);
    itemProposer(store)(request());

    expect(store.read().ledger.items).toEqual([]);
    expect(decided(store, `item-proposal:${contentOf(sand)}`, "confirm").ok).toBe(true);
    store.close();
    const reopened = openStore(file);
    expect(reopened.read().ledger.items).toEqual([sandItem()]);
    expect(reopened.read().proposals.map((each) => each.state)).toEqual(["suggested", "confirmed"]);
    reopened.close();
  });
});

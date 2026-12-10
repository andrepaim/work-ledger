import Database from "better-sqlite3";
import type { Run } from "../../src/connectors/run.ts";
import { type Movement, recordImport } from "../../src/core/bank.ts";
import { type Message, recordAttachment, recordConversationImport } from "../../src/core/conversation.ts";
import { recordReading } from "../../src/core/kept-readings.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import { checkedReading, type Draft } from "../../src/core/reading.ts";
import type { WhoIsWhoReport, WhoIsWhoRule } from "../../src/core/who-is-who.ts";
import type { Store } from "../../src/store/store.ts";
import { scripted } from "../connectors/support.ts";
import { fridayMessages } from "../connectors/wacli-support.ts";
import { chatReading, fetchedFile, hashOf } from "../core/conversation-support.ts";
import { readFile, receipt } from "../core/reading-support.ts";
import { accepted, fridayMovements, reading } from "../core/support.ts";

// Ways of making an import fail or wait, shared by the tests of every intake; and what proposing who is who reports,
// with an invented supplier that appears under its short name at the bank and under a longer name, with an invented
// tax number, on a receipt read, which proposing finds to be the same once both are kept.

type ByRule = Readonly<Partial<Record<WhoIsWhoRule, number>>>;

/** What proposing who is who reports: nothing looked at, made or left out, unless `fields` says otherwise. */
export function whoIsWhoReport(
  fields: {
    readonly entries?: number;
    readonly proposed?: ByRule;
    readonly alreadyProposed?: ByRule;
    readonly fitsMoreThanOne?: number;
  } = {},
): WhoIsWhoReport {
  return {
    entries: fields.entries ?? 0,
    proposed: { "shown-together": 0, "name-inside": 0, ...fields.proposed },
    alreadyProposed: { "shown-together": 0, "name-inside": 0, ...fields.alreadyProposed },
    fitsMoreThanOne: fields.fitsMoreThanOne ?? 0,
  };
}

/** How a scripted source tool answers one call. */
export type Answering = Parameters<typeof scripted>[0];

/**
 * Makes the database at `file` refuse every row written to `table` for which `when` holds, until the returned function
 * is called.
 */
export function refusingRows(file: string, table: string, when = "TRUE"): () => void {
  const database = new Database(file);
  database.exec(
    `CREATE TRIGGER refusing BEFORE INSERT ON ${table} WHEN ${when} BEGIN SELECT RAISE(ABORT, 'the disk is full'); END`,
  );
  return () => {
    database.exec("DROP TRIGGER refusing");
    database.close();
  };
}

/** A `Run` that keeps every call at once and answers each only once `release` is called. */
export function heldBack(answering: Answering) {
  const { run: answer, calls } = scripted(answering);
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = () => resolve();
  });
  const run: Run = async (args) => {
    const answered = answer(args);
    await released;
    return answered;
  };
  return { run, calls, release };
}

/** The invented receipt, as read with an invented supplier's longer name and tax number as its receiver. */
export const supplierReceipt: Draft = {
  ...receipt,
  receiver: {
    name: { state: "read", value: "Depósito Central Materiais Ltda", excerpt: "Depósito Central Materiais Ltda" },
    taxNumber: { state: "read", value: "00.000.000/0001-91", excerpt: "CNPJ 00.000.000/0001-91" },
  },
};

/** Keeps in `store` the Friday's messages, the gravel's photo fetched, and its reading, as `draft` says. */
export function keepReading(store: Store, draft: Draft): void {
  const gravel = fridayMessages[0] as Message;
  store.change((records) => {
    const imported = accepted(recordConversationImport(records.conversations, chatReading("saturday", fridayMessages)));
    const conversations = accepted(recordAttachment(imported, fetchedFile(gravel, hashOf(1))));
    const read = readFile(hashOf(1), accepted(checkedReading(draft)));
    const readings = accepted(recordReading(records.readings, conversations, read));
    return { ok: true, value: { ...records, conversations, readings } };
  });
}

/** Keeps in `store` the Friday's messages, the gravel's photo fetched, and its reading: the supplier's receipt. */
export function keepSupplierReceipt(store: Store): void {
  keepReading(store, supplierReceipt);
}

/** Keeps in `store` the bank's import of a bill paid to the supplier, under its short name. */
export function keepSupplierPaid(store: Store): void {
  const paid: Movement = {
    ...fridayMovements()[2],
    transaction: "00000000-0000-4000-8000-000000000106",
    counterparty: "DEPOSITO CENTRAL",
  };
  store.change((records) => ({
    ok: true,
    value: { ...records, bank: accepted(recordImport(records.bank, reading("saturday", [paid]))) },
  }));
}

/** The proposal to record the supplier as one person, from its short name at the bank and its longer name read. */
export const supplierProposal: Proposal = {
  id: `who-is-who:${JSON.stringify(["name-inside", "deposito central", "deposito central materiais"])}`,
  state: "suggested",
  version: 1,
  changes: [
    {
      kind: "record-person",
      person: {
        id: `person:${JSON.stringify({ kind: "name", value: "deposito central" })}`,
        name: "DEPOSITO CENTRAL",
        identifiers: [
          { kind: "name", value: "deposito central" },
          { kind: "tax-number", value: "00000000000191" },
          { kind: "name", value: "deposito central materiais" },
        ],
      },
    },
  ],
  decisions: [],
};

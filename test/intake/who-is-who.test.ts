import { rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { whoIsWhoProposer } from "../../src/intake/who-is-who.ts";
import { openStore } from "../../src/store/store.ts";
import { temporaryFolder } from "../temp.ts";
import { keepSupplierPaid, keepSupplierReceipt, refusingRows, supplierProposal, whoIsWhoReport } from "./support.ts";

// Every database here is created for the test, in memory or in a temporary folder, and holds invented data only: the
// invented Friday in the kitchen group with the photo of a receipt read, whose receiver is an invented supplier's
// longer name with an invented tax number, and a bill paid at the bank to the same supplier under its short name.

const folder = temporaryFolder("who-is-who");
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `who-${files++}.sqlite`);

/** The entries of everyone the Friday's conversation gives: the contractor, its one sender other than the owner, and
 * the supplier on the receipt read. */
const conversationEntries = 2;

describe("accept-who-after-imports: who is who is proposed from everything kept, in one transaction, and the proposals are kept", () => {
  it("proposes nothing from the conversation alone, and one person once the bank is kept after it: the short name paid and the longer name read", () => {
    const store = openStore(":memory:");
    const propose = whoIsWhoProposer(store);
    keepSupplierReceipt(store);

    expect(propose()).toEqual(whoIsWhoReport({ entries: conversationEntries }));
    expect(store.read().proposals).toEqual([]);
    keepSupplierPaid(store);
    const before = store.read();
    expect(propose()).toEqual(whoIsWhoReport({ entries: conversationEntries + 1, proposed: { "name-inside": 1 } }));
    expect(store.read()).toEqual({ ...before, proposals: [supplierProposal] });
  });

  it("proposes nothing from the bank alone, and the same person once the conversation is kept after it", () => {
    const store = openStore(":memory:");
    const propose = whoIsWhoProposer(store);
    keepSupplierPaid(store);

    expect(propose()).toEqual(whoIsWhoReport({ entries: 1 }));
    expect(store.read().proposals).toEqual([]);
    keepSupplierReceipt(store);
    expect(propose()).toEqual(whoIsWhoReport({ entries: conversationEntries + 1, proposed: { "name-inside": 1 } }));
    expect(store.read().proposals).toEqual([supplierProposal]);
  });

  it("proposes nothing on an empty database, looking at no entry", () => {
    const store = openStore(":memory:");

    expect(whoIsWhoProposer(store)()).toEqual(whoIsWhoReport());
    expect(store.read().proposals).toEqual([]);
  });

  it("keeps the proposals when the database is closed and opened again", () => {
    const file = newFile();
    const store = openStore(file);
    keepSupplierReceipt(store);
    keepSupplierPaid(store);
    whoIsWhoProposer(store)();
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().proposals).toEqual([supplierProposal]);
    reopened.close();
  });

  it("writes no proposal when the database fails part way, passes the error on, and proposes once it works", () => {
    const file = newFile();
    const store = openStore(file);
    keepSupplierReceipt(store);
    keepSupplierPaid(store);
    const before = store.read();
    const allow = refusingRows(file, "proposals", "NEW.id LIKE 'who-is-who:%'");

    expect(() => whoIsWhoProposer(store)()).toThrow("the disk is full");
    expect(store.read()).toEqual(before);
    allow();
    expect(whoIsWhoProposer(store)()).toEqual(
      whoIsWhoReport({ entries: conversationEntries + 1, proposed: { "name-inside": 1 } }),
    );
    expect(store.read().proposals).toEqual([supplierProposal]);
    store.close();
  });

  it("proposes nothing more and leaves the database as it was when run again with nothing new kept", () => {
    const store = openStore(":memory:");
    keepSupplierReceipt(store);
    keepSupplierPaid(store);
    whoIsWhoProposer(store)();
    const proposed = store.read();

    expect(whoIsWhoProposer(store)()).toEqual(
      whoIsWhoReport({ entries: conversationEntries + 1, alreadyProposed: { "name-inside": 1 } }),
    );
    expect(store.read()).toEqual(proposed);
  });
});

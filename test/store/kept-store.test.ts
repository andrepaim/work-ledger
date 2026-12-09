import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it, onTestFinished } from "vitest";
import { recordConversationImport } from "../../src/core/conversation.ts";
import { accepted } from "../../src/core/outcome.ts";
import { type KeptStore, openKeptStore } from "../../src/store/kept-store.ts";
import { fridayMessages } from "../connectors/wacli-support.ts";
import { chatReading } from "../core/conversation-support.ts";
import { temporaryFolder } from "../temp.ts";

// Every folder here is made for the test in a temporary folder, and every database holds invented data only.

const base = temporaryFolder("kept-store");
afterAll(() => rmSync(base, { recursive: true, force: true }));
let cases = 0;

/** A data folder of its own for one test, not yet created, two levels below a folder that exists. */
function fresh(): string {
  cases += 1;
  const folder = join(base, `case-${cases}`, "share", "work-ledger");
  onTestFinished(() => {
    for (const each of [folder, join(folder, "attachments")]) {
      if (existsSync(each)) {
        chmodSync(each, 0o700);
      }
    }
  });
  return folder;
}

/** A data folder that exists, private to its owner, holding nothing. */
function made(): string {
  const folder = fresh();
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  return folder;
}

const modeOf = (path: string) => statSync(path).mode & 0o777;

/** The store of what opening the data folder gave, closed when the test ends. */
function opened(folder: string): KeptStore {
  const kept = openKeptStore(folder);
  if (!kept.ok) {
    throw new Error(`not opened: ${kept.refusal.problem}`);
  }
  onTestFinished(() => kept.value.store.close());
  return kept.value;
}

const refusal = (path: string, problem: string) => ({ ok: false, refusal: { problem, path } });

describe("accept-database-private: the database and the attachments are kept in the data folder, private to their owner", () => {
  it("keeps the database work-ledger.db and the folder attachments in the data folder", () => {
    const folder = made();

    const { database, attachments } = opened(folder);

    expect(database).toBe(join(folder, "work-ledger.db"));
    expect(attachments).toBe(join(folder, "attachments"));
    expect(readdirSync(folder).toSorted()).toEqual(["attachments", "work-ledger.db"]);
  });

  it("creates the folder and any missing folder above it, and the attachments folder, with mode 700, and the database with mode 600", () => {
    const folder = fresh();

    const { store } = opened(folder);

    expect(modeOf(folder)).toBe(0o700);
    expect(modeOf(join(folder, ".."))).toBe(0o700);
    expect(modeOf(join(folder, "attachments"))).toBe(0o700);
    expect(modeOf(join(folder, "work-ledger.db"))).toBe(0o600);
    expect(store.read().proposals).toEqual([]);
  });

  it("keeps what was written when opened again, with the same modes", () => {
    const folder = made();
    const first = opened(folder);
    first.store.change((records) => {
      const conversations = recordConversationImport(records.conversations, chatReading("saturday", fridayMessages));
      return conversations.ok ? accepted({ ...records, conversations: conversations.value }) : conversations;
    });
    const written = first.store.read();
    first.store.close();

    const again = opened(folder);

    expect(again.store.read()).toEqual(written);
    expect(modeOf(join(folder, "work-ledger.db"))).toBe(0o600);
    expect(modeOf(join(folder, "attachments"))).toBe(0o700);
  });

  it.each([
    ["the data folder", ""],
    ["the attachments folder", "attachments"],
  ])("refuses %s when others may read, write or enter it, by its path, and makes nothing", (_which, below) => {
    for (const mode of [0o750, 0o705, 0o720, 0o702, 0o710, 0o701, 0o777]) {
      const folder = made();
      const open = join(folder, below);
      mkdirSync(open, { recursive: true });
      chmodSync(open, mode);

      expect(openKeptStore(folder)).toEqual(refusal(open, "open-to-others"));
      expect(existsSync(join(folder, "work-ledger.db"))).toBe(false);
      expect(modeOf(open)).toBe(mode);
    }
  });

  it("refuses a database that others may read or write, by its path, and leaves it as it was", () => {
    for (const mode of [0o640, 0o620, 0o604, 0o602, 0o666]) {
      const folder = made();
      const database = join(folder, "work-ledger.db");
      writeFileSync(database, "");
      chmodSync(database, mode);

      expect(openKeptStore(folder)).toEqual(refusal(database, "open-to-others"));
      expect(modeOf(database)).toBe(mode);
      expect(statSync(database).size).toBe(0);
    }
  });

  it("refuses a data folder or an attachments folder that is a file, and a database that is a folder or a link", () => {
    const file = join(made(), "a-file");
    writeFileSync(file, "invented");
    expect(openKeptStore(file)).toEqual(refusal(file, "not-a-folder"));

    const withFile = made();
    writeFileSync(join(withFile, "attachments"), "invented");
    expect(openKeptStore(withFile)).toEqual(refusal(join(withFile, "attachments"), "not-a-folder"));

    const withFolder = made();
    mkdirSync(join(withFolder, "work-ledger.db"), { mode: 0o700 });
    expect(openKeptStore(withFolder)).toEqual(refusal(join(withFolder, "work-ledger.db"), "not-a-file"));

    const withLink = made();
    const target = join(withLink, "elsewhere.db");
    writeFileSync(target, "", { mode: 0o600 });
    symlinkSync(target, join(withLink, "work-ledger.db"));
    expect(openKeptStore(withLink)).toEqual(refusal(join(withLink, "work-ledger.db"), "not-a-file"));
  });
});

import { describe, expect, it } from "vitest";
import type { Problem } from "../../src/connectors/saldo.ts";
import type { BankImport, MovementKinds } from "../../src/core/bank.ts";
import { accepted, refused } from "../../src/core/outcome.ts";
import type { Change, Proposal } from "../../src/core/proposals.ts";
import type { IntakeRefusal } from "../../src/intake/bank.ts";
import { bankRefusalWords, bankRunLines, bankStartLine, saldoProblemWords } from "../../src/intake/bank-report.ts";
import type { BankRunRefusal } from "../../src/intake/bank-run.ts";
import { whoIsWhoLines } from "../../src/intake/run-report.ts";
import { supplierProposal, whoIsWhoReport } from "./support.ts";

// Every import here is made up for the test, with invented counts and dates; no description, amount, account or
// transaction of a movement is in one, since an import holds none.

const imported: BankImport = {
  id: "bank:2026-01-05:2026-01-11:2026-01-10T12:00:00.000Z",
  source: "saldo",
  from: "2026-01-05",
  to: "2026-01-11",
  accounts: [],
  at: "2026-01-10T12:00:00.000Z",
  availableUpTo: "2026-01-10T11:58:41.507112+00:00",
  rows: 17,
  leftOut: { forecast: 1, pending: 3, otherCurrency: 2 },
  result: { added: 4, changed: 2, missing: 5, returned: 1 },
};

/** The movements now kept in the import's period: on bank accounts, on cards, and neither income nor expense. */
const kept: MovementKinds = { bank: 9, card: 2, kindNotKnown: 0, notIncomeOrExpense: 3 };

const relink: Change = {
  kind: "relink-bank-evidence",
  evidence: { id: "relink-1", payment: "reimbursed", source: "saldo", transaction: "invented-transaction" },
  replaces: "first",
};
const withdraw: Change = { kind: "withdraw", allocation: "invented-allocation" };

const proposal = (id: string, state: Proposal["state"], changes: readonly Change[]): Proposal => ({
  id,
  state,
  version: 1,
  changes,
  decisions: [],
});

/**
 * Proposals in every state: three of those to re-link a payment wait, one suggested and two left pending; and of the
 * proposals of who is who, two wait: the invented supplier's, suggested, and one left pending.
 */
const proposals = [
  proposal("a", "suggested", [relink]),
  proposal("b", "pending", [relink]),
  proposal("c", "confirmed", [relink]),
  proposal("d", "suggested", [withdraw]),
  proposal("e", "pending", [withdraw, relink]),
  proposal("f", "rejected", [relink]),
  proposal("g", "corrected", [relink]),
  supplierProposal,
  proposal("who-is-who:pending", "pending", supplierProposal.changes),
  proposal("who-is-who:rejected", "rejected", supplierProposal.changes),
];

/** What proposing who is who came to after the import: the invented supplier found by one name inside another. */
const whoIsWho = whoIsWhoReport({ entries: 4, proposed: { "name-inside": 1 } });

const whoLines = [
  "Looked for who is who among the 4 entries of everyone the business deals with: 1 suggestions made now (shown-together 0, name-inside 1), and 0 were proposed already.",
  "  Left out, their name fitting more than one entry: 0.",
  "  2 proposals of who is who wait for a decision in the database.",
];

const madeLines = [
  "Imported 17 rows of the period from Saldo, whose bank data is available up to 2026-01-10T11:58:41.507112+00:00.",
  "  Movements: 11 read: 4 new, 7 kept already (2 changed, 1 back again).",
  "  Kept before and missing since this read: 5.",
  "  Outside posted BRL movements: pending 3, in another currency 2, forecasts 1.",
  "  Pending card purchases now kept separately in this period: 2.",
  "  Of the 11 movements now kept in the period, 9 are on bank accounts and 2 on cards; 3 are not income or expense for the source.",
];

describe("accept-bank-import-command: what the import of the bank's period came to, in counts and dates only", () => {
  it("says the period and that every account is asked for, before the import", () => {
    expect(bankStartLine({ from: "2026-01-05", to: "2026-01-11", accounts: [] })).toBe(
      "Importing the bank's movements from 2026-01-05 to 2026-01-11, on every account, from Saldo...",
    );
  });

  it("says how many accounts are asked for, never which", () => {
    expect(bankStartLine({ from: "2026-01-09", to: "2026-01-09", accounts: ["invented-a", "invented-b"] })).toBe(
      "Importing the bank's movements from 2026-01-09 to 2026-01-09, on the 2 accounts asked for, from Saldo...",
    );
  });

  it("says the rows read, the movements new, kept already and missing since, the rows left out, the bank's date and the proposals to re-link waiting", () => {
    expect(
      bankRunLines(accepted({ imported, recordedBefore: false, pendingCards: 2, kept, whoIsWho }), proposals),
    ).toEqual([...madeLines, ...whoLines, "3 proposals to re-link a payment wait for a decision in the database."]);
  });

  it("says when Saldo's latest synchronisation did not complete, and when no proposal waits", () => {
    const unsynchronised = { ...imported, availableUpTo: undefined };

    expect(
      bankRunLines(accepted({ imported: unsynchronised, recordedBefore: false, pendingCards: 2, kept, whoIsWho }), []),
    ).toEqual([
      "Imported 17 rows of the period from Saldo, whose latest synchronisation with the bank did not complete: up to when the bank's data is available is not known.",
      ...madeLines.slice(1),
      ...whoLines.slice(0, 2),
      "  0 proposals of who is who wait for a decision in the database.",
      "0 proposals to re-link a payment wait for a decision in the database.",
    ]);
  });

  it("counts every movement read as new when the database kept none of them before", () => {
    const first = { ...imported, rows: 5, leftOut: { forecast: 0, pending: 1, otherCurrency: 1 } };

    expect(
      bankRunLines(
        accepted({
          imported: { ...first, result: { added: 3, changed: 0, missing: 0, returned: 0 } },
          recordedBefore: false,
          pendingCards: 2,
          kept,
          whoIsWho,
        }),
        [],
      )[1],
    ).toBe("  Movements: 3 read: 3 new, 0 kept already (0 changed, 0 back again).");
  });

  it("tells an import already recorded as such, with when it was made and what it found then", () => {
    expect(
      bankRunLines(accepted({ imported, recordedBefore: true, pendingCards: 2, kept, whoIsWho }), proposals),
    ).toEqual([
      "This import was recorded already, at 2026-01-10T12:00:00.000Z: Saldo was asked nothing again, and what follows is what it found then.",
      ...madeLines,
      ...whoLines,
      "3 proposals to re-link a payment wait for a decision in the database.",
    ]);
  });
});

describe("accept-bank-facts-told: the bank's import says, in counts only, the kinds of account of the movements kept in the period and how many are not income or expense", () => {
  const keptLine = (counts: MovementKinds) =>
    bankRunLines(accepted({ imported, recordedBefore: false, pendingCards: 2, kept: counts, whoIsWho }), [])[
      madeLines.length - 1
    ];

  it("says how many of the movements kept are on bank accounts and on cards, and how many are not income or expense, after what the import read", () => {
    expect(
      bankRunLines(accepted({ imported, recordedBefore: false, pendingCards: 2, kept, whoIsWho }), proposals).slice(
        0,
        madeLines.length,
      ),
    ).toEqual(madeLines);
    expect(keptLine({ bank: 200, card: 39, kindNotKnown: 0, notIncomeOrExpense: 26 })).toBe(
      "  Of the 239 movements now kept in the period, 200 are on bank accounts and 39 on cards; 26 are not income or expense for the source.",
    );
  });

  it("counts apart, in the same line, the movements whose kind of account is not known yet, only when there are some", () => {
    expect(keptLine({ bank: 4, card: 1, kindNotKnown: 3, notIncomeOrExpense: 2 })).toBe(
      "  Of the 8 movements now kept in the period, 4 are on bank accounts, 1 on cards and 3 on accounts of a kind not known yet; 2 are not income or expense for the source.",
    );
    expect(keptLine({ bank: 0, card: 0, kindNotKnown: 3, notIncomeOrExpense: 0 })).toBe(
      "  Of the 3 movements now kept in the period, 0 are on bank accounts, 0 on cards and 3 on accounts of a kind not known yet; 0 are not income or expense for the source.",
    );
  });

  it("says it of no movement too", () => {
    expect(keptLine({ bank: 0, card: 0, kindNotKnown: 0, notIncomeOrExpense: 0 })).toBe(
      "  Of the 0 movements now kept in the period, 0 are on bank accounts and 0 on cards; 0 are not income or expense for the source.",
    );
  });
});

describe("accept-who-after-imports-told: the bank's import says what proposing who is who came to, as a conversation's run does", () => {
  it("tells it after what the import came to, in the words of a conversation's run, before the proposals to re-link waiting", () => {
    const lines = bankRunLines(
      accepted({ imported, recordedBefore: false, pendingCards: 2, kept, whoIsWho }),
      proposals,
    );

    expect(lines.slice(madeLines.length, -1)).toEqual(whoIsWhoLines(whoIsWho, proposals));
  });
});

describe("accept-bank-import-refusals: Saldo not ready and an import not made are told with what to do", () => {
  it.each<[Problem, string]>([
    [{ problem: "not-installed" }, "Saldo is not installed here: install it, so that saldo runs from this terminal"],
    [{ problem: "no-answer" }, "Saldo did not answer in time: check that it runs, then try again"],
    [{ problem: "no-read-only-mode" }, "this Saldo has no read-only mode: update it to its current line"],
    [
      { problem: "database-needs-migrating" },
      "Saldo's database is behind this version of Saldo: run saldo migrate, then try again",
    ],
    [
      { problem: "refused", code: "VALIDATION_ERROR", message: "from is not a real calendar date: 2026-13-01" },
      "Saldo refused, with code VALIDATION_ERROR: check that Saldo works on its own, then try again",
    ],
    [
      { problem: "not-json" },
      "Saldo answered with something that is not JSON: check that the saldo installed is Saldo's current line",
    ],
    [
      { problem: "unexpected-answer", field: "rows[3].amount" },
      "Saldo gave an unexpected answer in the field rows[3].amount: work-ledger must be updated to read this Saldo",
    ],
    [
      { problem: "incomplete", reason: "changed-during-read" },
      "the read is incomplete (changed-during-read): try again once Saldo is not synchronising",
    ],
  ])("tells %j, leaving Saldo's own message out", (problem, words) => {
    expect(saldoProblemWords(problem)).toBe(words);
  });

  it.each<[IntakeRefusal, string]>([
    [
      { step: "start", reason: "another-import-running" },
      "another import of the bank is running: wait for it to end, then try again",
    ],
    [
      { step: "read", problem: { problem: "no-answer" } },
      "Saldo could not be read: Saldo did not answer in time: check that it runs, then try again",
    ],
    [
      { step: "record", refusal: { reason: "outside-accounts", transaction: "invented-transaction" } },
      "what Saldo gave does not hold together (outside-accounts), so nothing was kept: try again, and if it happens again, work-ledger must be updated to read this Saldo",
    ],
    [
      { step: "record", refusal: { reason: "range-reversed" } },
      "what Saldo gave does not hold together (range-reversed), so nothing was kept: try again, and if it happens again, work-ledger must be updated to read this Saldo",
    ],
  ])("tells why an import was not made, %j, naming no transaction", (refusal, words) => {
    expect(bankRefusalWords(refusal)).toBe(words);
  });

  it.each<[BankRunRefusal, string]>([
    [
      { step: "preflight", problem: { problem: "not-installed" } },
      "Saldo is not ready: Saldo is not installed here: install it, so that saldo runs from this terminal. Nothing was imported.",
    ],
    [
      { step: "import", refusal: { step: "start", reason: "another-import-running" } },
      "The import of the bank stopped: another import of the bank is running: wait for it to end, then try again. Nothing was imported.",
    ],
  ])("ends a run that was refused, %j, with why and the proposals to re-link waiting", (refusal, line) => {
    expect(bankRunLines(refused(refusal), proposals)).toEqual([
      line,
      "3 proposals to re-link a payment wait for a decision in the database.",
    ]);
  });
});

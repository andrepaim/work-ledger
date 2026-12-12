import { describe, expect, it } from "vitest";
import type { Listing, Problem } from "../../src/connectors/wacli.ts";
import type { ConversationImport } from "../../src/core/conversation.ts";
import { jobTimeZone, type PeriodRefusal } from "../../src/core/days.ts";
import { accepted, type Outcome, refused } from "../../src/core/outcome.ts";
import type { Proposal } from "../../src/core/proposals.ts";
import type { ConversationRunReports, ConversationRunSteps } from "../../src/intake/conversation-run.ts";
import type { ConversationIntakeRefusal } from "../../src/intake/conversations.ts";
import {
  conversationLines,
  endLines,
  keptStoreWords,
  periodWords,
  problemWords,
  readDaysLines,
  reportingSteps,
  runEndedWell,
  whoIsWhoLines,
} from "../../src/intake/run-report.ts";
import type { KeptStoreProblem } from "../../src/store/kept-store.ts";
import { fridayLeftOut, fridayRange } from "../connectors/wacli-support.ts";
import { supplierProposal, whoIsWhoReport } from "./support.ts";

// Every report here is made up for the test, with invented counts; no name, text, id or path of an import is in one,
// since the reports hold none.

const imported: ConversationImport = {
  id: "invented-import",
  source: "wacli",
  ...fridayRange,
  at: "2026-01-10T12:30:00.000Z",
  syncedAt: "2026-01-10T11:58:41Z",
  rows: 12,
  leftOut: fridayLeftOut,
  result: { added: 8, changed: 1, missing: 2, returned: 3 },
};

const reports: ConversationRunReports = {
  imported,
  fetched: {
    toFetch: 9,
    fetched: 4,
    unavailable: { 403: 2, 410: 1 },
    notFetched: { "timed-out": 1 },
    notRecorded: 0,
    left: 1,
    stopped: undefined,
  },
  read: {
    toRead: 7,
    read: { receipt: 2, quote: 1 },
    unsupported: { "document-too-large": 1 },
    failed: { "answer-not-json": 1 },
    notRead: { "no-answer": 1 },
    notRecorded: 0,
    left: 1,
    stopped: undefined,
  },
  proposed: { readings: 3, proposed: 2, alreadyProposed: 0, notProposed: { quote: 1 } },
  whoIsWho: whoIsWhoReport({
    entries: 9,
    proposed: { "shown-together": 1, "name-inside": 2 },
    alreadyProposed: { "shown-together": 3, "name-inside": 4 },
    fitsMoreThanOne: 5,
  }),
  days: {
    days: 9,
    read: 3,
    asks: { reimbursement: 2, "payment-notice": 1 },
    current: 1,
    failed: { "answer-empty": 1, "ask-refused": 2 },
    refused: { "same-ask": 1, "excerpt-not-in-message": 1 },
    notRead: { "no-answer": 1 },
    notRecorded: 0,
    left: 1,
    stopped: undefined,
    again: undefined,
  },
};

const importLines = [
  "Imported 12 rows of the period from wacli, whose archive was last synchronised at 2026-01-10T11:58:41Z.",
  "  Messages: 8 new, 1 changed, 2 no longer there, 3 back again.",
  "  Left out, not being messages: reactions 1, revoked 1, deleted for you 0, stickers 1, with neither text nor media 1.",
];
const fetchLines = [
  "Fetched 4 of the 9 attachments to fetch.",
  "  No longer served by WhatsApp, to try again later: status 403 2, status 410 1.",
  "  Not fetched for now, to try again later: timed-out 1. Not recorded: 0. Left for a later run: 1.",
];
const readLines = [
  "Of the 7 files to read, read: receipt 2, quote 1.",
  "  Can never be sent: document-too-large 1. Answers that were not readings, to try again later: answer-not-json 1.",
  "  Not read for now, to try again later: no-answer 1. Not recorded: 0. Left for a later run: 1.",
];
const dayLines = [
  "Of the 9 days of the period with messages, read: 3, with asks: reimbursement 2, payment-notice 1. Already read on what they say now: 1.",
  "  Answers that were not what a day asks: answer-empty 1, ask-refused 2; refused by a check, read again only once the day changes or when asked to: same-ask 1, excerpt-not-in-message 1.",
  "  Not read for now, to try again later: no-answer 1. Not recorded: 0. Left for a later run: 1.",
];
const proposeLines = [
  "Proposed 2 items from the 3 documents read in the period, and 0 were proposed already.",
  "  Not proposed, for a person to look at: quote 1.",
];

const suggested = (id: string, state: Proposal["state"]): Proposal => ({
  id,
  state,
  version: 1,
  changes: [],
  decisions: [],
});

/**
 * Proposals in every state: of those of who is who, the invented supplier's and one left pending wait for a decision;
 * of the others, one suggested and one left pending wait too.
 */
const proposals = [
  suggested("a", "suggested"),
  suggested("b", "pending"),
  suggested("c", "confirmed"),
  suggested("d", "corrected"),
  suggested("e", "rejected"),
  supplierProposal,
  suggested("who-is-who:pending", "pending"),
  suggested("who-is-who:confirmed", "confirmed"),
  suggested("who-is-who:corrected", "corrected"),
  suggested("who-is-who:rejected", "rejected"),
  suggested("person-recorded-otherwise", "suggested"),
];

const whoLines = [
  "Looked for who is who among the 9 entries of everyone the business deals with: 3 suggestions made now (shown-together 1, name-inside 2), and 7 were proposed already.",
  "  Left out, their name fitting more than one entry: 5.",
  "  2 proposals of who is who wait for a decision in the database.",
];

/** Steps that answer as given and keep each request they were given, to print what `reportingSteps` makes of them. */
function answering(outcomes: {
  readonly imported: Outcome<ConversationImport, ConversationIntakeRefusal>;
  readonly fetched: Awaited<ReturnType<ConversationRunSteps["fetchAttachments"]>>;
  readonly read: Awaited<ReturnType<ConversationRunSteps["readAttachments"]>>;
  readonly proposed: ReturnType<ConversationRunSteps["proposeItems"]>;
  readonly whoIsWho: ReturnType<ConversationRunSteps["proposeWhoIsWho"]>;
  readonly days: Awaited<ReturnType<ConversationRunSteps["readDays"]>>;
}) {
  const asked: unknown[] = [];
  const steps: ConversationRunSteps = {
    importConversation: async (request) => {
      asked.push(request);
      return outcomes.imported;
    },
    fetchAttachments: async (request) => {
      asked.push(request);
      return outcomes.fetched;
    },
    readAttachments: async (request) => {
      asked.push(request);
      return outcomes.read;
    },
    proposeItems: (request) => {
      asked.push(request);
      return outcomes.proposed;
    },
    proposeWhoIsWho: () => {
      asked.push("who is who");
      return outcomes.whoIsWho;
    },
    readDays: async (request) => {
      asked.push(request);
      return outcomes.days;
    },
  };
  return { steps, asked };
}

/**
 * Runs each step that `reportingSteps` makes of `steps` once, with `request`, the database holding `proposals`, and
 * gives what each returned and printed.
 */
async function printedBy(steps: ConversationRunSteps) {
  const lines: string[] = [];
  const reporting = reportingSteps(
    steps,
    (line) => lines.push(line),
    () => proposals,
  );
  const request = { id: "invented-import", ...fridayRange, job: "kitchen", at: imported.at };
  const answers = [
    await reporting.importConversation(request),
    await reporting.fetchAttachments(request),
    await reporting.readAttachments(request),
    reporting.proposeItems(request),
    reporting.proposeWhoIsWho(),
    await reporting.readDays(request),
  ];
  return { lines, answers, request };
}

const wholeOutcomes = {
  imported: accepted(reports.imported),
  fetched: accepted(reports.fetched),
  read: accepted(reports.read),
  proposed: accepted(reports.proposed),
  whoIsWho: reports.whoIsWho,
  days: accepted(reports.days),
};

describe("accept-run-steps-in-order: each step of a run is reported as it ends, in counts only", () => {
  it("says what each step is about to do, then what its report holds, and passes the request and the answer on", async () => {
    const { steps, asked } = answering(wholeOutcomes);

    const { lines, answers, request } = await printedBy(steps);

    expect(lines).toEqual([
      "Importing the period's messages from wacli...",
      ...importLines,
      "Fetching their attachments...",
      ...fetchLines,
      "Reading the fetched files with the model...",
      ...readLines,
      "Proposing an item from each receipt read...",
      ...proposeLines,
      "Proposing who is who from everything kept...",
      ...whoLines,
      "Reading what each day of the period asks, with the model...",
      ...dayLines,
    ]);
    expect(answers).toEqual(Object.values(wholeOutcomes));
    expect(asked).toEqual([request, request, request, request, "who is who", request]);
  });

  it("says what a step is about to do and no more when it refuses, and passes its refusal on", async () => {
    const outcomes = {
      imported: refused({ step: "start", reason: "another-import-running" } as const),
      fetched: refused({ reason: "another-fetch-running" } as const),
      read: refused({ reason: "another-reading-running" } as const),
      proposed: refused({ reason: "malformed", field: "job" } as const),
      whoIsWho: reports.whoIsWho,
      days: refused({ reason: "another-day-reading-running" } as const),
    };

    const { lines, answers } = await printedBy(answering(outcomes).steps);

    expect(lines).toEqual([
      "Importing the period's messages from wacli...",
      "Fetching their attachments...",
      "Reading the fetched files with the model...",
      "Proposing an item from each receipt read...",
      "Proposing who is who from everything kept...",
      ...whoLines,
      "Reading what each day of the period asks, with the model...",
    ]);
    expect(answers).toEqual(Object.values(outcomes));
  });

  it("says when the archive was never synchronised, and what a fetch and a reading stopped at", async () => {
    const outcomes = {
      ...wholeOutcomes,
      imported: accepted({ ...imported, syncedAt: undefined }),
      fetched: accepted({ ...reports.fetched, unavailable: {}, notFetched: {}, stopped: "not-installed" as const }),
      read: accepted({
        ...reports.read,
        read: {},
        unsupported: {},
        failed: {},
        notRead: {},
        stopped: "usage-limit" as const,
      }),
      proposed: accepted({ ...reports.proposed, notProposed: {} }),
      days: accepted({
        ...reports.days,
        asks: {},
        failed: {},
        refused: {},
        notRead: {},
        stopped: "not-entitled" as const,
      }),
    };

    const { lines } = await printedBy(answering(outcomes).steps);

    expect(lines).toEqual([
      "Importing the period's messages from wacli...",
      "Imported 12 rows of the period from wacli, whose archive was never synchronised.",
      ...importLines.slice(1),
      "Fetching their attachments...",
      "Fetched 4 of the 9 attachments to fetch.",
      "  No longer served by WhatsApp, to try again later: none.",
      "  Not fetched for now, to try again later: none. Not recorded: 0. Left for a later run: 1.",
      "  Stopped: wacli cannot be used as it is (not-installed). What was fetched is read all the same.",
      "Reading the fetched files with the model...",
      "Of the 7 files to read, read: none.",
      "  Can never be sent: none. Answers that were not readings, to try again later: none.",
      "  Not read for now, to try again later: none. Not recorded: 0. Left for a later run: 1.",
      "  Stopped: the model cannot be used now (usage-limit). What was read is proposed, and a later run reads the rest.",
      "Proposing an item from each receipt read...",
      proposeLines[0],
      "  Not proposed, for a person to look at: none.",
      "Proposing who is who from everything kept...",
      ...whoLines,
      "Reading what each day of the period asks, with the model...",
      "Of the 9 days of the period with messages, read: 3, with asks: none. Already read on what they say now: 1.",
      "  Answers that were not what a day asks: none; refused by a check, read again only once the day changes or when asked to: none.",
      "  Not read for now, to try again later: none. Not recorded: 0. Left for a later run: 1.",
      "  Stopped: the model cannot be used now (not-entitled). What was read is kept, and a later run reads the rest.",
    ]);
  });

  it("says when the reading of files or of days was interrupted", async () => {
    const outcomes = {
      ...wholeOutcomes,
      read: accepted({ ...reports.read, stopped: "cancelled" as const }),
      days: accepted({ ...reports.days, stopped: "cancelled" as const }),
    };

    const { lines } = await printedBy(answering(outcomes).steps);

    expect(lines).toContain("  Interrupted. What was read is proposed, and a later run reads the rest.");
    expect(lines).toContain("  Interrupted. What was read is kept, and a later run reads the rest.");
  });
});

describe("accept-run-stops-at-refusal: the end of a run names the step that stopped it, and says what waits for a decision", () => {
  it("says how many proposals of the database wait for a decision, suggested or left pending, after a whole run", () => {
    expect(endLines(accepted(reports), proposals)).toEqual(["5 proposals wait for a decision in the database."]);
    expect(endLines(accepted(reports), [])).toEqual(["0 proposals wait for a decision in the database."]);
  });

  it.each<[string, Parameters<typeof endLines>[0], string]>([
    [
      "a blank job",
      refused({ step: "start", refusal: { reason: "malformed", field: "job" } }),
      "The job is blank: name the job the items are for. Nothing ran.",
    ],
    [
      "an import that refused",
      refused({ step: "import", refusal: { step: "start", reason: "another-import-running" } }),
      "The run stopped at the import: another import of a conversation is running. Nothing was fetched, read or proposed.",
    ],
    [
      "a fetch that refused",
      refused({ step: "fetch", refusal: { reason: "another-fetch-running" }, reports }),
      "The run stopped at the fetch: another fetch of attachments is running. Nothing was read or proposed.",
    ],
    [
      "a reading that refused",
      refused({ step: "read", refusal: { reason: "another-reading-running" }, reports }),
      "The run stopped at the reading: another reading of files is running. Nothing was proposed.",
    ],
    [
      "a proposing that refused",
      refused({ step: "propose", refusal: { reason: "malformed", field: "job" }, reports }),
      "The run stopped at the proposing: the job is blank.",
    ],
    [
      "a reading of days that refused",
      refused({ step: "days", refusal: { reason: "another-day-reading-running" }, reports }),
      "The run stopped at the reading of the days: another reading of days is running.",
    ],
    [
      "a day kept that no longer passes the checks",
      refused({
        step: "days",
        refusal: { reason: "kept-asks-refused", day: "2026-01-09", check: "same-ask", field: "asks[1]" },
        reports,
      }),
      "The run stopped at the reading of the days: what is kept as the reading of the day 2026-01-09 no longer passes the check same-ask, at asks[1]; no day was read.",
    ],
  ])("names the step and why after %s", (_what, answer, line) => {
    expect(endLines(answer, proposals)).toEqual([line, "5 proposals wait for a decision in the database."]);
  });

  it.each<[string, ConversationIntakeRefusal, string]>([
    [
      "wacli could not be read",
      { step: "read", problem: { problem: "not-signed-in" } },
      "wacli could not be read: wacli is not signed in, or its session was revoked",
    ],
    [
      "a message out of its range",
      { step: "record", refusal: { reason: "outside-range", message: "3EB00000000000000001" } },
      "what wacli gave does not hold together: outside-range",
    ],
    [
      "a malformed instant",
      { step: "record", refusal: { reason: "malformed-instant", field: "to" } },
      "what wacli gave does not hold together: malformed-instant (to)",
    ],
  ])("says why an import refused when %s, naming no message", (_what, refusal, why) => {
    expect(endLines(refused({ step: "import", refusal }), [])[0]).toBe(
      `The run stopped at the import: ${why}. Nothing was fetched, read or proposed.`,
    );
  });

  it("ends well only when every step ran and neither the fetch nor a reading, of files or of days, stopped", () => {
    expect(runEndedWell(accepted(reports))).toBe(true);
    expect(runEndedWell(accepted({ ...reports, fetched: { ...reports.fetched, stopped: "not-json" } }))).toBe(false);
    expect(runEndedWell(accepted({ ...reports, read: { ...reports.read, stopped: "signed-out" } }))).toBe(false);
    expect(runEndedWell(accepted({ ...reports, days: { ...reports.days, stopped: "cancelled" } }))).toBe(false);
    expect(runEndedWell(refused({ step: "start", refusal: { reason: "malformed", field: "job" } }))).toBe(false);
  });
});

describe("accept-read-days-command: npm run read:days says what its reading of days came to, or why it read nothing", () => {
  it("says what the reading came to as a run says it", () => {
    expect(readDaysLines(accepted(reports.days))).toEqual(dayLines);
  });

  it("accept-read-days-again: says how many days it read again as asked, a check having refused them, only when asked", () => {
    const again = (count: number) => readDaysLines(accepted({ ...reports.days, again: count }));
    const told = (count: number) => [
      ...dayLines,
      `  Read again as asked, a check having refused them on the same text: ${count}.`,
    ];

    expect(again(2)).toEqual(told(2));
    expect(again(0)).toEqual(told(0));
    expect(readDaysLines(accepted({ ...reports.days, again: 1, stopped: "cancelled" })).slice(3)).toEqual([
      "  Read again as asked, a check having refused them on the same text: 1.",
      "  Interrupted. What was read is kept, and a later run reads the rest.",
    ]);
  });

  it.each<[string, Parameters<typeof readDaysLines>[0], string]>([
    [
      "another reading of days running",
      refused({ reason: "another-day-reading-running" }),
      "Nothing was read: another reading of days is running.",
    ],
    [
      "a day kept that no longer passes the checks",
      refused({
        reason: "kept-asks-refused",
        day: "2026-01-09",
        check: "excerpt-not-in-message",
        field: "asks[0].what.excerpt",
      }),
      "Nothing was read: what is kept as the reading of the day 2026-01-09 no longer passes the check excerpt-not-in-message, at asks[0].what.excerpt; no day was read.",
    ],
  ])("says why it read nothing after %s", (_what, answer, line) => {
    expect(readDaysLines(answer)).toEqual([line]);
  });
});

describe("accept-who-after-imports-told: what proposing who is who came to is told in counts only, the same after either import", () => {
  it("says the entries looked at, the suggestions made now by rule, those proposed already, the entries whose name fits more than one, and the proposals of who is who waiting", () => {
    expect(whoIsWhoLines(reports.whoIsWho, proposals)).toEqual(whoLines);
  });

  it("tells a proposal of who is who by its id, `who-is-who:` and what was found, and counts it when suggested or left pending", () => {
    const waiting = (...each: readonly Proposal[]) => whoIsWhoLines(whoIsWhoReport(), each)[2];

    expect(waiting(supplierProposal, suggested("who-is-who:", "pending"))).toBe(
      "  2 proposals of who is who wait for a decision in the database.",
    );
    expect(waiting(suggested("not-who-is-who:", "suggested"), suggested("who-is-who", "pending"))).toBe(
      "  0 proposals of who is who wait for a decision in the database.",
    );
  });

  it("says, run again with nothing new, that it made no suggestion and how many were proposed already", () => {
    const again = whoIsWhoReport({ entries: 4, alreadyProposed: { "name-inside": 1 } });

    expect(whoIsWhoLines(again, [supplierProposal])).toEqual([
      "Looked for who is who among the 4 entries of everyone the business deals with: 0 suggestions made now (shown-together 0, name-inside 0), and 1 were proposed already.",
      "  Left out, their name fitting more than one entry: 0.",
      "  1 proposals of who is who wait for a decision in the database.",
    ]);
  });

  it("names nothing a proposal holds, neither a name nor an identifier nor a tax number", () => {
    const told = whoIsWhoLines(reports.whoIsWho, [supplierProposal]).join("\n");

    for (const held of ["deposito", "DEPOSITO", "00000000000191", "person:", "who-is-who:"]) {
      expect(told).not.toContain(held);
    }
  });
});

describe("telling a problem of wacli in words that carry nothing of the data", () => {
  it.each<[Problem, string]>([
    [{ problem: "not-installed" }, "wacli is not installed"],
    [{ problem: "no-answer" }, "wacli did not answer in time"],
    [{ problem: "no-read-only-mode" }, "this wacli has no read-only mode"],
    [{ problem: "not-signed-in" }, "wacli is not signed in, or its session was revoked"],
    [{ problem: "refused", message: "sql: no rows in result set" }, "wacli refused"],
    [{ problem: "not-json" }, "wacli answered with something that is not JSON"],
    [
      { problem: "unexpected-answer", field: "chats[0].kind" },
      "wacli gave an unexpected answer in the field chats[0].kind",
    ],
    [{ problem: "invalid-range", field: "from" }, "the range's from is not a whole-second instant before its end"],
    [{ problem: "incomplete", reason: "changed-during-read" }, "the read is incomplete: changed-during-read"],
  ])("tells %j", (problem, words) => {
    expect(problemWords(problem)).toBe(words);
  });
});

describe("accept-database-private: a data folder that is not private is named, with what to do", () => {
  it.each<[KeptStoreProblem, string]>([
    [
      { problem: "open-to-others", path: "/invented/data" },
      "/invented/data is open to others: only you may read, write or enter it (chmod 700 for a folder, 600 for the database)",
    ],
    [{ problem: "not-a-folder", path: "/invented/data" }, "/invented/data is not a folder"],
    [
      { problem: "not-a-file", path: "/invented/data/work-ledger.db" },
      "/invented/data/work-ledger.db is not a plain file",
    ],
  ])("tells %j", (problem, words) => {
    expect(keptStoreWords(problem)).toBe(words);
  });
});

describe("accept-period-in-job-time-zone: a period refused is told by the option at fault", () => {
  it.each<[PeriodRefusal, string]>([
    [{ reason: "not-a-day", field: "from" }, "--from is not a day written as YYYY-MM-DD"],
    [{ reason: "not-a-day", field: "to" }, "--to is not a day written as YYYY-MM-DD"],
    [{ reason: "period-reversed" }, "the period ends before it starts: --to is a day before --from"],
    [
      { reason: "beyond-the-calendar", field: "to" },
      "--to is beyond the years 0000 to 9999 that an instant can be written in",
    ],
  ])("tells %j", (refusal, words) => {
    expect(periodWords(refusal)).toBe(words);
  });
});

describe("listing the conversations for the operator to choose one", () => {
  const listing: Listing = {
    conversations: [
      {
        id: "550000000000-1700000000@g.us",
        kind: "group",
        name: "Reforma da cozinha (inventada)",
        lastMessageAt: "2026-01-10T01:30:00Z",
      },
      {
        id: "5500000000001@s.whatsapp.net",
        kind: "dm",
        name: "Empreiteiro Inventado",
        lastMessageAt: "2026-01-08T22:41:05Z",
      },
      { id: "5500000000003@s.whatsapp.net", kind: "dm", name: "Fornecedor\nInventado", lastMessageAt: undefined },
      { id: "550000000000-1700000001@g.us", kind: "group", name: undefined, lastMessageAt: undefined },
    ],
    leftOut: { newsletter: 1, broadcast: 2, unknown: 3 },
  };

  it("lists each by its position, kind, name, the day of its last message in the job's time zone and its id, most recent first", () => {
    expect(conversationLines(listing, jobTimeZone)).toEqual([
      "4 direct and group conversations, most recent first. Give the id at the end of a line to npm run import as --conversation.",
      '  1. group "Reforma da cozinha (inventada)", last message on 2026-01-09: 550000000000-1700000000@g.us',
      '  2. direct "Empreiteiro Inventado", last message on 2026-01-08: 5500000000001@s.whatsapp.net',
      '  3. direct "Fornecedor\\nInventado", no message: 5500000000003@s.whatsapp.net',
      "  4. group with no name, no message: 550000000000-1700000001@g.us",
      "Left out: newsletters 1, broadcast lists 2, of a kind wacli does not name 3.",
    ]);
  });

  it("says when there is none", () => {
    expect(
      conversationLines({ conversations: [], leftOut: { newsletter: 0, broadcast: 0, unknown: 0 } }, jobTimeZone),
    ).toEqual([
      "0 direct and group conversations, most recent first. Give the id at the end of a line to npm run import as --conversation.",
      "Left out: newsletters 0, broadcast lists 0, of a kind wacli does not name 0.",
    ]);
  });
});

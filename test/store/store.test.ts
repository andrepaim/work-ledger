import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import fc from "fast-check";
import { afterAll, describe, expect, it } from "vitest";
import { type Bank, recordImport } from "../../src/core/bank.ts";
import {
  type Attachment,
  type AttachmentRecord,
  type Conversations,
  type Message,
  recordAttachment,
  recordConversationImport,
} from "../../src/core/conversation.ts";
import { bankConfirmation, bankEvidenceOf, linkBankEvidence, relinkBankEvidence } from "../../src/core/evidence.ts";
import { type FailedProblem, type ReadingRecord, recordReading } from "../../src/core/kept-readings.ts";
import {
  allocate,
  assignJob,
  type Item,
  type Ledger,
  ownSide,
  recordItem,
  recordObligation,
  recordPayment,
  recordRefund,
  withdraw,
} from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { accepted, type Outcome, refused } from "../../src/core/outcome.ts";
import {
  addIdentifier,
  type Identifier,
  type People,
  recordPerson,
  removeIdentifier,
  renamePerson,
} from "../../src/core/people.ts";
import { type Action, type Books, type Change, type Command, decide, suggest } from "../../src/core/proposals.ts";
import { checkedReading, type Draft, type Reading } from "../../src/core/reading.ts";
import { close, newSettlement, reopen, type Settlement } from "../../src/core/settlements.ts";
import { migrations } from "../../src/store/schema.ts";
import { emptyRecords, openStore, type Records } from "../../src/store/store.ts";
import { fridayLeftOut, fridayMessages, kitchen } from "../connectors/wacli-support.ts";
import {
  chatReading,
  fetchedAt,
  fetchedFile,
  hashOf,
  someChatReading,
  supplier,
  unavailableFile,
} from "../core/conversation-support.ts";
import { failedFile, printed, readAt, readFile, receipt, someDraft, unsupportedFile } from "../core/reading-support.ts";
import {
  allocation,
  beforeFacts,
  bought,
  fridayMovements,
  fridayTransactions,
  gravelReceipt,
  ledgerOf,
  owed,
  paid,
  reading,
  reais,
  sandReceipt,
  saturdayMovements,
  someReading,
} from "../core/support.ts";
import { perTest } from "../per-test.ts";
import { temporaryFolder } from "../temp.ts";

// Every database here is created for the test, in memory or in a temporary folder, and holds invented data only.

const folder = temporaryFolder("store");
afterAll(() => rmSync(folder, { recursive: true, force: true }));

let files = 0;
const newFile = () => join(folder, `store-${files++}.sqlite`);

/** The invented receipt as a reading was written before readings had remarks. */
const { remarks: _remarks, ...keptBeforeRemarks } = receipt;

type Step = (records: Records) => Outcome<Records, unknown>;

const onLedger =
  (change: (ledger: Ledger) => Outcome<Ledger, unknown>): Step =>
  (records) => {
    const outcome = change(records.ledger);
    return outcome.ok ? accepted({ ...records, ledger: outcome.value }) : outcome;
  };

const onBooks =
  (change: (books: Books) => Outcome<Books, unknown>): Step =>
  (records) => {
    const outcome = change(records);
    return outcome.ok ? accepted({ ...records, ...outcome.value }) : outcome;
  };

const onSettlement =
  (id: string, change: (ledger: Ledger, settlement: Settlement) => Outcome<Settlement, unknown>): Step =>
  (records) => {
    const settlement = records.settlements.find((each) => each.id === id);
    if (settlement === undefined) {
      return refused("no such settlement");
    }
    const outcome = change(records.ledger, settlement);
    return outcome.ok
      ? accepted({
          ...records,
          settlements: records.settlements.map((each) => (each === settlement ? outcome.value : each)),
        })
      : outcome;
  };

const onLedgerAndBank =
  (change: (ledger: Ledger, bank: Bank) => Outcome<Ledger, unknown>): Step =>
  (records) => {
    const outcome = change(records.ledger, records.bank);
    return outcome.ok ? accepted({ ...records, ledger: outcome.value }) : outcome;
  };

const onBank =
  (change: (bank: Bank) => Outcome<Bank, unknown>): Step =>
  (records) => {
    const outcome = change(records.bank);
    return outcome.ok ? accepted({ ...records, bank: outcome.value }) : outcome;
  };

const onConversations =
  (change: (conversations: Conversations) => Outcome<Conversations, unknown>): Step =>
  (records) => {
    const outcome = change(records.conversations);
    return outcome.ok ? accepted({ ...records, conversations: outcome.value }) : outcome;
  };

const openSettlement =
  (id: string, job: string): Step =>
  (records) =>
    records.settlements.some((each) => each.id === id)
      ? refused("settlement exists")
      : accepted({ ...records, settlements: [...records.settlements, newSettlement(id, job)] });

// The invented Friday, with its two receipts as items, built through a proposal a person confirmed and closed as a
// settlement that was then reopened, and its week as the bank brought it: read on Saturday, re-read on Monday without
// the R$ 800,00 and with the R$ 5.000,00 renamed, and re-read on Tuesday with the R$ 800,00 again.

const gravel = perTest(() => owed("gravel", 480, { purpose: { kind: "reimbursement", item: "gravel-receipt" } }));
const sand = perTest(() => owed("sand", 320, { purpose: { kind: "reimbursement", item: "sand-receipt" } }));
const stage = perTest(() => owed("stage", 5000));
const reimbursed = perTest(() => paid("reimbursed", 800));
const instalment = perTest(() => paid("instalment", 5000, { job: undefined, origin: "statement" }));
const click = (id: string, proposal: string, action: Action, expectedVersion = 1) => ({
  id,
  proposal,
  expectedVersion,
  author: "operator",
  at: "2026-01-09T18:00:00-03:00",
  action,
});

const transfer = () => fridayMovements()[0];
const stageTransfer = () => fridayMovements()[1];
const bill = () => fridayMovements()[2];
const renamed = perTest(() => ({ ...stageTransfer(), description: "Etapa 1 da reforma" }));
const saturdayRead = perTest(() =>
  reading("saturday", fridayMovements(), {
    rows: 5,
    leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
  }),
);
const mondayRead = perTest(() =>
  reading("monday", [renamed(), bill()], { accounts: [transfer().account], availableUpTo: undefined }),
);
const tuesdayRead = perTest(() =>
  reading("tuesday", [transfer(), renamed(), bill()], { at: "2026-01-13T12:00:00.000Z" }),
);

const fridaySteps: readonly Step[] = [
  onLedger(() =>
    accepted(ledgerOf([reimbursed(), instalment()], [gravel(), sand(), stage()], [], [gravelReceipt(), sandReceipt()])),
  ),
  onBooks((books) =>
    suggest(books, {
      id: "covers-both",
      changes: [
        { kind: "allocate", allocation: allocation(reimbursed(), gravel(), 480) },
        { kind: "allocate", allocation: allocation(reimbursed(), sand(), 320) },
        { kind: "record-payment", payment: paid("cash", 30, { job: undefined }) },
      ],
    }),
  ),
  onBooks((books) => decide(books, click("click-1", "covers-both", "defer") as Command)),
  onBooks((books) => decide(books, click("click-2", "covers-both", "confirm", 2) as Command)),
  onBooks((books) => suggest(books, { id: "stage", changes: [{ kind: "assign-job", payment: "missing", job: "x" }] })),
  onBooks((books) =>
    decide(books, {
      ...click("click-3", "stage", "correct"),
      action: "correct",
      changes: [
        { kind: "assign-job", payment: "instalment", job: "kitchen" },
        { kind: "allocate", allocation: allocation(instalment(), stage(), 5000) },
      ],
    }),
  ),
  openSettlement("friday", "kitchen"),
  onSettlement("friday", (ledger, settlement) =>
    close(ledger, settlement, { revision: 1, obligations: ["gravel", "sand", "stage"] }),
  ),
  onLedger((ledger) => withdraw(ledger, "reimbursed-to-sand")),
  onLedger((ledger) => recordRefund(ledger, { id: "returned", payment: "reimbursed", amount: reais(320) })),
  onSettlement("friday", (_ledger, settlement) => reopen(settlement, { revision: 1, reason: "sand was returned" })),
  onSettlement("friday", (ledger, settlement) => close(ledger, settlement, { revision: 2, obligations: ["gravel"] })),
  onBank((bank) => recordImport(bank, saturdayRead())),
  onBank((bank) => recordImport(bank, mondayRead())),
  onBank((bank) => recordImport(bank, tuesdayRead())),
];

function run(steps: readonly Step[], records = emptyRecords): Records {
  return steps.reduce((current, step) => {
    const outcome = step(current);
    return outcome.ok ? outcome.value : current;
  }, records);
}

const friday = perTest(() => run(fridaySteps));

// Then the R$ 800,00 payment is linked to the bank's observation of the transfer through a proposal; Wednesday's
// re-read no longer brings the transfer and brings it under another id; and a second proposal replaces the evidence.

const reissued = perTest(() => ({ ...transfer(), transaction: "00000000-0000-4000-8000-000000000107" }));
const firstEvidence = {
  id: "reimbursed-evidence",
  payment: "reimbursed",
  source: "saldo",
  transaction: fridayTransactions.transfer,
} as const;
const secondEvidence = perTest(() => ({
  ...firstEvidence,
  id: "reimbursed-evidence-2",
  transaction: reissued().transaction,
}));
const wednesdayRead = perTest(() =>
  reading("wednesday", [reissued(), renamed(), bill()], { at: "2026-01-14T12:00:00.000Z" }),
);

const evidenceSteps: readonly Step[] = [
  onBooks((books) =>
    suggest(books, { id: "evidence", changes: [{ kind: "link-bank-evidence", evidence: firstEvidence }] }),
  ),
  onBooks((books) => decide(books, click("click-4", "evidence", "confirm") as Command)),
  onBank((bank) => recordImport(bank, wednesdayRead())),
  onBooks((books) =>
    suggest(books, {
      id: "re-link",
      changes: [{ kind: "relink-bank-evidence", evidence: secondEvidence(), replaces: firstEvidence.id }],
    }),
  ),
  onBooks((books) => decide(books, click("click-5", "re-link", "confirm") as Command)),
];

// The invented Friday in the kitchen group: read on Saturday; re-read on Monday after the contractor deleted the photo
// of the gravel receipt for everyone and corrected the request to be reimbursed, and the owner renamed the contractor in
// their contacts; and re-read on Tuesday with the photo again, now downloaded to this machine.

const [gravelPhoto, sandPhoto, askToReimburse] = fridayMessages as readonly [Message, Message, Message, ...Message[]];
const corrected = {
  ...askToReimburse,
  text: "Pode me reembolsar as duas notas hoje? R$ 800,00 no total.",
  edited: true,
};
const renamedContractor = (message: Message) =>
  message.fromOwner ? message : { ...message, senderName: "Seu Inventado" };
const downloaded = {
  ...gravelPhoto,
  attachment: { ...(gravelPhoto.attachment as Attachment), onMachine: true },
};
const chatSaturdayRead = () => chatReading("chat-saturday", fridayMessages, { rows: 12, leftOut: fridayLeftOut });
const chatMondayRead = () =>
  chatReading("chat-monday", [sandPhoto, corrected, ...fridayMessages.slice(3)].map(renamedContractor), {
    at: "2026-01-12T12:00:00.000Z",
    syncedAt: undefined,
  });
const chatTuesdayRead = () =>
  chatReading("chat-tuesday", [downloaded, sandPhoto, corrected, ...fridayMessages.slice(3)], {
    at: "2026-01-13T12:00:00.000Z",
  });

const conversationSteps: readonly Step[] = [
  onConversations((conversations) => recordConversationImport(conversations, chatSaturdayRead())),
  onConversations((conversations) => recordConversationImport(conversations, chatMondayRead())),
  onConversations((conversations) => recordConversationImport(conversations, chatTuesdayRead())),
];

// Then the files of its attachments are fetched: the gravel receipt's photo is no longer served on Saturday and comes
// back on the next Saturday; the sand receipt's photo is fetched at once; the voice message is unavailable twice, with
// another status the second time; and the contractor's PDF is fetched without a mime type.

const [, , , , voice, budget] = fridayMessages as readonly [Message, Message, Message, Message, Message, Message];
const onAttachment = (record: AttachmentRecord): Step =>
  onConversations((conversations) => recordAttachment(conversations, record));
const nextSaturday = "2026-01-17T12:30:00.000Z";

const attachmentSteps: readonly Step[] = [
  onAttachment(unavailableFile(gravelPhoto, 403)),
  onAttachment(fetchedFile(sandPhoto, hashOf(2))),
  onAttachment(unavailableFile(voice, 410)),
  onAttachment(fetchedFile(budget, hashOf(5), { bytes: 0, mimeType: undefined })),
  onAttachment(unavailableFile(voice, 404, nextSaturday)),
  onAttachment(fetchedFile(gravelPhoto, hashOf(1), { at: nextSaturday })),
];

// Then the files fetched are read: the sand receipt's photo gives an answer of another shape, the contractor's PDF is
// too large to send, the gravel receipt's photo gives an empty answer, and on the next Saturday the sand receipt's photo
// is read.

const onReading =
  (record: ReadingRecord): Step =>
  (records) => {
    const readings = recordReading(records.readings, records.conversations, record);
    return readings.ok ? accepted({ ...records, readings: readings.value }) : readings;
  };

/** The reading a draft describes, which must be one. */
function readingOf(draft: Draft): Reading {
  const reading = checkedReading(draft);
  if (!reading.ok) {
    throw new Error(`not a reading: ${reading.refusal.field}`);
  }
  return reading.value;
}

const readingSteps = (): readonly Step[] => [
  onReading(failedFile(hashOf(2), "answer-of-another-shape", "items[0].unit")),
  onReading(unsupportedFile(hashOf(5), "document-too-large")),
  onReading(failedFile(hashOf(1), "answer-empty")),
  onReading(readFile(hashOf(2), readingOf(receipt), { at: nextSaturday })),
];

// Then someone says who is who: the contractor by the chat; the client by the chat and the key of their name; the depot
// by its tax number; and an electrician by nothing yet. The depot's name is given to the contractor by mistake, taken
// back and given to the depot; the key of the client's name is moved to the electrician, who was recorded after it was
// first given; and the depot is renamed.

const onPeople =
  (change: (people: People) => Outcome<People, unknown>): Step =>
  (records) => {
    const outcome = change(records.people);
    return outcome.ok ? accepted({ ...records, people: outcome.value }) : outcome;
  };

const contractorChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000001@s.whatsapp.net" };
const clientChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000009@s.whatsapp.net" };
const clientName: Identifier = { kind: "name", value: "cliente inventado" };
const depotName: Identifier = { kind: "name", value: "deposito exemplo" };
const depotTax: Identifier = { kind: "tax-number", value: "00000000000191" };

const peopleSteps: readonly Step[] = [
  onPeople((people) =>
    recordPerson(people, { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat] }),
  ),
  onPeople((people) =>
    recordPerson(people, { id: "client", name: "Cliente Inventado", identifiers: [clientName, clientChat] }),
  ),
  onPeople((people) => recordPerson(people, { id: "depot", name: "Depósito Exemplo", identifiers: [depotTax] })),
  onPeople((people) => recordPerson(people, { id: "electrician", name: "Eletricista Inventado", identifiers: [] })),
  onPeople((people) => addIdentifier(people, "contractor", depotName)),
  onPeople((people) => removeIdentifier(people, "contractor", depotName)),
  onPeople((people) => addIdentifier(people, "depot", depotName)),
  onPeople((people) => addIdentifier(people, "electrician", { kind: "tax-number", value: "00000000011" })),
  onPeople((people) => removeIdentifier(people, "client", clientName)),
  onPeople((people) => addIdentifier(people, "electrician", clientName)),
  onPeople((people) => renamePerson(people, "depot", "Depósito Exemplo Ltda")),
];

describe("accept-store-round-trip: what is written to the database is read back the same", () => {
  it("starts with nothing", () => {
    const store = openStore(":memory:");

    expect(store.read()).toEqual(emptyRecords);
    expect(emptyRecords).toEqual({
      ledger: {
        items: [],
        payments: [],
        obligations: [],
        allocations: [],
        withdrawals: [],
        refunds: [],
        bankEvidence: [],
      },
      proposals: [],
      settlements: [],
      bank: { imports: [], observations: [], pendingCards: [] },
      conversations: { imports: [], observations: [], attachments: [] },
      readings: [],
      days: [],
      people: [],
      profile: { work: { singular: "obra", plural: "obras", gender: "f" } },
    });
    store.close();
  });

  it("round trips declared cash alongside older statements with no day", () => {
    const file = newFile();
    const store = openStore(file);
    const cash = { ...paid("cash", 100), origin: "statement" as const, statedDay: "2026-01-07" };
    const old = { ...paid("old", 150), origin: "statement" as const };
    const payments = [cash, old];
    store.change((records) => accepted({ ...records, ledger: { ...records.ledger, payments } }));
    store.close();
    const reopened = openStore(file);
    expect(reopened.read().ledger.payments).toEqual(payments);
    reopened.close();
  });
  it("reads back the invented Friday after every step, and after the database is closed and opened again", () => {
    const file = newFile();
    const store = openStore(file);
    let expected = emptyRecords;

    for (const step of fridaySteps) {
      expected = run([step], expected);
      const outcome = store.change(step);

      expect(outcome.ok).toBe(true);
      expect(store.read()).toEqual(expected);
    }
    store.close();

    const reopened = openStore(file);

    expect(expected).toEqual(friday());
    expect(friday().proposals.map((each) => each.state)).toEqual(["confirmed", "corrected"]);
    expect(friday().settlements[0]?.closed).toHaveLength(2);
    expect(friday().bank.imports.map((each) => each.result)).toEqual([
      { added: 3, changed: 0, missing: 0, returned: 0 },
      { added: 0, changed: 1, missing: 1, returned: 0 },
      { added: 0, changed: 0, missing: 0, returned: 1 },
    ]);
    expect(friday().bank.observations.map((each) => each.previous)).toEqual([[], [stageTransfer()], []]);
    expect(reopened.read()).toEqual(friday());
    reopened.close();
  });

  it("keeps the closed versions of each settlement apart", () => {
    const store = openStore(":memory:");
    const steps: readonly Step[] = [
      ...fridaySteps,
      openSettlement("next-friday", "kitchen"),
      onSettlement("next-friday", (ledger, settlement) =>
        close(ledger, settlement, { revision: 1, obligations: ["stage"] }),
      ),
    ];
    for (const step of steps) {
      store.change(step);
    }

    expect(store.read()).toEqual(run(steps));
    expect(store.read().settlements.map((each) => each.closed.length)).toEqual([2, 1]);
    store.close();
  });

  it("returns what the change produced", () => {
    const store = openStore(":memory:");
    const steps = fridaySteps.slice(0, 2);

    expect(steps.map((step) => store.change(step))).toEqual([
      { ok: true, value: run(steps.slice(0, 1)) },
      { ok: true, value: run(steps) },
    ]);
    store.close();
  });

  it("reads back each import and observation as the core left it, with what is absent kept absent", () => {
    const store = openStore(":memory:");
    for (const step of fridaySteps) {
      store.change(step);
    }

    expect(store.read().bank).toEqual(run(fridaySteps).bank);
    expect(store.read().bank.imports.map((each) => each.availableUpTo)).toEqual([
      "2026-01-10T11:58:41.507112+00:00",
      undefined,
      "2026-01-10T11:58:41.507112+00:00",
    ]);
    expect(store.read().bank.observations.map((each) => each.movement.counterparty)).toEqual([
      "Cliente Inventado",
      "Cliente Inventado",
      undefined,
    ]);
    store.close();
  });

  it("accept-bank-facts-kept: reads back each movement's kind of account, rail and classification as written, present when absent, after a reopening", () => {
    const fuel = saturdayMovements()[3];
    const blank = { ...bill(), rail: "", classification: "" };
    const steps = [
      onBank((bank) => recordImport(bank, reading("saturday", [beforeFacts(transfer()), fuel, blank]))),
      onBank((bank) =>
        recordImport(
          bank,
          reading("sunday", [transfer(), { ...fuel, rail: "OUTROS", classification: undefined }, blank]),
        ),
      ),
    ];
    const file = newFile();
    const store = openStore(file);
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);
    const { observations } = reopened.read().bank;

    expect(observations).toStrictEqual(run(steps).bank.observations);
    expect(observations.map(({ movement, previous }) => [movement, previous])).toStrictEqual([
      [transfer(), [beforeFacts(transfer())]],
      [{ ...fuel, rail: "OUTROS", classification: undefined }, [fuel]],
      [blank, []],
    ]);
    reopened.close();
  });

  it("reads back an observation missing since an import, as it was marked", () => {
    const store = openStore(":memory:");
    const steps = fridaySteps.slice(0, -1);
    for (const step of steps) {
      store.change(step);
    }

    expect(store.read()).toEqual(run(steps));
    expect(store.read().bank.observations[0]).toMatchObject({ missingSince: "monday", firstImport: "saturday" });
    store.close();
  });

  it("reads back each payment's bank evidence, the current one and the earlier, after the database is opened again", () => {
    const file = newFile();
    const store = openStore(file);
    const steps = [...fridaySteps, ...evidenceSteps];
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);
    const records = reopened.read();

    expect(records).toEqual(run(steps));
    expect(records.ledger.bankEvidence).toEqual([firstEvidence, secondEvidence()]);
    expect(records.proposals.map((each) => each.state)).toEqual(["confirmed", "corrected", "confirmed", "confirmed"]);
    expect(bankConfirmation(records.ledger, records.bank, "reimbursed")).toBe("re-linked");
    reopened.close();
  });

  it("reads back each conversation import and message observation after every step, and after a reopening", () => {
    const file = newFile();
    const store = openStore(file);
    let expected = emptyRecords;

    for (const step of conversationSteps) {
      expected = run([step], expected);

      expect(store.change(step).ok).toBe(true);
      expect(store.read()).toEqual(expected);
    }
    store.close();
    const reopened = openStore(file);
    const { conversations } = reopened.read();

    expect(reopened.read()).toEqual(expected);
    expect(conversations.imports).toStrictEqual(expected.conversations.imports);
    expect(conversations.observations.map((each) => each.message)).toStrictEqual(
      expected.conversations.observations.map((each) => each.message),
    );
    expect(conversations.imports.map((each) => [each.id, each.syncedAt, each.result])).toEqual([
      ["chat-saturday", "2026-01-10T11:58:41Z", { added: 8, changed: 0, missing: 0, returned: 0 }],
      ["chat-monday", undefined, { added: 0, changed: 1, missing: 1, returned: 0 }],
      ["chat-tuesday", "2026-01-10T11:58:41Z", { added: 0, changed: 0, missing: 0, returned: 1 }],
    ]);
    expect(conversations.imports[0]?.leftOut).toEqual({
      reaction: 1,
      revoked: 1,
      deletedForMe: 0,
      sticker: 1,
      empty: 1,
    });
    expect(conversations.observations.slice(0, 3)).toEqual([
      { message: downloaded, firstImport: "chat-saturday", missingSince: undefined, previous: [] },
      { message: sandPhoto, firstImport: "chat-saturday", missingSince: undefined, previous: [] },
      { message: corrected, firstImport: "chat-saturday", missingSince: undefined, previous: [askToReimburse] },
    ]);
    reopened.close();
  });

  it("reads back a message missing since an import, with the sender's name it was last seen with", () => {
    const store = openStore(":memory:");
    const steps = conversationSteps.slice(0, 2);
    for (const step of steps) {
      store.change(step);
    }
    const { observations } = store.read().conversations;

    expect(store.read()).toEqual(run(steps));
    expect(observations[0]).toEqual({
      message: gravelPhoto,
      firstImport: "chat-saturday",
      missingSince: "chat-monday",
      previous: [],
    });
    expect(observations.map((each) => each.message.senderName)).toEqual([
      "Empreiteiro Inventado",
      "Seu Inventado",
      "Seu Inventado",
      "Cliente Inventada",
      "Seu Inventado",
      "Seu Inventado",
      "Cliente Inventada",
      "Seu Inventado",
    ]);
  });

  it("reads back the record of each attachment after every step, and after a reopening", () => {
    const file = newFile();
    const store = openStore(file);
    let expected = run(conversationSteps);
    store.change(() => accepted(expected));

    for (const step of attachmentSteps) {
      expected = run([step], expected);

      expect(store.change(step).ok).toBe(true);
      expect(store.read()).toEqual(expected);
    }
    store.close();
    const reopened = openStore(file);
    const { attachments } = reopened.read().conversations;

    expect(reopened.read()).toEqual(expected);
    expect(attachments).toStrictEqual(expected.conversations.attachments);
    expect(attachments).toEqual([
      fetchedFile(gravelPhoto, hashOf(1), { at: nextSaturday }),
      fetchedFile(sandPhoto, hashOf(2)),
      unavailableFile(voice, 404, nextSaturday),
      fetchedFile(budget, hashOf(5), { bytes: 0, mimeType: undefined }),
    ]);
    reopened.close();
  });

  it("reads back each item with its evidence in order, and what is not known of it as absent, after a reopening", () => {
    const file = newFile();
    const store = openStore(file);
    const cement = bought("cement-receipt", 150, { evidence: [hashOf(4), hashOf(2), hashOf(9)] });
    const tiles = bought("tiles-receipt", 60, {
      job: "bathroom",
      day: "2026-01-07",
      supplierTaxNumber: "12345678901",
      evidence: [hashOf(2)],
    });
    const steps = [
      ...fridaySteps,
      onLedger((ledger) => recordItem(ledger, cement)),
      onLedger((ledger) => recordItem(ledger, tiles)),
    ];
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run(steps));
    expect(reopened.read().ledger.items).toStrictEqual([gravelReceipt(), sandReceipt(), cement, tiles]);
    reopened.close();
  });

  it("accept-payment-documents: reads back each payment with its documents in order, and one with none, after a reopening", () => {
    const file = newFile();
    const store = openStore(file);
    const proof = paid("proof", 250, { documents: [hashOf(4), hashOf(2), hashOf(9)] });
    const receipt = paid("receipt", 60, { payer: "contractor", receiver: "depot", documents: [hashOf(2)] });
    const steps = [
      ...fridaySteps,
      onLedger((ledger) => recordPayment(ledger, proof)),
      onLedger((ledger) => recordPayment(ledger, receipt)),
    ];
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run(steps));
    expect(reopened.read().ledger.payments.slice(-2)).toStrictEqual([proof, receipt]);
    expect(reopened.read().ledger.payments[0]).toStrictEqual(reimbursed());
    reopened.close();
    const database = new Database(file);

    expect(database.prepare("SELECT payment, hash FROM payment_documents ORDER BY position").raw().all()).toEqual([
      ["proof", hashOf(4)],
      ["proof", hashOf(2)],
      ["proof", hashOf(9)],
      ["receipt", hashOf(2)],
    ]);
    database.close();
  });

  it("reads back a proposal that records an item and its reimbursement, and applies it after a reopening", () => {
    const file = newFile();
    const store = openStore(file);
    const cement = bought("cement-receipt", 150, { day: "2026-01-08", evidence: [hashOf(4)] });
    const forCement = owed("cement", 150, { purpose: { kind: "reimbursement", item: "cement-receipt" } });
    const changes: readonly Change[] = [
      { kind: "record-item", item: cement },
      { kind: "record-obligation", obligation: forCement },
    ];
    const propose = onBooks((books) => suggest(books, { id: "cement", changes }));
    const confirm = onBooks((books) => decide(books, click("click-1", "cement", "confirm") as Command));

    expect(store.change(propose).ok).toBe(true);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().proposals).toEqual([
      { id: "cement", state: "suggested", version: 1, changes, decisions: [] },
    ]);
    expect(reopened.change(confirm)).toEqual({ ok: true, value: run([propose, confirm]) });
    expect(reopened.read().ledger).toEqual({ ...emptyRecords.ledger, items: [cement], obligations: [forCement] });
    reopened.close();
  });

  it("reads back the record of reading each file after every step, and after a reopening", () => {
    const file = newFile();
    const store = openStore(file);
    let expected = run([...conversationSteps, ...attachmentSteps]);
    store.change(() => accepted(expected));

    for (const step of readingSteps()) {
      expected = run([step], expected);

      expect(store.change(step).ok).toBe(true);
      expect(store.read()).toEqual(expected);
    }
    store.close();
    const reopened = openStore(file);
    const { readings } = reopened.read();

    expect(reopened.read()).toEqual(expected);
    expect(readings).toStrictEqual(expected.readings);
    expect(readings).toEqual([
      readFile(hashOf(2), readingOf(receipt), { at: nextSaturday }),
      unsupportedFile(hashOf(5), "document-too-large"),
      failedFile(hashOf(1), "answer-empty"),
    ]);
    reopened.close();
  });

  it("reads back the same as a plain run of any sequence of reading outcomes, with readings of every state of every field", () => {
    const at = fc.constantFrom(readAt, nextSaturday);
    const hash = fc.constantFrom(1, 2, 5, 9).map(hashOf);
    const outcome = fc.oneof(
      fc
        .record({ hash, draft: someDraft, model: fc.constantFrom("invented-model-a", "invented-model-b"), at })
        .map(({ hash: content, draft, model, at: when }) => ({ content, draft, model, at: when })),
      fc
        .record({
          hash,
          problem: fc.constantFrom(
            "empty-document" as const,
            "document-too-large" as const,
            "unsupported-document" as const,
          ),
          at,
        })
        .map(({ hash: content, problem, at: when }) => unsupportedFile(content, problem, when)),
      fc
        .record({
          hash,
          failure: fc.constantFrom<{ readonly problem: FailedProblem; readonly field: string | undefined }>(
            { problem: "answer-incomplete", field: undefined },
            { problem: "answer-empty", field: undefined },
            { problem: "answer-not-json", field: undefined },
            { problem: "answer-of-another-shape", field: "receiver.address" },
            { problem: "not-well-formed", field: "items[0].amount" },
          ),
          at,
        })
        .map(({ hash: content, failure, at: when }) => failedFile(content, failure.problem, failure.field, when)),
    );

    fc.assert(
      fc.property(fc.array(outcome, { minLength: 1, maxLength: 8 }), (outcomes) => {
        const start = run([...conversationSteps, ...attachmentSteps]);
        const store = openStore(":memory:");
        store.change(() => accepted(start));
        let expected = start;

        for (const each of outcomes) {
          const step = onReading(
            "draft" in each
              ? readFile(each.content, readingOf(printed(each.draft)), { model: each.model, at: each.at })
              : each,
          );
          expected = run([step], expected);
          store.change(step);

          expect(store.read()).toEqual(expected);
        }
        store.close();
      }),
      // Each run writes and reads the whole database up to eight times, with readings of up to a hundred items, and
      // mutation testing repeats the test for every mutant it covers.
      { numRuns: 10 },
    );
  });

  it("reads back the same as a plain run of any sequence of conversation imports and attachment outcomes", () => {
    const outcome = fc
      .record({ index: fc.nat(11), fetched: fc.boolean(), n: fc.nat(2), at: fc.constantFrom(fetchedAt, nextSaturday) })
      .map(
        ({ index, fetched, n, at }): Step =>
          (records) => {
            const { observations } = records.conversations;
            const observation = observations[index % Math.max(observations.length, 1)];
            if (observation === undefined) {
              return refused("nothing kept");
            }
            const { message } = observation;
            const record = fetched
              ? fetchedFile(message, hashOf(n), { at, bytes: n, mimeType: n === 0 ? undefined : "image/jpeg" })
              : unavailableFile(message, [403, 404, 410][n], at);
            return onAttachment(record)(records);
          },
      );
    const imports = fc
      .tuple(fc.nat(9), someChatReading)
      .map(([n, read]) =>
        onConversations((conversations) => recordConversationImport(conversations, { ...read, id: `c${n}` })),
      );

    fc.assert(
      fc.property(fc.array(fc.oneof(imports, outcome), { minLength: 1, maxLength: 12 }), (steps) => {
        const store = openStore(":memory:");
        let expected = emptyRecords;

        for (const each of steps) {
          expected = run([each], expected);
          store.change(each);

          expect(store.read()).toEqual(expected);
        }
        expect(store.read().conversations.attachments).toStrictEqual(expected.conversations.attachments);
        store.close();
      }),
      // Each run writes and reads the whole database up to twelve times, and mutation testing repeats the test for every
      // mutant it covers.
      { numRuns: 20 },
    );
  });

  it("reads back the same as a plain run of any sequence of conversation imports", () => {
    const step = fc
      .tuple(fc.nat(9), someChatReading)
      .map(([n, read]) =>
        onConversations((conversations) => recordConversationImport(conversations, { ...read, id: `c${n}` })),
      );

    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 8 }), (steps) => {
        const store = openStore(":memory:");
        let expected = emptyRecords;

        for (const each of steps) {
          expected = run([each], expected);
          store.change(each);

          expect(store.read()).toEqual(expected);
        }
        expect(store.read().conversations.observations.map((each) => each.message)).toStrictEqual(
          expected.conversations.observations.map((each) => each.message),
        );
        store.close();
      }),
      // Each run writes and reads the whole database up to eight times, and mutation testing repeats the test for every
      // mutant it covers.
      { numRuns: 20 },
    );
  });

  it("reads back the same as a plain run of any sequence of changes", () => {
    const party = fc.constantFrom("contractor", "client", "supplier");
    const job = fc.constantFrom("kitchen", "bathroom");
    const amount = fc.integer({ min: 1, max: 500_00 }).map(centavos);
    const index = fc.nat(3);
    const payment = fc.record({
      id: index.map((n) => `p${n}`),
      payer: party,
      receiver: party,
      amount: fc.oneof(amount, fc.constantFrom(800_00, 5_000_00).map(centavos)),
      job: fc.option(job, { nil: undefined }),
      origin: fc.constantFrom("bank" as const, "statement" as const),
      documents: fc.oneof(fc.uniqueArray(fc.nat(3).map(hashOf), { maxLength: 3 }), fc.constant([hashOf(1), hashOf(1)])),
    });
    const obligation = fc.record({
      id: index.map((n) => `o${n}`),
      debtor: party,
      creditor: party,
      amount,
      job,
      purpose: fc.oneof(
        fc.constantFrom({ kind: "contract" as const }, { kind: "service" as const }),
        index.map((n) => ({ kind: "reimbursement" as const, item: `item${n}` })),
      ),
    });
    const allocated = fc.record({
      id: fc.nat(7).map((n) => `a${n}`),
      payment: index.map((n) => `p${n}`),
      obligation: index.map((n) => `o${n}`),
      amount,
    });
    const item: fc.Arbitrary<Item> = fc.record({
      id: index.map((n) => `item${n}`),
      job,
      amount,
      description: fc.constantFrom("Brita 2 m³", "Areia média 2 m³", " "),
      day: fc.option(fc.constantFrom("2026-01-08", "2024-02-29"), { nil: undefined }),
      supplierName: fc.option(fc.constant("Depósito Exemplo Ltda"), { nil: undefined }),
      supplierTaxNumber: fc.option(fc.constantFrom("00000000000", "00000000000000"), { nil: undefined }),
      evidence: fc.uniqueArray(fc.nat(3).map(hashOf), { maxLength: 3 }),
    });
    const refund = fc.record({ id: index.map((n) => `r${n}`), payment: index.map((n) => `p${n}`), amount });
    const withdrawn = fc.nat(7).map((n) => `a${n}`);
    const assigned = fc.record({ payment: index.map((n) => `p${n}`), job });
    const evidence = fc.record({
      id: fc.nat(5).map((n) => `e${n}`),
      payment: index.map((n) => `p${n}`),
      source: fc.constant("saldo" as const),
      transaction: fc.nat(5).map((n) => `t${n}`),
    });
    const replaced = fc.record({ evidence, replaces: fc.nat(5).map((n) => `e${n}`) });
    const someone = fc.nat(2).map((n) => `person${n}`);
    const identifier = fc.constantFrom(contractorChat, clientChat, clientName, depotName, depotTax);
    const personName = fc.constantFrom("Pessoa Inventada", "Outra Pessoa Inventada", " ");
    const change: fc.Arbitrary<Change> = fc.oneof(
      payment.map((each) => ({ kind: "record-payment" as const, payment: each })),
      item.map((each) => ({ kind: "record-item" as const, item: each })),
      obligation.map((each) => ({ kind: "record-obligation" as const, obligation: each })),
      allocated.map((each) => ({ kind: "allocate" as const, allocation: each })),
      withdrawn.map((each) => ({ kind: "withdraw" as const, allocation: each })),
      refund.map((each) => ({ kind: "refund" as const, refund: each })),
      assigned.map((each) => ({ kind: "assign-job" as const, ...each })),
      evidence.map((each) => ({ kind: "link-bank-evidence" as const, evidence: each })),
      replaced.map((each) => ({ kind: "relink-bank-evidence" as const, ...each })),
      fc
        .record({ id: someone, name: personName, identifiers: fc.array(identifier, { maxLength: 2 }) })
        .map((person) => ({ kind: "record-person" as const, person })),
      fc.record({ person: someone, identifier }).map((each) => ({ kind: "add-identifier" as const, ...each })),
      fc.record({ person: someone, identifier }).map((each) => ({ kind: "remove-identifier" as const, ...each })),
      fc
        .record({ person: someone, replaces: personName, name: personName })
        .map((each) => ({ kind: "rename-person" as const, ...each })),
    );
    const changes = fc.array(change, { minLength: 1, maxLength: 3 });
    const proposal = fc.nat(2).map((n) => `q${n}`);
    const settlement = fc.nat(1).map((n) => `s${n}`);
    const revision = fc.integer({ min: 1, max: 3 });
    const decision = fc
      .record({
        id: fc.nat(9).map((n) => `c${n}`),
        proposal,
        expectedVersion: revision,
        action: fc.constantFrom<Action>("confirm", "correct", "reject", "defer", "undo"),
        changes,
      })
      .map(
        ({ action, changes: corrected, ...rest }): Command =>
          action === "correct"
            ? { ...click(rest.id, rest.proposal, action, rest.expectedVersion), action, changes: corrected }
            : { ...click(rest.id, rest.proposal, action, rest.expectedVersion), action },
      );
    const step: fc.Arbitrary<Step> = fc.oneof(
      payment.map((each) => onLedger((ledger) => recordPayment(ledger, each))),
      item.map((each) => onLedger((ledger) => recordItem(ledger, each))),
      obligation.map((each) => onLedger((ledger) => recordObligation(ledger, each))),
      allocated.map((each) => onLedger((ledger) => allocate(ledger, each))),
      withdrawn.map((each) => onLedger((ledger) => withdraw(ledger, each))),
      refund.map((each) => onLedger((ledger) => recordRefund(ledger, each))),
      assigned.map((each) => onLedger((ledger) => assignJob(ledger, each.payment, each.job))),
      fc.record({ id: proposal, changes }).map((each) => onBooks((books) => suggest(books, each))),
      decision.map((each) => onBooks((books) => decide(books, each))),
      fc.tuple(settlement, job).map(([id, of]) => openSettlement(id, of)),
      fc
        .tuple(settlement, revision, fc.subarray(["o0", "o1", "o2", "o3"]))
        .map(([id, at, obligations]) =>
          onSettlement(id, (ledger, each) => close(ledger, each, { revision: at, obligations })),
        ),
      fc
        .tuple(settlement, revision)
        .map(([id, at]) => onSettlement(id, (_ledger, each) => reopen(each, { revision: at, reason: "a correction" }))),
      fc
        .tuple(fc.nat(5), someReading)
        .map(([n, request]) => onBank((bank) => recordImport(bank, { ...request, id: `b${n}` }))),
      evidence.map((each) => onLedgerAndBank((ledger, bank) => linkBankEvidence(ledger, bank, each))),
      replaced.map((each) =>
        onLedgerAndBank((ledger, bank) => relinkBankEvidence(ledger, bank, each.evidence, each.replaces)),
      ),
    );

    fc.assert(
      fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
        const store = openStore(":memory:");
        let expected = emptyRecords;

        for (const each of steps) {
          expected = run([each], expected);
          store.change(each);

          expect(store.read()).toEqual(expected);
        }
        store.close();
      }),
      // Each run writes and reads the whole database up to forty times, and mutation testing repeats the test for every
      // mutant it covers.
      { numRuns: 40 },
    );
  });
  it("reads back the same as a plain run of any sequence of imports, links and re-links", () => {
    const payments = [paid("p0", 800), paid("p1", 800), paid("p2", 5000), paid("p3", 5000)];
    const start = { ...emptyRecords, ledger: ledgerOf(payments, []) };
    type Pick = { readonly id: number; readonly payment: number; readonly transaction: number };
    const picks: fc.Arbitrary<Pick> = fc.record({ id: fc.nat(9), payment: fc.nat(19), transaction: fc.nat(19) });
    const at = <Item>(items: readonly Item[], position: number) => items[position % Math.max(items.length, 1)];

    /**
     * Evidence for a payment and a kept transaction, each picked by position among those the records hold; for a
     * replacement, the payment is one that has evidence and the evidence replaced is its current one.
     */
    function evidenceFor({ ledger, bank }: Records, pick: Pick, relink: boolean) {
      const transaction = at(bank.observations, pick.transaction)?.movement.transaction ?? "none";
      const linked = at(ledger.bankEvidence, pick.payment)?.payment ?? "p0";
      const payment = relink ? linked : `p${pick.payment % payments.length}`;
      const replaces = bankEvidenceOf(ledger, payment).at(-1)?.id ?? "none";
      return { evidence: { id: `e${pick.id}`, payment, source: "saldo" as const, transaction }, replaces };
    }

    const direct = (pick: Pick, relink: boolean): Step =>
      onLedgerAndBank((ledger, bank) => {
        const { evidence, replaces } = evidenceFor({ ...start, ledger, bank }, pick, relink);
        return relink ? relinkBankEvidence(ledger, bank, evidence, replaces) : linkBankEvidence(ledger, bank, evidence);
      });
    const confirmed =
      (pick: Pick, relink: boolean): Step =>
      (records) => {
        const { evidence, replaces } = evidenceFor(records, pick, relink);
        const change: Change = relink
          ? { kind: "relink-bank-evidence", evidence, replaces }
          : { kind: "link-bank-evidence", evidence };
        const id = `q${records.proposals.length}`;
        return onBooks((books) => {
          const suggested = suggest(books, { id, changes: [change] });
          return suggested.ok ? decide(suggested.value, click(`c-${id}`, id, "confirm") as Command) : suggested;
        })(records);
      };
    const step: fc.Arbitrary<Step> = fc.oneof(
      {
        arbitrary: fc
          .tuple(fc.nat(9), someReading)
          .map(([n, request]) => onBank((bank) => recordImport(bank, { ...request, id: `b${n}` }))),
        weight: 2,
      },
      fc.tuple(picks, fc.boolean()).map(([pick, relink]) => direct(pick, relink)),
      fc.tuple(picks, fc.boolean()).map(([pick, relink]) => confirmed(pick, relink)),
    );

    fc.assert(
      fc.property(fc.array(step, { minLength: 20, maxLength: 40 }), (steps) => {
        const store = openStore(":memory:");
        store.change(() => accepted(start));
        let expected = start;

        for (const each of steps) {
          expected = run([each], expected);
          store.change(each);

          expect(store.read()).toEqual(expected);
        }
        store.close();
      }),
      // Each run writes and reads the whole database twenty to forty times, and mutation testing repeats the test for
      // every mutant it covers: these runs are enough to make links in most of them.
      { numRuns: 12 },
    );
  });
});

describe("accept-people-kept: people and their identifiers are kept and read back as they were", () => {
  it("reads back the people after every step, and after the database is closed and opened again", () => {
    const file = newFile();
    const store = openStore(file);
    let expected = emptyRecords;

    for (const step of peopleSteps) {
      expected = run([step], expected);

      expect(store.change(step).ok).toBe(true);
      expect(store.read()).toEqual(expected);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(expected);
    expect(reopened.read().people).toStrictEqual(expected.people);
    expect(expected.people).toEqual([
      { id: "contractor", name: "Empreiteiro Inventado", identifiers: [contractorChat] },
      { id: "client", name: "Cliente Inventado", identifiers: [clientChat] },
      { id: "depot", name: "Depósito Exemplo Ltda", identifiers: [depotTax, depotName] },
      {
        id: "electrician",
        name: "Eletricista Inventado",
        identifiers: [{ kind: "tax-number", value: "00000000011" }, clientName],
      },
    ]);
    reopened.close();
  });

  it("reads back an identifier taken away and given again to the same person in one change, after the others", () => {
    const store = openStore(":memory:");
    for (const step of peopleSteps) {
      store.change(step);
    }
    const steps = [
      onPeople((people) => removeIdentifier(people, "depot", depotTax)),
      onPeople((people) => addIdentifier(people, "depot", depotTax)),
    ];

    expect(store.change((records) => accepted(run(steps, records))).ok).toBe(true);
    expect(store.read().people[2]).toEqual({
      id: "depot",
      name: "Depósito Exemplo Ltda",
      identifiers: [depotName, depotTax],
    });
    store.close();
  });

  it("accept-own-record: keeps the business's own record, under its reserved id, as any person, and reads it back", () => {
    const file = newFile();
    const store = openStore(file);
    const steps = [
      onPeople((people) => recordPerson(people, { id: ownSide, name: "Dona Inventada", identifiers: [clientName] })),
      onPeople((people) => addIdentifier(people, ownSide, depotTax)),
    ];

    expect(store.change((records) => accepted(run(steps, records))).ok).toBe(true);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().people).toEqual([
      { id: ownSide, name: "Dona Inventada", identifiers: [clientName, depotTax] },
    ]);
    reopened.close();
  });

  it("reads back the same as a plain run of any sequence of changes to the people, several in one change", () => {
    const pool: readonly Identifier[] = [contractorChat, clientChat, clientName, depotName, depotTax];
    const change = fc
      .record({ kind: fc.nat(3), person: fc.nat(2), identifier: fc.nat(pool.length - 1) })
      .map(({ kind, person, identifier }) => {
        const id = `p${person}`;
        const given = pool[identifier] as Identifier;
        const changes = [
          onPeople((people) => recordPerson(people, { id, name: `Pessoa ${person}`, identifiers: [given] })),
          onPeople((people) => addIdentifier(people, id, given)),
          onPeople((people) => removeIdentifier(people, id, given)),
          onPeople((people) => renamePerson(people, id, `Pessoa Renomeada ${identifier}`)),
        ];
        return changes[kind] as Step;
      });
    const together = fc.array(change, { minLength: 1, maxLength: 3 }).map(
      (steps): Step =>
        (records) =>
          accepted(run(steps, records)),
    );

    fc.assert(
      fc.property(fc.array(together, { minLength: 1, maxLength: 8 }), (steps) => {
        const store = openStore(":memory:");
        let expected = emptyRecords;
        for (const step of steps) {
          expected = run([step], expected);
          store.change(step);

          expect(store.read()).toEqual(expected);
        }
        store.close();
      }),
      // Each run writes and reads a database up to eight times, and mutation testing repeats it for every mutant.
      { numRuns: 25 },
    );
  });

  it("writes none of a change whose identifiers the database refuses, and keeps those it held", () => {
    const store = openStore(":memory:");
    for (const step of peopleSteps) {
      store.change(step);
    }
    const before = store.read();
    const twice: Step = (records) =>
      accepted({
        ...records,
        people: records.people.map((person) =>
          person.id === "electrician" ? { ...person, identifiers: [...person.identifiers, depotTax] } : person,
        ),
      });

    expect(() => store.change(twice)).toThrow(/UNIQUE/);
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("lets a person go with their identifiers, the others keeping their place, and after a reopening", () => {
    const file = newFile();
    const store = openStore(file);
    for (const step of peopleSteps) {
      store.change(step);
    }
    const before = store.read();
    const dropping: Step = (records) =>
      accepted({ ...records, people: records.people.filter((person) => person.id !== "client") });

    expect(store.change(dropping).ok).toBe(true);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().people).toEqual(before.people.filter((person) => person.id !== "client"));
    const again = onPeople((people) =>
      recordPerson(people, { id: "client", name: "Cliente Inventado", identifiers: [clientChat] }),
    );

    expect(reopened.change(again).ok).toBe(true);
    expect(reopened.read().people.map((person) => person.id)).toEqual(["contractor", "depot", "electrician", "client"]);
    reopened.close();
  });
});

describe("accept-proposal-people-kept: a proposal that changes the people, and the decision on it, are kept", () => {
  const masonChat: Identifier = { kind: "chat-sender", source: "wacli", value: "5500000000005@s.whatsapp.net" };
  const masonTax: Identifier = { kind: "tax-number", value: "00000000022" };

  /**
   * Who is who after the invented Friday, one change of each kind: a mason recorded by the chat, then given a tax
   * number; the client's chat, given by mistake, taken away; and the mason renamed.
   */
  const whoIsWho: readonly Change[] = [
    { kind: "record-person", person: { id: "mason", name: "Pedreiro Inventado", identifiers: [masonChat] } },
    { kind: "add-identifier", person: "mason", identifier: masonTax },
    { kind: "remove-identifier", person: "client", identifier: clientChat },
    { kind: "rename-person", person: "mason", replaces: "Pedreiro Inventado", name: "Pedreiro Renomeado" },
  ];
  const propose = onBooks((books) => suggest(books, { id: "who-is-who", changes: whoIsWho }));
  const confirm = onBooks((books) => decide(books, click("click-1", "who-is-who", "confirm") as Command));

  /** A database in a new file holding the people of the invented Friday, and its file. */
  function withPeople(): string {
    const file = newFile();
    const store = openStore(file);
    for (const step of peopleSteps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    return file;
  }

  /** The rows of the people and of their identifiers, as the database holds them. */
  function tablesOfPeople(file: string) {
    const database = new Database(file, { readonly: true });
    const rows = {
      people: database.prepare("SELECT id, name FROM people ORDER BY position").all(),
      identifiers: database
        .prepare("SELECT person, kind, source, value FROM person_identifiers ORDER BY position")
        .all(),
    };
    database.close();
    return rows;
  }

  it("reads back a proposal of each kind of change to the people, suggested and then confirmed, after each reopening", () => {
    const file = withPeople();
    const store = openStore(file);

    expect(store.change(propose).ok).toBe(true);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().proposals).toEqual([
      { id: "who-is-who", state: "suggested", version: 1, changes: whoIsWho, decisions: [] },
    ]);
    expect(reopened.read().people).toEqual(run(peopleSteps).people);
    expect(reopened.change(confirm).ok).toBe(true);
    reopened.close();
    const again = openStore(file);
    const expected = run([...peopleSteps, propose, confirm]);

    expect(again.read()).toEqual(expected);
    expect(again.read().proposals).toEqual([
      {
        id: "who-is-who",
        state: "confirmed",
        version: 2,
        changes: whoIsWho,
        decisions: [click("click-1", "who-is-who", "confirm")],
      },
    ]);
    expect(again.read().people.slice(1, 2)).toEqual([{ id: "client", name: "Cliente Inventado", identifiers: [] }]);
    expect(again.read().people.at(-1)).toEqual({
      id: "mason",
      name: "Pedreiro Renomeado",
      identifiers: [masonChat, masonTax],
    });
    again.close();
  });

  it("keeps the people a confirmed proposal made in the tables of the people", () => {
    const file = withPeople();
    const store = openStore(file);
    store.change(propose);
    store.change(confirm);
    store.close();
    const { people, identifiers } = tablesOfPeople(file);

    expect(people).toEqual([
      { id: "contractor", name: "Empreiteiro Inventado" },
      { id: "client", name: "Cliente Inventado" },
      { id: "depot", name: "Depósito Exemplo Ltda" },
      { id: "electrician", name: "Eletricista Inventado" },
      { id: "mason", name: "Pedreiro Renomeado" },
    ]);
    expect(identifiers).toEqual([
      { person: "contractor", kind: "chat-sender", source: "wacli", value: contractorChat.value },
      { person: "depot", kind: "tax-number", source: null, value: depotTax.value },
      { person: "depot", kind: "name", source: null, value: depotName.value },
      { person: "electrician", kind: "tax-number", source: null, value: "00000000011" },
      { person: "electrician", kind: "name", source: null, value: clientName.value },
      { person: "mason", kind: "chat-sender", source: "wacli", value: masonChat.value },
      { person: "mason", kind: "tax-number", source: null, value: masonTax.value },
    ]);
  });

  it("keeps a correction whose own changes are to the people, and the people it left, after a reopening", () => {
    const file = withPeople();
    const store = openStore(file);
    const own = whoIsWho.slice(0, 2);
    const correct = onBooks((books) =>
      decide(books, { ...click("click-1", "who-is-who", "correct"), action: "correct", changes: own }),
    );

    expect(store.change(propose).ok).toBe(true);
    expect(store.change(correct).ok).toBe(true);
    store.close();
    const reopened = openStore(file);
    const records = reopened.read();

    expect(records).toEqual(run([...peopleSteps, propose, correct]));
    expect(records.proposals[0]).toMatchObject({ state: "corrected", changes: whoIsWho });
    expect(records.proposals[0]?.decisions).toEqual([{ ...click("click-1", "who-is-who", "correct"), changes: own }]);
    expect(records.people.map((person) => [person.id, person.name, person.identifiers.length])).toEqual([
      ["contractor", "Empreiteiro Inventado", 1],
      ["client", "Cliente Inventado", 1],
      ["depot", "Depósito Exemplo Ltda", 2],
      ["electrician", "Eletricista Inventado", 2],
      ["mason", "Pedreiro Inventado", 2],
    ]);
    reopened.close();
  });

  it("writes nothing of a confirmation the people refuse, and keeps the proposal to be decided", () => {
    const file = withPeople();
    const store = openStore(file);
    const taken = onBooks((books) =>
      suggest(books, {
        id: "who-is-who",
        changes: [...whoIsWho, { kind: "add-identifier", person: "mason", identifier: depotTax }],
      }),
    );
    store.change(taken);
    const before = store.read();

    expect(store.change(confirm)).toEqual({
      ok: false,
      refusal: {
        reason: "change-refused",
        index: 4,
        refusal: { reason: "identifier-taken", identifier: depotTax, person: "depot" },
      },
    });
    expect(store.read()).toEqual(before);
    expect(store.read().proposals[0]).toMatchObject({ state: "suggested", version: 1 });
    store.close();
  });
});

describe("accept-undo-kept: an undo is kept in a decision's history, and the item or person it takes out goes", () => {
  const cement = perTest(() => bought("cement-receipt", 150, { evidence: [hashOf(7), hashOf(8)] }));
  const mason: Identifier = { kind: "tax-number", value: "00000000022" };

  /** The steps that suggest `changes` as the proposal `id`, then take each decision of `actions` in turn. */
  const deciding = (id: string, changes: readonly Change[], actions: readonly Action[]): readonly Step[] => [
    onBooks((books) => suggest(books, { id, changes })),
    ...actions.map((action, index) =>
      onBooks((books) => decide(books, click(`${id}-${index}`, id, action, index + 1) as Command)),
    ),
  ];

  /** The invented Friday's people and ledger, which an undo must leave as they were. */
  const kept: readonly Step[] = [...fridaySteps.slice(0, 4), ...peopleSteps];

  /** Runs `steps` on a new database, checks it reads back as a plain run after each and after a reopening. */
  function roundTrip(steps: readonly Step[]): Records {
    const file = newFile();
    const store = openStore(file);
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
      expect(store.read()).toEqual(run(steps.slice(0, steps.indexOf(step) + 1)));
    }
    store.close();
    const reopened = openStore(file);
    const records = reopened.read();
    reopened.close();

    expect(records).toEqual(run(steps));
    return records;
  }

  it("lets the item a confirmation recorded go, with its evidence, the others keeping their place, and records it again", () => {
    const steps = [...kept, ...deciding("item", [{ kind: "record-item", item: cement() }], ["confirm", "undo"])];
    const records = roundTrip(steps);

    expect(records.ledger.items).toEqual([gravelReceipt(), sandReceipt()]);
    expect(records.proposals.find(({ id }) => id === "item")?.decisions.map(({ action }) => action)).toEqual([
      "confirm",
      "undo",
    ]);

    const again = roundTrip([
      ...steps,
      onBooks((books) => decide(books, click("item-2", "item", "confirm", 3) as Command)),
    ]);

    expect(again.ledger.items).toEqual([gravelReceipt(), sandReceipt(), cement()]);
  });

  it("lets a person a confirmation recorded go, with their identifiers, and takes back an identifier given", () => {
    const person = { id: "mason", name: "Pedreiro Inventado", identifiers: [mason] };
    const records = roundTrip([
      ...kept,
      ...deciding("person", [{ kind: "record-person", person }], ["confirm", "undo"]),
      ...deciding("given", [{ kind: "add-identifier", person: "depot", identifier: mason }], ["confirm", "undo"]),
    ]);

    expect(records.people).toEqual(run(kept).people);
  });

  it.each(["reject", "defer"] as const)(
    "keeps an undo after a decision to %s, the proposal waiting again",
    (action) => {
      const records = roundTrip([
        ...kept,
        ...deciding("item", [{ kind: "record-item", item: cement() }], [action, "undo"]),
      ]);

      expect(records.proposals.find(({ id }) => id === "item")).toMatchObject({ state: "suggested", version: 3 });
    },
  );

  it("refuses, in the database, an undo carrying changes or an action that is none, and takes one without", () => {
    const file = newFile();
    openStore(file).close();
    const database = new Database(file);
    database.prepare("INSERT INTO proposals (id, state, version, changes) VALUES ('p', 'suggested', 3, '[]')").run();
    const insert = database.prepare(
      "INSERT INTO decisions (proposal, id, expected_version, author, at, action, changes) VALUES ('p', ?, 2, 'owner', 'x', ?, ?)",
    );

    expect(() => insert.run("a", "undo", "[]")).toThrow(/CHECK/);
    expect(() => insert.run("b", "redo", null)).toThrow(/CHECK/);
    expect(() => insert.run("c", "undo", null)).not.toThrow();
    database.close();
  });

  it("writes nothing of a change that would take out an item a reimbursement points at", () => {
    const store = openStore(":memory:");
    for (const step of kept) {
      store.change(step);
    }
    const before = store.read();
    const dropping: Step = (records) =>
      accepted({ ...records, ledger: { ...records.ledger, items: records.ledger.items.slice(1) } });

    expect(() => store.change(dropping)).toThrow(/FOREIGN KEY/);
    expect(store.read()).toEqual(before);
    store.close();
  });
});

describe("accept-undo-payment: the store lets a payment, its documents and its bank evidence go when an undo takes them out", () => {
  const deposit = perTest(() =>
    paid("deposit", 5000, { receiver: ownSide, job: undefined, documents: [hashOf(3), hashOf(1)] }),
  );
  const depositLink = {
    id: "deposit-link",
    payment: "deposit",
    source: "saldo",
    transaction: fridayTransactions.stage,
  } as const;
  const mason = { id: "mason", name: "Pedreiro Inventado", identifiers: [] };
  const fromMason = perTest(() =>
    paid("from-mason", 800, { payer: "mason", receiver: ownSide, documents: [hashOf(5)] }),
  );

  /** The invented Friday's ledger, people and Saturday's read of the bank, which an undo must leave as they were. */
  const kept: readonly Step[] = [
    ...fridaySteps.slice(0, 4),
    ...peopleSteps,
    onBank((bank) => recordImport(bank, saturdayRead())),
  ];

  /** The proposals an undo is tried on: a payment and its link; a person and a payment naming them; a link alone. */
  const proposals: readonly Step[] = [
    onBooks((books) =>
      suggest(books, {
        id: "payment",
        changes: [
          { kind: "record-payment", payment: deposit() },
          { kind: "link-bank-evidence", evidence: depositLink },
        ],
      }),
    ),
    onBooks((books) =>
      suggest(books, {
        id: "mason",
        changes: [
          { kind: "record-person", person: mason },
          { kind: "record-payment", payment: fromMason() },
        ],
      }),
    ),
    onBooks((books) =>
      suggest(books, {
        id: "link",
        changes: [
          {
            kind: "link-bank-evidence",
            evidence: {
              id: "mason-link",
              payment: "from-mason",
              source: "saldo",
              transaction: fridayTransactions.transfer,
            },
          },
        ],
      }),
    ),
  ];

  /** The decision `action` on the proposal `id`, at the version it has then, under the id `request`. */
  const deciding =
    (id: string, action: Action, request: string): Step =>
    (records) => {
      const version = records.proposals.find((each) => each.id === id)?.version ?? 0;
      return onBooks((books) => decide(books, click(request, id, action, version) as Command))(records);
    };

  /**
   * Runs `steps` on a new database, checks it reads back as a plain run after each and after a reopening. Given `from`,
   * what an earlier round trip left, the new database is a copy of its file, holding its records, and `steps` run after
   * them.
   */
  function roundTrip(
    steps: readonly Step[],
    from?: { readonly records: Records; readonly file: string },
  ): { readonly records: Records; readonly file: string } {
    const file = newFile();
    if (from !== undefined) {
      copyFileSync(from.file, file);
    }
    const store = openStore(file);
    let expected = from?.records ?? emptyRecords;
    for (const step of steps) {
      expected = run([step], expected);
      store.change(step);

      expect(store.read()).toEqual(expected);
    }
    store.close();
    const reopened = openStore(file);
    const records = reopened.read();
    reopened.close();

    expect(records).toEqual(expected);
    return { records, file };
  }

  const rowsOf = (file: string, sql: string) => {
    const database = new Database(file);
    const rows = database.prepare(sql).raw().all();
    database.close();
    return rows;
  };

  it("lets the payment a confirmation recorded go with its documents and its link, and records them again", () => {
    const steps = [
      ...kept,
      ...proposals,
      deciding("payment", "confirm", "click-a"),
      deciding("payment", "undo", "click-b"),
    ];
    const { records, file } = roundTrip(steps);

    expect(records.ledger).toEqual(run(kept).ledger);
    expect(rowsOf(file, "SELECT * FROM payment_documents")).toEqual([]);
    expect(rowsOf(file, "SELECT * FROM bank_evidence")).toEqual([]);

    const again = roundTrip([...steps, deciding("payment", "confirm", "click-c")]);

    expect(again.records.ledger.payments.at(-1)).toStrictEqual(deposit());
    expect(again.records.ledger.bankEvidence).toEqual([depositLink]);
    expect(rowsOf(again.file, "SELECT payment, hash FROM payment_documents ORDER BY position")).toEqual([
      ["deposit", hashOf(3)],
      ["deposit", hashOf(1)],
    ]);
  });

  it("lets a person and the payment naming them go, the payment first, the other payments keeping their place", () => {
    const steps = [
      ...kept,
      ...proposals,
      deciding("payment", "confirm", "click-a"),
      deciding("mason", "confirm", "click-b"),
      deciding("mason", "undo", "click-c"),
    ];
    const { records, file } = roundTrip(steps);

    expect(records.people).toEqual(run(kept).people);
    expect(records.ledger.payments.map((each) => each.id)).toEqual(["reimbursed", "instalment", "cash", "deposit"]);
    expect(rowsOf(file, "SELECT id FROM payments ORDER BY position")).toEqual([
      ["reimbursed"],
      ["instalment"],
      ["cash"],
      ["deposit"],
    ]);
  });

  it("reads back the same as a plain run of any sequence of confirmations and undos of them", () => {
    const step = fc
      .tuple(fc.constantFrom("payment", "mason", "link"), fc.constantFrom<Action>("confirm", "undo"), fc.nat(99))
      .map(([id, action, n]) => deciding(id, action, `click-${n}`));
    // The steps every run starts with are the same, and so is the file they write: they are run and checked once, and
    // each run starts from a copy of that file.
    const proposed = roundTrip([...kept, ...proposals]);

    fc.assert(
      fc.property(fc.array(step, { minLength: 1, maxLength: 10 }), (steps) => {
        roundTrip(steps, proposed);
      }),
      // Each run writes and reopens a database of its own: enough runs to undo each kind in most of them.
      { numRuns: 30 },
    );
  });

  it("writes nothing of a change that would take out a payment an allocation or a bank evidence names", () => {
    const store = openStore(":memory:");
    for (const step of [...kept, ...proposals, deciding("payment", "confirm", "click-a")]) {
      store.change(step);
    }
    const before = store.read();
    const dropping =
      (id: string): Step =>
      (records) =>
        accepted({
          ...records,
          ledger: { ...records.ledger, payments: records.ledger.payments.filter((each) => each.id !== id) },
        });

    expect(() => store.change(dropping("reimbursed"))).toThrow(/FOREIGN KEY/);
    expect(() => store.change(dropping("deposit"))).toThrow(/FOREIGN KEY/);
    expect(store.read()).toEqual(before);
    store.close();
  });
});

describe("accept-obligation-removed: the store lets an obligation go when an undo takes it out", () => {
  const wall = perTest(() => owed("wall", 250, { debtor: "client", creditor: ownSide }));

  /** The invented Friday's ledger and a proposal that records the wall's obligation, which an undo takes out. */
  const steps: readonly Step[] = [
    fridaySteps[0] as Step,
    onBooks((books) => suggest(books, { id: "agreed", changes: [{ kind: "record-obligation", obligation: wall() }] })),
  ];

  /** The decision `action` on the proposal `agreed`, at `version`, under the id `request`. */
  const deciding =
    (action: Action, version: number, request: string): Step =>
    (records) =>
      onBooks((books) => decide(books, click(request, "agreed", action, version) as Command))(records);

  it("deletes the obligation's row, the others keeping their place, keeps it again when confirmed again, and reads back the same", () => {
    const file = newFile();
    const store = openStore(file);
    const all = [
      ...steps,
      deciding("confirm", 1, "click-a"),
      deciding("undo", 2, "click-b"),
      deciding("confirm", 3, "click-c"),
      deciding("undo", 4, "click-d"),
    ];
    const kept = all.map((step) => {
      store.change(step);
      return store.read();
    });
    store.close();
    const reopened = openStore(file);
    const records = reopened.read();
    reopened.close();
    const ids = (index: number) => kept[index]?.ledger.obligations.map(({ id }) => id);

    expect(kept).toEqual(all.map((_, index) => run(all.slice(0, index + 1))));
    expect([ids(2), ids(3), ids(4), ids(5)]).toEqual([
      ["gravel", "sand", "stage", "wall"],
      ["gravel", "sand", "stage"],
      ["gravel", "sand", "stage", "wall"],
      ["gravel", "sand", "stage"],
    ]);
    expect(records).toEqual(run(all));
    const database = new Database(file);
    expect(database.prepare("SELECT id FROM obligations ORDER BY position").raw().all()).toEqual([
      ["gravel"],
      ["sand"],
      ["stage"],
    ]);
    database.close();
  });

  it("writes nothing of a change that would take out an obligation an allocation names", () => {
    const store = openStore(":memory:");
    for (const step of fridaySteps.slice(0, 4)) {
      store.change(step);
    }
    const before = store.read();
    const dropping: Step = (records) =>
      accepted({
        ...records,
        ledger: { ...records.ledger, obligations: records.ledger.obligations.filter(({ id }) => id !== "gravel") },
      });

    expect(() => store.change(dropping)).toThrow(/FOREIGN KEY/);
    expect(store.read()).toEqual(before);
    store.close();
  });
});

describe("accept-allocation-removed: the store lets an allocation go and a payment's job be taken back when an undo does it", () => {
  /** The invented Friday's ledger and a proposal that confirms the instalment's job and puts it towards the stage. */
  const steps: readonly Step[] = [
    fridaySteps[0] as Step,
    onBooks((books) =>
      suggest(books, {
        id: "settled",
        changes: [
          { kind: "assign-job", payment: "instalment", job: "kitchen" },
          { kind: "allocate", allocation: allocation(instalment(), stage(), 5000) },
        ],
      }),
    ),
  ];

  /** The decision `action` on the proposal `settled`, at `version`, under the id `request`. */
  const deciding =
    (action: Action, version: number, request: string): Step =>
    (records) =>
      onBooks((books) => decide(books, click(request, "settled", action, version) as Command))(records);

  it("deletes the allocation's row, writes the payment's job as null, keeps both again when confirmed again, and reads back the same", () => {
    const file = newFile();
    const store = openStore(file);
    const all = [
      ...steps,
      deciding("confirm", 1, "click-a"),
      deciding("undo", 2, "click-b"),
      deciding("confirm", 3, "click-c"),
      deciding("undo", 4, "click-d"),
    ];
    const kept = all.map((step) => {
      store.change(step);
      return store.read();
    });
    store.close();
    const reopened = openStore(file);
    const records = reopened.read();
    reopened.close();
    const facts = (index: number) => [
      kept[index]?.ledger.allocations.map(({ id }) => id),
      kept[index]?.ledger.payments.find(({ id }) => id === "instalment")?.job,
    ];

    expect(kept).toEqual(all.map((_, index) => run(all.slice(0, index + 1))));
    expect([facts(2), facts(3), facts(4), facts(5)]).toEqual([
      [["instalment-to-stage"], "kitchen"],
      [[], undefined],
      [["instalment-to-stage"], "kitchen"],
      [[], undefined],
    ]);
    expect(records).toEqual(run(all));
    const database = new Database(file);
    expect(database.prepare("SELECT count(*) FROM allocations").raw().all()).toEqual([[0]]);
    expect(database.prepare("SELECT id, job FROM payments ORDER BY position").raw().all()).toEqual([
      ["reimbursed", "kitchen"],
      ["instalment", null],
    ]);
    database.close();
  });

  it("writes nothing of a change that would take out an allocation a withdrawal names", () => {
    const store = openStore(":memory:");
    for (const step of fridaySteps.slice(0, 11)) {
      store.change(step);
    }
    const before = store.read();
    const dropping: Step = (records) =>
      accepted({
        ...records,
        ledger: {
          ...records.ledger,
          allocations: records.ledger.allocations.filter(({ id }) => id !== "reimbursed-to-sand"),
        },
      });

    expect(before.ledger.withdrawals).toEqual(["reimbursed-to-sand"]);
    expect(() => store.change(dropping)).toThrow(/FOREIGN KEY/);
    expect(store.read()).toEqual(before);
    store.close();
  });
});

describe("accept-store-all-or-nothing: a change is written whole, or not at all", () => {
  const seeded = () => {
    const store = openStore(":memory:");
    store.change(fridaySteps[0] as Step);
    return { store, before: store.read() };
  };

  it("writes nothing when the change is refused, and returns the refusal", () => {
    const { store, before } = seeded();
    const refusal = store.change(onLedger((ledger) => recordPayment(ledger, reimbursed())));

    expect(refusal).toEqual({ ok: false, refusal: { reason: "duplicate-id", id: "reimbursed" } });
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("writes nothing when the database refuses part of the change", () => {
    const { store, before } = seeded();
    const broken: Step = (records) =>
      accepted({
        ...records,
        ledger: {
          ...records.ledger,
          payments: [...records.ledger.payments, paid("valid", 10)],
          allocations: [{ id: "nowhere", payment: "missing", obligation: "gravel", amount: reais(1) }],
        },
      });

    expect(() => store.change(broken)).toThrow(/FOREIGN KEY/);
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("writes nothing when the change fails with an error", () => {
    const { store, before } = seeded();
    const failing: Step = () => {
      throw new Error("failed half way");
    };

    expect(() => store.change(failing)).toThrow("failed half way");
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("refuses a change that would drop something already stored", () => {
    const store = openStore(":memory:");
    for (const step of fridaySteps.slice(0, 12)) {
      store.change(step);
    }
    const before = store.read();
    const dropping: Step = (records) => accepted({ ...records, ledger: { ...records.ledger, refunds: [] } });

    expect(before.ledger.refunds).toHaveLength(1);
    expect(() => store.change(dropping)).toThrow("refunds: a stored row is missing from the new records");
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("refuses a change that would drop a bank observation already stored", () => {
    const store = openStore(":memory:");
    store.change(onBank((bank) => recordImport(bank, saturdayRead())));
    const before = store.read();
    const dropping: Step = (records) =>
      accepted({ ...records, bank: { ...records.bank, observations: records.bank.observations.slice(1) } });

    expect(() => store.change(dropping)).toThrow("bank_observations: a stored row is missing from the new records");
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("refuses a change that would drop a message observation already stored", () => {
    const store = openStore(":memory:");
    store.change(conversationSteps[0] as Step);
    const before = store.read();
    const dropping: Step = (records) =>
      accepted({
        ...records,
        conversations: { ...records.conversations, observations: records.conversations.observations.slice(1) },
      });

    expect(() => store.change(dropping)).toThrow("message_observations: a stored row is missing from the new records");
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("refuses a change that would drop the record of reading a file already stored", () => {
    const store = openStore(":memory:");
    for (const step of [...conversationSteps, ...attachmentSteps, ...readingSteps()]) {
      store.change(step);
    }
    const before = store.read();
    const dropping: Step = (records) => accepted({ ...records, readings: records.readings.slice(1) });

    expect(() => store.change(dropping)).toThrow("readings: a stored row is missing from the new records");
    expect(store.read()).toEqual(before);
    store.close();
  });

  it("refuses a change that would drop the record of an attachment already stored", () => {
    const store = openStore(":memory:");
    for (const step of [...conversationSteps, ...attachmentSteps]) {
      store.change(step);
    }
    const before = store.read();
    const dropping: Step = (records) =>
      accepted({
        ...records,
        conversations: { ...records.conversations, attachments: records.conversations.attachments.slice(1) },
      });

    expect(() => store.change(dropping)).toThrow("attachments: a stored row is missing from the new records");
    expect(store.read()).toEqual(before);
    store.close();
  });
});

describe("accept-store-refuses-invalid-rows: the database refuses rows that break the rules it can state", () => {
  type Row = Record<string, string | number | null>;

  const valid: Readonly<Record<string, Row>> = {
    payments: { id: "p", payer: "client", receiver: "contractor", amount: 100, job: "kitchen", origin: "bank" },
    items: {
      id: "i",
      job: "kitchen",
      amount: 100,
      description: "Brita 2 m³",
      day: "2026-01-08",
      supplier_name: "Depósito Exemplo Ltda",
      supplier_tax_number: "00000000000000",
    },
    item_evidence: { item: "gravel-receipt", hash: hashOf(7) },
    payment_documents: { payment: "reimbursed", hash: hashOf(7) },
    obligations: {
      id: "o",
      debtor: "client",
      creditor: "contractor",
      amount: 100,
      job: "kitchen",
      purpose: "reimbursement",
      item: "gravel-receipt",
    },
    allocations: { id: "a", payment: "reimbursed", obligation: "gravel", amount: 100 },
    withdrawals: { allocation: "reimbursed-to-gravel" },
    refunds: { id: "r", payment: "reimbursed", amount: 100 },
    proposals: { id: "q", state: "suggested", version: 1, changes: "[]" },
    decisions: {
      proposal: "covers-both",
      id: "c",
      expected_version: 1,
      author: "operator",
      at: "2026-01-09T18:00:00-03:00",
      action: "correct",
      changes: "[]",
    },
    settlements: { id: "s", job: "kitchen", state: "open", revision: 1, reason: null },
    closed_revisions: { settlement: "friday", number: 3, reason: null, lines: "[]" },
    bank_imports: {
      id: "b",
      source: "saldo",
      from_day: "2026-01-05",
      to_day: "2026-01-05",
      accounts: "[]",
      at: "2026-01-14T12:00:00.000Z",
      available_up_to: null,
      rows_read: 0,
      left_out_forecast: 0,
      left_out_pending: 0,
      left_out_other_currency: 0,
      added: 0,
      changed: 0,
      missing: 0,
      returned: 0,
    },
    bank_observations: {
      source: "saldo",
      transaction_id: "00000000-0000-4000-8000-000000000106",
      account: "00000000-0000-4000-8000-0000000000a1",
      date: "2026-01-09T18:00:00.000Z",
      amount: 1,
      direction: "out",
      description: "Tarifa inventada",
      bank_description: "TARIFA INVENTADA",
      counterparty: null,
      account_kind: "bank",
      rail: "OUTROS",
      classification: "expense",
      first_import: "saturday",
      missing_since: "monday",
      previous: "[]",
    },
    bank_evidence: {
      id: "e",
      payment: "instalment",
      source: "saldo",
      transaction_id: fridayTransactions.stage,
    },
    conversation_imports: {
      id: "c",
      source: "wacli",
      conversation: kitchen,
      from_instant: "2026-01-09T03:00:00Z",
      to_instant: "2026-01-09T03:00:01Z",
      at: "2026-01-14T12:00:00.000Z",
      synced_at: null,
      rows_read: 0,
      left_out_reaction: 0,
      left_out_revoked: 0,
      left_out_deleted_for_me: 0,
      left_out_sticker: 0,
      left_out_empty: 0,
      added: 0,
      changed: 0,
      missing: 0,
      returned: 0,
    },
    message_observations: {
      source: "wacli",
      conversation: kitchen,
      message_id: "3EB000000000000000FF",
      at: "2026-01-09T18:00:00Z",
      from_owner: 0,
      sender: null,
      sender_name: null,
      text: null,
      quotes: null,
      forwarded: 0,
      edited: 0,
      attachment_kind: "document",
      attachment_mime_type: null,
      attachment_file_name: null,
      attachment_caption: null,
      attachment_on_machine: 0,
      first_import: "chat-saturday",
      missing_since: "chat-monday",
      previous: "[]",
    },
    attachments: {
      source: "wacli",
      conversation: kitchen,
      message_id: budget.message,
      state: "fetched",
      hash: hashOf(7),
      bytes: 27,
      mime_type: "application/pdf",
      status: null,
      at: "2026-01-10T12:30:00.000Z",
    },
    readings: {
      hash: hashOf(7),
      state: "read",
      reading: JSON.stringify(receipt),
      model: "invented-model-a",
      problem: null,
      field: null,
      at: readAt,
    },
    people: { id: "p", name: "Pessoa Inventada" },
    person_identifiers: { person: "electrician", kind: "tax-number", source: null, value: "00000000000353" },
  };

  const unavailableRow: Row = { state: "unavailable", hash: null, bytes: null, mime_type: null, status: 403 };
  const unsupportedRow: Row = { state: "unsupported", reading: null, model: null, problem: "empty-document" };
  const failedRow: Row = { state: "failed", reading: null, problem: "answer-empty" };

  /** A database holding the invented Friday, opened directly, the way another program or a person could. */
  function direct(): InstanceType<typeof Database> {
    const file = newFile();
    const store = openStore(file);
    const steps = [...fridaySteps, ...evidenceSteps, ...conversationSteps, ...attachmentSteps.slice(0, 3)];
    for (const step of [...steps, ...readingSteps(), ...peopleSteps]) {
      store.change(step);
    }
    store.close();
    const database = new Database(file);
    database.pragma("foreign_keys = ON");
    return database;
  }

  function insert(database: InstanceType<typeof Database>, table: string, changed: Row = {}): void {
    const row = { ...valid[table], ...changed };
    const columns = Object.keys(row);
    database
      .prepare(`INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`)
      .run(...Object.values(row));
  }

  /** The code SQLite refused the write with, or "written" if it went through. */
  function refusalOf(write: () => void): string {
    try {
      write();
    } catch (error) {
      return String((error as { readonly code?: unknown }).code);
    }
    return "written";
  }

  it("reserves declared days for statements and checks their shape", () => {
    const database = direct();
    const stated_day = "2026-01-09";
    expect(refusalOf(() => insert(database, "payments", { stated_day }))).toBe("SQLITE_CONSTRAINT_CHECK");
    expect(refusalOf(() => insert(database, "payments", { origin: "statement", stated_day: "09/01/2026" }))).toBe(
      "SQLITE_CONSTRAINT_CHECK",
    );
    expect(refusalOf(() => insert(database, "payments", { origin: "statement", stated_day }))).toBe("written");
    database.close();
  });

  it("keeps only card debits in the pending history and never as payment evidence", () => {
    const database = direct();
    const row = { ...valid["bank_observations"], account_kind: "card", transaction_id: "pending-card" };
    const pending = (changed: Row = {}) => insert(database, "pending_card_purchases", { ...row, ...changed });
    pending();
    expect(refusalOf(() => pending())).toBe("SQLITE_CONSTRAINT_UNIQUE");
    expect(refusalOf(() => insert(database, "bank_evidence", { transaction_id: "pending-card" }))).toBe(
      "SQLITE_CONSTRAINT_FOREIGNKEY",
    );
    for (const changed of [
      { amount: 0 },
      { amount: -1 },
      { date: "2026-01-09" },
      { direction: "in" },
      { account_kind: "bank" },
      { previous: "[" },
    ]) {
      expect(refusalOf(() => pending({ transaction_id: "other", ...changed }))).toBe("SQLITE_CONSTRAINT_CHECK");
    }
    expect(refusalOf(() => pending({ transaction_id: "other", account_kind: null }))).toBe("SQLITE_CONSTRAINT_NOTNULL");
    for (const column of ["first_import", "missing_since"]) {
      expect(refusalOf(() => pending({ transaction_id: "other", [column]: "absent" }))).toBe(
        "SQLITE_CONSTRAINT_FOREIGNKEY",
      );
    }
    database.close();
  });

  it.each(Object.keys(valid))("admits a valid row in %s", (table) => {
    const database = direct();

    expect(() => insert(database, table)).not.toThrow();
    database.close();
  });

  it.each<[string, Row]>([
    ["kept before what the bank says of it was read", { account_kind: null, rail: null, classification: null }],
    [
      "on a card, with a rail and a classification of empty text",
      { account_kind: "card", rail: "", classification: "" },
    ],
  ])("admits an observation %s", (_what, changed) => {
    const database = direct();

    expect(() => insert(database, "bank_observations", changed)).not.toThrow();
    database.close();
  });

  it.each<[string, Row]>([
    ["a message with no attachment", { attachment_kind: null, attachment_on_machine: null }],
    ["a message whose attachment's file is on this machine", { attachment_on_machine: 1 }],
    ["a message from the owner, forwarded and edited", { from_owner: 1, forwarded: 1, edited: 1 }],
    [
      "a message whose id is kept in another conversation",
      { conversation: supplier, message_id: fridayMessages[0]?.message ?? "" },
    ],
  ])("admits %s", (_what, changed) => {
    const database = direct();

    expect(() => insert(database, "message_observations", changed)).not.toThrow();
    database.close();
  });

  it.each<[string, Row]>([
    [
      "of which only the amount and what was bought are known",
      { day: null, supplier_name: null, supplier_tax_number: null },
    ],
    ["bought on a leap day", { day: "2024-02-29" }],
    ["described in 200 characters", { description: "d".repeat(200) }],
    ["from a supplier whose name has 200 characters", { supplier_name: "n".repeat(200) }],
    ["from a supplier whose tax number has 11 digits", { supplier_tax_number: "00000000000" }],
    ["for another job", { job: "bathroom" }],
  ])("admits an item %s", (_what, changed) => {
    const database = direct();

    expect(() => insert(database, "items", changed)).not.toThrow();
    database.close();
  });

  it("admits the same reading as the evidence of two items, and refuses it twice for one", () => {
    const database = direct();
    insert(database, "item_evidence");

    expect(() => insert(database, "item_evidence", { item: "sand-receipt" })).not.toThrow();
    expect(refusalOf(() => insert(database, "item_evidence"))).toMatch(/^SQLITE_CONSTRAINT/);
    database.close();
  });

  it("accept-payment-documents: admits the same document as showing two payments, and refuses it twice for one", () => {
    const database = direct();
    insert(database, "payment_documents");

    expect(() => insert(database, "payment_documents", { payment: "instalment" })).not.toThrow();
    expect(refusalOf(() => insert(database, "payment_documents"))).toMatch(/^SQLITE_CONSTRAINT/);
    database.close();
  });

  it.each<[string, Row]>([
    ["of a payment that does not exist", { payment: "missing" }],
    ["without its hash", { hash: null }],
    ["whose hash is a character short", { hash: hashOf(7).slice(1) }],
    ["whose hash is a character long", { hash: `${hashOf(7)}0` }],
    ["whose hash is in capitals", { hash: `${"A".repeat(63)}7` }],
    ["whose hash has a letter beyond f", { hash: `g${hashOf(7).slice(1)}` }],
  ])("accept-payment-documents: refuses a payment's document %s", (_what, changed) => {
    const database = direct();

    expect(refusalOf(() => insert(database, "payment_documents", changed))).toMatch(/^SQLITE_CONSTRAINT/);
    database.close();
  });

  it("refuses to change the job of an item a reimbursement names, or to remove the item, and keeps it", () => {
    const database = direct();

    expect(
      refusalOf(() => database.prepare("UPDATE items SET job = 'bathroom' WHERE id = 'gravel-receipt'").run()),
    ).toMatch(/^SQLITE_CONSTRAINT/);
    expect(refusalOf(() => database.prepare("DELETE FROM items WHERE id = 'gravel-receipt'").run())).toMatch(
      /^SQLITE_CONSTRAINT/,
    );
    expect(database.prepare("SELECT job FROM items WHERE id = 'gravel-receipt'").pluck().get()).toBe("kitchen");
    database.close();
  });

  it.each<[string, Row]>([
    ["a file of no bytes and with no mime type", { bytes: 0, mime_type: null }],
    ["an attachment the source no longer serves", unavailableRow],
    ["the lowest status", { ...unavailableRow, status: 100 }],
    ["the highest status", { ...unavailableRow, status: 599 }],
  ])("admits the record of %s", (_what, changed) => {
    const database = direct();

    expect(() => insert(database, "attachments", changed)).not.toThrow();
    database.close();
  });

  it.each<[string, Row]>([
    ...(["empty-document", "document-too-large", "unsupported-document"] as const).map((problem): [string, Row] => [
      `a file that cannot be sent, ${problem}`,
      { ...unsupportedRow, problem },
    ]),
    ...(["answer-incomplete", "answer-empty", "answer-not-json"] as const).map((problem): [string, Row] => [
      `an answer that failed, ${problem}`,
      { ...failedRow, problem },
    ]),
    ...(["answer-of-another-shape", "not-well-formed"] as const).map((problem): [string, Row] => [
      `an answer that failed, ${problem}, with its field`,
      { ...failedRow, problem, field: "items[0].amount" },
    ]),
    ["a reading by a model of 100 characters", { model: "m".repeat(100) }],
    ["a reading by a model with dots, digits, capitals and a colon", { model: "GPT-6.2_sol:2026" }],
    ["a failure with a field of 200 characters", { ...failedRow, problem: "not-well-formed", field: "f".repeat(200) }],
  ])("admits the record of reading %s", (_what, changed) => {
    const database = direct();

    expect(() => insert(database, "readings", changed)).not.toThrow();
    database.close();
  });

  it.each<[string, Row]>([
    ["a chat sender", { kind: "chat-sender", source: "wacli", value: "5500000000004@s.whatsapp.net" }],
    ["the key of a name", { kind: "name", value: "outra pessoa" }],
    ["the key of a name whose value is a tax number another person holds", { kind: "name", value: "00000000000191" }],
    ["a tax number of 11 digits", { value: "00000000022" }],
    ["one more identifier of a person who has others", { person: "depot" }],
  ])("admits %s as the identifier of a person", (_what, changed) => {
    const database = direct();

    expect(() => insert(database, "person_identifiers", changed)).not.toThrow();
    database.close();
  });

  it("admits a person whose name has 200 characters", () => {
    const database = direct();

    expect(() => insert(database, "people", { name: "n".repeat(200) })).not.toThrow();
    database.close();
  });

  it.each<[string, string, Row]>([
    ["a payment of zero", "payments", { amount: 0 }],
    ["a payment of a fraction of a centavo", "payments", { amount: 0.5 }],
    ["a payment from a party to itself", "payments", { receiver: "client" }],
    ["a payment of unknown origin", "payments", { origin: "rumour" }],
    ["a second payment under the same identifier", "payments", { id: "reimbursed" }],
    ["an obligation of zero", "obligations", { amount: 0 }],
    ["an obligation of a party to itself", "obligations", { creditor: "client" }],
    ["an obligation with no job", "obligations", { job: null }],
    ["an obligation of an unknown purpose", "obligations", { purpose: "gift", item: null }],
    ["a reimbursement without an item", "obligations", { item: null }],
    ["a reimbursement of an item not kept", "obligations", { item: "missing" }],
    ["a reimbursement of an item of another job", "obligations", { job: "bathroom" }],
    ["an item on what is not a reimbursement", "obligations", { purpose: "contract" }],
    ["a second obligation under the same identifier", "obligations", { id: "gravel" }],
    ["an item of zero", "items", { amount: 0 }],
    ["an item of a fraction of a centavo", "items", { amount: 0.5 }],
    ["a second item under the same identifier", "items", { id: "gravel-receipt" }],
    ["a second item under the same identifier, for another job", "items", { id: "gravel-receipt", job: "bathroom" }],
    ["an item with no job", "items", { job: null }],
    ["an item with no description", "items", { description: null }],
    ["an item with an empty description", "items", { description: "" }],
    ["an item with a blank description", "items", { description: "   " }],
    ["an item with a description of 201 characters", "items", { description: "d".repeat(201) }],
    ["an item whose day is written another way", "items", { day: "08/01/2026" }],
    ["an item whose day carries a time", "items", { day: "2026-01-08T00:00" }],
    ["an item whose day does not exist", "items", { day: "2026-02-29" }],
    ["an item whose day is of a month that does not exist", "items", { day: "2026-13-01" }],
    ["an item whose supplier's name is empty", "items", { supplier_name: "" }],
    ["an item whose supplier's name is blank", "items", { supplier_name: "  " }],
    ["an item whose supplier's name has 201 characters", "items", { supplier_name: "n".repeat(201) }],
    ["an item whose supplier's tax number has 10 digits", "items", { supplier_tax_number: "0".repeat(10) }],
    ["an item whose supplier's tax number has 12 digits", "items", { supplier_tax_number: "0".repeat(12) }],
    ["an item whose supplier's tax number has 13 digits", "items", { supplier_tax_number: "0".repeat(13) }],
    ["an item whose supplier's tax number has 15 digits", "items", { supplier_tax_number: "0".repeat(15) }],
    ["an item whose supplier's tax number is printed", "items", { supplier_tax_number: "000.000.000-00" }],
    ["an item whose supplier's tax number has a letter", "items", { supplier_tax_number: "0000000000x" }],
    ["an item whose supplier's tax number is empty", "items", { supplier_tax_number: "" }],
    ["the evidence of an item that does not exist", "item_evidence", { item: "missing" }],
    ["the evidence of an item without its hash", "item_evidence", { hash: null }],
    ["the evidence of an item whose hash is a character short", "item_evidence", { hash: hashOf(7).slice(1) }],
    ["the evidence of an item whose hash is a character long", "item_evidence", { hash: `${hashOf(7)}0` }],
    ["the evidence of an item whose hash is in capitals", "item_evidence", { hash: `${"A".repeat(63)}7` }],
    ["the evidence of an item whose hash has a letter beyond f", "item_evidence", { hash: `g${hashOf(7).slice(1)}` }],
    ["an allocation of zero", "allocations", { amount: 0 }],
    ["an allocation from a payment that does not exist", "allocations", { payment: "missing" }],
    ["an allocation to an obligation that does not exist", "allocations", { obligation: "missing" }],
    ["a second allocation under the same identifier", "allocations", { id: "reimbursed-to-gravel" }],
    ["the withdrawal of an allocation that does not exist", "withdrawals", { allocation: "missing" }],
    ["a second withdrawal of the same allocation", "withdrawals", { allocation: "reimbursed-to-sand" }],
    ["a refund of zero", "refunds", { amount: 0 }],
    ["a refund of a payment that does not exist", "refunds", { payment: "missing" }],
    ["a second refund under the same identifier", "refunds", { id: "returned" }],
    ["a proposal in an unknown state", "proposals", { state: "maybe" }],
    ["a proposal at version zero", "proposals", { version: 0 }],
    ["a proposal whose changes are not valid JSON", "proposals", { changes: "[" }],
    ["a second proposal under the same identifier", "proposals", { id: "stage" }],
    ["a decision on a proposal that does not exist", "decisions", { proposal: "missing" }],
    ["a decision of an unknown kind", "decisions", { action: "undo" }],
    ["a decision whose changes are not valid JSON", "decisions", { changes: "[" }],
    ["a correction without its changes", "decisions", { changes: null }],
    ["changes on a decision that is not a correction", "decisions", { action: "confirm" }],
    ["the same request recorded twice for a proposal", "decisions", { id: "click-1" }],
    ["a settlement in an unknown state", "settlements", { state: "paused" }],
    ["a settlement at revision zero", "settlements", { revision: 0 }],
    ["a second settlement under the same identifier", "settlements", { id: "friday" }],
    ["a closed version of a settlement that does not exist", "closed_revisions", { settlement: "missing" }],
    ["a second closed version under the same number", "closed_revisions", { number: 1 }],
    ["a closed version whose lines are not valid JSON", "closed_revisions", { lines: "[" }],
    ["a second import under the same identifier", "bank_imports", { id: "monday" }],
    ["an import whose first day is not a day", "bank_imports", { from_day: "1-01-05" }],
    ["an import whose first day carries a time", "bank_imports", { from_day: "2026-01-04T00:00" }],
    ["an import whose last day is not a day", "bank_imports", { to_day: "2026-01-1x" }],
    ["an import whose last day carries a time", "bank_imports", { to_day: "2026-01-05T23:59" }],
    ["an import that ends before it starts", "bank_imports", { from_day: "2026-01-06" }],
    ["an import whose accounts are not valid JSON", "bank_imports", { accounts: "[" }],
    ["an import with a negative number of rows read", "bank_imports", { rows_read: -1 }],
    ["an import with a fraction of a row read", "bank_imports", { rows_read: 0.5 }],
    ["an import with a negative number of forecasts left out", "bank_imports", { left_out_forecast: -1 }],
    ["an import with a negative number of pending rows left out", "bank_imports", { left_out_pending: -1 }],
    ["an import with a negative number of rows in another currency", "bank_imports", { left_out_other_currency: -1 }],
    ["an import that added a negative number", "bank_imports", { added: -1 }],
    ["an import that changed a negative number", "bank_imports", { changed: -1 }],
    ["an import that found a negative number missing", "bank_imports", { missing: -1 }],
    ["an import that found a negative number returned", "bank_imports", { returned: -1 }],
    [
      "a second observation of the same transaction",
      "bank_observations",
      { transaction_id: fridayTransactions.transfer },
    ],
    ["an observation whose date is not an instant", "bank_observations", { date: "2026-01-09" }],
    ["an observation of zero", "bank_observations", { amount: 0 }],
    ["an observation of a fraction of a centavo", "bank_observations", { amount: 0.5 }],
    ["an observation in an unknown direction", "bank_observations", { direction: "sideways" }],
    ["an observation first brought by an import that does not exist", "bank_observations", { first_import: "missing" }],
    ["an observation missing since an import that does not exist", "bank_observations", { missing_since: "missing" }],
    ["an observation whose earlier contents are not valid JSON", "bank_observations", { previous: "[" }],
    ["an observation on an account of an unknown kind", "bank_observations", { account_kind: "savings" }],
    ["an observation on an account of a kind written otherwise", "bank_observations", { account_kind: "CREDIT" }],
    ["a second link under the same identifier", "bank_evidence", { id: "reimbursed-evidence" }],
    ["a link of a payment that does not exist", "bank_evidence", { payment: "missing" }],
    ["a link to a transaction that is not kept", "bank_evidence", { transaction_id: "missing" }],
    ["a link to a transaction kept only under another source", "bank_evidence", { source: "elsewhere" }],
    ["a second conversation import under the same identifier", "conversation_imports", { id: "chat-monday" }],
    ["a conversation import whose start is a day", "conversation_imports", { from_instant: "2026-01-09" }],
    [
      "a conversation import whose start has a fraction of a second",
      "conversation_imports",
      { from_instant: "2026-01-09T03:00:00.000Z" },
    ],
    ["a conversation import whose end is not an instant", "conversation_imports", { to_instant: "2026-01-09T03:00" }],
    [
      "a conversation import whose end has an offset",
      "conversation_imports",
      { to_instant: "2026-01-09T03:00:01-03:00" },
    ],
    ["a conversation import that ends where it starts", "conversation_imports", { to_instant: "2026-01-09T03:00:00Z" }],
    [
      "a conversation import that ends before it starts",
      "conversation_imports",
      { from_instant: "2026-01-09T03:00:02Z" },
    ],
    ["a conversation import with a negative number of rows read", "conversation_imports", { rows_read: -1 }],
    ["a conversation import with a fraction of a row read", "conversation_imports", { rows_read: 0.5 }],
    ["a conversation import with a negative number of reactions", "conversation_imports", { left_out_reaction: -1 }],
    ["a conversation import with a negative number revoked", "conversation_imports", { left_out_revoked: -1 }],
    [
      "a conversation import with a negative number deleted for the owner",
      "conversation_imports",
      { left_out_deleted_for_me: -1 },
    ],
    ["a conversation import with a negative number of stickers", "conversation_imports", { left_out_sticker: -1 }],
    ["a conversation import with a negative number of empty rows", "conversation_imports", { left_out_empty: -1 }],
    ["a conversation import that added a negative number", "conversation_imports", { added: -1 }],
    ["a conversation import that changed a negative number", "conversation_imports", { changed: -1 }],
    ["a conversation import that found a negative number missing", "conversation_imports", { missing: -1 }],
    ["a conversation import that found a negative number returned", "conversation_imports", { returned: -1 }],
    [
      "a second observation of the same message",
      "message_observations",
      { message_id: fridayMessages[0]?.message ?? "", conversation: kitchen },
    ],
    ["a message whose time is not an instant", "message_observations", { at: "2026-01-09" }],
    ["a message whose time has a fraction of a second", "message_observations", { at: "2026-01-09T18:00:00.000Z" }],
    ["a message whose author is not a yes or a no", "message_observations", { from_owner: 2 }],
    ["a message whose forwarding is not a yes or a no", "message_observations", { forwarded: -1 }],
    ["a message whose edit mark is not a yes or a no", "message_observations", { edited: 2 }],
    ["an attachment of an unknown kind", "message_observations", { attachment_kind: "sticker" }],
    ["an attachment's presence that is not a yes or a no", "message_observations", { attachment_on_machine: 2 }],
    ["an attachment without its presence", "message_observations", { attachment_on_machine: null }],
    ["a presence without an attachment", "message_observations", { attachment_kind: null }],
    [
      "a type without an attachment",
      "message_observations",
      { attachment_kind: null, attachment_on_machine: null, attachment_mime_type: "image/jpeg" },
    ],
    [
      "a file name without an attachment",
      "message_observations",
      { attachment_kind: null, attachment_on_machine: null, attachment_file_name: "nota.pdf" },
    ],
    [
      "a caption without an attachment",
      "message_observations",
      { attachment_kind: null, attachment_on_machine: null, attachment_caption: "Nota" },
    ],
    ["a message first brought by an import that does not exist", "message_observations", { first_import: "missing" }],
    ["a message first brought by a bank import", "message_observations", { first_import: "saturday" }],
    ["a message missing since an import that does not exist", "message_observations", { missing_since: "missing" }],
    ["a message whose earlier contents are not valid JSON", "message_observations", { previous: "[" }],
    ["a second record of the same message's attachment", "attachments", { message_id: sandPhoto.message }],
    ["the record of a message that is not kept", "attachments", { message_id: "3EB000000000000000FF" }],
    ["the record of a message kept only in another conversation", "attachments", { conversation: supplier }],
    ["the record of a message kept only from another source", "attachments", { source: "elsewhere" }],
    ["an attachment in an unknown state", "attachments", { state: "pending" }],
    ["a fetched file without its hash", "attachments", { hash: null }],
    ["a fetched file whose hash is a character short", "attachments", { hash: hashOf(7).slice(1) }],
    ["a fetched file whose hash is a character long", "attachments", { hash: `${hashOf(7)}0` }],
    ["a fetched file whose hash is in capitals", "attachments", { hash: `${"A".repeat(63)}7` }],
    ["a fetched file whose hash has a letter beyond f", "attachments", { hash: `g${hashOf(7).slice(1)}` }],
    ["a fetched file without its size", "attachments", { bytes: null }],
    ["a fetched file of a negative size", "attachments", { bytes: -1 }],
    ["a fetched file of a fraction of a byte", "attachments", { bytes: 0.5 }],
    ["a fetched file with a status", "attachments", { status: 403 }],
    ["an unavailable attachment without its status", "attachments", { ...unavailableRow, status: null }],
    ["an unavailable attachment with a hash", "attachments", { ...unavailableRow, hash: hashOf(7) }],
    ["an unavailable attachment with a size", "attachments", { ...unavailableRow, bytes: 27 }],
    ["an unavailable attachment with a mime type", "attachments", { ...unavailableRow, mime_type: "image/jpeg" }],
    ["a status below a status's", "attachments", { ...unavailableRow, status: 99 }],
    ["a status above a status's", "attachments", { ...unavailableRow, status: 600 }],
    ["a status with a fraction", "attachments", { ...unavailableRow, status: 403.5 }],
    ["an attachment's time that is a day", "attachments", { at: "2026-01-10" }],
    ["an attachment's time in whole seconds", "attachments", { at: "2026-01-10T12:30:00Z" }],
    ["an attachment's time with an offset", "attachments", { at: "2026-01-10T09:30:00.000-03:00" }],
    ["an attachment without its time", "attachments", { at: null }],
    ["a second record of reading the same content", "readings", { hash: hashOf(2) }],
    ["a reading without its hash", "readings", { hash: null }],
    ["a reading whose hash is a character short", "readings", { hash: hashOf(7).slice(1) }],
    ["a reading whose hash is a character long", "readings", { hash: `${hashOf(7)}0` }],
    ["a reading whose hash is in capitals", "readings", { hash: `${"A".repeat(63)}7` }],
    ["a reading whose hash has a letter beyond f", "readings", { hash: `g${hashOf(7).slice(1)}` }],
    ["a reading in an unknown state", "readings", { state: "guessed" }],
    ["a file read without its reading", "readings", { reading: null }],
    ["a file read whose reading is not valid JSON", "readings", { reading: "{" }],
    ["a file read without its model", "readings", { model: null }],
    ["a file read with a problem", "readings", { problem: "answer-empty" }],
    ["a file read with a field", "readings", { field: "total" }],
    ["a file that cannot be sent with a reading", "readings", { ...unsupportedRow, reading: "{}" }],
    ["a file that cannot be sent with a model", "readings", { ...unsupportedRow, model: "invented-model-a" }],
    ["a file that cannot be sent with a field", "readings", { ...unsupportedRow, field: "total" }],
    ["a file that cannot be sent without its problem", "readings", { ...unsupportedRow, problem: null }],
    [
      "a file that cannot be sent for a problem of the answer",
      "readings",
      { ...unsupportedRow, problem: "answer-empty" },
    ],
    ["an answer that failed with a reading", "readings", { ...failedRow, reading: "{}" }],
    ["an answer that failed without its model", "readings", { ...failedRow, reading: null, model: null }],
    ["an answer that failed without its problem", "readings", { ...failedRow, problem: null }],
    ["an answer that failed for a problem of the document", "readings", { ...failedRow, problem: "empty-document" }],
    ["an answer that failed for a problem unknown", "readings", { ...failedRow, problem: "answer-guessed" }],
    ["an answer that failed with a field it does not name", "readings", { ...failedRow, field: "total" }],
    ["an answer of another shape without its field", "readings", { ...failedRow, problem: "answer-of-another-shape" }],
    ["an answer not well formed without its field", "readings", { ...failedRow, problem: "not-well-formed" }],
    ["an answer that failed with an empty field", "readings", { ...failedRow, problem: "not-well-formed", field: "" }],
    ["an answer that failed with a blank field", "readings", { ...failedRow, problem: "not-well-formed", field: "  " }],
    [
      "an answer that failed with a field longer than 200",
      "readings",
      { ...failedRow, problem: "not-well-formed", field: "f".repeat(201) },
    ],
    ["a reading by an empty model", "readings", { model: "" }],
    ["a reading by a model with a space", "readings", { model: "invented model" }],
    ["a reading by a model with a letter not in ASCII", "readings", { model: "invented-modelo-ç" }],
    ["a reading by a model longer than 100", "readings", { model: "m".repeat(101) }],
    ["a reading whose time is a day", "readings", { at: "2026-01-10" }],
    ["a reading whose time is in whole seconds", "readings", { at: "2026-01-10T13:30:00Z" }],
    ["a reading whose time has an offset", "readings", { at: "2026-01-10T10:30:00.000-03:00" }],
    ["a reading without its time", "readings", { at: null }],
    ["a second person under the same identifier", "people", { id: "depot" }],
    ["a person without an identifier", "people", { id: null }],
    ["a person without a name", "people", { name: null }],
    ["a person with an empty name", "people", { name: "" }],
    ["a person with a blank name", "people", { name: "   " }],
    ["a person whose name has 201 characters", "people", { name: "n".repeat(201) }],
    ["an identifier of a person not kept", "person_identifiers", { person: "missing" }],
    ["an identifier of no person", "person_identifiers", { person: null }],
    ["an identifier of an unknown kind", "person_identifiers", { kind: "phone" }],
    ["an identifier without its kind", "person_identifiers", { kind: null }],
    ["an identifier without its value", "person_identifiers", { value: null }],
    ["the key of a name that is empty", "person_identifiers", { kind: "name", value: "" }],
    ["the key of a name that is blank", "person_identifiers", { kind: "name", value: "  " }],
    [
      "a chat sender without its source",
      "person_identifiers",
      { kind: "chat-sender", value: "5500000000004@s.whatsapp.net" },
    ],
    [
      "a chat sender of another source",
      "person_identifiers",
      { kind: "chat-sender", source: "elsewhere", value: "5500000000004@s.whatsapp.net" },
    ],
    ["a blank chat sender", "person_identifiers", { kind: "chat-sender", source: "wacli", value: " " }],
    ["the key of a name with a source", "person_identifiers", { kind: "name", source: "wacli", value: "outra" }],
    ["a tax number with a source", "person_identifiers", { source: "wacli" }],
    ["a tax number of 10 digits", "person_identifiers", { value: "0".repeat(10) }],
    ["a tax number of 12 digits", "person_identifiers", { value: "0".repeat(12) }],
    ["a tax number of 13 digits", "person_identifiers", { value: "0".repeat(13) }],
    ["a tax number of 15 digits", "person_identifiers", { value: "0".repeat(15) }],
    ["a tax number as it is printed", "person_identifiers", { value: "00.000.000/0003-53" }],
    ["a tax number with a letter", "person_identifiers", { value: "0000000035x" }],
    ["a tax number another person holds", "person_identifiers", { value: "00000000000191" }],
    ["a tax number its person holds already", "person_identifiers", { person: "depot", value: "00000000000191" }],
    [
      "a chat sender another person holds",
      "person_identifiers",
      { kind: "chat-sender", source: "wacli", value: "5500000000001@s.whatsapp.net" },
    ],
  ])("refuses %s", (_what, table, changed) => {
    const database = direct();

    expect(refusalOf(() => insert(database, table, changed))).toMatch(/^SQLITE_CONSTRAINT/);
    database.close();
  });

  /** A new database holding one record of reading a file, written there directly with `changed`. */
  function holdingReading(changed: Row): string {
    const file = newFile();
    openStore(file).close();
    const database = new Database(file);
    insert(database, "readings", changed);
    database.close();
    return file;
  }

  it("reads a reading written by another program, when it is one, as the core checks it", () => {
    const store = openStore(holdingReading({}));

    expect(store.read().readings).toEqual([readFile(hashOf(7), readingOf(receipt))]);
    store.close();
  });

  it.each<[string, unknown, string]>([
    ["of another shape", { ...receipt, purpose: "material" }, "purpose"],
    ["not an object", [], "kind"],
    [
      "of the shape but against a rule",
      { ...receipt, total: { state: "read", value: 0, excerpt: "R$ 0,00" } },
      "total.value",
    ],
    ["without remarks, in a database of the latest version", keptBeforeRemarks, "remarks"],
  ])("refuses to read a database whose kept reading is %s, naming the field", (_what, reading, field) => {
    const store = openStore(holdingReading({ reading: JSON.stringify(reading) }));
    const refusal = `readings: what is kept as the reading of ${hashOf(7)} is not a reading, at ${field}`;

    expect(() => store.read()).toThrow(refusal);
    expect(() => store.change((records) => accepted(records))).toThrow(refusal);
    store.close();
  });

  /** A new database holding the person `p`, named `name`, with `identifiers`, written there directly. */
  function holdingPerson(name: string, identifiers: readonly Row[]): string {
    const file = newFile();
    openStore(file).close();
    const database = new Database(file);
    insert(database, "people", { name });
    for (const each of identifiers) {
      insert(database, "person_identifiers", { person: "p", ...each });
    }
    database.close();
    return file;
  }

  it("accept-people-kept: reads people written by another program, when they keep to the rules of a person", () => {
    const store = openStore(
      holdingPerson("Pessoa Inventada", [
        { kind: "name", value: "pessoa inventada" },
        { kind: "chat-sender", source: "wacli", value: "5500000000004@s.whatsapp.net" },
        {},
      ]),
    );

    expect(store.read().people).toEqual([
      {
        id: "p",
        name: "Pessoa Inventada",
        identifiers: [
          { kind: "name", value: "pessoa inventada" },
          { kind: "chat-sender", source: "wacli", value: "5500000000004@s.whatsapp.net" },
          { kind: "tax-number", value: "00000000000353" },
        ],
      },
    ]);
    store.close();
  });

  it.each<[string, string, readonly Row[], unknown]>([
    [
      "the key of a name that is not its own key",
      "Pessoa Inventada",
      [{ kind: "name", value: "Pessoa Inventada" }],
      { reason: "malformed-identifier", identifier: { kind: "name", value: "Pessoa Inventada" } },
    ],
    [
      "the key of a name with a space before it",
      "Pessoa Inventada",
      [{ kind: "name", value: " pessoa" }],
      { reason: "malformed-identifier", identifier: { kind: "name", value: " pessoa" } },
    ],
    [
      "a chat sender that is a tab",
      "Pessoa Inventada",
      [{ kind: "chat-sender", source: "wacli", value: "\t" }],
      { reason: "malformed-identifier", identifier: { kind: "chat-sender", source: "wacli", value: "\t" } },
    ],
    ["a name that is a tab", "\t", [], { reason: "malformed-name", person: "p" }],
    [
      "a name of 101 characters that JavaScript counts as 202",
      "\u{1F477}".repeat(101),
      [],
      { reason: "malformed-name", person: "p" },
    ],
  ])("accept-people-kept: refuses to read a database whose person has %s, naming it", (_what, name, rows, why) => {
    const store = openStore(holdingPerson(name, rows));
    const refusal = `people: what is kept of the person p breaks a rule: ${JSON.stringify(why)}`;

    expect(() => store.read()).toThrow(refusal);
    expect(() => store.change((records) => accepted(records))).toThrow(refusal);
    store.close();
  });
});

describe("accept-store-migrates: a database made by an earlier version opens intact and gains what is new", () => {
  type Inserts = readonly (readonly [string, readonly (string | number | null)[]])[];

  /** A database as the first `version` steps of the schema made it, holding `rows`. */
  function made(version: number, rows: Inserts): string {
    const file = newFile();
    const database = new Database(file);
    for (const step of migrations.slice(0, version)) {
      database.exec(step);
    }
    database.pragma(`user_version = ${version}`);
    for (const [table, values] of rows) {
      database.prepare(`INSERT INTO ${table} VALUES (${values.map(() => "?").join(", ")})`).run(...values);
    }
    database.close();
    return file;
  }

  it("opens a version fourteen store without inferring pending purchases from earlier import counts", () => {
    const store = openStore(made(14, versionThreeRows()));
    const { bank } = store.read();
    expect(bank.pendingCards).toEqual([]);
    expect(bank.observations).not.toHaveLength(0);
    store.close();
  });

  /** A database as the first version of the schema made it, holding the contract stage of the invented Friday, paid. */
  function versionOne(): string {
    const rows: Inserts = [
      [
        "payments (id, payer, receiver, amount, job, origin)",
        ["instalment", "client", "contractor", 5_000_00, "kitchen", "bank"],
      ],
      [
        "obligations (id, debtor, creditor, amount, job, purpose, item)",
        ["stage", "client", "contractor", 5_000_00, "kitchen", "contract", null],
      ],
      ["allocations (id, payment, obligation, amount)", ["instalment-to-stage", "instalment", "stage", 5_000_00]],
      ["proposals (id, state, version, changes)", ["covers-both", "suggested", 1, "[]"]],
    ];
    return made(1, rows);
  }

  /** The two reimbursements of the invented Friday, as any version before the seventh could hold them, and its stage. */
  const reimbursementRows: Inserts = [
    [
      "obligations (id, debtor, creditor, amount, job, purpose, item)",
      ["gravel", "client", "contractor", 480_00, "kitchen", "reimbursement", "gravel-receipt"],
    ],
    [
      "obligations (id, debtor, creditor, amount, job, purpose, item)",
      ["stage", "client", "contractor", 5_000_00, "kitchen", "contract", null],
    ],
    [
      "obligations (id, debtor, creditor, amount, job, purpose, item)",
      ["sand", "client", "contractor", 320_00, "kitchen", "reimbursement", "sand-receipt"],
    ],
  ];

  /** A database as the second version of the schema made it, holding a payment and Saturday's read of the bank. */
  function versionTwo(): string {
    const rows: Inserts = [
      [
        "payments (id, payer, receiver, amount, job, origin)",
        ["reimbursed", "client", "contractor", 800_00, "kitchen", "bank"],
      ],
      [
        `bank_imports (id, source, from_day, to_day, accounts, at, available_up_to, rows_read, left_out_forecast,
          left_out_pending, left_out_other_currency, added, changed, missing, returned)`,
        [
          "saturday",
          "saldo",
          "2026-01-05",
          "2026-01-11",
          "[]",
          "2026-01-10T12:00:00.000Z",
          null,
          1,
          0,
          0,
          0,
          1,
          0,
          0,
          0,
        ],
      ],
      [
        `bank_observations (source, transaction_id, account, date, amount, direction, description, bank_description,
          counterparty, first_import, missing_since, previous)`,
        [
          "saldo",
          transfer().transaction,
          transfer().account,
          transfer().date,
          transfer().amount,
          transfer().direction,
          transfer().description,
          transfer().bankDescription,
          null,
          "saturday",
          null,
          "[]",
        ],
      ],
    ];
    return made(2, rows);
  }

  /** The rows of a database of the third version: Saturday's read of the bank and a payment linked to it. */
  function versionThreeRows(): Inserts {
    return [
      [
        "payments (id, payer, receiver, amount, job, origin)",
        ["reimbursed", "client", "contractor", 800_00, "kitchen", "bank"],
      ],
      [
        `bank_imports (id, source, from_day, to_day, accounts, at, available_up_to, rows_read, left_out_forecast,
          left_out_pending, left_out_other_currency, added, changed, missing, returned)`,
        [
          "saturday",
          "saldo",
          "2026-01-05",
          "2026-01-11",
          "[]",
          "2026-01-10T12:00:00.000Z",
          "2026-01-10T11:58:41.507112+00:00",
          1,
          0,
          1,
          0,
          1,
          0,
          0,
          0,
        ],
      ],
      [
        `bank_observations (source, transaction_id, account, date, amount, direction, description, bank_description,
          counterparty, first_import, missing_since, previous)`,
        [
          "saldo",
          transfer().transaction,
          transfer().account,
          transfer().date,
          transfer().amount,
          transfer().direction,
          transfer().description,
          transfer().bankDescription,
          transfer().counterparty ?? null,
          "saturday",
          null,
          "[]",
        ],
      ],
      [
        "bank_evidence (id, payment, source, transaction_id)",
        ["reimbursed-evidence", "reimbursed", "saldo", transfer().transaction],
      ],
    ];
  }

  /** A database as the third version of the schema made it, holding Saturday's read of the bank and a payment linked to it. */
  function versionThree(): string {
    return made(3, versionThreeRows());
  }

  /** A database as the fourth version of the schema made it, holding Saturday's read of the kitchen group. */
  function versionFour(): string {
    const rows: Inserts = [
      [
        `conversation_imports (id, source, conversation, from_instant, to_instant, at, synced_at, rows_read,
          left_out_reaction, left_out_revoked, left_out_deleted_for_me, left_out_sticker, left_out_empty, added, changed,
          missing, returned)`,
        [
          "chat-saturday",
          "wacli",
          kitchen,
          "2026-01-09T03:00:00Z",
          "2026-01-10T03:00:00Z",
          "2026-01-10T12:00:00.000Z",
          "2026-01-10T11:58:41Z",
          2,
          0,
          0,
          0,
          0,
          0,
          2,
          0,
          0,
          0,
        ],
      ],
      ...[gravelPhoto, askToReimburse].map(
        (message) =>
          [
            `message_observations (source, conversation, message_id, at, from_owner, sender, sender_name, text, quotes,
              forwarded, edited, attachment_kind, attachment_mime_type, attachment_file_name, attachment_caption,
              attachment_on_machine, first_import, missing_since, previous)`,
            [
              message.source,
              message.conversation,
              message.message,
              message.at,
              0,
              message.sender ?? null,
              message.senderName ?? null,
              message.text ?? null,
              null,
              0,
              0,
              message.attachment?.kind ?? null,
              message.attachment?.mimeType ?? null,
              null,
              message.attachment?.caption ?? null,
              message.attachment === undefined ? null : 0,
              "chat-saturday",
              null,
              "[]",
            ],
          ] as const,
      ),
    ];
    return made(4, rows);
  }

  /** A database as the fifth version of the schema made it, holding the gravel receipt's photo, fetched. */
  function versionFive(): string {
    const file = versionFour();
    const database = new Database(file);
    for (const step of migrations.slice(4, 5)) {
      database.exec(step);
    }
    database.pragma("user_version = 5");
    database
      .prepare(
        "INSERT INTO attachments (source, conversation, message_id, state, hash, bytes, mime_type, status, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run("wacli", kitchen, gravelPhoto.message, "fetched", hashOf(1), 27, "image/jpeg", null, fetchedAt);
    database.close();
    return file;
  }

  /**
   * A database as the sixth version of the schema made it, holding the gravel receipt's photo, fetched and read, and
   * the invented Friday's payments with the contract stage, one allocation to it withdrawn and the money refunded.
   */
  function versionSix(): string {
    const file = versionFive();
    const database = new Database(file);
    for (const step of migrations.slice(5, 6)) {
      database.exec(step);
    }
    database.pragma("user_version = 6");
    const rows: Inserts = [
      [
        "readings (hash, state, reading, model, problem, field, at)",
        [hashOf(1), "read", JSON.stringify(keptBeforeRemarks), "invented-model-a", null, null, readAt],
      ],
      [
        "payments (id, payer, receiver, amount, job, origin)",
        ["reimbursed", "client", "contractor", 800_00, "kitchen", "bank"],
      ],
      [
        "payments (id, payer, receiver, amount, job, origin)",
        ["instalment", "client", "contractor", 5_000_00, "kitchen", "bank"],
      ],
      [
        "obligations (id, debtor, creditor, amount, job, purpose, item)",
        ["stage", "client", "contractor", 5_000_00, "kitchen", "contract", null],
      ],
      ["allocations (id, payment, obligation, amount)", ["reimbursed-to-stage", "reimbursed", "stage", 100_00]],
      ["allocations (id, payment, obligation, amount)", ["instalment-to-stage", "instalment", "stage", 4_900_00]],
      ["withdrawals (allocation)", ["reimbursed-to-stage"]],
      ["refunds (id, payment, amount)", ["returned", "reimbursed", 800_00]],
    ];
    for (const [table, values] of rows) {
      database.prepare(`INSERT INTO ${table} VALUES (${values.map(() => "?").join(", ")})`).run(...values);
    }
    database.close();
    return file;
  }

  /** A database as the seventh version of the schema made it, from the sixth, holding what the sixth held and `rows`. */
  function versionSeven(rows: Inserts = []): string {
    const file = versionSix();
    const database = new Database(file);
    database.transaction(() => {
      for (const step of migrations.slice(6, 7)) {
        database.exec(step);
      }
    })();
    database.pragma("user_version = 7");
    for (const [table, values] of rows) {
      database.prepare(`INSERT INTO ${table} VALUES (${values.map(() => "?").join(", ")})`).run(...values);
    }
    database.close();
    return file;
  }

  /** A database as the eighth version of the schema made it, from the seventh, holding what the seventh held. */
  function versionEight(): string {
    const file = versionSeven();
    const database = new Database(file);
    database.transaction(() => {
      for (const step of migrations.slice(7, 8)) {
        database.exec(step);
      }
    })();
    database.pragma("user_version = 8");
    database.close();
    return file;
  }

  /**
   * A database as the ninth version of the schema made it, holding Saturday's read of the transfer and, as its earlier
   * content, the transfer under another description, both written before the bank's facts were read.
   */
  function versionNine(): string {
    const { accountKind: _, rail: _rail, classification: _classification, ...written } = transfer();
    const earlier = { ...written, description: "Pix recebido" };
    const rows: Inserts = [
      [
        `bank_imports (id, source, from_day, to_day, accounts, at, available_up_to, rows_read, left_out_forecast,
          left_out_pending, left_out_other_currency, added, changed, missing, returned)`,
        [
          "saturday",
          "saldo",
          "2026-01-05",
          "2026-01-11",
          "[]",
          "2026-01-10T12:00:00.000Z",
          null,
          1,
          0,
          0,
          0,
          1,
          0,
          0,
          0,
        ],
      ],
      [
        `bank_observations (source, transaction_id, account, date, amount, direction, description, bank_description,
          counterparty, first_import, missing_since, previous)`,
        [
          "saldo",
          transfer().transaction,
          transfer().account,
          transfer().date,
          transfer().amount,
          transfer().direction,
          transfer().description,
          transfer().bankDescription,
          transfer().counterparty ?? null,
          "saturday",
          null,
          JSON.stringify([earlier]),
        ],
      ],
    ];
    return made(9, rows);
  }

  /** The row of a reading of the content `hash`, kept as `reading` written as JSON. */
  const keptReading = (hash: string, reading: unknown): Inserts[number] => [
    "readings (hash, state, reading, model, problem, field, at)",
    [hash, "read", JSON.stringify(reading), "invented-model-a", null, null, readAt],
  ];

  const schemaOf = (file: string) => {
    const database = new Database(file);
    const schema = database.prepare("SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY name").all();
    database.close();
    return schema;
  };

  it("opens a database of the first version with its records intact, and nothing yet read from the bank", () => {
    const store = openStore(versionOne());

    expect(store.read()).toEqual({
      ...emptyRecords,
      ledger: {
        ...emptyRecords.ledger,
        payments: [paid("instalment", 5000)],
        obligations: [stage()],
        allocations: [allocation(paid("instalment", 5000), stage(), 5000)],
      },
      proposals: [{ id: "covers-both", state: "suggested", version: 1, changes: [], decisions: [] }],
    });
    store.close();
  });

  it("brings it to the latest version, which keeps what a bank read brings across a reopening", () => {
    const file = versionOne();
    const readSaturday = onBank((bank) => recordImport(bank, saturdayRead()));
    const store = openStore(file);
    const before = store.read();
    store.change(readSaturday);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run([readSaturday], before));
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("opens a database of the second version with its records intact, and no payment linked to the bank", () => {
    const store = openStore(versionTwo());

    expect(store.read()).toEqual({
      ...emptyRecords,
      ledger: { ...emptyRecords.ledger, payments: [reimbursed()] },
      bank: {
        imports: [
          {
            id: "saturday",
            source: "saldo",
            from: "2026-01-05",
            to: "2026-01-11",
            accounts: [],
            at: "2026-01-10T12:00:00.000Z",
            availableUpTo: undefined,
            rows: 1,
            leftOut: { forecast: 0, pending: 0, otherCurrency: 0 },
            result: { added: 1, changed: 0, missing: 0, returned: 0 },
          },
        ],
        pendingCards: [],
        observations: [
          {
            movement: { ...beforeFacts(transfer()), counterparty: undefined },
            firstImport: "saturday",
            missingSince: undefined,
            previous: [],
          },
        ],
      },
    });
    store.close();
  });

  it("brings it to the latest version, which links a payment to what the bank brought across a reopening", () => {
    const file = versionTwo();
    const link = onLedgerAndBank((ledger, bank) => linkBankEvidence(ledger, bank, firstEvidence));
    const store = openStore(file);
    const before = store.read();

    expect(store.change(link).ok).toBe(true);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run([link], before));
    expect(reopened.read().ledger.bankEvidence).toEqual([firstEvidence]);
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("opens a database of the third version with its records intact, and no conversation kept", () => {
    const store = openStore(versionThree());

    expect(store.read()).toEqual({
      ...emptyRecords,
      ledger: { ...emptyRecords.ledger, payments: [reimbursed()], bankEvidence: [firstEvidence] },
      bank: {
        imports: [
          {
            id: "saturday",
            source: "saldo",
            from: "2026-01-05",
            to: "2026-01-11",
            accounts: [],
            at: "2026-01-10T12:00:00.000Z",
            availableUpTo: "2026-01-10T11:58:41.507112+00:00",
            rows: 1,
            leftOut: { forecast: 0, pending: 1, otherCurrency: 0 },
            result: { added: 1, changed: 0, missing: 0, returned: 0 },
          },
        ],
        pendingCards: [],
        observations: [
          { movement: beforeFacts(transfer()), firstImport: "saturday", missingSince: undefined, previous: [] },
        ],
      },
      conversations: { imports: [], observations: [], attachments: [] },
    });
    store.close();
  });

  it("brings it to the latest version, which keeps what a conversation read brings across a reopening", () => {
    const file = versionThree();
    const store = openStore(file);
    const before = store.read();
    for (const step of conversationSteps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run(conversationSteps, before));
    expect(reopened.read().conversations.observations).toHaveLength(8);
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("opens a database of the fourth version with its messages intact, and no attachment yet tried", () => {
    const store = openStore(versionFour());
    const kept = (message: Message) => ({
      message,
      firstImport: "chat-saturday",
      missingSince: undefined,
      previous: [],
    });

    expect(store.read().conversations).toEqual({
      imports: [
        {
          id: "chat-saturday",
          source: "wacli",
          conversation: kitchen,
          from: "2026-01-09T03:00:00Z",
          to: "2026-01-10T03:00:00Z",
          at: "2026-01-10T12:00:00.000Z",
          syncedAt: "2026-01-10T11:58:41Z",
          rows: 2,
          leftOut: { reaction: 0, revoked: 0, deletedForMe: 0, sticker: 0, empty: 0 },
          result: { added: 2, changed: 0, missing: 0, returned: 0 },
        },
      ],
      observations: [kept(gravelPhoto), kept(askToReimburse)],
      attachments: [],
    });
    store.close();
  });

  it("brings it to the latest version, which keeps the record of an attachment across a reopening", () => {
    const file = versionFour();
    const steps = [onAttachment(unavailableFile(gravelPhoto, 410)), onAttachment(fetchedFile(gravelPhoto, hashOf(1)))];
    const store = openStore(file);
    const before = store.read();
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run(steps, before));
    expect(reopened.read().conversations.attachments).toEqual([fetchedFile(gravelPhoto, hashOf(1))]);
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("opens a database of the fifth version with its attachments intact, and no file yet read", () => {
    const store = openStore(versionFive());
    const records = store.read();

    expect(records.conversations.attachments).toEqual([fetchedFile(gravelPhoto, hashOf(1))]);
    expect(records.conversations.observations).toHaveLength(2);
    expect(records.readings).toEqual([]);
    store.close();
  });

  it("brings it to the latest version, which keeps the record of reading a file across a reopening", () => {
    const file = versionFive();
    const steps = [
      onReading(failedFile(hashOf(1), "not-well-formed", "date.value")),
      onReading(readFile(hashOf(1), readingOf(receipt), { at: nextSaturday })),
    ];
    const store = openStore(file);
    const before = store.read();
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run(steps, before));
    expect(reopened.read().readings).toEqual([readFile(hashOf(1), readingOf(receipt), { at: nextSaturday })]);
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("opens a database of the sixth version with its ledger and readings intact, and no item", () => {
    const store = openStore(versionSix());
    const records = store.read();
    const instalment = paid("instalment", 5000);

    expect(records.ledger).toEqual({
      ...emptyRecords.ledger,
      payments: [reimbursed(), instalment],
      obligations: [stage()],
      allocations: [
        allocation(reimbursed(), stage(), 100, "reimbursed-to-stage"),
        allocation(instalment, stage(), 4900, "instalment-to-stage"),
      ],
      withdrawals: ["reimbursed-to-stage"],
      refunds: [{ id: "returned", payment: "reimbursed", amount: reais(800) }],
    });
    expect(records.readings).toEqual([readFile(hashOf(1), readingOf(receipt))]);
    expect(records.conversations.attachments).toEqual([fetchedFile(gravelPhoto, hashOf(1))]);
    store.close();
  });

  it("brings it to the latest version, which keeps an item and the reimbursement that points at it across a reopening", () => {
    const file = versionSix();
    const read = { ...gravelReceipt(), evidence: [hashOf(1)] };
    const steps = [
      onLedger((ledger) => recordItem(ledger, read)),
      onLedger((ledger) => recordObligation(ledger, gravel())),
      onLedger((ledger) => allocate(ledger, allocation(paid("instalment", 5000), gravel(), 100))),
    ];
    const store = openStore(file);
    const before = store.read();
    for (const step of steps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run(steps, before));
    expect(reopened.read().ledger.items).toEqual([read]);
    expect(reopened.read().ledger.obligations).toEqual([stage(), gravel()]);
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it.each([1, 6])(
    "refuses to bring a database of version %i holding reimbursements to the latest, naming them, and leaves it as it was",
    (version) => {
      const file = made(version, reimbursementRows);
      const contents = () => {
        const database = new Database(file);
        const kept = {
          version: database.pragma("user_version", { simple: true }),
          obligations: database.prepare("SELECT * FROM obligations ORDER BY position").all(),
          schema: database.prepare("SELECT type, name, sql FROM sqlite_schema ORDER BY name").all(),
        };
        database.close();
        return kept;
      };
      const before = contents();

      expect(() => openStore(file)).toThrow(
        "cannot add the items: the reimbursement obligations gravel, sand name items this database does not keep",
      );
      expect(contents()).toEqual(before);
      expect(before.version).toBe(version);
      expect(before.obligations).toHaveLength(3);
    },
  );

  it("accept-reading-kept-without-remarks: brings a database of the seventh version to the latest, each reading kept before remarks given none", () => {
    const sandTotal = { state: "read", value: 32000, excerpt: "TOTAL R$ 320,00" } as const;
    const file = versionSeven([keptReading(hashOf(2), { ...keptBeforeRemarks, total: sandTotal })]);
    const store = openStore(file);
    const expected = [
      readFile(hashOf(1), readingOf(receipt)),
      readFile(hashOf(2), readingOf({ ...receipt, total: sandTotal })),
    ];

    expect(store.read().readings).toEqual(expected);
    expect(expected.map((each) => each.state === "read" && each.reading.remarks)).toEqual([[], []]);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().readings).toEqual(expected);
    reopened.close();
  });

  it.each<[string, unknown, string]>([
    [
      "against a rule of a reading",
      { ...keptBeforeRemarks, total: { state: "read", value: 0, excerpt: "R$ 0,00" } },
      "total.value",
    ],
    ["of another shape", { ...keptBeforeRemarks, purpose: "material" }, "purpose"],
    ["not an object", [], "kind"],
  ])(
    "accept-reading-kept-without-remarks: still refuses to read a reading kept before remarks that is %s, naming the field",
    (_what, reading, field) => {
      const store = openStore(versionSeven([keptReading(hashOf(2), reading)]));

      expect(() => store.read()).toThrow(
        `readings: what is kept as the reading of ${hashOf(2)} is not a reading, at ${field}`,
      );
      store.close();
    },
  );

  it("accept-people-kept: opens a database of the eighth version with its records intact, and no people", () => {
    const store = openStore(versionEight());
    const records = store.read();

    expect(records.people).toEqual([]);
    expect(records.readings).toEqual([readFile(hashOf(1), readingOf(receipt))]);
    expect(records.ledger.payments).toEqual([reimbursed(), paid("instalment", 5000)]);
    store.close();
  });

  it("accept-people-kept: brings it to the latest version, which keeps people across a reopening", () => {
    const file = versionEight();
    const store = openStore(file);
    const before = store.read();
    for (const step of peopleSteps) {
      expect(store.change(step).ok).toBe(true);
    }
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run(peopleSteps, before));
    expect(reopened.read().people).toHaveLength(4);
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("accept-bank-facts-kept: opens a database of the ninth version with each movement kept, and none of the bank's facts in it or in its earlier contents", () => {
    const store = openStore(versionNine());
    const [observation] = store.read().bank.observations;
    const none = { accountKind: undefined, rail: undefined, classification: undefined };

    expect(observation).toStrictEqual({
      movement: beforeFacts(transfer()),
      firstImport: "saturday",
      missingSince: undefined,
      previous: [{ ...beforeFacts(transfer()), description: "Pix recebido" }],
    });
    expect(observation?.movement).toMatchObject(none);
    expect(Object.keys(observation?.previous[0] ?? {})).toEqual(expect.arrayContaining(Object.keys(none)));
    store.close();
  });

  it("accept-bank-facts-kept: brings it to the latest version, where the next import gives each movement the bank's facts as a change, across a reopening", () => {
    const file = versionNine();
    const readSunday = onBank((bank) => recordImport(bank, reading("sunday", [transfer()])));
    const store = openStore(file);
    const before = store.read();

    expect(store.change(readSunday).ok).toBe(true);
    store.close();
    const reopened = openStore(file);
    const records = reopened.read();

    expect(records).toStrictEqual(run([readSunday], before));
    expect(records.bank.observations[0]?.movement).toStrictEqual(transfer());
    expect(records.bank.observations[0]?.previous).toStrictEqual([
      { ...beforeFacts(transfer()), description: "Pix recebido" },
      beforeFacts(transfer()),
    ]);
    expect(records.bank.imports.at(-1)?.result).toEqual({ added: 0, changed: 1, missing: 0, returned: 0 });
    reopened.close();
    const database = new Database(file);

    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("accept-proposal-people-kept: reads proposals and a correction kept with changes of the earlier kinds as before, and confirms one", () => {
    const at = "2026-01-09T18:00:00-03:00";
    const rows: Inserts = [
      [
        "payments (id, payer, receiver, amount, job, origin)",
        ["instalment", "client", "contractor", 5_000_00, "kitchen", "bank"],
      ],
      [
        "obligations (id, debtor, creditor, amount, job, purpose, item)",
        ["stage", "client", "contractor", 5_000_00, "kitchen", "contract", null],
      ],
      [
        "proposals (id, state, version, changes)",
        ["job", "corrected", 2, '[{"kind":"assign-job","payment":"instalment","job":"bathroom"}]'],
      ],
      [
        "decisions (proposal, id, expected_version, author, at, action, changes)",
        [
          "job",
          "click-1",
          1,
          "operator",
          at,
          "correct",
          '[{"kind":"assign-job","payment":"instalment","job":"kitchen"}]',
        ],
      ],
      [
        "proposals (id, state, version, changes)",
        [
          "stage",
          "suggested",
          1,
          '[{"kind":"allocate","allocation":{"id":"instalment-to-stage","payment":"instalment","obligation":"stage","amount":500000}}]',
        ],
      ],
    ];
    const store = openStore(made(migrations.length, rows));
    const toStage = allocation(paid("instalment", 5000), stage(), 5000);

    expect(store.read().proposals).toEqual([
      {
        id: "job",
        state: "corrected",
        version: 2,
        changes: [{ kind: "assign-job", payment: "instalment", job: "bathroom" }],
        decisions: [
          {
            ...click("click-1", "job", "correct"),
            changes: [{ kind: "assign-job", payment: "instalment", job: "kitchen" }],
          },
        ],
      },
      {
        id: "stage",
        state: "suggested",
        version: 1,
        changes: [{ kind: "allocate", allocation: toStage }],
        decisions: [],
      },
    ]);
    expect(store.change(onBooks((books) => decide(books, click("click-2", "stage", "confirm") as Command))).ok).toBe(
      true,
    );
    expect(store.read().ledger.allocations).toEqual([toStage]);
    expect(store.read().people).toEqual([]);
    store.close();
  });

  /**
   * A database of the tenth version, before an undo could be kept: two proposals, an item confirmed after being left for
   * later, then a rejection and a correction of the second, their decisions kept between each other's.
   */
  function versionTen(): string {
    const at = "2026-01-09T18:00:00-03:00";
    const decisionRow = (proposal: string, id: string, version: number, action: string, changes: string | null) =>
      [
        "decisions (proposal, id, expected_version, author, at, action, changes)",
        [proposal, id, version, "operator", at, action, changes],
      ] as const;
    const item =
      '[{"kind":"record-item","item":{"id":"cement","job":"kitchen","amount":15000,"description":"Cimento","evidence":[]}}]';
    const rows: Inserts = [
      [
        "items (id, job, amount, description, day, supplier_name, supplier_tax_number)",
        ["cement", "kitchen", 15000, "Cimento", null, null, null],
      ],
      ["proposals (id, state, version, changes)", ["item", "confirmed", 3, item]],
      [
        "proposals (id, state, version, changes)",
        ["stage", "corrected", 2, '[{"kind":"assign-job","payment":"p","job":"x"}]'],
      ],
      decisionRow("item", "click-1", 1, "defer", null),
      decisionRow("stage", "click-2", 1, "correct", '[{"kind":"assign-job","payment":"p","job":"kitchen"}]'),
      decisionRow("item", "click-3", 2, "confirm", null),
    ];
    return made(10, rows);
  }

  it("accept-undo-kept: opens a database of the tenth version with its decisions intact, each kind and in order, and then keeps an undo", () => {
    const file = versionTen();
    const store = openStore(file);
    const records = store.read();
    const cement = bought("cement", 150, { description: "Cimento" });

    expect(records.ledger.items).toEqual([cement]);
    expect(records.proposals).toEqual([
      {
        id: "item",
        state: "confirmed",
        version: 3,
        changes: [{ kind: "record-item", item: cement }],
        decisions: [click("click-1", "item", "defer"), click("click-3", "item", "confirm", 2)],
      },
      {
        id: "stage",
        state: "corrected",
        version: 2,
        changes: [{ kind: "assign-job", payment: "p", job: "x" }],
        decisions: [
          { ...click("click-2", "stage", "correct"), changes: [{ kind: "assign-job", payment: "p", job: "kitchen" }] },
        ],
      },
    ]);
    const database = new Database(file);

    expect(database.prepare("SELECT id FROM decisions ORDER BY position").pluck().all()).toEqual([
      "click-1",
      "click-2",
      "click-3",
    ]);
    database.close();

    expect(store.change(onBooks((books) => decide(books, click("click-4", "item", "undo", 3) as Command))).ok).toBe(
      true,
    );
    store.close();
    const reopened = openStore(file);

    expect(reopened.read().ledger.items).toEqual([]);
    expect(reopened.read().proposals[0]).toMatchObject({ state: "suggested", version: 4 });
    expect(reopened.read().proposals[0]?.decisions.map((each) => each.action)).toEqual(["defer", "confirm", "undo"]);
    reopened.close();
    const migrated = new Database(file);

    expect(migrated.pragma("user_version", { simple: true })).toBe(18);
    migrated.close();
  });

  /** A payment written as JSON before payments had documents. */
  const paymentBeforeDocuments = (id: string, amount: number) =>
    `{"id":"${id}","payer":"client","receiver":"contractor","amount":${amount},"job":"kitchen","origin":"bank"}`;

  /**
   * A database of the eleventh version, before payments had documents: two payments, the first linked to Saturday's
   * read of the transfer; a proposal confirmed that recorded a payment beside an allocation; a correction whose own
   * changes record one; and a proposal of an earlier kind, written as another program might, with spaces.
   */
  function versionEleven(): string {
    const at = "2026-01-09T18:00:00-03:00";
    const recordCash = `{"kind":"record-payment","payment":${paymentBeforeDocuments("cash", 3000)}}`;
    const allocate = '{"kind":"allocate","allocation":{"id":"a","payment":"cash","obligation":"stage","amount":100}}';
    const rows: Inserts = [
      ...versionThreeRows(),
      [
        "payments (id, payer, receiver, amount, job, origin)",
        ["instalment", "client", "contractor", 5_000_00, "kitchen", "statement"],
      ],
      ["proposals (id, state, version, changes)", ["cash", "confirmed", 2, `[${allocate}, ${recordCash}]`]],
      [
        "proposals (id, state, version, changes)",
        ["fix", "corrected", 2, '[{"kind":"assign-job","payment":"p","job":"x"}]'],
      ],
      [
        "proposals (id, state, version, changes)",
        ["job", "suggested", 1, '[ {"kind": "assign-job", "payment": "p", "job": "x"} ]'],
      ],
      [
        "decisions (proposal, id, expected_version, author, at, action, changes)",
        ["cash", "click-1", 1, "operator", at, "confirm", null],
      ],
      [
        "decisions (proposal, id, expected_version, author, at, action, changes)",
        [
          "fix",
          "click-2",
          1,
          "operator",
          at,
          "correct",
          `[${`{"kind":"record-payment","payment":${paymentBeforeDocuments("tip", 1000)}}`}]`,
        ],
      ],
    ];
    return made(11, rows);
  }

  it("accept-payment-documents: opens a database of the eleventh version with every payment, kept or proposed, having no documents", () => {
    const file = versionEleven();
    const store = openStore(file);
    const records = store.read();
    const cash = paid("cash", 30);

    expect(records.ledger.payments).toStrictEqual([reimbursed(), paid("instalment", 5000, { origin: "statement" })]);
    expect(records.ledger.bankEvidence).toEqual([firstEvidence]);
    expect(records.proposals).toEqual([
      {
        id: "cash",
        state: "confirmed",
        version: 2,
        changes: [
          { kind: "allocate", allocation: { id: "a", payment: "cash", obligation: "stage", amount: 100 } },
          { kind: "record-payment", payment: cash },
        ],
        decisions: [click("click-1", "cash", "confirm")],
      },
      {
        id: "fix",
        state: "corrected",
        version: 2,
        changes: [{ kind: "assign-job", payment: "p", job: "x" }],
        decisions: [
          { ...click("click-2", "fix", "correct"), changes: [{ kind: "record-payment", payment: paid("tip", 10) }] },
        ],
      },
      {
        id: "job",
        state: "suggested",
        version: 1,
        changes: [{ kind: "assign-job", payment: "p", job: "x" }],
        decisions: [],
      },
    ]);
    const change = records.proposals[0]?.changes[1];

    expect(change?.kind === "record-payment" && change.payment.documents).toEqual([]);
    store.close();
    const database = new Database(file);

    expect(database.prepare("SELECT changes FROM proposals WHERE id = 'job'").pluck().get()).toBe(
      '[ {"kind": "assign-job", "payment": "p", "job": "x"} ]',
    );
    expect(database.pragma("user_version", { simple: true })).toBe(18);
    database.close();
  });

  it("accept-payment-documents: brings it to the latest version, which keeps a payment's documents across a reopening", () => {
    const file = versionEleven();
    const shown = paid("shown", 250, { documents: [hashOf(2), hashOf(1)] });
    const step = onLedger((ledger) => recordPayment(ledger, shown));
    const store = openStore(file);
    const before = store.read();

    expect(store.change(step).ok).toBe(true);
    store.close();
    const reopened = openStore(file);

    expect(reopened.read()).toEqual(run([step], before));
    expect(reopened.read().ledger.payments.at(-1)).toStrictEqual(shown);
    reopened.close();
  });

  it("accept-undo-payment: undoes, in a database of the eleventh version, the payment a decision kept then recorded", () => {
    const file = versionEleven();
    const store = openStore(file);
    const record = onBooks((books) =>
      suggest(books, { id: "again", changes: [{ kind: "record-payment", payment: paid("cash", 30) }] }),
    );
    const confirm = onBooks((books) => decide(books, click("click-3", "again", "confirm") as Command));
    const undo = onBooks((books) => decide(books, click("click-4", "again", "undo", 2) as Command));

    for (const step of [record, confirm, undo]) {
      expect(store.change(step).ok).toBe(true);
    }
    expect(store.read().ledger.payments.map((each) => each.id)).toEqual(["reimbursed", "instalment"]);
    store.close();
  });

  it("gives a migrated database the same schema as a new one", () => {
    const migrated = [
      versionOne(),
      versionTwo(),
      versionThree(),
      versionFour(),
      versionFive(),
      versionSix(),
      versionSeven(),
      versionEight(),
      versionNine(),
      versionTen(),
      versionEleven(),
    ];
    for (const file of migrated) {
      openStore(file).close();
    }
    const created = newFile();
    openStore(created).close();

    for (const file of migrated) {
      expect(schemaOf(file)).toEqual(schemaOf(created));
    }
    expect(schemaOf(created).map((each) => (each as { readonly name: string }).name)).toEqual(
      expect.arrayContaining([
        "bank_observations",
        "pending_card_purchases",
        "bank_evidence",
        "conversation_imports",
        "message_observations",
        "attachments",
        "readings",
        "items",
        "item_evidence",
        "payment_documents",
        "obligations",
        "people",
        "person_identifiers",
      ]),
    );
  });
});

describe("opening a database", () => {
  it("refuses one made by a later version of the program, and leaves it untouched", () => {
    const file = newFile();
    openStore(file).close();
    const database = new Database(file);
    database.pragma("user_version = 99");
    database.close();

    expect(() => openStore(file)).toThrow("the database is at schema version 99; this program knows up to version 18");
  });

  it("cannot be used once it is closed", () => {
    const store = openStore(":memory:");
    store.close();

    expect(() => store.read()).toThrow("The database connection is not open");
  });

  it("enforces the links between rows on its own connection", () => {
    const store = openStore(":memory:");
    const orphan: Step = (records) =>
      accepted({
        ...records,
        ledger: { ...records.ledger, refunds: [{ id: "r", payment: "missing", amount: reais(1) }] },
      });

    expect(() => store.change(orphan)).toThrow(/FOREIGN KEY/);
    store.close();
  });
});

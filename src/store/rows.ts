import type { AskCheck } from "../core/asks-check.ts";
import { asksOf } from "../core/asks-check.ts";
import { type Bank, type BankImport, emptyBank, type Movement, type Observation } from "../core/bank.ts";
import {
  type Attachment,
  type AttachmentRecord,
  type ConversationImport,
  type Conversations,
  emptyConversations,
  type Message,
  type MessageObservation,
} from "../core/conversation.ts";
import type { DayFailedProblem, DayRecord } from "../core/kept-days.ts";
import type { FailedProblem, ReadingRecord, UnsupportedProblem } from "../core/kept-readings.ts";
import {
  type Allocation,
  type BankEvidence,
  emptyLedger,
  type Item,
  type Ledger,
  type Payment,
  type Purpose,
  type Refund,
} from "../core/ledger.ts";
import { centavos } from "../core/money.ts";
import { type Identifier, type People, recordPerson } from "../core/people.ts";
import { checkedSettings, defaultProfile, type Gender, type Profile, wellFormedWork } from "../core/profile.ts";
import type { Action, Change, Command, Proposal, ProposalState } from "../core/proposals.ts";
import { readingOf } from "../core/reading.ts";
import type { Line, Settlement, SettlementState } from "../core/settlements.ts";

/**
 * Everything the application keeps: the ledger, the proposals about it, the settlements, what reads of the bank and of
 * conversations brought, what reading the files fetched gave, by their content, what reading the days of the
 * conversations gave, by conversation and day, the people with the identifiers they appear under, and the business's
 * profile, the words its screens use.
 */
export type Records = {
  readonly ledger: Ledger;
  readonly proposals: readonly Proposal[];
  readonly settlements: readonly Settlement[];
  readonly bank: Bank;
  readonly conversations: Conversations;
  readonly readings: readonly ReadingRecord[];
  readonly days: readonly DayRecord[];
  readonly people: People;
  readonly profile: Profile;
};

export const emptyRecords: Records = {
  ledger: emptyLedger,
  proposals: [],
  settlements: [],
  bank: emptyBank,
  conversations: emptyConversations,
  readings: [],
  days: [],
  people: [],
  profile: defaultProfile,
};

type PaymentRow = {
  readonly id: string;
  readonly payer: string;
  readonly receiver: string;
  readonly amount: number;
  readonly job: string | null;
  readonly origin: "bank" | "statement";
  readonly stated_day: string | null;
};

/** One document read that shows a payment, by the SHA-256 of the content read. */
type PaymentDocumentRow = { readonly payment: string; readonly hash: string };

type ItemRow = {
  readonly id: string;
  readonly job: string;
  readonly amount: number;
  readonly description: string;
  readonly day: string | null;
  readonly supplier_name: string | null;
  readonly supplier_tax_number: string | null;
};

/** One reading that supports an item, by the SHA-256 of the content read. */
type ItemEvidenceRow = { readonly item: string; readonly hash: string };

type ObligationRow = {
  readonly plan: string | null;
  readonly id: string;
  readonly debtor: string;
  readonly creditor: string;
  readonly amount: number;
  readonly job: string;
} & (
  | { readonly purpose: "reimbursement"; readonly item: string }
  | { readonly purpose: Exclude<Purpose["kind"], "reimbursement">; readonly item: null }
);

type ProposalRow = {
  readonly id: string;
  readonly state: ProposalState;
  readonly version: number;
  readonly changes: string;
};

type DecisionRow = {
  readonly proposal: string;
  readonly id: string;
  readonly expected_version: number;
  readonly author: string;
  readonly at: string;
} & (
  | { readonly action: "correct"; readonly changes: string }
  | { readonly action: Exclude<Action, "correct">; readonly changes: null }
);

type SettlementRow = {
  readonly id: string;
  readonly job: string;
  readonly state: SettlementState;
  readonly revision: number;
  readonly reason: string | null;
};

type ClosedRevisionRow = {
  readonly settlement: string;
  readonly number: number;
  readonly reason: string | null;
  readonly lines: string;
};

type BankImportRow = {
  readonly id: string;
  readonly source: BankImport["source"];
  readonly from_day: string;
  readonly to_day: string;
  readonly accounts: string;
  readonly at: string;
  readonly available_up_to: string | null;
  readonly rows_read: number;
  readonly left_out_forecast: number;
  readonly left_out_pending: number;
  readonly left_out_other_currency: number;
  readonly added: number;
  readonly changed: number;
  readonly missing: number;
  readonly returned: number;
};

type BankObservationRow = {
  readonly source: Movement["source"];
  readonly transaction_id: string;
  readonly account: string;
  readonly date: string;
  readonly amount: number;
  readonly direction: Movement["direction"];
  readonly description: string;
  readonly bank_description: string;
  readonly counterparty: string | null;
  readonly account_kind: NonNullable<Movement["accountKind"]> | null;
  readonly rail: string | null;
  readonly classification: string | null;
  readonly first_import: string;
  readonly missing_since: string | null;
  readonly previous: string;
};

type BankEvidenceRow = Omit<BankEvidence, "transaction"> & { readonly transaction_id: string };

type ConversationImportRow = {
  readonly id: string;
  readonly source: ConversationImport["source"];
  readonly conversation: string;
  readonly from_instant: string;
  readonly to_instant: string;
  readonly at: string;
  readonly synced_at: string | null;
  readonly rows_read: number;
  readonly left_out_reaction: number;
  readonly left_out_revoked: number;
  readonly left_out_deleted_for_me: number;
  readonly left_out_sticker: number;
  readonly left_out_empty: number;
  readonly added: number;
  readonly changed: number;
  readonly missing: number;
  readonly returned: number;
};

/** A yes or a no, as SQLite keeps it. */
type Flag = 0 | 1;

type MessageObservationRow = {
  readonly source: Message["source"];
  readonly conversation: string;
  readonly message_id: string;
  readonly at: string;
  readonly from_owner: Flag;
  readonly sender: string | null;
  readonly sender_name: string | null;
  readonly text: string | null;
  readonly quotes: string | null;
  readonly forwarded: Flag;
  readonly edited: Flag;
  readonly attachment_kind: Attachment["kind"] | null;
  readonly attachment_mime_type: string | null;
  readonly attachment_file_name: string | null;
  readonly attachment_caption: string | null;
  readonly attachment_on_machine: Flag | null;
  readonly first_import: string;
  readonly missing_since: string | null;
  readonly previous: string;
};

type AttachmentRow = {
  readonly source: AttachmentRecord["source"];
  readonly conversation: string;
  readonly message_id: string;
  readonly at: string;
} & (
  | {
      readonly state: "fetched";
      readonly hash: string;
      readonly bytes: number;
      readonly mime_type: string | null;
      readonly status: null;
    }
  | {
      readonly state: "unavailable";
      readonly hash: null;
      readonly bytes: null;
      readonly mime_type: null;
      readonly status: number;
    }
);

type ReadingRow = { readonly hash: string; readonly at: string } & (
  | {
      readonly state: "read";
      readonly reading: string;
      readonly model: string;
      readonly problem: null;
      readonly field: null;
    }
  | {
      readonly state: "unsupported";
      readonly reading: null;
      readonly model: null;
      readonly problem: UnsupportedProblem;
      readonly field: null;
    }
  | {
      readonly state: "failed";
      readonly reading: null;
      readonly model: string;
      readonly problem: FailedProblem;
      readonly field: string | null;
    }
);

type DayReadingRow = Pick<DayRecord, "source" | "conversation" | "day" | "hash" | "model" | "at"> &
  (
    | {
        readonly state: "read";
        readonly asks: string;
        readonly problem: null;
        readonly ask_check: null;
        readonly field: null;
      }
    | {
        readonly state: "failed";
        readonly asks: null;
        readonly problem: DayFailedProblem;
        readonly ask_check: AskCheck | null;
        readonly field: string | null;
      }
  );

type PersonRow = { readonly id: string; readonly name: string };

/** One identifier of a person. Only a chat sender has a source. */
type PersonIdentifierRow = { readonly person: string; readonly value: string } & (
  | { readonly kind: "chat-sender"; readonly source: Message["source"] }
  | { readonly kind: "name" | "tax-number"; readonly source: null }
);

/** The business's profile: what it calls a piece of work. */
type ProfileRow = {
  readonly work_singular: string;
  readonly work_plural: string;
  readonly work_gender: Gender;
  readonly settings: string | null;
};

/** The records as rows, one list per table. The names are the tables' and the fields are their columns. */
export type Rows = {
  readonly payments: readonly PaymentRow[];
  readonly payment_documents: readonly PaymentDocumentRow[];
  readonly items: readonly ItemRow[];
  readonly item_evidence: readonly ItemEvidenceRow[];
  readonly obligations: readonly ObligationRow[];
  readonly allocations: readonly Allocation[];
  readonly withdrawals: readonly { readonly allocation: string }[];
  readonly refunds: readonly Refund[];
  readonly proposals: readonly ProposalRow[];
  readonly decisions: readonly DecisionRow[];
  readonly settlements: readonly SettlementRow[];
  readonly closed_revisions: readonly ClosedRevisionRow[];
  readonly bank_imports: readonly BankImportRow[];
  readonly bank_observations: readonly BankObservationRow[];
  readonly pending_card_purchases: readonly BankObservationRow[];
  readonly bank_evidence: readonly BankEvidenceRow[];
  readonly conversation_imports: readonly ConversationImportRow[];
  readonly message_observations: readonly MessageObservationRow[];
  readonly attachments: readonly AttachmentRow[];
  readonly readings: readonly ReadingRow[];
  readonly day_readings: readonly DayReadingRow[];
  readonly people: readonly PersonRow[];
  readonly person_identifiers: readonly PersonIdentifierRow[];
  readonly profile: readonly ProfileRow[];
};

/** The records as rows. The profile is always one row, the default's too. */
export function toRows(records: Records): Rows {
  const { ledger, proposals, settlements, bank, conversations, readings, days, people, profile } = records;
  return {
    payments: ledger.payments.map(paymentRow),
    payment_documents: ledger.payments.flatMap(({ id, documents }) => documents.map((hash) => ({ payment: id, hash }))),
    items: ledger.items.map(itemRow),
    item_evidence: ledger.items.flatMap(({ id, evidence }) => evidence.map((hash) => ({ item: id, hash }))),
    obligations: ledger.obligations.map(({ purpose, ...obligation }) =>
      purpose.kind === "reimbursement"
        ? {
            ...obligation,
            plan: obligation.plan === undefined ? null : JSON.stringify(obligation.plan),
            purpose: purpose.kind,
            item: purpose.item,
          }
        : {
            ...obligation,
            plan: obligation.plan === undefined ? null : JSON.stringify(obligation.plan),
            purpose: purpose.kind,
            item: null,
          },
    ),
    allocations: ledger.allocations,
    withdrawals: ledger.withdrawals.map((allocation) => ({ allocation })),
    refunds: ledger.refunds,
    proposals: proposals.map(({ id, state, version, changes }) => ({
      id,
      state,
      version,
      changes: JSON.stringify(changes),
    })),
    decisions: proposals.flatMap((proposal) =>
      proposal.decisions.map((decision) => decisionRow(proposal.id, decision)),
    ),
    settlements: settlements.map(({ id, job, state, revision, reason }) => ({
      id,
      job,
      state,
      revision,
      reason: reason ?? null,
    })),
    closed_revisions: settlements.flatMap((settlement) =>
      settlement.closed.map(({ number, reason, lines }) => ({
        settlement: settlement.id,
        number,
        reason: reason ?? null,
        lines: JSON.stringify(lines),
      })),
    ),
    bank_imports: bank.imports.map(importRow),
    bank_observations: bank.observations.map(observationRow),
    pending_card_purchases: bank.pendingCards.map(observationRow),
    bank_evidence: ledger.bankEvidence.map(({ transaction, ...evidence }) => ({
      ...evidence,
      transaction_id: transaction,
    })),
    conversation_imports: conversations.imports.map(conversationImportRow),
    message_observations: conversations.observations.map(messageObservationRow),
    attachments: conversations.attachments.map(attachmentRow),
    readings: readings.map(readingRow),
    day_readings: days.map(dayReadingRow),
    people: people.map(({ id, name }) => ({ id, name })),
    person_identifiers: people.flatMap(({ id, identifiers }) =>
      identifiers.map((identifier) =>
        identifier.kind === "chat-sender" ? { person: id, ...identifier } : { person: id, ...identifier, source: null },
      ),
    ),
    profile: [
      {
        work_singular: profile.work.singular,
        work_plural: profile.work.plural,
        work_gender: profile.work.gender,
        settings: profile.settings === undefined ? null : JSON.stringify(profile.settings),
      },
    ],
  };
}

/**
 * The records the rows hold. The text of a JSON column was written by `toRows`, so it is read back as the type it was
 * written from, except a reading, which is evidence kept whole: it is read back only when the core takes it for a
 * reading, and a row whose reading is not one fails the whole read; and what a day asks, read back only when it is of
 * the shape of an answer, a row whose asks are not failing the whole read too, and checked against the day by the core
 * where the day is made, since the store makes no day. The people are read back only as the core records
 * them, each with their identifiers in order, so rows that break a rule of a person fail the whole read too. A field
 * that was `undefined` when written in JSON comes back absent, except in the earlier contents of a bank observation,
 * which come back with every field of a movement present.
 */
export function fromRows(rows: Rows): Records {
  return {
    ledger: {
      items: rows.items.map((row) => item(row, rows.item_evidence)),
      payments: rows.payments.map((row) => payment(row, rows.payment_documents)),
      obligations: rows.obligations.map(({ id, debtor, creditor, amount, job, ...row }) => ({
        id,
        debtor,
        creditor,
        amount: centavos(amount),
        job,
        ...(row.plan === null ? {} : { plan: JSON.parse(row.plan) }),
        purpose: row.purpose === "reimbursement" ? { kind: row.purpose, item: row.item } : { kind: row.purpose },
      })),
      allocations: rows.allocations.map((allocation) => ({ ...allocation, amount: centavos(allocation.amount) })),
      withdrawals: rows.withdrawals.map((withdrawal) => withdrawal.allocation),
      refunds: rows.refunds.map((refund) => ({ ...refund, amount: centavos(refund.amount) })),
      bankEvidence: rows.bank_evidence.map(({ id, payment, source, transaction_id }) => ({
        id,
        payment,
        source,
        transaction: transaction_id,
      })),
    },
    proposals: rows.proposals.map(({ changes, ...proposal }) => ({
      ...proposal,
      changes: JSON.parse(changes) as readonly Change[],
      decisions: rows.decisions.filter((decision) => decision.proposal === proposal.id).map(command),
    })),
    settlements: rows.settlements.map(({ reason, ...settlement }) => ({
      ...settlement,
      reason: reason ?? undefined,
      closed: rows.closed_revisions
        .filter((revision) => revision.settlement === settlement.id)
        .map((revision) => ({
          number: revision.number,
          reason: revision.reason ?? undefined,
          lines: JSON.parse(revision.lines) as readonly Line[],
        })),
    })),
    bank: {
      imports: rows.bank_imports.map(bankImport),
      observations: rows.bank_observations.map(observation),
      pendingCards: rows.pending_card_purchases.map(observation),
    },
    conversations: {
      imports: rows.conversation_imports.map(conversationImport),
      observations: rows.message_observations.map(messageObservation),
      attachments: rows.attachments.map(attachmentRecord),
    },
    readings: rows.readings.map(readingRecord),
    days: rows.day_readings.map(dayRecord),
    people: peopleOf(rows.people, rows.person_identifiers),
    profile: profileOf(rows.profile),
  };
}

/**
 * The profile the rows hold: the default when they hold none, as a database brought forward does; else its word, read
 * back only when the core holds it well formed, a row whose word is not failing the whole read.
 */
function profileOf(rows: readonly ProfileRow[]): Profile {
  const [row] = rows;
  if (row === undefined) {
    return defaultProfile;
  }
  const work = { singular: row.work_singular, plural: row.work_plural, gender: row.work_gender };
  if (!wellFormedWork(work)) {
    throw new Error(
      `profile: what is kept as the word for a piece of work is not well formed: ${JSON.stringify(work)}`,
    );
  }
  return row.settings === null ? { work } : { work, settings: checkedSettings(JSON.parse(row.settings)) };
}

/** The people the rows hold, each recorded in turn by the core's rules, with the identifiers rows name for them. */
function peopleOf(people: readonly PersonRow[], identifiers: readonly PersonIdentifierRow[]): People {
  return people.reduce<People>((kept, { id, name }) => {
    const recorded = recordPerson(kept, {
      id,
      name,
      identifiers: identifiers.filter((row) => row.person === id).map(identifierOf),
    });
    if (!recorded.ok) {
      throw new Error(`people: what is kept of the person ${id} breaks a rule: ${JSON.stringify(recorded.refusal)}`);
    }
    return recorded.value;
  }, []);
}

function identifierOf({ kind, source, value }: PersonIdentifierRow): Identifier {
  return kind === "chat-sender" ? { kind, source, value } : { kind, value };
}

function paymentRow({ id, payer, receiver, amount, job, origin, statedDay }: Payment): PaymentRow {
  return { id, payer, receiver, amount, job: job ?? null, origin, stated_day: statedDay ?? null };
}

/** The payment a row holds, with the documents `documents` names for it, in the order they were written. */
function payment(row: PaymentRow, documents: readonly PaymentDocumentRow[]): Payment {
  const { id, payer, receiver, origin } = row;
  return {
    id,
    payer,
    receiver,
    amount: centavos(row.amount),
    job: row.job ?? undefined,
    origin,
    ...(row.stated_day === null ? {} : { statedDay: row.stated_day }),
    documents: documents.filter((each) => each.payment === id).map((each) => each.hash),
  };
}

function itemRow({ id, job, amount, description, day, supplierName, supplierTaxNumber }: Item): ItemRow {
  return {
    id,
    job,
    amount,
    description,
    day: day ?? null,
    supplier_name: supplierName ?? null,
    supplier_tax_number: supplierTaxNumber ?? null,
  };
}

/** The item a row holds, with the readings `evidence` names for it, in the order they were written. */
function item(row: ItemRow, evidence: readonly ItemEvidenceRow[]): Item {
  const { id, job, description } = row;
  return {
    id,
    job,
    amount: centavos(row.amount),
    description,
    day: row.day ?? undefined,
    supplierName: row.supplier_name ?? undefined,
    supplierTaxNumber: row.supplier_tax_number ?? undefined,
    evidence: evidence.filter((each) => each.item === id).map((each) => each.hash),
  };
}

function decisionRow(proposal: string, decision: Command): DecisionRow {
  const { id, expectedVersion, author, at } = decision;
  const row = { proposal, id, expected_version: expectedVersion, author, at };
  return decision.action === "correct"
    ? { ...row, action: decision.action, changes: JSON.stringify(decision.changes) }
    : { ...row, action: decision.action, changes: null };
}

function command(row: DecisionRow): Command {
  const { proposal, id, expected_version: expectedVersion, author, at } = row;
  const decision = { id, proposal, expectedVersion, author, at };
  return row.action === "correct"
    ? { ...decision, action: row.action, changes: JSON.parse(row.changes) as readonly Change[] }
    : { ...decision, action: row.action };
}

function importRow(made: BankImport): BankImportRow {
  const { from, to, accounts, availableUpTo, rows, leftOut, result, ...rest } = made;
  return {
    ...rest,
    from_day: from,
    to_day: to,
    accounts: JSON.stringify(accounts),
    available_up_to: availableUpTo ?? null,
    rows_read: rows,
    left_out_forecast: leftOut.forecast,
    left_out_pending: leftOut.pending,
    left_out_other_currency: leftOut.otherCurrency,
    ...result,
  };
}

function bankImport(row: BankImportRow): BankImport {
  const { id, source, at, added, changed, missing, returned } = row;
  return {
    id,
    source,
    from: row.from_day,
    to: row.to_day,
    accounts: JSON.parse(row.accounts) as readonly string[],
    at,
    availableUpTo: row.available_up_to ?? undefined,
    rows: row.rows_read,
    leftOut: {
      forecast: row.left_out_forecast,
      pending: row.left_out_pending,
      otherCurrency: row.left_out_other_currency,
    },
    result: { added, changed, missing, returned },
  };
}

function observationRow({ movement, firstImport, missingSince, previous }: Observation): BankObservationRow {
  const { transaction, bankDescription, counterparty, accountKind, rail, classification, ...rest } = movement;
  return {
    ...rest,
    transaction_id: transaction,
    bank_description: bankDescription,
    counterparty: counterparty ?? null,
    account_kind: accountKind ?? null,
    rail: rail ?? null,
    classification: classification ?? null,
    first_import: firstImport,
    missing_since: missingSince ?? null,
    previous: JSON.stringify(previous),
  };
}

function observation(row: BankObservationRow): Observation {
  const { source, account, date, direction, description } = row;
  return {
    movement: {
      source,
      transaction: row.transaction_id,
      account,
      date,
      amount: centavos(row.amount),
      direction,
      description,
      bankDescription: row.bank_description,
      counterparty: row.counterparty ?? undefined,
      accountKind: row.account_kind ?? undefined,
      rail: row.rail ?? undefined,
      classification: row.classification ?? undefined,
    },
    firstImport: row.first_import,
    missingSince: row.missing_since ?? undefined,
    previous: (JSON.parse(row.previous) as readonly Movement[]).map(earlierContent),
  };
}

/**
 * An earlier content of an observation as `toRows` wrote it, in JSON, which leaves out a field that was `undefined`.
 * One written before the kind of account, the rail and the classification were read has none of the three. Every field
 * that may be `undefined` is read back present, as `undefined` when it is not there, as the movement it was written
 * from held it.
 */
function earlierContent(written: Movement): Movement {
  const { counterparty, accountKind, rail, classification } = written;
  return { ...written, counterparty, accountKind, rail, classification };
}

function conversationImportRow(made: ConversationImport): ConversationImportRow {
  const { from, to, syncedAt, rows, leftOut, result, ...rest } = made;
  return {
    ...rest,
    from_instant: from,
    to_instant: to,
    synced_at: syncedAt ?? null,
    rows_read: rows,
    left_out_reaction: leftOut.reaction,
    left_out_revoked: leftOut.revoked,
    left_out_deleted_for_me: leftOut.deletedForMe,
    left_out_sticker: leftOut.sticker,
    left_out_empty: leftOut.empty,
    ...result,
  };
}

function conversationImport(row: ConversationImportRow): ConversationImport {
  const { id, source, conversation, at, added, changed, missing, returned } = row;
  return {
    id,
    source,
    conversation,
    from: row.from_instant,
    to: row.to_instant,
    at,
    syncedAt: row.synced_at ?? undefined,
    rows: row.rows_read,
    leftOut: {
      reaction: row.left_out_reaction,
      revoked: row.left_out_revoked,
      deletedForMe: row.left_out_deleted_for_me,
      sticker: row.left_out_sticker,
      empty: row.left_out_empty,
    },
    result: { added, changed, missing, returned },
  };
}

function messageObservationRow(observation: MessageObservation): MessageObservationRow {
  const { message, firstImport, missingSince, previous } = observation;
  const { attachment } = message;
  return {
    source: message.source,
    conversation: message.conversation,
    message_id: message.message,
    at: message.at,
    from_owner: flag(message.fromOwner),
    sender: message.sender ?? null,
    sender_name: message.senderName ?? null,
    text: message.text ?? null,
    quotes: message.quotes ?? null,
    forwarded: flag(message.forwarded),
    edited: flag(message.edited),
    attachment_kind: attachment?.kind ?? null,
    attachment_mime_type: attachment?.mimeType ?? null,
    attachment_file_name: attachment?.fileName ?? null,
    attachment_caption: attachment?.caption ?? null,
    attachment_on_machine: attachment === undefined ? null : flag(attachment.onMachine),
    first_import: firstImport,
    missing_since: missingSince ?? null,
    previous: JSON.stringify(previous),
  };
}

function messageObservation(row: MessageObservationRow): MessageObservation {
  return {
    message: {
      source: row.source,
      conversation: row.conversation,
      message: row.message_id,
      at: row.at,
      fromOwner: row.from_owner === 1,
      sender: row.sender ?? undefined,
      senderName: row.sender_name ?? undefined,
      text: row.text ?? undefined,
      quotes: row.quotes ?? undefined,
      forwarded: row.forwarded === 1,
      edited: row.edited === 1,
      attachment:
        row.attachment_kind === null
          ? undefined
          : {
              kind: row.attachment_kind,
              mimeType: row.attachment_mime_type ?? undefined,
              fileName: row.attachment_file_name ?? undefined,
              caption: row.attachment_caption ?? undefined,
              onMachine: row.attachment_on_machine === 1,
            },
    },
    firstImport: row.first_import,
    missingSince: row.missing_since ?? undefined,
    previous: JSON.parse(row.previous) as readonly Message[],
  };
}

function attachmentRow(record: AttachmentRecord): AttachmentRow {
  const key = { source: record.source, conversation: record.conversation, message_id: record.message, at: record.at };
  return record.state === "fetched"
    ? {
        ...key,
        state: record.state,
        hash: record.hash,
        bytes: record.bytes,
        mime_type: record.mimeType ?? null,
        status: null,
      }
    : { ...key, state: record.state, hash: null, bytes: null, mime_type: null, status: record.status };
}

function attachmentRecord(row: AttachmentRow): AttachmentRecord {
  const key = { source: row.source, conversation: row.conversation, message: row.message_id, at: row.at };
  return row.state === "fetched"
    ? { ...key, state: row.state, hash: row.hash, bytes: row.bytes, mimeType: row.mime_type ?? undefined }
    : { ...key, state: row.state, status: row.status };
}

function readingRow(record: ReadingRecord): ReadingRow {
  const { hash, at } = record;
  switch (record.state) {
    case "read":
      return {
        hash,
        at,
        state: record.state,
        reading: JSON.stringify(record.reading),
        model: record.model,
        problem: null,
        field: null,
      };
    case "unsupported":
      return { hash, at, state: record.state, reading: null, model: null, problem: record.problem, field: null };
    case "failed":
      return {
        hash,
        at,
        state: record.state,
        reading: null,
        model: record.model,
        problem: record.problem,
        field: record.field ?? null,
      };
  }
}

function readingRecord(row: ReadingRow): ReadingRecord {
  const { hash, at } = row;
  switch (row.state) {
    case "read": {
      const reading = readingOf(JSON.parse(row.reading));
      if (!reading.ok) {
        throw new Error(
          `readings: what is kept as the reading of ${hash} is not a reading, at ${reading.refusal.field}`,
        );
      }
      return { hash, at, state: row.state, reading: reading.value, model: row.model };
    }
    case "unsupported":
      return { hash, at, state: row.state, problem: row.problem };
    case "failed":
      return { hash, at, state: row.state, problem: row.problem, field: row.field ?? undefined, model: row.model };
  }
}

function dayReadingRow(record: DayRecord): DayReadingRow {
  const { source, conversation, day, hash, model, at } = record;
  const key = { source, conversation, day, hash, model, at };
  return record.state === "read"
    ? { ...key, state: record.state, asks: JSON.stringify(record.reading), problem: null, ask_check: null, field: null }
    : {
        ...key,
        state: record.state,
        asks: null,
        problem: record.problem,
        ask_check: record.check ?? null,
        field: record.field ?? null,
      };
}

function dayRecord(row: DayReadingRow): DayRecord {
  const { source, conversation, day, hash, model, at } = row;
  const key = { source, conversation, day, hash, model, at };
  if (row.state === "failed") {
    const { problem } = row;
    return { ...key, state: row.state, problem, check: row.ask_check ?? undefined, field: row.field ?? undefined };
  }
  const reading = asksOf(JSON.parse(row.asks));
  if (!reading.ok) {
    throw new Error(
      `day_readings: what is kept as the reading of the day ${day} is not what a day asks, at ${reading.refusal.field}`,
    );
  }
  return { ...key, state: row.state, reading: reading.value };
}

function flag(value: boolean): Flag {
  return value ? 1 : 0;
}

import Database from "better-sqlite3";
import type { Outcome } from "../core/outcome.ts";
import { fromRows, type Records, type Rows, toRows } from "./rows.ts";
import { migrations } from "./schema.ts";

export { emptyRecords, type Records } from "./rows.ts";

/** The records of one installation, kept in a SQLite database. */
export type Store = {
  read(): Records;
  /**
   * Reads the records, lets `change` work out new ones, and writes them, all in one transaction. A refusal writes
   * nothing. If `change` or the database fails, nothing is written and the error is thrown.
   */
  change<Refusal>(change: (records: Records) => Outcome<Records, Refusal>): Outcome<Records, Refusal>;
  close(): void;
};

type Connection = InstanceType<typeof Database>;

type Row = Readonly<Record<string, string | number | null>>;

/**
 * The columns that identify a row of a table and the rest of its columns, and whether the table is written whole: its
 * rows all removed and written again, so that one may go.
 */
type Columns = { readonly key: readonly string[]; readonly rest: readonly string[]; readonly whole?: true };

/**
 * Each table with its columns, in the order rows must be written for a row to exist before another refers to it. The
 * identifiers of people are written whole: one given by mistake is taken away, and one taken from a person and given to
 * another, or to the same one again, comes after the identifiers that person had.
 */
function tables(): Readonly<Record<keyof Rows, Columns>> {
  return {
    payments: { key: ["id"], rest: ["payer", "receiver", "amount", "job", "origin"] },
    items: {
      key: ["id"],
      rest: ["job", "amount", "description", "day", "supplier_name", "supplier_tax_number"],
    },
    item_evidence: { key: ["item", "hash"], rest: [] },
    obligations: { key: ["id"], rest: ["debtor", "creditor", "amount", "job", "purpose", "item"] },
    allocations: { key: ["id"], rest: ["payment", "obligation", "amount"] },
    withdrawals: { key: ["allocation"], rest: [] },
    refunds: { key: ["id"], rest: ["payment", "amount"] },
    proposals: { key: ["id"], rest: ["state", "version", "changes"] },
    decisions: { key: ["proposal", "id"], rest: ["expected_version", "author", "at", "action", "changes"] },
    settlements: { key: ["id"], rest: ["job", "state", "revision", "reason"] },
    closed_revisions: { key: ["settlement", "number"], rest: ["reason", "lines"] },
    bank_imports: {
      key: ["id"],
      rest: [
        "source",
        "from_day",
        "to_day",
        "accounts",
        "at",
        "available_up_to",
        "rows_read",
        "left_out_forecast",
        "left_out_pending",
        "left_out_other_currency",
        "added",
        "changed",
        "missing",
        "returned",
      ],
    },
    bank_observations: {
      key: ["source", "transaction_id"],
      rest: [
        "account",
        "date",
        "amount",
        "direction",
        "description",
        "bank_description",
        "counterparty",
        "account_kind",
        "rail",
        "classification",
        "first_import",
        "missing_since",
        "previous",
      ],
    },
    bank_evidence: { key: ["id"], rest: ["payment", "source", "transaction_id"] },
    conversation_imports: {
      key: ["id"],
      rest: [
        "source",
        "conversation",
        "from_instant",
        "to_instant",
        "at",
        "synced_at",
        "rows_read",
        "left_out_reaction",
        "left_out_revoked",
        "left_out_deleted_for_me",
        "left_out_sticker",
        "left_out_empty",
        "added",
        "changed",
        "missing",
        "returned",
      ],
    },
    message_observations: {
      key: ["source", "conversation", "message_id"],
      rest: [
        "at",
        "from_owner",
        "sender",
        "sender_name",
        "text",
        "quotes",
        "forwarded",
        "edited",
        "attachment_kind",
        "attachment_mime_type",
        "attachment_file_name",
        "attachment_caption",
        "attachment_on_machine",
        "first_import",
        "missing_since",
        "previous",
      ],
    },
    attachments: {
      key: ["source", "conversation", "message_id"],
      rest: ["state", "hash", "bytes", "mime_type", "status", "at"],
    },
    readings: { key: ["hash"], rest: ["state", "reading", "model", "problem", "field", "at"] },
    people: { key: ["id"], rest: ["name"] },
    person_identifiers: { key: ["kind", "value"], rest: ["person", "source"], whole: true },
  };
}

/** Opens the database at `path`, creating it or bringing its schema up to date. `:memory:` gives a temporary one. */
export function openStore(path: string): Store {
  const connection = new Database(path);
  connection.pragma("foreign_keys = ON");
  migrate(connection);
  return {
    read: () => read(connection),
    change: (change) =>
      connection
        .transaction(() => {
          const before = read(connection);
          const outcome = change(before);
          if (outcome.ok) {
            write(connection, toRows(before), toRows(outcome.value));
          }
          return outcome;
        })
        .immediate(),
    close: () => {
      connection.close();
    },
  };
}

function migrate(connection: Connection): void {
  const version = connection.pragma("user_version", { simple: true }) as number;
  if (version > migrations.length) {
    throw new Error(
      `the database is at schema version ${version}; this program knows up to version ${migrations.length}`,
    );
  }
  connection.transaction(() => {
    for (const step of migrations.slice(version)) {
      connection.exec(step);
    }
    connection.pragma(`user_version = ${migrations.length}`);
  })();
}

function read(connection: Connection): Records {
  const layout = tables();
  const select = <Name extends keyof Rows>(name: Name) => {
    const { key, rest } = layout[name];
    const rows = connection.prepare(`SELECT ${[...key, ...rest].join(", ")} FROM ${name} ORDER BY position`).all();
    return rows as Rows[Name];
  };
  return fromRows({
    payments: select("payments"),
    items: select("items"),
    item_evidence: select("item_evidence"),
    obligations: select("obligations"),
    allocations: select("allocations"),
    withdrawals: select("withdrawals"),
    refunds: select("refunds"),
    proposals: select("proposals"),
    decisions: select("decisions"),
    settlements: select("settlements"),
    closed_revisions: select("closed_revisions"),
    bank_imports: select("bank_imports"),
    bank_observations: select("bank_observations"),
    bank_evidence: select("bank_evidence"),
    conversation_imports: select("conversation_imports"),
    message_observations: select("message_observations"),
    attachments: select("attachments"),
    readings: select("readings"),
    people: select("people"),
    person_identifiers: select("person_identifiers"),
  });
}

/**
 * Writes every row of `after`: a new one is added and an existing one takes its new values. Nothing is ever removed,
 * so `after` must still hold every row of `before`, except in a table written whole, whose rows are all removed and
 * added again, in the order of `after`, so that the database refuses two rows under the same key there too.
 */
function write(connection: Connection, before: Rows, after: Rows): void {
  const layout = tables();
  for (const name of Object.keys(layout) as readonly (keyof Rows)[]) {
    const { key, rest, whole } = layout[name];
    const keyOf = (row: Row) => JSON.stringify(key.map((column) => row[column]));
    const kept = new Set(after[name].map(keyOf));
    if (whole) {
      connection.prepare(`DELETE FROM ${name}`).run();
    } else if (before[name].some((row) => !kept.has(keyOf(row)))) {
      throw new Error(`${name}: a stored row is missing from the new records`);
    }
    const columns = [...key, ...rest];
    const update =
      rest.length === 0 ? "NOTHING" : `UPDATE SET ${rest.map((column) => `${column} = excluded.${column}`).join(", ")}`;
    const onConflict = whole ? "" : `ON CONFLICT (${key.join(", ")}) DO ${update}`;
    const upsert = connection.prepare(
      `INSERT INTO ${name} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) ${onConflict}`,
    );
    for (const row of after[name] as readonly Row[]) {
      upsert.run(...columns.map((column) => row[column]));
    }
  }
}

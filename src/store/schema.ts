/**
 * The database schema, as the list of steps that built it. A database records how many steps it has had in
 * `user_version`; opening it applies the rest. A step is never edited once released: a change is a new step.
 *
 * The tables state the rules a row can be checked against on its own or against the row it refers to. Rules about
 * sums across rows, such as a payment never being allocated beyond what it has available, are checked by the core
 * before anything is written.
 *
 * `position` keeps rows in the order they were recorded.
 */
export const migrations: readonly string[] = [
  `
  CREATE TABLE payments (
    position INTEGER PRIMARY KEY,
    id       TEXT NOT NULL UNIQUE,
    payer    TEXT NOT NULL,
    receiver TEXT NOT NULL CHECK (receiver <> payer),
    amount   INTEGER NOT NULL CHECK (amount > 0),
    job      TEXT,
    origin   TEXT NOT NULL CHECK (origin IN ('bank', 'statement'))
  ) STRICT;

  CREATE TABLE obligations (
    position INTEGER PRIMARY KEY,
    id       TEXT NOT NULL UNIQUE,
    debtor   TEXT NOT NULL,
    creditor TEXT NOT NULL CHECK (creditor <> debtor),
    amount   INTEGER NOT NULL CHECK (amount > 0),
    job      TEXT NOT NULL,
    purpose  TEXT NOT NULL CHECK (purpose IN ('reimbursement', 'contract', 'service')),
    item     TEXT,
    CHECK ((purpose = 'reimbursement') = (item IS NOT NULL))
  ) STRICT;

  CREATE TABLE allocations (
    position   INTEGER PRIMARY KEY,
    id         TEXT NOT NULL UNIQUE,
    payment    TEXT NOT NULL REFERENCES payments (id),
    obligation TEXT NOT NULL REFERENCES obligations (id),
    amount     INTEGER NOT NULL CHECK (amount > 0)
  ) STRICT;

  CREATE TABLE withdrawals (
    position   INTEGER PRIMARY KEY,
    allocation TEXT NOT NULL UNIQUE REFERENCES allocations (id)
  ) STRICT;

  CREATE TABLE refunds (
    position INTEGER PRIMARY KEY,
    id       TEXT NOT NULL UNIQUE,
    payment  TEXT NOT NULL REFERENCES payments (id),
    amount   INTEGER NOT NULL CHECK (amount > 0)
  ) STRICT;

  CREATE TABLE proposals (
    position INTEGER PRIMARY KEY,
    id       TEXT NOT NULL UNIQUE,
    state    TEXT NOT NULL CHECK (state IN ('suggested', 'pending', 'confirmed', 'corrected', 'rejected')),
    version  INTEGER NOT NULL CHECK (version >= 1),
    changes  TEXT NOT NULL CHECK (json_valid(changes))
  ) STRICT;

  CREATE TABLE decisions (
    position         INTEGER PRIMARY KEY,
    proposal         TEXT NOT NULL REFERENCES proposals (id),
    id               TEXT NOT NULL,
    expected_version INTEGER NOT NULL,
    author           TEXT NOT NULL,
    at               TEXT NOT NULL,
    action           TEXT NOT NULL CHECK (action IN ('confirm', 'correct', 'reject', 'defer')),
    changes          TEXT CHECK (changes IS NULL OR json_valid(changes)),
    UNIQUE (proposal, id),
    CHECK ((action = 'correct') = (changes IS NOT NULL))
  ) STRICT;

  CREATE TABLE settlements (
    position INTEGER PRIMARY KEY,
    id       TEXT NOT NULL UNIQUE,
    job      TEXT NOT NULL,
    state    TEXT NOT NULL CHECK (state IN ('open', 'closed')),
    revision INTEGER NOT NULL CHECK (revision >= 1),
    reason   TEXT
  ) STRICT;

  CREATE TABLE closed_revisions (
    position   INTEGER PRIMARY KEY,
    settlement TEXT NOT NULL REFERENCES settlements (id),
    number     INTEGER NOT NULL,
    reason     TEXT,
    lines      TEXT NOT NULL CHECK (json_valid(lines)),
    UNIQUE (settlement, number)
  ) STRICT;
  `,
];

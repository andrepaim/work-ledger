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
  `
  CREATE TABLE bank_imports (
    position                INTEGER PRIMARY KEY,
    id                      TEXT NOT NULL UNIQUE,
    source                  TEXT NOT NULL,
    from_day                TEXT NOT NULL CHECK (from_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    to_day                  TEXT NOT NULL CHECK (to_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    accounts                TEXT NOT NULL CHECK (json_valid(accounts)),
    at                      TEXT NOT NULL,
    available_up_to         TEXT,
    rows_read               INTEGER NOT NULL CHECK (rows_read >= 0),
    left_out_forecast       INTEGER NOT NULL CHECK (left_out_forecast >= 0),
    left_out_pending        INTEGER NOT NULL CHECK (left_out_pending >= 0),
    left_out_other_currency INTEGER NOT NULL CHECK (left_out_other_currency >= 0),
    added                   INTEGER NOT NULL CHECK (added >= 0),
    changed                 INTEGER NOT NULL CHECK (changed >= 0),
    missing                 INTEGER NOT NULL CHECK (missing >= 0),
    returned                INTEGER NOT NULL CHECK (returned >= 0),
    CHECK (from_day <= to_day)
  ) STRICT;

  CREATE TABLE bank_observations (
    position         INTEGER PRIMARY KEY,
    source           TEXT NOT NULL,
    transaction_id   TEXT NOT NULL,
    account          TEXT NOT NULL,
    date             TEXT NOT NULL
                     CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
    amount           INTEGER NOT NULL CHECK (amount > 0),
    direction        TEXT NOT NULL CHECK (direction IN ('in', 'out')),
    description      TEXT NOT NULL,
    bank_description TEXT NOT NULL,
    counterparty     TEXT,
    first_import     TEXT NOT NULL REFERENCES bank_imports (id),
    missing_since    TEXT REFERENCES bank_imports (id),
    previous         TEXT NOT NULL CHECK (json_valid(previous)),
    UNIQUE (source, transaction_id)
  ) STRICT;
  `,
  `
  CREATE TABLE bank_evidence (
    position       INTEGER PRIMARY KEY,
    id             TEXT NOT NULL UNIQUE,
    payment        TEXT NOT NULL REFERENCES payments (id),
    source         TEXT NOT NULL,
    transaction_id TEXT NOT NULL,
    FOREIGN KEY (source, transaction_id) REFERENCES bank_observations (source, transaction_id)
  ) STRICT;
  `,
  `
  CREATE TABLE conversation_imports (
    position                INTEGER PRIMARY KEY,
    id                      TEXT NOT NULL UNIQUE,
    source                  TEXT NOT NULL,
    conversation            TEXT NOT NULL,
    from_instant            TEXT NOT NULL
                            CHECK (from_instant GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z'),
    to_instant              TEXT NOT NULL
                            CHECK (to_instant GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z'),
    at                      TEXT NOT NULL,
    synced_at               TEXT,
    rows_read               INTEGER NOT NULL CHECK (rows_read >= 0),
    left_out_reaction       INTEGER NOT NULL CHECK (left_out_reaction >= 0),
    left_out_revoked        INTEGER NOT NULL CHECK (left_out_revoked >= 0),
    left_out_deleted_for_me INTEGER NOT NULL CHECK (left_out_deleted_for_me >= 0),
    left_out_sticker        INTEGER NOT NULL CHECK (left_out_sticker >= 0),
    left_out_empty          INTEGER NOT NULL CHECK (left_out_empty >= 0),
    added                   INTEGER NOT NULL CHECK (added >= 0),
    changed                 INTEGER NOT NULL CHECK (changed >= 0),
    missing                 INTEGER NOT NULL CHECK (missing >= 0),
    returned                INTEGER NOT NULL CHECK (returned >= 0),
    CHECK (from_instant < to_instant)
  ) STRICT;

  CREATE TABLE message_observations (
    position              INTEGER PRIMARY KEY,
    source                TEXT NOT NULL,
    conversation          TEXT NOT NULL,
    message_id            TEXT NOT NULL,
    at                    TEXT NOT NULL
                          CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9]Z'),
    from_owner            INTEGER NOT NULL CHECK (from_owner IN (0, 1)),
    sender                TEXT,
    sender_name           TEXT,
    text                  TEXT,
    quotes                TEXT,
    forwarded             INTEGER NOT NULL CHECK (forwarded IN (0, 1)),
    edited                INTEGER NOT NULL CHECK (edited IN (0, 1)),
    attachment_kind       TEXT CHECK (attachment_kind IN ('image', 'document', 'audio', 'video', 'other')),
    attachment_mime_type  TEXT,
    attachment_file_name  TEXT,
    attachment_caption    TEXT,
    attachment_on_machine INTEGER CHECK (attachment_on_machine IN (0, 1)),
    first_import          TEXT NOT NULL REFERENCES conversation_imports (id),
    missing_since         TEXT REFERENCES conversation_imports (id),
    previous              TEXT NOT NULL CHECK (json_valid(previous)),
    UNIQUE (source, conversation, message_id),
    CHECK ((attachment_kind IS NULL) = (attachment_on_machine IS NULL)),
    CHECK (attachment_kind IS NOT NULL
           OR (attachment_mime_type IS NULL AND attachment_file_name IS NULL AND attachment_caption IS NULL))
  ) STRICT;
  `,
  `
  CREATE TABLE attachments (
    position     INTEGER PRIMARY KEY,
    source       TEXT NOT NULL,
    conversation TEXT NOT NULL,
    message_id   TEXT NOT NULL,
    state        TEXT NOT NULL CHECK (state IN ('fetched', 'unavailable')),
    hash         TEXT CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
    bytes        INTEGER CHECK (bytes >= 0),
    mime_type    TEXT,
    status       INTEGER CHECK (status BETWEEN 100 AND 599),
    at           TEXT NOT NULL
                 CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
    UNIQUE (source, conversation, message_id),
    FOREIGN KEY (source, conversation, message_id)
      REFERENCES message_observations (source, conversation, message_id),
    CHECK ((state = 'fetched') = (hash IS NOT NULL AND bytes IS NOT NULL AND status IS NULL)),
    CHECK ((state = 'unavailable') = (status IS NOT NULL AND hash IS NULL AND bytes IS NULL AND mime_type IS NULL))
  ) STRICT;
  `,
  // The same content can be the file of several messages, so nothing ties a reading to one row of `attachments`: the
  // core records a reading only for a content some attachment was fetched with. The reading is kept whole as JSON,
  // never queried by its fields, and the store checks it is a reading when it reads it.
  `
  CREATE TABLE readings (
    position INTEGER PRIMARY KEY,
    hash     TEXT NOT NULL UNIQUE CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
    state    TEXT NOT NULL CHECK (state IN ('read', 'unsupported', 'failed')),
    reading  TEXT CHECK (json_valid(reading)),
    model    TEXT CHECK (length(model) BETWEEN 1 AND 100 AND model NOT GLOB '*[^!-~]*'),
    problem  TEXT CHECK (problem IN ('empty-document', 'document-too-large', 'unsupported-document', 'answer-incomplete',
                                     'answer-empty', 'answer-not-json', 'answer-of-another-shape', 'not-well-formed')),
    field    TEXT CHECK (length(field) BETWEEN 1 AND 200 AND trim(field) <> ''),
    at       TEXT NOT NULL
             CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
    CHECK ((state = 'read') = (reading IS NOT NULL AND model IS NOT NULL AND problem IS NULL)),
    CHECK ((state = 'unsupported') = (problem IS NOT NULL
                                      AND problem IN ('empty-document', 'document-too-large', 'unsupported-document')
                                      AND reading IS NULL AND model IS NULL)),
    CHECK ((state = 'failed') = (problem IS NOT NULL
                                 AND problem IN ('answer-incomplete', 'answer-empty', 'answer-not-json',
                                                 'answer-of-another-shape', 'not-well-formed')
                                 AND reading IS NULL AND model IS NOT NULL)),
    CHECK ((field IS NOT NULL) = (problem IS NOT NULL AND problem IN ('answer-of-another-shape', 'not-well-formed')))
  ) STRICT;
  `,
  // An item says nothing of who paid, so nothing ties it to a payment. A reimbursement points at an item of its own job
  // through a foreign key over the item and the job, which needs `obligations` built again; allocations refer to it
  // meanwhile, so the keys are checked when the migration commits. No earlier version kept items, so a reimbursement it
  // holds names an item that is nowhere: the step refuses to run, naming each, rather than invent the item. The reading
  // an item's evidence names is not tied to a row of `readings`, as the core does not check it either.
  `
  CREATE TABLE items (
    position            INTEGER PRIMARY KEY,
    id                  TEXT NOT NULL UNIQUE,
    job                 TEXT NOT NULL,
    amount              INTEGER NOT NULL CHECK (amount > 0),
    description         TEXT NOT NULL CHECK (length(description) <= 200 AND trim(description) <> ''),
    day                 TEXT CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(day) IS day),
    supplier_name       TEXT CHECK (length(supplier_name) <= 200 AND trim(supplier_name) <> ''),
    supplier_tax_number TEXT CHECK (length(supplier_tax_number) IN (11, 14) AND supplier_tax_number NOT GLOB '*[^0-9]*'),
    UNIQUE (id, job)
  ) STRICT;

  CREATE TABLE item_evidence (
    position INTEGER PRIMARY KEY,
    item     TEXT NOT NULL REFERENCES items (id),
    hash     TEXT NOT NULL CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
    UNIQUE (item, hash)
  ) STRICT;

  CREATE TEMP TABLE reimbursements_without_items (obligations TEXT NOT NULL);
  CREATE TEMP TRIGGER refuse_reimbursements_without_items BEFORE INSERT ON reimbursements_without_items
  BEGIN
    SELECT RAISE(ABORT, 'cannot add the items: the reimbursement obligations ' || NEW.obligations
                        || ' name items this database does not keep');
  END;
  INSERT INTO reimbursements_without_items
    SELECT group_concat(id, ', ' ORDER BY position) FROM obligations WHERE purpose = 'reimbursement'
    HAVING count(*) > 0;
  DROP TRIGGER refuse_reimbursements_without_items;
  DROP TABLE reimbursements_without_items;

  PRAGMA defer_foreign_keys = ON;
  CREATE TEMP TABLE obligations_before_items AS SELECT * FROM obligations;
  DROP TABLE obligations;
  CREATE TABLE obligations (
    position INTEGER PRIMARY KEY,
    id       TEXT NOT NULL UNIQUE,
    debtor   TEXT NOT NULL,
    creditor TEXT NOT NULL CHECK (creditor <> debtor),
    amount   INTEGER NOT NULL CHECK (amount > 0),
    job      TEXT NOT NULL,
    purpose  TEXT NOT NULL CHECK (purpose IN ('reimbursement', 'contract', 'service')),
    item     TEXT,
    CHECK ((purpose = 'reimbursement') = (item IS NOT NULL)),
    FOREIGN KEY (item, job) REFERENCES items (id, job)
  ) STRICT;
  INSERT INTO obligations SELECT * FROM obligations_before_items;
  DROP TABLE obligations_before_items;
  `,
  // A reading now holds its remarks, and no earlier version kept any, so each reading kept is given none. A kept
  // reading that is not an object is left as it is, and still fails the read.
  `
  UPDATE readings SET reading = json_insert(reading, '$.remarks', json('[]')) WHERE reading IS NOT NULL;
  `,
  // People, and the identifiers each appears under. An identifier belongs to one person at most: its kind and value are
  // unique, which is the identifier whole while a chat sender's source can only be wacli; a second source widens both.
  // Whether a name's value is its own key is a rule SQL cannot state, so the store reads people back through the core,
  // which refuses one that breaks it. No earlier version kept people, so a database brought forward has none.
  `
  CREATE TABLE people (
    position INTEGER PRIMARY KEY,
    id       TEXT NOT NULL UNIQUE,
    name     TEXT NOT NULL CHECK (length(name) <= 200 AND trim(name) <> '')
  ) STRICT;

  CREATE TABLE person_identifiers (
    position INTEGER PRIMARY KEY,
    person   TEXT NOT NULL REFERENCES people (id),
    kind     TEXT NOT NULL CHECK (kind IN ('chat-sender', 'name', 'tax-number')),
    source   TEXT CHECK (source = 'wacli'),
    value    TEXT NOT NULL CHECK (trim(value) <> ''),
    UNIQUE (kind, value),
    CHECK ((kind = 'chat-sender') = (source IS NOT NULL)),
    CHECK (kind <> 'tax-number' OR (length(value) IN (11, 14) AND value NOT GLOB '*[^0-9]*'))
  ) STRICT;
  `,
  // What the bank says of each movement: the kind of its account, its rail and what the source takes it for. The rail
  // and the classification are the source's own open vocabularies, kept as written, an empty text too, as the
  // counterparty is; each is null when the source gives none. No earlier version read any of the three, so a
  // transaction kept before has none, until an import brings it again. The earlier contents an observation keeps in
  // `previous` are left as they were written, without them.
  `
  ALTER TABLE bank_observations ADD COLUMN account_kind TEXT CHECK (account_kind IN ('bank', 'card'));
  ALTER TABLE bank_observations ADD COLUMN rail TEXT;
  ALTER TABLE bank_observations ADD COLUMN classification TEXT;
  `,
  // Undoing a decision is a decision of its own, kept in the history, so a decision's action may now be an undo, which
  // carries no changes. SQLite cannot change a table's checks, so `decisions` is built again with every row it held, in
  // its order; nothing refers to a decision, so nothing else needs building. An item and a person may now go, when an
  // undo takes back what recorded them: the store deletes their rows, and the keys that refer to them still refuse it
  // while anything does.
  `
  CREATE TEMP TABLE decisions_before_undo AS SELECT * FROM decisions;
  DROP TABLE decisions;
  CREATE TABLE decisions (
    position         INTEGER PRIMARY KEY,
    proposal         TEXT NOT NULL REFERENCES proposals (id),
    id               TEXT NOT NULL,
    expected_version INTEGER NOT NULL,
    author           TEXT NOT NULL,
    at               TEXT NOT NULL,
    action           TEXT NOT NULL CHECK (action IN ('confirm', 'correct', 'reject', 'defer', 'undo')),
    changes          TEXT CHECK (changes IS NULL OR json_valid(changes)),
    UNIQUE (proposal, id),
    CHECK ((action = 'correct') = (changes IS NOT NULL))
  ) STRICT;
  INSERT INTO decisions SELECT * FROM decisions_before_undo;
  DROP TABLE decisions_before_undo;
  `,
  // A payment now names the documents read that show it, in order, each once, as an item names its evidence; no earlier
  // version kept any, so each payment kept has none. A proposal or a correction kept with a change that records a
  // payment wrote the payment without them, so each such payment is given none too, the other changes of the list
  // written as they were. A payment, its documents and its bank evidence may now go, when an undo takes back what
  // recorded them: the store deletes their rows, and the keys that refer to them still refuse it while anything does.
  `
  CREATE TABLE payment_documents (
    position INTEGER PRIMARY KEY,
    payment  TEXT NOT NULL REFERENCES payments (id),
    hash     TEXT NOT NULL CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
    UNIQUE (payment, hash)
  ) STRICT;

  UPDATE proposals SET changes = (
    SELECT json_group_array(json(CASE WHEN value ->> '$.kind' = 'record-payment'
                                      THEN json_insert(value, '$.payment.documents', json('[]'))
                                      ELSE value END) ORDER BY key)
    FROM json_each(proposals.changes)
  )
  WHERE EXISTS (SELECT 1 FROM json_each(proposals.changes) WHERE value ->> '$.kind' = 'record-payment');

  UPDATE decisions SET changes = (
    SELECT json_group_array(json(CASE WHEN value ->> '$.kind' = 'record-payment'
                                      THEN json_insert(value, '$.payment.documents', json('[]'))
                                      ELSE value END) ORDER BY key)
    FROM json_each(decisions.changes)
  )
  WHERE EXISTS (SELECT 1 FROM json_each(decisions.changes) WHERE value ->> '$.kind' = 'record-payment');
  `, // What reading the days of a conversation gave, one record for each conversation and day, a later reading taking the
  // place of the one kept. Nothing ties a day to the rows of `message_observations`: a day is read only when it has a
  // message, and its record stays when its messages go missing. What the day asks is kept whole as JSON, never queried
  // by its fields: the store checks it is of the answer's shape when it reads it, and the core checks it against the
  // day, which the store does not make. No earlier version read a day, so a database brought forward has none.
  `
  CREATE TABLE day_readings (
    position     INTEGER PRIMARY KEY,
    source       TEXT NOT NULL CHECK (source = 'wacli'),
    conversation TEXT NOT NULL CHECK (trim(conversation) <> ''),
    day          TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(day) IS day),
    hash         TEXT NOT NULL CHECK (length(hash) = 64 AND hash NOT GLOB '*[^0-9a-f]*'),
    state        TEXT NOT NULL CHECK (state IN ('read', 'failed')),
    asks         TEXT CHECK (json_valid(asks)),
    problem      TEXT CHECK (problem IN ('answer-incomplete', 'answer-empty', 'answer-not-json', 'answer-of-another-shape',
                                         'ask-refused')),
    ask_check    TEXT CHECK (ask_check IN ('parts-not-of-a-notice', 'said-in-none', 'not-a-message-of-the-day',
                                           'said-in-out-of-order', 'said-in-repeats', 'about-no-attachment',
                                           'not-one-of-said-in', 'excerpt-not-in-message', 'amount-out-of-bounds',
                                           'amount-not-in-excerpt', 'parts-exceed-amount', 'same-ask')),
    field        TEXT CHECK (length(field) BETWEEN 1 AND 200 AND trim(field) <> ''),
    model        TEXT NOT NULL CHECK (length(model) BETWEEN 1 AND 100 AND model NOT GLOB '*[^!-~]*'),
    at           TEXT NOT NULL
                 CHECK (at GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
    UNIQUE (source, conversation, day),
    CHECK ((state = 'read') = (asks IS NOT NULL AND problem IS NULL)),
    CHECK ((state = 'failed') = (problem IS NOT NULL AND asks IS NULL)),
    CHECK ((ask_check IS NOT NULL) = (problem IS NOT NULL AND problem = 'ask-refused')),
    CHECK ((field IS NOT NULL) = (problem IS NOT NULL AND problem IN ('answer-of-another-shape', 'ask-refused')))
  ) STRICT;
  `,
  // The business's profile, the words its screens use: for now what it calls a piece of work, the word for one, the
  // word for many and its gender, in one row at most, the first. Whether a word is well formed is a
  // rule of the core the store reads it back through, which refuses one that is not. No earlier version kept a
  // profile, so a database brought forward has none, which reads as the default.
  `
  CREATE TABLE profile (
    position      INTEGER PRIMARY KEY CHECK (position = 1),
    work_singular TEXT NOT NULL,
    work_plural   TEXT NOT NULL,
    work_gender   TEXT NOT NULL CHECK (work_gender IN ('f', 'm'))
  ) STRICT;
  `,
  // Pending purchases have their own history and cannot be referenced by the bank_evidence foreign key.
  `
  CREATE TABLE pending_card_purchases (
    position         INTEGER PRIMARY KEY,
    source           TEXT NOT NULL,
    transaction_id   TEXT NOT NULL,
    account          TEXT NOT NULL,
    date             TEXT NOT NULL
                     CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T[0-9][0-9]:[0-9][0-9]:[0-9][0-9].[0-9][0-9][0-9]Z'),
    amount           INTEGER NOT NULL CHECK (amount > 0),
    direction        TEXT NOT NULL CHECK (direction = 'out'),
    description      TEXT NOT NULL,
    bank_description TEXT NOT NULL,
    counterparty     TEXT,
    account_kind     TEXT NOT NULL CHECK (account_kind = 'card'),
    rail             TEXT,
    classification   TEXT,
    first_import     TEXT NOT NULL REFERENCES bank_imports (id),
    missing_since    TEXT REFERENCES bank_imports (id),
    previous         TEXT NOT NULL CHECK (json_valid(previous)),
    UNIQUE (source, transaction_id)
  ) STRICT;
  `,
  `ALTER TABLE profile ADD COLUMN settings TEXT CHECK (settings IS NULL OR json_valid(settings));`,
  `ALTER TABLE obligations ADD COLUMN plan TEXT CHECK (plan IS NULL OR json_valid(plan));`,
  // Existing statements did not carry a day. Bank-confirmed payments take theirs from their evidence.
  `
  ALTER TABLE payments ADD COLUMN stated_day TEXT
    CHECK (stated_day IS NULL OR (origin = 'statement' AND stated_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'));
  `,
];

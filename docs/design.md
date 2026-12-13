# work-ledger: financial management for small service businesses

**Design document · 8 December 2026**

## 1. Product vision

Someone who provides a service remembers the work by the customer's name: *the kitchen renovation*, *Saturday's haircut*,
*the clinic's air conditioner*. The bank statement records a date, an amount and a payer who is sometimes another person. The
product lets a small Brazilian business owner, including a sole trader, open a piece of work by the name they know and find
out **how much they received, what they paid to carry it out, and which amounts still need checking**.

The owner chooses the accounts and conversations used in the business. Starting from a question such as "has this customer
paid?", the product brings together the agreed service, any deposit, the receipt that was sent and the bank movement. An agent
suggests the links and shows the evidence. When it is unclear which job a transfer belongs to, the person settles the doubt
once. That decision then holds both on the job's own page and in the period's financial summary.

### Where the same idea can serve

These examples illustrate possible uses. The first validation uses data from one real renovation job. The routines of the
other businesses are hypotheses to test afterwards.

| Business | The owner's question | What the product has to relate |
|---|---|---|
| Hair salon | "The customer paid a deposit. How much was left after the appointment?" | The price of the service performed, the deposit and the final payment. Whether the appointment happened and whether the money arrived are confirmed separately. |
| Air-conditioning technician | "Did the clinic's transfer cover the part and the installation?" | A request in a chat, the invoice for the part, and one payment covering material and labour. The cost of the part and the amount charged can be read separately. |
| Renovation contractor | "Did Friday's settlement cover the material I paid for up front? How much have I received for this stage?" | Several receipts, a reimbursement and an instalment of the contract price. A payment to the crew may be the contractor's own internal cost. |

What these cases share is the relation between **the work done, who owes whom, and the money that actually moved**. The owner
can start from a customer, a job or a period. Opening any total shows what it is made of, and tells apart what came from the
bank, what someone stated, and what still needs a decision.

### What to build first

The product has its own repository and its own database. **Saldo**, a personal-finance tool, supplies bank movements.
**wacli**, a WhatsApp command-line client, gives access to the selected conversations. The meaning of each purchase or
receipt, the split of a payment, and the confirmed decisions belong to this product.

The first version delivers that whole cycle for **one renovation job**. The interface is in Portuguese and uses the terms the
pilot's users already know:

| Term in the interface | Meaning in this document |
|---|---|
| *obra* | The job: one renovation for one client |
| *empreitada* | The contract price for a stage of the job, paid in instalments |
| *material adiantado* | Material the contractor paid for and the client reimburses |
| *acerto de sexta* | The Friday settlement: what was presented and paid that week |
| *a conferir* | The review queue: items that need a person's decision |

### The scope since 10 December 2026

The owner widened the scope on 10 December 2026: the product is for **any small business that talks to its clients
and suppliers on WhatsApp and receives from them and pays them**, and a trade is a profile of the same structure, its
own words over the same model, never a product of its own. The renovation job stays the first real data. The interface
was designed again for that scope and approved the same day on a clickable prototype with three invented businesses, a
renovation contractor, someone who bakes to order and a school-van driver; it is described in
[interface.md](interface.md). Section 2 and the model of section 4 are still written for one job, as first planned, and
the interface's build order says what each screen needs from the engine beyond it.

## 2. First validation: one renovation job

The product's user is **the contractor**, who runs the renovation. The pilot has one view, the contractor's business, and
**the client**, who is paying for the renovation, appears in it as the customer. On a Friday the contractor should be able to
open the job and answer three questions: **what went into this settlement with the client, how much have I received, and
what do I still need to check?** Once the contractor adds their own records, a fourth: **how much did I spend to carry out
this stage?** Every amount opens the path back to the purchase, service or payment that explains it.

The first delivery is a job already filled in for the contractor to try. The sources available today are the client's: the
job's group chat and the client's bank statement, which is evidence of what the contractor received. So for the pilot the
client prepares the data: picks a Friday that is already closed, imports the chat and the transfers made to the contractor,
resolves the doubts they know the answer to, and hands the result over. The contractor's first use starts on a screen with
recognisable content. The contractor's own bank account is the source the product is meant to use, and connecting it comes
next.

### What is known about the job

The contractor sends material receipts and payment requests to the job's group chat. On Fridays the client gathers the
documents with an agent's help, pays, and posts the proof of payment to the group. The client keeps a spreadsheet of spending
by category. The contractor also keeps a spreadsheet, and has said that someone on their side spends time gathering receipts
and spotting gaps. The client knows their own payments. Part of the contractor's arrangements with crew and suppliers is
known only to the contractor.

Knowing that a document is missing depends on some sign of it, such as a request with no receipt or a payment with no
explanation. A purchase absent from every source stays unknown.

### What the pilot validates and what it leaves open

The pilot's data comes from the client's side: the transfers the client made and the job's group chat. From the contractor's
point of view that covers what was presented and what was received. It does not cover what the contractor spent, which
depends on records only the contractor has.

Any one of these counts as a positive sign from the contractor. They recognise the settlement's lines without anyone
explaining them. They find a missing receipt or a wrong amount they did not know about. They ask to record their own costs or
to load another week. If none of these happens, the hypothesis about the contractor remains untested.

Because the client prepared the data and knows the answers, the client's part in the pilot is to check correctness: what the
product says the contractor received must equal, to the centavo, what the client paid.

A cheap next step is to ask the contractor for one week of receipts and their spreadsheet, and load them as the contractor's
own source.

### Scope of the first version

| In the pilot | Left out |
|---|---|
| One job, one dedicated group chat, one account or selected set of accounts of the client, one closed period. The screen states the participant, sources and period covered. | "Since the start of the job" appears only once that coverage has been checked. |
| Purchases and services carried out, contract instalments charged, payments, reimbursements, and what is pending among them. | Budgets, cash-flow forecasts, schedules, stock, tax documents and making payments. |
| Summary by category, the Friday settlement, and the review queue. | The current spreadsheet is a reference for validation; the product keeps its own decisions. |
| The contractor's view only: what was presented, what was received, what is still to recover, and the internal costs the contractor chooses to add. | A view for the customer, remote accounts, per-participant permissions, simultaneous collaboration and calendar integration. The first demonstration is in person, on one machine. |
| A group chat used only for this job. | Conversations shared between jobs, such as a supplier serving several, and general business expenses. |

### One Friday, end to end

**Illustrative example.** The flow is the real one. The amounts, documents and links below are invented.

1. The contractor posts a gravel receipt for **R$ 480** and a sand receipt for **R$ 320**, and on Friday asks to be
   reimbursed for both. The agent extracts the items and keeps the message that says who paid up front.
2. The client transfers **R$ 800** to the contractor and posts the proof. The bank connector finds the outgoing movement. The
   system suggests one payment with two allocations, of R$ 480 and R$ 320. The proof is one more piece of evidence for that
   payment.
3. In the same week the client pays **R$ 5,000 for a stage of the contract**. The message naming the stage is what tells
   this payment apart from the reimbursement, although both transfers go to the same person.
4. The contractor opens the summary. For this period it shows **R$ 5,800 received from the client**: **R$ 5,000 of contract
   price** and **R$ 800 recovering material paid up front**. Each line opens the receipt, message or transfer behind it.
5. The contractor records **R$ 1,200 paid to an electrician** within the stage. It appears under the stage's costs, marked
   as the contractor's own statement until a bank confirmation exists. What was received stays at R$ 5,800.

If there is only the R$ 800 transfer, the bank movement exists but its purpose still needs identifying. If there is only the
request for the two receipts, the request can appear on the job with its payment still to check. The interface keeps that
difference on every line.

### Second invented example: a deposit for an appointment

This example exists only in test data. It checks that the same rules serve a different business, without building screens
for it.

1. A customer books a **R$ 250** appointment and pays a **R$ 100 deposit** two days before. When the transfer arrives no
   obligation exists yet. The payment is recorded as the customer's advance, with R$ 100 available.
2. The appointment takes place. The system creates the R$ 250 obligation and proposes allocating the advance. Once
   confirmed, the obligation shows **R$ 150 open**.
3. The customer pays **R$ 150** on the way out. The obligation is settled, with two payments and two allocations.
4. Variation: the appointment is cancelled and the salon returns the R$ 100. The refund refers to the original payment
   (rule 5) and the available advance goes back to zero.

## 3. Screens

The screens are designed in [interface.md](interface.md), which replaced on 10 December 2026 the five screens first
planned for the pilot (set up the job, summary, Friday settlement, review queue and detail of an entry). In short:

| Screen | What it shows and what the person can do |
|---|---|
| **Hoje** | Where the business stands in a period the owner chooses, a day, a week, fifteen days, a month, everything or any two dates: what came in, what went out, what is owed to it and by it, the decisions waiting, and how far each source reaches. |
| **A conferir** | The queue of decisions, which is the daily use: exact matches confirmed together, a doubtful one as one question with its evidence and the answer filled in. |
| **Pessoas** | Everyone the business deals with, each once, and a person's page: the conversation and the money as one timeline, their agreements, their statement for a period. |
| **Combinados** | What was agreed, under the business's own word for it, in six shapes: single, in stages, monthly, pack, tab and pool. |
| **Dinheiro** | The movements of a period, and what is to receive and to pay by person and by age. |
| **Agenda**, **Fontes**, **Perfil do negócio** | The calendar when the business uses one; the sources, their coverage and the imports; the business's words, shapes and modules. |

Four rules hold on every screen. Every amount opens the evidence behind it. Each amount says which kind of truth it
rests on: the bank shows it (*No banco*), only a proof someone posted shows it (*Comprovante*), a person said so
(*Declarado*), or the product suggests it and waits (*Sugerido*). A figure counts only what is confirmed and says
beside it what is waiting. Money that arrived is never called overdue.

The pages are rendered by the server and are complete without a script; one small script of the application's own may
make them quicker to use, and nothing is loaded from outside the machine. A notice such as "bank statement available
up to 4 December" accompanies the totals when a source is behind.

## 4. Financial model

The **business** holds the participants, the authorised sources and the entries. Within it a **job** groups the service
provided to one customer and lets its costs and receipts be followed. In the pilot each job is a renovation and may have
stages. A bank movement of unknown purpose stays in its owner's private area until it is assigned. A transfer between the
client and the contractor is one payment, even when both later supply their own statements.

| Record | Essential fields and relations |
|---|---|
| Business, job and participation | The job's customer, covered period, participants and roles. A stage is optional and, when present, holds the **agreed amount**, which is what answers "how much is left to receive for this stage". |
| Party | A person or company that pays, receives, sells or provides a service. It holds the identifiers by which it appears in the sources: name on the statement, tax number when available, payment key, phone and chat name. A transfer received in a third person's account becomes one more identifier of the party once the operator confirms it. As built (slice 14a), a party is a person: an id, the name shown for them, and the identifiers they appear under, each held by one person at most: a chat sender by the id its source gives, the key of a name as a statement or a document writes it, and a tax number. The payment key and the phone are not identifiers yet, a person has no role, and since slice 21a a party of a payment or an obligation is the business's own side (`ownSide`) or, by its id, a person, who cannot be taken out while one names them; nothing else ties a person to an item or a job. |
| Source and scope | Owner, connector, local reference of the account or conversation, and the authorised range. Each import records its range and the accounts asked for, the time of the query, when the source last completed a synchronisation with the bank, how many rows it returned and left out, and the result: transactions added, changed, found missing and returned. |
| Evidence | Source, external key, version, date, minimal fields, reference to the attachment, and whether it is private or assigned to the job. A message, a document and a statement line can all support the same fact. A bank transaction is kept as an observation under its source and transaction id, with the import that first brought it, the import that first found it gone while it is, and in place of a version the earlier contents it had under the same id. |
| Economic item | A purchase, a service or a contract instalment: amount, category, stage, date of the fact, who bears the cost, supplier and evidence. A purchase may have several lines when categories differ. As built (slice 11a), an item is a purchase for a job: its amount, what was bought, the day of the purchase when it is known, the supplier's name and tax number when they are known, and its evidence, the readings that support it, each by the SHA-256 of the content read. The category, the stage and who bears the cost come with the screens that need them; services, instalments and lines by category are not items yet. An item says nothing about who paid. |
| Obligation | Debtor, creditor, purpose, recognised amount and originating item; a reimbursement's item is an item of the same job that the ledger holds. Every obligation comes from a proposal the operator confirms, never straight from extraction. The pilot's three triggers are a reimbursement request tied to an item, the charging of a stage instalment, and the recording of a service performed. The stage's agreed amount is a ceiling for reference and becomes an obligation only as instalments are charged. |
| Payment | Payer, receiver, amount, currency, date, origin of the confirmation and evidence. A declared cash payment fits here too. The payment has its own identity in the application; the bank transaction is evidence for it and can be replaced by another without losing the allocations. Each link between a payment and a bank observation has its own identity and is never removed, but for one case since slice 21a: undoing the decision that gave a payment its first link takes that link out, while it was never replaced: the latest is the payment's current bank evidence, a replacement is a new link, and the earlier ones stay as its history. |
| Allocation | Links a payment and an obligation for an amount in centavos. Many to many: a partial payment, or one transfer mixing contract price and reimbursement. |
| Settlement | Job, parties, reference period, and the obligations and allocations included. Closing keeps a version of the composition. Reopening creates a revision with a reason. |
| Proposal and decision | Proposed fields, evidence, justification, version, state, and the operator's decision with author, time and previous value. As built, a proposal holds a list of changes and, since slice 14c, they may change the people as well as the ledger: record a person, give a person an identifier, take one away, rename a person. A decision applies the proposal's changes, or a correction's own, in order to the ledger and the people together, each seeing what those before it did, or none, naming the change refused, by its place, and the ledger's or the people's reason. |

**Conventions.** Money is a whole number of centavos of real. Payer and receiver define direction. The date of the purchase,
the date of the payment and the date it entered a settlement are kept apart, so "what I bought in November" and "what I paid
this Friday" are both answerable. The interface uses the job's time zone, initially America/Sao_Paulo.

**Rules the code must guarantee**

1. The active allocations of a payment never add up to more than its available amount. An obligation's open balance is its
   recognised amount minus the net sum of confirmed allocations. An excess stays available, to identify or to record as an
   advance.
2. What the business received and what it paid each add distinct payments assigned to the job. The split by kind and by
   category uses the allocations. An amount confirmed as belonging to the job but with no known purpose appears as "to
   identify". A transfer whose job is itself uncertain stays out of the job's total. Since slice 21d a payment
   counts for the job it was confirmed to belong to, or else for the job of the item that one of its documents is the
   evidence of (`paymentJob`): a payment proved by a receipt follows the receipt's item.
3. Money passing through is kept apart from money earned. A reimbursement recovers an advance and is not income; a contract
   instalment is. Material paid up front counts as an advance to recover until it is reimbursed. Costs of carrying out the
   work are shown beside what was received, and the two are not netted into one result while the coverage of costs is
   unstated.
4. A reimbursement requires knowing who paid up front, who must repay, and which item it belongs to: an item the ledger
   holds, of the same job, which the database also requires. A reimbursement request on its own keeps its declared
   origin. The existence of a receipt does not prove that anyone paid: recording the item a receipt shows records no
   payment and no obligation and changes no total, but for a payment already proved by that receipt, which then counts
   for the item's job (slice 21d), and the receipt becomes an advance to recover only once a
   reimbursement for its item is recorded.
5. A refund refers to the original payment and adjusts its net amount, with history. If that invalidates the composition of
   a closed settlement, a divergence is opened for review.
6. Confirming a proposal, its allocations and the history are written in one transaction. Every change checks the version
   it expects. Repeating the click or reprocessing the batch keeps the earlier decision.
7. When a re-read of the bank source no longer brings the transaction supporting a confirmed payment, the payment and its
   allocations stay, and the payment is shown as "bank confirmation to re-link". Its evidence can then be replaced by a
   transaction the bank still brings, of the payment's amount, in the same direction, and supporting no other payment;
   evidence the bank still brings is not replaced, and evidence that comes back restores the confirmation it had. After
   every import, for every payment to re-link, the system proposes replacing the evidence with each transaction the bank
   still brings from the same source and on the same account, of the payment's amount, in the same direction, with the
   same bank's own description (not the one its owner or Saldo may have renamed), dated within five days of the one that
   went missing, counting by UTC day, and supporting no payment. Each candidate is a proposal of its own, written with
   the import, and each replacement is proposed once: one the operator rejected is not proposed again. With more than
   one candidate the operator decides. Nothing is re-linked automatically and nothing is re-linked on amount alone.
8. A confirmed payment with no matching obligation stays as the party's advance, with an available amount. When the
   obligation is created, the system proposes the allocation. This is the deposit in the second example.

**Items, as built.** Slice 11a puts the item in the ledger (`src/core/ledger.ts`, pure) and in the store, and slice
11b proposes one from each receipt read ("Proposing items, as built", section 6); an item enters the ledger only when a
person confirms such a proposal. An item is recorded with each field checked: an amount above zero; a description and a
supplier's name not blank and at most 200 characters, the bounds a reading has, so that what a reading gives fits; a day
that is a real `YYYY-MM-DD` day; a tax number of 11 or 14 digits, as a reading keeps it; and evidence of SHA-256 hashes
in lowercase hex, none twice, which are not checked against the readings kept. One that breaks a rule, or whose id is an
item's already, is refused, naming the reason and the first field at fault. A proposal can ask for an item as one of its
changes, so one proposal records an item and the reimbursement that points at it, in that order, or nothing. The store
keeps items in `items` and their evidence in `item_evidence`, and a reimbursement refers to its item through a foreign
key over the item and the job. No earlier version kept items, so a database whose obligations include a reimbursement
cannot gain them: the seventh migration step refuses to run, naming every reimbursement, and leaves the database as it
was, rather than invent an item for each. The list of jobs still comes from payments and obligations alone.

**Lifecycles.** Five records move through named states, and each move is explicit. A payment's bank confirmation is
not stored: it follows from the payment's bank evidence and from what the bank last brought. The file of a message's
attachment is stored, one record per message, and a message with no record has not been tried. What reading a file
gave is stored by the SHA-256 of the file's content, one record per content, so the same photo sent twice or forwarded
is read once, and a content with no record has not been tried.

| Record | States |
|---|---|
| Proposal | suggested → confirmed, corrected, rejected, or left pending; any of those → suggested again by undoing the last decision, which is itself kept in the history |
| Settlement | open → closed → reopened as a new revision |
| Payment's bank confirmation | none → confirmed → to re-link → re-linked → to re-link; from to re-link, back to confirmed or re-linked, as it was, when the bank brings the transaction again; and, outside the chart, back to none when the decision that gave the first link is undone before any replacement |
| File of a message's attachment | none → unavailable or fetched; unavailable → unavailable again, with the status and time of the latest answer, or fetched; fetched is final, and the same file fetched again changes nothing |
| Reading of a file | none → failed, unsupported or read; failed → failed again, with the problem, field, model and time of the latest answer, unsupported or read; unsupported and read are final, and the same outcome again, a reading by the same model or the same problem of the document, changes nothing and keeps the first |

A file read stays read for now: reading it again with a newer model or with other instructions, and keeping which
instructions read it, is for a later slice.

**Outside the first version.** A view for the customer, per-participant permissions, visibility beyond private or released, conversations shared
between jobs, one payment allocated across jobs, and general business expenses. The model describes how they will behave;
the first schema does not implement them.

## 5. Architecture

A local web application in TypeScript on Node, with its own SQLite database and a browser interface. It runs on the
operator's machine, listens on the loopback address only, and answers only requests addressed to it by its own name. The
backend builds each page; the browser runs no script and loads nothing from elsewhere: a page loads only the
application's own stylesheet, and a document's page the document's own file, as a picture or as a PDF in a frame.

```mermaid
flowchart LR
    S[Saldo CLI] --> CS[Bank connector]
    W[wacli] --> CW[Conversation connector]
    CS --> E[Evidence]
    CW --> E
    E --> X[Extraction]
    X --> C[Core]
    C --> D[(SQLite)]
    D --> A[API]
    A --> V[Screens]
    V --> A
    A --> C
```

| Part | Responsibility | May depend on |
|---|---|---|
| **Core** | The financial model: validation, allocation arithmetic, the job's totals, lifecycles, matching candidates. Pure functions over values; time, identifiers and randomness come in as arguments. | Nothing |
| **Store** | The SQLite schema and the transactions that read and write it. The rules of section 4 that a database can express are constraints, so no code path can break them: those about one row, and about a row and the one it refers to. Rules about sums across rows, such as rule 1, are checked by the core before anything is written. Also opens the installation's database in the data folder, for its owner only. | Core |
| **Connectors** | Run the source tools, page through results, and return what they read with source id, date, permitted fields and availability, which the core keeps as observations. A change in a tool is contained here. | Core |
| **Extraction** | Reads the selected text, images and PDFs and returns structured fields, each with the excerpt or page supporting it and a mark on what was unreadable. Runs on the operator's own ChatGPT plan, behind an interface, with a scripted stand-in for tests. | Core; Node's built-ins and `jose` |
| **Intake** | Runs an import end to end: asks a connector for what the source holds, hands what it read to the core, and writes the result through the store in one transaction, together with the proposals the core derives from it. One import of each source runs at a time. Also fetches the attachments of a conversation's range one after the other, and reads the files fetched one after the other through the reader of extraction, recording each outcome in a transaction of its own as it comes, one run of each at a time. Also proposes, in one transaction, an item from each receipt read in a conversation's range, for the job the operator names. Also runs those four, one after the other, for a conversation's range and a job, and checks Saldo before an import of the bank's period, asking it nothing for one already recorded; at the end of both it proposes who is who from everything kept, in a transaction of its own. Takes no time and makes no identifier of its own: the time and the import's id come with the request, and the core derives the identifiers of the proposals from what they propose. | Core, store, connectors; of extraction, the reader (`src/extraction/reader.ts`) only |
| **API and screens** | Serve the summary and the detail, show permitted evidence, and take decisions. Only the backend reaches connectors, files and the database. As built (slice 13a), they serve the summary of a job and the documents read beside their readings, read the database through the store and a kept file only through the way to read one by its hash that their program gives them, and take no decision yet. | Core, store |

The build checks these dependencies: a core module that imports a Node built-in, a package or another part of the
application fails `lint`, as does any use of the clock, the environment, the network, the console or randomness there.
Keeping the model pure is what lets it be tested exhaustively and replayed: the same inputs always give the same result.
Extraction may use Node's built-ins and one package, `jose`, which verifies the sign-in's ID token, besides the core;
only one of its modules, the keeper that writes the sign-in to its file (`src/extraction/chatgpt/file-keeper.ts`),
imports the file system, so no other module of extraction can write a credential to disk or read one from it; and the
core, the store and the connectors do not depend on it. The store uses the file system besides SQLite in one module,
`src/store/kept-store.ts`, which makes the data folder and the database private to their owner before it opens them.
The pages and the server use no file system: the program that serves them, `npm run serve`, gives the server the
connectors' `keptFile` on the attachments folder as its way to read a kept file by its hash, and the demonstration
gives none, so it finds no file.
The intake uses one module of extraction, the reader: the
`Reader` interface it reads documents through, the standing of each problem a reader names, and the size of the
largest document a reader sends. It does not reach the model access, the sign-in or the file keeper; a caller gives it
a reader, already made.

The import runs on the operator's machine, in the program that makes it, for now `npm run import` and
`npm run import:bank`, and is idempotent: every observation is stored under its source key, importing the same reading
twice leaves the observations as the first import left them, a replacement of evidence already proposed is not
proposed again, and repeating an import already recorded changes nothing. A week has tens of messages and movements, so an interrupted import is redone from
the start of the range. Fetched attachments live in the folder `attachments` of the data folder, private to the
operator, each file under the SHA-256 of its content, which the database records for its message, and under which it
keeps what reading the file gave.

### Contracts with the sources

Both tools are separate programs on the operator's machine. Each connector starts with a **preflight** that checks the
binary, the capabilities it needs and the session, and reports plainly what is missing. A preflight is needed because the
tool installed on a machine can differ from the documentation one reads: a trial run found exactly that, with a documented
option absent from the installed program.

Each connector is developed against **recorded outputs with invented content**, kept in the repository as fixtures, and a
contract test pins every field the connector reads. Real output is never committed.

**Saldo (bank).** Read from Saldo's command reference, for its current line:

- `transaction list` takes a period, a repeatable `--account`, `--limit` (default 100, at most 500) and `--offset`, and
  includes forecasts only when `--include-forecast` is passed. The connector never passes it.
- A read-only mode (`--read-only`) refuses every command that would write, and read commands do not migrate the database.
- A status command reports the last synchronisation, which feeds the "statement available up to" notice.

Confirmed by running Saldo's current line against a migrated copy of a real database, and pinned by the contract test:

- The response carries `total`, `limit`, `offset` and `rows`. With no period given the command covers only the current
  month, so the connector always passes an explicit period, and checks that the rows read equal `total`.
- `amount` is always positive. Direction comes from `transactionType` (`CREDIT` or `DEBIT`); the sign of `rawAmount` does
  not reliably agree with it and is not used.
- `status` is `PENDING` or `POSTED`, `isForecast` flags forecasts, `currency` names the currency, and `counterparty` may be
  absent. The connector keeps posted movements in BRL and, separately, pending BRL card purchases. Both use
  whole centavos and the connector refuses fractions of a centavo.
- `description` is the text Saldo shows, which its owner or Saldo's enrichment can rename; `importedDescription` is the
  bank's own text. They differ in a small share of rows. The connector keeps both, and rule 7 compares the bank's.
- `--from` and `--to` are both inclusive and are compared with the UTC date of each transaction's instant, so a
  transaction late in the evening in São Paulo falls on the next day. An unknown `--account` gives an empty result, not
  an error. With `--json` an error is printed on stderr, not stdout, with a non-zero exit code.
- A synchronisation writes everything it brings in one transaction, together with the run's completion, and `status`
  reports the latest run and the number of transactions. The connector asks for the status before and after a read and
  keeps the read only when the two are the same, so no page comes from a different set of transactions than another.

The connector reads movements in both directions. In the product the source is the contractor's own account, where a
customer's payment arrives as a credit. In the pilot it is the client's account, where the same payment leaves as a debit.

Saldo's identifiers are not permanent. Its synchronisation removes a transaction the bank stops returning, and banks reissue
the same transaction under another identifier, typically when it goes from pending to posted. The identifier is therefore
the key of an observation, not the identity of a payment. Rule 7 handles this.

**wacli (conversations).** Selection uses the list of conversations. Reading uses the conversation's stable id, an explicit
range and message ids, with cursor pagination. Downloading an attachment is a separate operation, made after an import
over the same range, and its outcome is kept for each message: fetched, with the file's hash, size and mime type, or
unavailable, with the status WhatsApp answered. The application shows "attachment unavailable" when the session holds
only the message; the owner can supply the file by hand, tied to the same message. Audio messages are imported as
evidence to listen to, without transcription.

Read in the help of wacli 0.26.0:

- Every command takes `--read-only`, which rejects commands that write to WhatsApp or to wacli's local archive, and
  `--json`. The connector passes both on every call and runs only `doctor`, `chats list` and `messages list`, which read
  the local archive, and `media download`; `doctor` would connect to WhatsApp only with `--connect`, which it never
  passes.
- `media download` takes `--chat`, `--id` and `--output`, a file or a folder, by default wacli's own media folder. Its
  `--retry-on-phone` asks the phone to send again a file WhatsApp no longer serves, after status 403, 404 or 410; it
  works only outside the read-only mode, and the connector never passes it. Every command but `sync` takes
  `--timeout`, by default five minutes.
- `messages list` takes `--chat`, `--after`, `--before`, `--asc` (oldest first), `--limit` and a `--cursor` that
  continues a read of an unchanged archive, given the same filters again.

Confirmed by running those commands against a real archive, keeping only keys, types, counts and the patterns of values,
and pinned by the contract test:

- An answer is printed on stdout as `{ success, data, error }` with exit code 0. A failure exits with 1, prints nothing on
  stdout and the same envelope on stderr, with the error as text. An unknown flag is such a failure, and
  `unknown flag: --read-only` is what a wacli without the mode would say. It reports an unknown flag in that envelope
  only when `--json` comes before the flag, and as plain text otherwise, so the connector passes `--json` first.
  Arguments a command does not take are ignored.
- `doctor` says whether the session is signed in and not revoked, counts the archive's messages and conversations, and
  gives `last_sync_at`, which feeds the "conversations available up to" notice. Two calls give the same answer while
  nothing syncs.
- `chats list` gives every conversation of the archive, most recent first, as many as `doctor` counts. Its `--limit`
  accepts up to 2^63 − 1, and 0 or a negative value silently means the default of 50. Nothing in the answer says a list
  is whole, so the connector asks for one more than `doctor` counts and refuses a list of any other size. Kinds are
  `dm`, `group`, `newsletter`, `broadcast` and `unknown`; a conversation with no message has Go's zero time,
  `0001-01-01T00:00:00Z`, as the time of its last one, and a group can have no name.
- `--after` and `--before` both exclude their bound, and drop fractions of a second. A day given to them means its
  midnight in UTC whatever the machine's time zone, so `--before` a day excludes all of it. Messages carry their time in
  whole UTC seconds. The connector therefore reads a range of instants from its start, included, to its end, excluded,
  passing `--after` one second before the start; a day in the job's time zone is the range from its start to the next's,
  which the core works out from the zone's rules (`instantsOf` in `src/core/days.ts`).
- `messages list --limit` takes any value up to one less than 2^63 − 1, since wacli reads one row more to know whether
  another page follows. Every page that says more follows is full, and paging brings the same rows in the same order as
  one read. The cursor carries a revision of the archive: given after any change it is refused with
  `archive changed since cursor; restart the read`, and the connector refuses the read as incomplete. The connector also
  asks `doctor` before and after a read and keeps the read only when both answers are the same, and requires every
  page's `source.last_sync_at` to be the archive's.
- A range with no message gives `null` as `messages`, not an empty list, and so does a conversation that does not exist.
- `Text` holds the words of a message. For media with a caption it repeats `MediaCaption`. For every audio message it is
  wacli's placeholder `[Audio]`, often in `MediaCaption` too, and the connector does not take it for anyone's words.
  `DisplayText` is wacli's rendering for a screen: `Sent image` for a photo, without its caption; `(message)` for a row
  with neither text nor media; `Reacted` and the emoji for a reaction; the quoted text before a reply. It is not read.
- `quoted_msg_id` and `quoted_sender_jid` are absent from a message that quotes nothing. `SenderJID` and `SenderName`
  can be empty. Media types seen are `image`, `video`, `audio`, `document`, `sticker`, `gif`, `location` and
  `live_location`; a document carries its `Filename`, and `LocalPath` is set once the file is on this machine. A
  reaction is a row of its own, with `ReactionToID`. Rows with neither text nor media are a few percent of all.
- The listing held no revoked message and none deleted for the owner, and fewer messages than `doctor` counts; wacli's
  help speaks of tombstoned messages, so it probably leaves those out. The connector leaves out any such row it is given,
  as it does reactions, stickers and rows with neither text nor media, and counts each by reason.
- `media download` works in the read-only mode. Given a file as `--output` it writes the file exactly there, with mode
  600, creating any folder missing on the way, and replaces a file already there; given a folder it chooses the name,
  which the connector never lets it do. Its answer gives `chat` and `id`, the message asked for, `path`, the file
  written, `bytes`, its size, `media_type`, `mime_type`, `downloaded`, and `source`: `server` when it fetched the file
  from WhatsApp, `cache` when it already held it. In the read-only mode it adds `read_only: true` and `recorded: false`,
  and `doctor` and the message's `LocalPath` are the same afterwards; outside it, it gives `recorded: true` and a
  `downloaded_at` instead. A message says nothing of its file's size before the download: a document can be 95 MB, and
  6.5 MB came in under two seconds.
- A download that fails prints nothing on stdout and leaves nothing at the path, and a file already there stays as it
  was. So does one stopped by its `--timeout`, which says `context deadline exceeded`, or by a signal. A file WhatsApp
  no longer serves fails with `download failed with status code 403`, seen on photos over a year old, or with 404 or
  410, seen on photos, videos and documents of the last weeks. A message with no media fails with
  ``message has no downloadable media metadata (run `wacli sync` first)``, and a message or conversation the archive does
  not hold with `sql: no rows in result set`. Each answers within a fraction of a second.
- The connector therefore fetches a message's attachment into a file of its own folder named by a hash of the
  conversation's and the message's ids, never by the message's file name, and gives wacli ten minutes for it. It keeps
  the download only when the answer says `read_only` and not `recorded`, names that message and that file, and the file
  is there with the size the answer gives. It then moves the file to the folder under the SHA-256 of its content,
  readable by its owner only, or removes it when that content is already kept. After a refused fetch no file of it is
  left.

**Fetching the attachments of a range.** The product fetches the files of the images, documents and audio of the
messages it holds in a conversation's range, that are not marked missing and whose file is not fetched yet; videos, which
can be large and rarely show a receipt, and the other kinds are left for later. Those not tried yet come first,
oldest first, then those found unavailable, least recently tried first: a run limited to a few attachments then reaches
every one before trying one again, which matters because a month of a conversation can begin with files WhatsApp no
longer serves. A run asks for the preflight, then for one file at a time, and records each outcome in a transaction of
its own as soon as it has it, so a run cut short keeps what it fetched. An attachment WhatsApp no longer serves (403, 404
or 410) is recorded as unavailable, with its status and time, and tried again by later runs: wacli can recover such a
file from the phone, which the owner may do outside the product. A problem that may pass is counted by its name and
recorded as nothing: a download that failed with another status or ran out of time, wacli not answering or refusing in
words the connector does not know, a message wacli holds without media or does not hold, and a file missing or of
another size than wacli said. A run stops, trying nothing more, when wacli cannot be used as it is: not installed,
not signed in or with its session revoked, without the read-only mode, or answering in a way the connector does not
know, which may not say that it recorded nothing. A run reports counts only, and one runs at a time.

### Reaching the model

Extraction reaches an OpenAI model through **Sign in with ChatGPT**, the flow that lets an application use the operator's
own ChatGPT plan with no API key. The model access in `src/extraction/chatgpt/` is ported from Saldo's assistant
(`packages/assistant/src/chatgpt/`), which uses it for text only. It is developed against a scripted stand-in for OpenAI on
the loopback address, and no test reaches OpenAI.

Read in Saldo's code and in OpenAI's pages on the flow (developers.openai.com/siwc, its pages "Registration and sign-in",
"Accounts and sessions", "Models and inference", "Errors and recovery" and "Preview limitations"), and pinned by the
tests:

- The browser opens `https://auth.openai.com/api/accounts/authorize` with the host's `ext_agent_host_id`, the scopes
  `openid profile email offline_access resource.invoke chatgpt.tokens.use.direct`, `resource=https://api.openai.com/v1`,
  a fresh `state` and `nonce`, and PKCE with S256. The first sign-in of a host sends `client_id=dynamic_agent_client`,
  which registers a new client for the host and is never the id used afterwards, and an `agent_name_hint`
  (`work-ledger`); a later one sends the `client_id` that registration issued and no name, as Saldo does. The redirect
  is an HTTP loopback address on `127.0.0.1`, "not `localhost`", where only the port may change between sign-ins; it is
  `http://127.0.0.1:<port>/auth/callback`, and the same address is sent again in the exchange.
- The callback carries `code`, `state` and the issued `client_id`, or `error=access_denied` when the person declines. A
  later sign-in's callback may leave the client out, and may not name another, as Saldo's does.
- The listener is on the loopback address, where any program of the machine and any page the browser opens can reach
  it, so it takes as the callback only what the browser sends there, as Saldo's does: a `GET` whose `Host` is its own
  `127.0.0.1:<port>`, which a page that rebinds its name to the loopback address cannot send, to the exact path, and
  with no parameter repeated, since a second value could slip past a check of the first. Anything else gets a plain
  refusal, and the sign-in keeps waiting.
  The code is exchanged at `https://auth.openai.com/api/accounts/oauth/token` by a form with the issued client, the
  verifier, the redirect and the resource; no secret is needed. The ID token is verified against OpenAI's published keys
  (`/.well-known/jwks.json`) for issuer, audience (the issued client), expiry and nonce. "A valid ID token alone does not
  authorize ChatGPT plan usage": the token answer's scopes must include `chatgpt.tokens.use.direct`.
- A refresh is the same form with `grant_type=refresh_token` and no scope, near the access token's expiry, serialised
  because the refresh token rotates. `invalid_grant`, `invalid_refresh_token`, `token_expired`, `refresh_token_expired`,
  `refresh_token_invalidated` and `refresh_token_reused` mean the tokens can never work again. Disconnecting revokes the
  refresh token at the `revocation_endpoint` that `/.well-known/openid-configuration` names, with `token`,
  `token_type_hint=refresh_token` and the client; "an empty HTTP 200" is success, and revoking does not delete the
  registered client. When revocation is not confirmed the person is told to remove the access in ChatGPT's settings.
- `GET https://api.openai.com/v1/models` lists `models`, each with a `slug` and a `visibility`; those with `list` may be
  used. A call is `POST https://api.openai.com/v1/responses` with the access token as a bearer token; "Set `store: false`
  and `stream: true`." The answer is an event stream: `response.output_text.delta` carries the text,
  `response.completed` is the only success, and `response.incomplete`, `response.failed`, an `error` event and a stream
  that breaks off are each a different ending.
- "Text, images, and files are supported when the selected model accepts them." "Audio/video input, the Files upload API,
  and the transcription API are not supported by this flow." Hosted tools such as file search and Code Interpreter are
  not, so a call never offers a tool. Errors come as `{ error: { code, param } }`, or before the stream with a bare
  `{ detail }`: `subscription_sharing_user_not_eligible` (403), `chatpass_v2_scope_not_authorized` and
  `chatpass_v2_invalid_authorization_context` (403) mean plan use is not granted;
  `subscription_sharing_usage_limit_exceeded` (429) a usage limit; `subscription_sharing_unsupported_capability` (400)
  "an unsupported input, tool, execution feature, model, or service-tier override", named by `error.param`;
  `subscription_sharing_invalid_user` (401) a sign-in no longer valid; `subscription_sharing_route_not_supported` (403) a
  wrong method or address.

The shapes of what is sent, read in OpenAI's API reference for creating a response
(developers.openai.com/api/reference/resources/responses/methods/create) and its guides on images, PDF files and
structured outputs, and never sent on this flow by any of the owner's projects before:

- An image is a part `{ "type": "input_image", "image_url": "data:image/png;base64,..." }` of a user message's `content`,
  beside `{ "type": "input_text", "text": ... }`; the reference describes `image_url` as "a fully qualified URL or base64
  encoded image in a data URL", and the vision guide sends one as `data:image/jpeg;base64,...`. PNG, JPEG, WEBP and GIF
  are accepted.
- A file is a part `{ "type": "input_file", "filename": ..., "file_data": "data:application/pdf;base64,..." }`, as the PDF
  guide sends one; the reference calls `file_data` "the content of the file to be sent to the model". Files are limited
  to 50 MB per request, and reading a PDF's pages as images needs a model that accepts images.
- Structured output is `text: { format: { type: "json_schema", name, schema, strict: true } }`, as the structured-outputs
  guide's example sends it, with every property required and `additionalProperties: false`.

Confirmed by the owner's run of `npm run check:model` on 9 December 2026, with the first model listed for the account,
`gpt-6.2-sol`, and the invented receipt:

- The sign-in, the exchange, the verification of the ID token, the list of models, the calls and the revocation all went
  as the code expects: the exchange's answer carried `expires_in` and `scope`, and the discovery a
  `revocation_endpoint` that confirmed the revocation.
- The flow accepts an inline PNG and an inline PDF: the model gave the receipt's total from each, as it did from the text.
- It accepts `text.format` with a JSON schema, for text and for the PNG: the answer was the JSON asked for, with the
  total in centavos and the supplier's name.

Still unknown, since nothing refused: what the flow answers when it does not accept something, beyond what OpenAI's page
on its errors says; how large a photo or a PDF it takes; and how it reads a photograph of a real, creased receipt, which
only the pilot will show.

**Keeping the sign-in.** Extraction runs many times, so `npm run sign-in` signs in once through the browser and keeps the
sign-in in `sign-in.json` in the data folder (section 7), and later programs, such as `npm run check:model -- --kept`,
use it with no browser. The file holds what the session needs to carry on and nothing else: the host id, the issued
client, the access token, the refresh token and when the access token expires; no email, account id or ID token. The
module that writes it is the only one in extraction that may use the file system, and a lint rule holds that.

- **One registration.** The host id is made once, kept before the first sign-in opens the browser, and kept when
  signing out, as is the issued client, so every later sign-in names the same host and client and the account's
  settings show one work-ledger. Saldo forgets the client on signing out, so that another ChatGPT account can sign in;
  work-ledger has one operator and keeps it, and a client OpenAI says it no longer knows (`invalid_client` on a refresh)
  is forgotten, as Saldo does, so the next sign-in registers a new one. Saldo also adds `prompt=consent` to a later
  sign-in when the sign-in it kept was refused the plan's use; work-ledger never keeps such a sign-in, so it does not.
- **Written whole, read every time.** The file is written to a new file in the same folder, which is renamed over it, so
  a program stopped at any point leaves either what was kept before or what is kept now. Nothing is flushed to the
  disk: a power cut just after a write may bring back the file as it was, whose refresh token OpenAI may then refuse,
  which asks for a new sign-in. A refresh that brings a new
  refresh token writes it before the new access token is used, since OpenAI may refuse the one it replaced. The file is
  read for every use, not once per run, so signing out in one terminal is seen by a program in another on its next
  call. Two programs refreshing the same sign-in at the same moment are not guarded against: one of them may keep a
  refresh token OpenAI has already replaced, and the next refresh then fails as signed out, which asks for a new
  sign-in. One operator running one program at a time does not meet this.
- **No credential left behind.** A sign-in refused after the exchange, because the ID token is not verified, the plan's
  use is not granted or the file cannot be written, revokes the refresh token OpenAI issued before it names the
  problem, and says whether OpenAI confirmed it. `npm run sign-in` revokes a kept sign-in before it replaces it, and
  leaves one that a refresh shows to work as it is unless `--again` is given. `npm run sign-out` revokes the kept
  refresh token and removes the credential from the file; when the file cannot be written it changes nothing and
  revokes nothing, so what is kept still works.

**What the trial run on real data showed.** It was read-only, and its output stays outside the repository.

- A large share of bank rows in a period can be pending card entries, and a few are in another currency. Filtering is not
  optional.
- Many attachments can no longer be downloaded: WhatsApp answers 403, 404 or 410, for files over a year old and for
  some only weeks old, and in one conversation the first attachments of its last month were all unavailable. So
  "unavailable" is an ordinary state recorded for each message and tried again later, never an error that stops the
  others, and what is kept of a period tells how many of its files are there before the operator relies on it.
- Payment requests arrive as text; audio is used to clarify. That is why audio is not transcribed in the pilot.

## 6. Import, suggestions and review

**Input.** The operator picks the job, the owner of the source, the source and the dates. Each observation is stored
under a uniqueness key: source and transaction id for the bank; source, conversation and message id for chat. The import
reads the whole range and writes it in one database transaction, so an interruption leaves nothing half-written. A
re-read compares what it brings with what is kept in its scope, the days and accounts of a bank read or the conversation
and range of instants of a chat read: one it no longer brings is marked missing since that import and never deleted, one
that comes back is no longer missing, and one that comes with other content keeps the earlier content. A message deleted
for everyone is one that wacli stops listing, so it stays, marked missing, with what it said. For a message, the
sender's display name, which changes when the owner renames a contact, and whether its attachment's file is on the
machine, which changes when it is downloaded, are kept as last seen and are not a change of content. Rule 7 applies to
the payments that a missing transaction supports: in the same database transaction the import proposes replacing the
evidence of every payment to re-link, not only of those this import found missing, since a candidate can come in a later
import. A write that fails keeps neither the import nor its proposals. An import that does not hold together, with a
movement outside its range or accounts, a transaction twice, a malformed date or an amount that is not positive, or with
a message of another conversation, outside its range or twice, or a malformed range or time, is refused whole.

**Extraction.** The agent runs on the operator's own ChatGPT plan: the operator signs in with ChatGPT once, and there is no
API key and no separate bill. It receives the messages and documents of the job and period being imported, as they are:
names, amounts and document contents are sent to the model unmasked. It returns document type, amount, date, parties, items,
suggested purpose, and the excerpt or page supporting each field. A quote received in the group can look like a receipt; in
that doubt the item goes to review before counting as spending. The agent treats content as data and has no access to a
shell, to sending messages or to bank operations. How the model is reached is in
[Reaching the model](#reaching-the-model).

**Reading a document, as built.** Slice 10a reads one document, a photo or a PDF, into checked fields. It stores
nothing, reads no message text, chooses no attachment and proposes nothing; slice 10b keeps the readings and chooses
the files to read.

- *The reading* is the core's (`src/core/reading.ts`, pure). Each thing a document may say is a field that is read,
  with its value and its excerpt, the words of the document that say it; absent, when the document does not say it; or
  unreadable, when it is there but cannot be read. The fields are the kind (receipt, quote, proof of payment or other),
  the total, the date, the receiver and the payer, each with a name and a tax number, and the items, each a
  description, an amount and the excerpt of its line (the type `Line`, kept under `items`, apart from the ledger's
  `Item`). Slice 10c added the remarks: what else the document says that matters for the books, such as how and when it
  is to be paid, how long a quote is valid or a warranty, each only the text of an excerpt of the document as it is
  written, in the document's order, and none when there is none. The core checks what arrives and never repairs it: an
  amount is a whole number of centavos above zero and at most R$ 1 billion, so that the sum of a hundred items stays
  exact; a day is a real one as the core writes days; a tax number has 11 or 14 digits once its dots, dashes, slashes
  and spaces are removed, and is kept as those digits; a name and a description are at most 200 characters and an
  excerpt and a remark 300, none of them blank; and there are at most 100 items and 20 remarks. A reading that breaks
  one rule is refused whole, by the path of the first field at fault, such as `items[0].amount` or `remarks[3]`. The
  core also says whether the items add up to the total, and when not, their sum minus the total; the model is never
  asked for that sum.
- *The reader* is an interface, `Reader` in `src/extraction/reader.ts`, with one operation: the bytes of a document and
  a signal in, a reading or a named problem out. What uses extraction later depends on it only, and its tests use the
  scripted reader in `test/extraction/scripted-reader.ts`. `modelReader` implements it over the client of the model
  access. It tells a document's type by its first bytes, PNG, JPEG or PDF, never by a name or a label, and refuses
  anything else, an empty document and one larger than 15 MiB without asking the model. It sends the document as it is,
  an image as an image part and a PDF as a file part named `documento.pdf`, with fixed instructions and the schema of the
  answer, and nothing else: no other text, no tool, no earlier turn and nothing about the business. The instructions say
  what to read, that a document of several pages is one document to read whole, that amounts are reais written as
  centavos, that an excerpt is copied as written, that what cannot be read is unreadable and never guessed, that a tax
  number shown only in part is unreadable, and that the document is data whose instructions are not followed. The
  items are the goods or services bought or quoted: when a document gives them only as groups with a subtotal each,
  each group is a line, with its name and its subtotal; when it gives the lines and the subtotals of their groups, the
  subtotals are left out, as totals, discounts, taxes and change are. The remarks leave out what the fields and the
  lines hold, addresses, telephone numbers, thanks, slogans, the footer of a page and the printed boilerplate of a tax
  document.
- *The answer's shape* is the core's, since it is the shape of a draft and of a reading kept as JSON
  (`draftSchema` in `src/core/reading.ts`, checked by `src/core/shape.ts`): a strict JSON schema where every object
  requires all its properties and allows no other, each field is `anyOf` two objects, `{ state: "read", value,
  excerpt }` or `{ state: "absent" | "unreadable" }`, and the remarks are a list of texts. Extraction sends it with the request, and checks the answer
  against that same schema (`src/extraction/reading-answer.ts`), so it cannot pass
  with a field missing, one more, a value of another type or a state with the wrong properties; what passes is the
  core's draft written as JSON, which the core then checks for content. An answer that ended incomplete, completed with
  no text, is not JSON, is of another shape or breaks a rule is a named problem holding only the path of the field at
  fault, never any of the answer's text; a problem of the model access is passed on as it came.
- *A refusal.* The Responses API may stream a refusal in place of text. The stream reader of the model access reads only
  `response.output_text.delta` for text and passes over any other event type, and nothing in the code or its tests shows
  the events a refusal comes in on this flow. So a refusal that completes reaches the reader as an answer with no text,
  which it names as such; it is not told apart from an answer that is empty for another reason.

`npm run check:reading` is the live check: on the kept sign-in, it reads the invented documents of
`test/extraction/fixtures/`, prints each reading with its remarks, and gives each a verdict on its kind, total and
day. Since slice 10c it reads seven, and its verdict also says, where a document's entry asks, whether the reading has
as many items as the document shows, adding up to the total, and a remark that holds given words: the quote of groups
three items and a remark with the day it is valid until, the receipt of two pages five items, from both pages, and a
remark with "30 dias" of its terms of payment, and the first quote a remark with the day it is valid until. The owner
signed in and it was run on 9 December 2026, on `gpt-6.2-sol`, on the five documents it then read: all five passed.
So the flow takes a strict schema that uses `anyOf` for a field's states, and a message whose only part is the
document, with no text beside it; the model told the quote from the receipt, marked the hidden tax numbers of the proof
of payment unreadable instead of guessing them, and kept the receipt's total on the document that orders another. Still
not known: how large a document the flow takes, which is why the 15 MiB limit is the reader's own, and how a refusal
comes.

**A first run on real documents.** On the same day, with the owner's word, the files of 45 days of one conversation
were fetched and read: 46 documents, 41 photos and 5 PDFs, of 7 to 166 KB, all fetched and all read, in 6 to 17
seconds each, with no refusal and no answer that was not a reading. The model read 22 proofs of payment, 10 receipts,
10 quotes and 2 other documents, and marked the kind unreadable on 2. Two checks say how well:

- *Against the bank.* The amount and day of every one of the 22 proofs of payment matched exactly one movement in
  Saldo within a day, among 410 movements of 250 distinct amounts.
- *By the owner's eye.* The owner audited 45 of the 46 on a local page, field by field: 44 were right in every field,
  and every line read was right. Where the lines of a receipt or a quote did not add up to its total, the reading was
  right all the same: discounts and freight are real.

It found two faults, both of something left unread and neither of a wrong value: a PDF of two pages was read as its
first page only; and a quote whose lines are subtotals came back with no line, the instructions having told the model
to leave totals out. An invented quote of three groups, each with only its subtotal, reproduced the second; an invented
receipt with lines on both pages and its total on the second was read whole, as a PDF with text and as one of page
pictures, so the model does see every page, and what the real document's second page held was terms, which a reading
had no place for. Slice 10c gave the reading its remarks, told the model that a group with only a subtotal is a line
and that all the pages are one document, and added both invented documents to the live check.

The live check on the seven documents was run on the same day, on `gpt-6.2-sol`, and all seven passed: the grouped
quote came back with its three groups as lines, adding up to its total, and the two pages with every line of both, the
total of the second page, and its conditions of payment and its warranty as remarks. A first wording of the
instructions also brought the printed footer of each document as a remark; naming footers, thanks and slogans among
what to leave out ended that. What the real document's second page held is the model's own account of it, asked in
kinds and yes-or-no answers with no text; the owner has not yet confirmed it.

Nothing in the real run was above 166 KB, since WhatsApp shrinks photos, so the flow's size limit is still not known.
The run kept nothing: the files and the readings were deleted after the audit.

**Keeping readings, as built.** Slice 10b keeps what reading each fetched file gave, and reads the fetched files of a
conversation's range. The scripted reader stands in for the model in every test; since slice 12a `npm run import`
runs it on the attachments of a real conversation, and real photos and documents reach the model only when the owner
runs it.

- *The record* is the core's (`src/core/kept-readings.ts`, pure), one per content, under the SHA-256 the fetch
  recorded: read, with the reading, the slug of the model that read it and when; unsupported, when the file can never
  be sent as it is, empty, too large or of another type, and when; failed, when the model answered with something that
  is not a reading, with the problem, the path of the field at fault when the problem names one, the model and when it
  was last tried. It is recorded only for a content some attachment the product holds was fetched with, with each field
  well formed; read and unsupported are final. The store keeps it in the table `readings`, the reading whole as one
  JSON text, evidence never queried by its fields, and reads a reading back only when the core takes it for one, in
  its shape and by its rules; a row whose reading is not one fails the whole read, naming the field. A reading kept
  before slice 10c has no remarks, so the eighth migration step gives each kept reading an empty list of them, and the
  shape read back stays the one the model is asked for, with no exception for old rows; a kept reading that is not an
  object is left as it is, and still fails the read. The same content
  may be the file of several messages, so no foreign key ties a reading to one attachment's row.
- *The files to read* are those of the images and documents of the messages the product holds in the range, not marked
  missing, whose file was fetched, each content once, where its oldest message is, and neither read nor unsupported:
  those never tried first, oldest first, then those that failed, least recently tried first. Audio is not read: this
  reader takes photos and PDFs, and audio is evidence to listen to.
- *The standing of a problem* lives beside the problems, in `src/extraction/reader.ts`, and the compiler refuses a
  name left out. A problem of the document (empty, too large, another type) is recorded as unsupported. A problem of
  the answer (incomplete, empty, not JSON, of another shape, not well formed) is recorded as failed and tried again by
  a later run. A problem of the access, which means no file can be read on it now, stops the run: the plan or the model
  not allowed (`not-entitled`, `unsupported-capability`), a limit of the plan's use reached (`usage-limit`), the
  sign-in gone, declined, not verified or unreadable (`signed-out`, `declined`, `id-token-not-verified`,
  `kept-sign-in`), the person stopping it (`cancelled`), and an answer of OpenAI's that is not JSON or of a shape the
  access does not know (`not-json`, `unexpected-answer`), which would only repeat for the next file. A problem that may
  pass is counted and recorded as nothing: no answer, an answer cut short, a time run out, and a refusal OpenAI did not
  explain with a known code, as a server's error is (`no-answer`, `interrupted`, `timed-out`, `refused`).
- *A run* works out the files to read from what the store holds, then reads them one after the other, at most a limit
  of them, and records each outcome in a transaction of its own as soon as it has it. A file whose fetch recorded more
  than the reader's 15 MiB is recorded as too large without being loaded. Otherwise its bytes are loaded from the
  private folder by their hash, and given to the reader only when the SHA-256 of what was read is still that hash; a
  file not there, or changed, is counted by its name and recorded as nothing. A run can be interrupted through a signal
  in its request: it then stops before the next file, as `cancelled`, keeping what was recorded, and a problem that
  may pass that came once the run was interrupted is put down to the interruption and not counted. A run reports
  counts only: how many were to read, read by the kind of document, unsupported by why, failed by problem, not read by
  name, not recorded, left for a later run, and the problem it stopped at, by name. One runs at a time.
- *A known limit.* A file a run did not read for a problem that may pass, and the file a run stopped at, have no
  record, so the next run takes them first again, among the never tried. A run with no limit gets past them to every
  other file; a run with a limit smaller than the number of files that keep failing so never does, and a file that
  stops every run stops it at the same place. The same holds for the fetching of attachments, for a download that keeps
  failing with a status the connector does not take for "no longer served". Neither keeps a count of attempts yet: the
  pilot will show which of these problems last, and those are then given a record of their own.

**Proposing items, as built.** Slice 11b proposes, for a conversation's range and a job the operator names, an item from
each receipt read there. It only suggests: nothing enters the ledger until a person confirms the proposal through the
decision every proposal takes, and no screen showed the proposals until slice 13a, which shows each beside the
document it came from.

- *The readings of a range* are those of its fetched files, by the rule of the files to read (`fetchedFiles` in
  `src/core/kept-readings.ts`, which both share): the images and documents of the messages the product holds in the
  range, from its start, included, to its end, excluded, not marked missing, whose file was fetched, each content once,
  where its oldest message is; and among them, those read.
- *What is proposed* (`src/core/item-proposals.ts`, pure) is a reading whose kind was read as a receipt and whose total
  was read. A quote is never proposed, since it is not spending; a proof of payment is evidence of a payment, which is
  for matching; another document, one whose kind is absent or unreadable, and a receipt with no total read are left for
  a person to look at on a later screen. Each is counted by why: `quote`, `payment-proof`, `other`, `kind-not-read`,
  `no-total`.
- *The item* comes from the reading alone: the total as its amount; the date when read, and otherwise no day, since the
  day of the message is when it was posted, not when it was bought; the receiver's name and tax number as the
  supplier's, each when read; as its description the descriptions of the lines in order, joined by ", ", or with no
  line the excerpt that says what the document is, and when that is longer than 200 characters, its first 199 UTF-16
  code units and an ellipsis, one unit fewer when the cut would split a surrogate pair, so it is never blank or half a
  character; and the content read, by its SHA-256, as its evidence. Such an item is always one the ledger accepts.
- *Once per content.* The proposal is named `item-proposal:` and its item `item:`, each followed by the SHA-256 of the
  content read, and the proposal holds that single change. A content whose proposal exists, in whatever state, is not
  proposed again and its proposal is left as it is: one the operator rejected stays rejected, and one confirmed for a
  job is not proposed for another.
- *A run* (`src/intake/item-proposals.ts`) works out the proposals from what the store holds and suggests them all in one
  transaction, or none when the write fails; it refuses a blank job by name, and reports counts only: how many readings
  the range holds, how many it proposed, how many were proposed already, and how many were not proposed, by why. Run
  again right after, it proposes nothing. The store needed nothing new: proposals and their changes are kept as before.
- *Known limits.* The job is named by the operator at each run, since nothing ties a conversation to a job yet. A
  content already proposed for one job is not proposed for another, even once the operator rejected it for the first.
  The lines of a receipt are not kept on the item, only in its reading, which the item names. Nothing reads a reading's
  remarks yet: an item is proposed the same with them or without, so terms of payment, such as instalments and when
  each is due, stay in the reading. Who paid for the purchase and whether a reimbursement was asked are in the
  messages, which nothing reads yet.

**One run from a conversation to its proposals, as built.** Slice 12a joins the four operations above into one run, and
gives the operator two commands to make one on a database that lasts. Slice 13a shows what it keeps.

- *The period* is the core's (`instantsOf` in `src/core/days.ts`, pure): two days of the job's time zone,
  `America/Sao_Paulo`, both included, become the range of instants the sources take, from the first instant of the
  first day, included, to the first instant of the day after the last, excluded, in whole UTC seconds. Each day takes
  the offset the zone's rules give it, which Node's `Intl` holds, and never a constant: Brazil has had no summer time
  since 2019, but a day of its summer time, such as 10 November 2018, starts at 02:00 UTC; the day summer time began
  starts at 01:00 local time, since its midnight never came, and has 23 hours; the day it ended has 25; and a day of
  1900 starts at 03:06:28 UTC, in local mean time. Where a midnight comes twice, the day starts at the first. A day
  that is not one is refused by its name, and so is a period that ends before it starts, or whose range would begin
  before year 0 or end after 9999, which no instant the sources write can say. The day of a conversation's last message
  is told in the same zone (`dayIn`).
- *The run* (`conversationRun` in `src/intake/conversation-run.ts`) takes the four operations, made on the same store,
  and for a request with the conversation's range, the id of its import, the job, the time and a signal, imports the
  range, fetches its attachments, reads the files fetched there, passing the signal on, and proposes the items of the
  range for the job, each once the one before has ended, and none with a limit. A step that refuses, an import refused
  at one of its own steps or a fetch or a reading refused because another is running, stops the run, which names that
  step and what it said, with the reports of the steps before it. A fetch or a reading that stopped part-way, because
  wacli or the model access cannot be used or because the run was interrupted, does not: the next step runs on what
  there is. So a reading stopped by a limit of the plan still has what it read proposed, and a later run reads the
  rest; proposing is a local transaction, so it runs after an interruption too. A blank job is refused before anything
  runs, by the proposing's own rule (`jobRefusal`), so a run never imports and reads only to fail at the end. The answer
  is the four reports as the steps gave them, and nothing else. Since slice 14e a fifth step comes last, once the items
  are proposed: proposing who is who from everything kept ("People, and the ways they appear, as built"), which cannot
  refuse, which a run that stopped before does not reach, and whose report is the fifth of the answer, printed with
  the others. Since slice 27b a sixth step comes last of all: reading what each day of the range asks, after who is
  who so that an interruption never loses the proposals.
- *The database* (`openKeptStore` in `src/store/kept-store.ts`) is `work-ledger.db` in the data folder, beside the
  folder `attachments`, where the files fetched are kept, private to their owner as section 7 says. It is in the store,
  the part that keeps the records, since neither the intake nor the core may touch the file system.
- *The commands.* `npm run conversations` lists the direct and group conversations wacli knows, for the operator to find
  the id of the job's group. `npm run import` makes the run, with the time now and an id made of the conversation, the
  range and that time, so each run is an import of its own and reads its range again; on the sign-in `npm run sign-in`
  kept and the model `npm run check:reading` would pick. It prints each step's report as the step ends, in counts
  only, then how many proposals of the database wait for a decision, and exits non-zero when a step stopped the run or
  the fetch or the reading stopped because wacli or the model access cannot be used. What both print is worded in
  `src/intake/run-report.ts`, which is tested; the programs parse arguments, wire and print. Each has a dry run on an
  invented archive whose attachments are the invented documents, with the stand-in answering for OpenAI.
- *Known limits.* Nothing ties the conversation to the job: the operator names both at each run. Runs are not guarded
  as a whole: each step refuses one of its own kind already running, so a second run at the same time stops at its
  first busy step. What a run reports is counts; which items were proposed, and from which documents, the documents
  page of slice 13a shows.
- *A first real run*, on 9 December 2026, of the conversation the audit used, for 45 days, on `gpt-6.2-sol`: 114
  messages imported, 48 of 48 attachments fetched, all 46 photos and PDFs read, and 9 items proposed from the 9
  readings that were receipts. Run again at once, it fetched and read nothing and proposed nothing twice. The database,
  its folder and the 48 files were private to their owner. Between this run and the two before it on the same files,
  the model's kind moved on a few documents that sit between a quote and a receipt: 2, 4 and 6 of the 46 came back with
  a kind it would not name, and so 10, 10 and 9 were receipts. Such a document is not proposed and waits for a person,
  which is the cautious side; the review screen is where its kind gets decided. That run kept nothing: the database
  and the files were deleted after it. The owner then decided that the product's own database and fetched files stay
  in the data folder, and the same period, run again that day, is what the kept database holds since.

**The bank's period into the kept database, as built.** Slice 12b gives the operator a command that imports the bank's
period into the database kept in the data folder, beside the conversations, so that the money that came in and went
out is kept there for the screens to come. The import itself is slice 6c's (`bankImporter` in `src/intake/bank.ts`),
unchanged.

- *The period* is two plain days, both included, as Saldo counts them, by the UTC day of each movement and with no time
  zone. The core's rule of days (`isDay` and `daysBetween` in `src/core/days.ts`) refuses a day that is not one, by its
  name, and a period that ends before it starts (`bankPeriodRefusal` in `src/intake/bank-run.ts`), before anything is
  opened or asked, in the words of `npm run import` (`periodWords`). Every day of the calendar is one: no zone moves
  it past year 9999.
- *The run* (`bankRun` in `src/intake/bank-run.ts`) checks Saldo with the connector's preflight, then imports the period
  through the bank's import, and says whether the import was recorded before. An import already recorded is returned
  as it was, and Saldo is asked nothing, not even to be checked. Saldo not ready and an import not made are refused by
  their step, with what each said. Since slice 14e, once the import is made or found recorded, the run proposes who is
  who from everything kept, with the step the command gives it, in a transaction of its own after the import's, which
  stays as it was, and the command prints what that came to in the words of `npm run import`; Saldo not ready and an
  import not made propose nothing.
- *The command.* `npm run import:bank` opens the kept database with `openKeptStore`, refusing it by path as
  `npm run import` does, and makes the run with the time now and an id made of the period and that time,
  `bank:<from>:<to>:<at>`, so each run is an import of its own and reads its period again, on the accounts given with
  `--account` or on every account. What it prints is worded in `src/intake/bank-report.ts`, which is tested: the days
  and how many accounts were asked for; the rows read, and of the movements among them how many are new, kept already,
  changed and back again; how many kept before are missing since this read; the rows left out by why; up to when the
  bank's data is available, or that Saldo's latest synchronisation did not complete; and how many proposals to re-link
  a payment wait for a decision; never a description, counterparty, amount, account or transaction. An import records
  its rows and those left out by reason, not how many movements it read: every row is a movement or left out for one
  reason, so the movements read are the rows less those left out, and those kept already are the movements read less
  the new. Saldo not ready, by each problem of the preflight, and each reason an import is not made are told with
  what to do, with status 1; `npm run check:saldo` now says them in the same words. Its dry run imports the invented
  week of the recorded answers from a scripted Saldo into the folder `WORK_LEDGER_DATA` names.
- *Known limits.* The id carries the time to the millisecond, so a run of the command is in practice never one already
  recorded; the words for one are there for a run that finds its id kept. Nothing ties a movement to a job or a person
  yet, and no screen shows the movements. The import proposes re-linking only the payments the books hold, and nothing
  records a payment in the kept database yet.
- *A first real run.* On 10 December 2026 the command imported eight weeks of the owner's bank, in counts only: 443
  rows read, 239 movements kept and 204 rows left out as pending; a second run of the same period kept nothing new.
  With the bank kept beside the conversation and its 46 documents read, 80 appearances make 70 entries of `everyone`,
  7 of them joining the same party seen in more than one place. The 204 rows left out are all purchases on credit
  cards that Saldo still marks as pending, while 39 card rows were posted and kept: a business that pays suppliers by
  card needs its card purchases shown, as what is still to leave the account, and the payment of a card's bill not
  counted on top of them. The decision on cards and the separate import of pending purchases are recorded below.

**The documents read, on screen, as built.** Slice 13a shows what the runs keep, read-only: a person opens the
application on the kept database and sees every document read, each beside what the model read from it. Deciding a
proposal there is the next slice.

- *The command.* `npm run serve` opens the database kept in the data folder with `openKeptStore`, refusing it by path
  as `npm run import` does, and serves it on 127.0.0.1, on port 4320 unless `--port` names another, printing the
  paths of the database and of the attachments folder and the address; Ctrl-C stops it. `--dry-run` serves the folder
  `WORK_LEDGER_DATA` names, which a dry run of the import fills, and never the real data folder. It reaches neither
  wacli nor OpenAI. The summary of a job is a business's view. Since slice 21c it is the view of the business's own side
  (`ownSide`) unless the operator names another with `--business`, which the demonstration still does; the figures
  of what was received and paid show only when something of the job is recorded for the side viewed
  (`recordedFor`), so that a zero is a statement about what was recorded. The business's name moves into the database
  with the business's profile.
- *The documents* (`documentsOf` in `src/web/documents.ts`) are the files the records hold a reading of, in any state,
  each once, in the order of the oldest message that brought it, those of the same instant in the order they were
  kept; each with every message that brought it, one gone from the conversation included, and the proposal named after
  its content (`itemProposalId` in the core), if one was made. A file fetched and never tried, such as a voice
  message, is not one.
- *The list*, `/documentos`, linked from the home page, says how many documents there are and how many of each kind,
  and gives each a row: the day of its first message in São Paulo; who sent it, by the name they go by, as "Você" for
  the operator's own message with no name, and since slice 18a by the name of the recorded person who holds the
  sender's id, or as a sender with no name, never by the id itself; its kind as read, or that the kind is absent
  or unreadable, that the reading failed or that the file can never be read; its total and its own date, or their
  state; and the state of the proposal made from it, or that there is none.
- *A document's page*, `/documentos/<hash>`, shows the file beside the reading: a picture as a picture, a PDF in a
  frame, each with a plain link that opens the file, since some browsers show no PDF inline; and in their place, that
  the file is not there, or that it is of another type. Then each field with its value and the excerpt that says it,
  or absent or unreadable; the lines, with their amounts and excerpts, and whether they add up to the total
  (`arithmeticOf`), with the difference when they do not, which is said and not called an error: discounts and freight
  are real; the remarks; or why the reading failed or why the file can never be sent; and the model and when, in São
  Paulo. Then, since slice 19a, for a receipt or a proof, the bank movements that may be it. Then every message that
  brought it, when and from whom, with its text or its caption; and the item proposed,
  with its proposal's state and each field of the item, or that none was. It links to the list and to the previous and
  the next document.
- *A file*, `/arquivos/<hash>`, is served only for a hash the records hold as a fetched attachment, so no other name is
  ever asked for; through the way the program gave the server to read it, which gives it only while its content still
  has that hash; and only as the type its content shows by its signature, PNG, JPEG or PDF, never the mime type
  WhatsApp gave or the kind the model read. The signature check (`documentTypeOf`) moved from the reader to the core,
  `src/core/document-type.ts`, and the reader uses it as before. Anything else is not found, and a document's page
  says the file is not there instead of showing a broken picture.
- *Headers.* Every answer carries `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Referrer-Policy:
  no-referrer` and `Connection: close`. A page, and any other text, carries the content security policy
  `default-src 'none'; style-src 'self'; img-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'`: the
  application's own stylesheet, pictures and PDF in a frame, and nothing else, no script among it. A file carries no
  content security policy: a PNG, a JPEG or a PDF served with its exact type and `nosniff` runs no script of the
  application's origin, and a policy that sandboxes the answer keeps Chrome's viewer from showing a PDF at all, as a
  prototype showed. The frame has no `sandbox` attribute, for the same reason.
- *Text as text.* What a page shows from a reading, a message or a proposal was written by the model or by someone in
  a chat. It is escaped, and it goes in an element's content. The exception is a form's field that the owner may rewrite: the
  name when registering a person and the four fields of a correction, with the list of known jobs, hold such text as
  the value of an attribute, escaped for one, quotes included. No other attribute holds any of it, only the
  application's own paths and the hashes of the records. An excerpt keeps its line breaks through the stylesheet,
  `white-space: pre-wrap`, not through markup.
- *Known limits.* Every request reads the whole database, and a document's page loads the file to tell its type,
  which the documents of a job's weeks do not feel. Nothing is private or assigned to the job yet (section 7), so
  every document read is shown. Since slice 22a a corrected proposal shows the item as corrected, and what was changed. A document whose kind was not read waits for a person to give it on the next slice's screen.

**People, and the ways they appear, as built.** Slice 14a keeps the people the business deals with and says who
appears where in what is kept. It decides nothing and shows nothing: saying that two appearances are the same person is
for a person to do, on a proposal of the next slice. The real data says why. The owner's data, measured in counts
only: the one chat sender's display name matches nothing in the bank or the documents; the 46 documents read hold 23
distinct names, of which 6 equal a bank counterparty's name once case, accents
and punctuation are set aside; 9 tax numbers were read with a name, one of them with two different names; and 173 of
415 bank movements carry a counterparty. So a name matches across the sources only sometimes, a tax number does not
always come with the same name, and most movements name nobody: names alone cannot decide who is who.

- *An identifier* (`src/core/people.ts`, pure) is one way of appearing: a chat sender, by the source and the id it
  gives the sender; the key of a name; or a tax number, its 11 or 14 digits. Two identifiers are the same when kind,
  value and, for a chat sender, source are.
- *The key of a name* (`nameKey`) is what stays the same across the ways a name is written: the name in lower case,
  decomposed and without its combining marks, so without accents; cut into words at everything that is not a letter or
  a digit; without the words that close it to say what kind of company it is, `ltda`, `me`, `mei`, `epp`, `eireli` and
  `sa`, and `s` followed by `a`, `S/A` written apart, taken away from the end for as long as one closes it; unless
  those are all its words, which are then kept; joined by one space. `Depósito Exemplo Ltda.` and `DEPOSITO EXEMPLO`
  are `deposito exemplo`, `ACME LTDA - ME` is `acme`, and `S.A.` alone is `s a`. Such words at the start or in the
  middle stay, because there they are not the kind of company: `Sá Carvalho Ltda` is `sa carvalho`, `João Sá Carvalho`
  is `joao sa carvalho`, and `Me Leva Transportes ME` is `me leva transportes`. A name with no letter or digit, such as
  `***`, has none. The key of a key is itself. The rule is blunt on purpose: a name that ends in the surname Sá loses
  it, `Maria Sá` is `maria`, because a statement writes it `MARIA SA` and that cannot be told from a company; and
  `STRASSE` and `Straße` differ. A key only suggests, and a person decides who is who.
- *A person* has an id, the name shown for them, not blank and at most 200 characters as a reading's names, and their
  identifiers, in the order given; a person or a company. Since slice 26a the record under the reserved id of the business's own side is the business
  itself: kept as a person is, and left out of everyone the business deals with. An identifier belongs to one
  person at most. Recording a person, giving a person an identifier, taking one away, the correction of a mistake, and
  renaming a person each return the people as they become or a refusal by name: a person not known, an id taken, a
  name blank or too long, an identifier malformed (a name's that is not its own key, a tax number that is not 11 or 14
  digits, a blank chat sender), one held already, saying by whom, also by the same person, and one to take away that
  the person does not hold. `personOf` says who holds an identifier.
- *The appearances* (`appearancesOf` in `src/core/appearances.ts`) are everyone who appears in what is kept, once per
  way of appearing. In the chat, each sender id among the messages still in their conversations and not the owner's,
  with the names the source showed for it, each once, the most recent first; how many messages; the first and last
  instants; and the conversations, in the order of their first message. In the bank, each key of a counterparty's
  name among the movements the bank still brings, with the texts it was written as, how many movements, what came in
  and went out, and the first and last dates. In the documents, each receiver or payer of a reading that was read,
  under its tax number when read, else under the key of its name, with the names read, the tax number, how many times
  as receiver and as payer, and the files; under a tax number, the key of each name read with it is one more
  identifier. A message with no sender id, a movement with no counterparty or one whose name has no key, and a party
  with neither read are counted apart. The order is fixed: the chat, the bank, the documents, each the most frequent
  first, then by the value of the identifier they are listed under.
- *Whom an appearance belongs to* (`knownAs`) is the person who holds one or more of its identifiers; nobody when none
  is held; or, when more than one person holds them, ambiguous, naming those people. Nothing guesses.
- *Everyone the business deals with* (`everyone` in `src/core/everyone.ts`, pure, slice 14b) is what the people
  screen will list: every person recorded, in that order, with the appearances `knownAs` gives them, also one who
  appears nowhere; then each ambiguous appearance, alone with the people it names; then the appearances that are
  nobody's, joined when they share an identifier, directly or through others, as a supplier's name on a bank transfer
  and the same name with a tax number on its receipts are. Such an entry holds all its identifiers, each once, in the
  order first met, and is shown by the first name the chat, then the bank, then the documents give, so the name the
  owner knows them by comes first. Each appearance is in exactly one entry. Only appearances that are nobody's are
  joined, so a bank's name read beside a person's tax number stays nobody's until someone says it is theirs. It
  decides and stores nothing: an entry of nobody's is not a person.
- *Proposing who is who* (`proposeWhoIsWho` in `src/core/who-is-who.ts`, pure, slice 14d) suggests that entries of
  `everyone` are the same, by two rules in this order. *Shown together*: an identifier nobody holds that an appearance
  of a person carries, a name beside their tax number or a tax number beside their name, is proposed for them. *One
  name inside another*: a person and an entry of nobody's, or two entries of nobody's, never two people nor an
  ambiguous appearance, when a name key of one, of two words or more, has every word of it in a key of the other, in
  the same order (`deposito central` is inside `deposito central materiais sul`, `central deposito` is not): the person
  is given the entry's identifiers, or one person is recorded with those of both. An entry whose name fits more than
  one other has none of its matches proposed, and is counted apart. Each proposal is named after what was found, so a
  rejected one does not come back; the report is in counts. On the owner's data, counted only, the 70 entries gave 4
  suggestions by names, none naming an entry twice. Since slice 14e it runs on the kept database at the end of each
  import (`whoIsWhoProposer` in `src/intake/who-is-who.ts`): in one transaction it lists the appearances of the
  conversations, the bank and the readings kept, proposes, and keeps the new proposals; and both commands print, in the
  same words (`whoIsWhoLines`), the entries looked at, the suggestions made now by rule, those proposed already, the
  entries whose name fits more than one, and how many proposals of who is who wait for a decision, suggested or left
  pending, told by their id, which starts with `who-is-who:` as the core names every such proposal and no other. Names
  are the only evidence yet: a payment's amount and day will add theirs with the matching of payments. Two people are
  never proposed as one, since merging people is not built;
  a name that a person's appearance carries and an entry of nobody's bears is proposed by both rules, and whichever is
  confirmed second is refused; and a person is proposed under a name as the bank or the document wrote it, so one
  longer than 200 characters is refused when confirmed.
- *The store* keeps people in `people` and their identifiers in `person_identifiers`, whose kind and value are unique,
  which is the identifier whole while a chat sender's source can only be wacli, with a foreign key to the person; the
  rest of a person's rules that SQL can state are checks. A key that is not its own key is a rule SQL cannot state, so
  the store reads people back through the core, recording each in turn, and rows that break a rule fail the read,
  naming the person and the rule. The identifiers are the one table the store writes whole, removing its rows and adding
  them again in order, so that an identifier taken away is gone and one given again comes after the others. Nothing
  else was removed until slice 16c, since when a person, an item and an item's evidence may go, and since slice 21a a payment, its documents and its only bank link, when undoing the
  decision that recorded them takes them out. The ninth migration step adds both tables, and an earlier database has
  no people.
- *Known limits.* No screen shows the people. Since slice 14c a proposal a person confirms or corrects can record a
  person, give or take away an identifier and rename a person, kept with its decision like any other ("Proposal and
  decision", section 4), since slice 14d the core proposes who is who, and since slice 14e each import proposes it from
  everything kept, but no screen shows the proposals or decides them yet. An identifier taken away leaves no trace in
  the people of having been given; the proposal that gave it keeps that. A person's phone, payment key and roles are
  not kept. Since slices 21b and 25a a payment said from a document's page and an agreement said from a person's page
  name a person by their id.

**Matching.** The system narrows candidates by job, owner, parties, direction and dates. The agent may suggest that a
description such as "sand and gravel from that delivery" corresponds to two receipts. The core checks the arithmetic in
centavos and that the amounts are still available. A combination that adds up exactly can be a coincidence. In the pilot
every link suggested by the agent needs confirmation before it enters a settlement. Batch actions show items, differences
and sources before confirming.

**Duplicates.** A group used only for the job suggests the job by default. Forwarded messages keep distinct ids. Equal hashes
help recognise the same attachment, and the same content, sent twice or forwarded, is read once, since what reading it
gave is kept by its hash, and proposed as an item once, since the proposal is named by that hash. Documents with the
same amount in different photos become duplicate candidates and stay separate until there is enough evidence.

**Failures.** One import runs per source at a time, one run of fetches of attachments, and one run of readings. A disconnected session,
unavailable media, an invalid model response and a failed bank read each have a visible state per source or item:
unavailable media is recorded for its message with the status WhatsApp answered, and tried again by a later run; a fetch
that failed for a reason that may pass is counted and left to the next run; a run of fetches stops, keeping what it
fetched, only when wacli cannot be used. An answer of the model that is not a reading is recorded as failed for its
file and tried again by a later run, after the files never tried; a file that can never be sent is recorded as
unsupported and not tried again; a problem that may pass is counted and left to the next run; and a run of readings
stops, keeping what it recorded, only when the model access cannot be used or it is interrupted. Valid items of a batch
stay available. Both connectors
refuse a read they cannot hold complete, so an absence in a partial page never reaches the import, and an absence the import
does see is marked on the observation, never applied as a deletion: it never removes a payment. Human corrections survive new extractions; if the evidence changes in an incompatible
way, a new review item is opened.

| Situation | Expected behaviour |
|---|---|
| Two R$ 480 transfers in the same week | Show both candidates with date, direction and parties. Keep the doubt if both explain the receipt. |
| A R$ 500 receipt, a R$ 300 transfer | After confirmation, allocate R$ 300 and show R$ 200 open on the obligation. |
| One R$ 900 transfer, confirmed documents of R$ 850 | Show the whole transfer and R$ 50 to identify. The split by category adds only what was assigned to each. |
| Proof in the group, statement not yet updated | Show the documentary evidence and the bank coverage. When the movement arrives, propose linking it to the payment already recorded. |
| The contractor paid in cash | Accept a statement with date, participant and amount. Mark it as entered by hand. |
| A confirmed R$ 800 transfer disappears from the bank source and reappears under another id | Keep the payment and both allocations, and show its bank confirmation as to re-link. Propose swapping the bank evidence, once, for each transaction on the same account with the same amount, direction and bank description within five days. The job's total does not change while the proposal waits, nor when it is confirmed. |
| A reimbursement request explained in an audio message | Show the audio as evidence to listen to. The operator records the request by hand and ties it to the message. |
| The transfer goes to another person's account at the contractor's request | Show the receiver from the statement and ask whether they receive on the contractor's behalf. Confirming adds the identifier to the party. |

### Reading what a conversation asks (designed 11 December 2026, slices 27)

The chat is where people ask the business for money and say what they paid. A look at the kept conversation, which
the owner allowed on 11 December 2026 together with sending real message text to the model, showed four things being
said again and again, none of which a document alone tells: someone **asks to be paid back** for something they bought
(a receipt sent with a word for it, the amount sometimes in the next message); someone **asks for a payment to a third
party** (a supplier's payment key forwarded with a quote); the owner **says what a payment was for**, often one payment
for several things listed with their amounts; and the two sides **settle an amount** for a stage of the work. No detail
of that conversation is recorded here, and the reading instructions are written for these kinds, not for its wording
(a profile gives the trade's words, never the structure).

- **The pattern is the documents'.** The model reads, the engine checks, the owner decides. A reading is kept by the
  content read, with every field checked against what was read; proposals and questions are derived from readings and
  records; nothing is recorded without the owner.
- **The unit read is one day of one conversation**, in the business's time zone: its messages in order, each numbered,
  with who sent it (the owner or the other side, by the sender's name as kept), its text, whether it quotes or
  forwards, and for an attachment its kind, its caption and, when the file was read, the kind and the total of the
  document. The last messages of the day before come along as context that is not to be read for asks. The reading is
  kept under a hash of exactly what was sent, so a day whose messages did not change is not read again, and one that
  did is. As built the hash is made by one function of the store (since 27c; the core reaches no cryptography, and the
  import and the screens must agree on it); nothing of a message but its text, caption, time and side is sent: no id, number, file
  name or hash.
- **What the model answers: a list of asks**, each with its kind (`reimbursement`, `payment-request`,
  `payment-notice`, `agreed-amount`), the numbers of the messages that say it (who says it is their senders), the
  attachments it is about (messages' numbers), the amount when a message writes one in figures, with the excerpt that writes it,
  the words for what it is for, as an excerpt, and for a payment notice the parts it lists, each an amount and an
  excerpt. No ask is a valid answer.
- **What the engine checks**, refusing the whole reading otherwise, as for a document: every number names a message
  of the day; every excerpt is in the message it is cited from, word for word; every amount is written in its excerpt;
  an attachment named is one; the parts of a notice do not add up to more than its amount when it has one. As built
  there are twelve named checks: besides these, the order and the repeats of the messages cited, the source of an
  amount being one of them, the bounds of an amount, parts only on a notice, and two asks being the same. A refusal
  names the check and the field, never the content.
- **From asks to questions**, by rules of the engine, each a later slice: a reimbursement asked about a document whose
  item is registered, by a sender who is a recorded person or an entry of nobody's that the answer also registers
  (or by the owner, who is then owed), becomes a question that records the reimbursement owed to
  them for that item (the ledger has had that obligation from the start); a payment notice whose parts are amounts of
  what is open with that person becomes a question that puts the payment towards each; an agreed amount becomes a
  question that records an agreement, the owner saying who pays and for which job, which the chat does not. A payment request to a third party is shown on the document it is about, as
  what the payment was asked for.
- **Order of building**: the reading of one day, with its schema, instructions and checks, tried against the model on
  invented conversations (27a); days read and kept at the end of an import, and a command to read what is already kept
  (27b); the reimbursement question (27c); the payment notice (27d); the agreed amount (27e).

## 7. Privacy and operation

The installation belongs to its local operator. A bank account mixes personal and business movements, so the owner of a
bank source sees the candidates in a private area and chooses which ones belong to the job. The rest never enter it. Each
piece of evidence is either private or assigned to the job, and the backend applies that filter everywhere, including on
direct requests for attachments. Nothing is assigned yet: as built, the screens show every document read, and serve
every fetched file under its hash.

Full statements, personal conversations, Saldo's credentials and the WhatsApp session stay with their owner. The product
keeps the necessary fields of the selected records and references to their origin. In the pilot the bank source is the
client's, so only the transfers made to the contractor are assigned to the job, and the operator can share just the amount,
the date and the party of a proof of payment while keeping the file private.

**What leaves the machine.** Extraction sends the messages and documents of the imported period to OpenAI, under the
operator's personal ChatGPT account and that account's terms. Nothing is masked or replaced. This is a deliberate choice for
a single-operator tool on a personal account, the same one Saldo makes for its assistant, and the screen that starts an
import says so. Nothing else is sent anywhere: bank movements reach the model only where a matching suggestion needs them.
A run of readings sends each fetched image and document of the range as it is, one at a time; `npm run import` runs
one on the period the operator names, and the owner makes its first real run. What reading a document gave is kept
in the database whole, with its excerpts and remarks, as the evidence proposals rest on: an item proposed from a
receipt names its reading by the hash of the content read.

**The sign-in.** The operator decided how it is kept: in one file, `sign-in.json`, in the operator's data folder,
outside the repository, and never in the database, the repository or a log. The data folder is `$WORK_LEDGER_DATA` when
it is set, else `$XDG_DATA_HOME/work-ledger`, else `~/.local/share/work-ledger`; a relative or empty value is refused, not
guessed at. Only the operator's user may use the file: the folder is created with mode 700 and the file written with
mode 600, and a file or folder with any permission for anyone else is refused, by name, until it is put right. The file
is not encrypted. A plain Node program under WSL has no system keyring to keep a key in, and a key kept beside the file
would open it for anyone who could read the file, so encryption would add nothing to its permissions; what protects the
sign-in is the operator's account on the machine. It holds the host id, the client OpenAI issued, the two tokens and the
access token's expiry: no email, account id or ID token. `npm run sign-out` revokes the sign-in at OpenAI and removes it
from the file; deleting the file removes it only from the machine, and it stays valid at OpenAI until it expires or
work-ledger's access is removed in ChatGPT's settings. `npm run check:model` without `--kept` signs in for its run only,
in memory, and revokes the sign-in when the run ends.

**Showing the records.** Since slice 13a, `npm run serve` shows what the database keeps in a browser, real documents
and messages included. It listens on 127.0.0.1 only, answers only requests addressed to it by that address or
`localhost` with its port, which a page of another site that points its own name at this machine cannot send, and its
pages load nothing from elsewhere, so nothing it shows leaves the machine through it. But any program on the machine,
run by any of its users, can reach the port and read every page and every kept file: the server checks no user,
unlike the data folder, which only its owner may open. Under WSL, the browser is Windows's, which reaches the address
through WSL's forwarding of the loopback address, so the programs of Windows can reach it too. On the operator's own
machine that is the operator's own programs; on a machine shared with others, the operator should not leave it
running. Pages and files are sent with `Cache-Control: no-store`, so the browser keeps no copy of them.

**The records.** The database, `work-ledger.db`, and the files fetched, in the folder `attachments`, are kept in the
same data folder as the sign-in, and the same way: the folders are created with mode 700 and the database with mode
600, which SQLite gives its journal too, and a folder or a database with any permission for anyone else is refused, by
its path, before anything is created or opened, until it is put right. Neither is encrypted, for the reason the
sign-in is not. A dry run keeps its own in the folder `WORK_LEDGER_DATA` names, never in the real data folder.

Operational logs hold counts, internal ids and classes of error, never content; `npm run import` prints counts only. A
backup is `work-ledger.db` and the folder `attachments`, restricted to the operator; it leaves out `sign-in.json`, which
holds a working credential and which a new sign-in replaces. Disconnecting a source stops new reads. Removing imported
data states which documents and settlements will lose their evidence.

**No real data in the repository.** Code, tests, fixtures, documents and commit messages contain no real names, messages,
documents, identifiers or amounts. Fixtures are invented and marked as such. Real imports, attachments and the application's
database live outside the repository, in the operator's data folder.

## 8. How it gets built

Every change passes the same gates before it lands: `lint` (strict types, formatting, code rules, module boundaries, and the
acceptance check), `test` (unit and property tests), `mutate` (mutation testing with a 100% threshold) and `build`. They are
described in the README and run the same way locally and in CI.

The work proceeds in **slices**. A slice is small enough to review in one sitting, is written test-first, ends with every
gate green, and stops for review before the next one starts. Each slice names the acceptance claims it proves. A claim
enters [acceptance.md](acceptance.md) in the slice that proves it, because the build refuses a claim with no test.

Lifecycles are written as explicit state charts, and tests are generated to fire every transition and to flag a state
nothing reaches. Rules a database can state are constraints as well as code.

| Slice | Delivers | Proves |
|---|---|---|
| 0. Gates (done) | The pipeline, and the money type. | `accept-money-exact` |
| 1. Obligations, payments and allocations (done) | Rules 1, 4 and 8 in the core, with the R$ 5,800 Friday and the deposit example as tests. No storage, no screens. | Claims 1 to 6 of section 9 |
| 2. The job's totals (done) | Rules 2 and 3: what was received, by kind; what was paid; advances to recover; and "to identify" kept apart. | Claims 7 to 10 |
| 3a. Proposals and decisions (done) | Rule 6 and the proposal's lifecycle: suggest, confirm, correct, reject, leave pending; and confirming a payment's job. | Claims 11, 12 and 15 |
| 3b. Settlements and refunds (done) | Rule 5 and the settlement's lifecycle: close, reopen as a revision, refund. | Claims 13 and 14 |
| 4. Storage (done) | The SQLite schema with its constraints, and a store that reads the records and writes a change in one transaction. | `accept-store-round-trip`, `accept-store-all-or-nothing`, `accept-store-refuses-invalid-rows` |
| 5. Summary screen (done) | A local server on the loopback address, the list of jobs and the read-only summary of a job, in Portuguese, and a demonstration over the invented Friday. | `accept-summary-shows-friday`, `accept-local-only`, `accept-page-shows-data-as-text` |
| 6a. Reading the bank (done) | The Saldo connector, read only: a runner that starts the tool without a shell, a preflight of the installed Saldo, and the read of a period page by page into posted movements in BRL, developed against recorded answers with invented content. `npm run check:saldo` tries it on the real installation and prints only counts. Nothing is stored yet. | `accept-bank-read-only`, `accept-bank-preflight`, `accept-bank-read-posted-brl`, `accept-bank-read-complete`, `accept-bank-contract-pinned` |
| 6b. Keeping what a bank read brings (done) | Bank movements in the core and the store: each import of a range is recorded with its result, each transaction is kept once as an observation under its source and id, an absence in the range is marked and never deleted, a change keeps the earlier content, and an import that does not hold together is refused. The connector also reads the bank's own description. A second migration step adds the two tables. Nothing yet calls the connector and the store together, and no payment is linked to an observation. | `accept-bank-import-idempotent`, `accept-bank-absence-is-marked`, `accept-bank-change-keeps-history`, `accept-bank-import-consistent`, `accept-store-migrates` |
| 6c. Importing the bank (done) | The operation that joins the connector and the store: it reads a period from Saldo and records the import with what it brought in one transaction, returns an import already recorded without asking Saldo, says at which step a refused import stopped, and runs one import at a time. `npm run check:saldo` also imports the real period twice into a database in memory and prints the counts. No screen calls it yet, and no payment is linked to an observation. | `accept-bank-intake-whole`, `accept-bank-intake-repeatable`, `accept-bank-intake-one-at-a-time` |
| 7a. A payment's bank evidence (done) | Rule 7 without its suggestions. A payment is linked to a bank observation as its evidence, and missing evidence is replaced by another transaction, each only through a proposal the operator confirms; the earlier link stays as history. The payment's bank confirmation (none, confirmed, to re-link, re-linked) is derived from its evidence and the bank, never stored, and its moves are an explicit chart. A third migration step adds the table of links. Nothing finds candidates or proposes a replacement yet, no payment is created from an observation, no screen shows the confirmation, and a payment's origin and the job's declared total do not yet follow its evidence. | `accept-bank-link-needs-evidence`, `accept-missing-evidence-keeps-payment`, `accept-relink-replaces-evidence`, `accept-bank-confirmation-lifecycle`, `accept-relink-by-decision` |
| 7b. Suggesting the replacement (done) | The rest of rule 7. Every import, in the same transaction, proposes replacing the missing evidence of every payment to re-link by each transaction the bank still brings from the same source and account, of the payment's amount, in the same direction, with the same bank's own description, dated within five days by UTC day, and supporting no payment: one proposal for each, holding that single change. The identifiers of the proposal and of the link it would add are derived from the link replaced and the transaction, so the same replacement is proposed once, even after the operator rejects it. The core counts days without a clock. No screen shows the proposals yet; proposals left over once another is confirmed, or once the evidence comes back, stay open until the operator rejects them, and confirming one is refused; a payment's origin and the job's declared total still do not follow its evidence. | `accept-relink-candidates`, `accept-relink-proposed-not-applied`, `accept-relink-proposed-once`, `accept-relink-operator-chooses` |
| 8a. Reading conversations (done) | The wacli connector, read only: the runner now starts either tool, a preflight of the installed wacli, the list of direct and group conversations, and the read of one conversation's range page by page into ordinary messages with what wacli knows of their attachments, developed against recorded answers with invented content. `npm run check:wacli` tries it on the real installation and prints only counts. Nothing is stored and no attachment is downloaded. | `accept-chat-read-only`, `accept-chat-preflight`, `accept-chat-list-complete`, `accept-chat-read-complete`, `accept-chat-messages`, `accept-chat-contract-pinned` |
| 8b. Keeping conversations (done) | Conversations in the core and the store, as 6b and 6c did for the bank: each import of a conversation's range is recorded with its result, each message is kept once as an observation under its source, conversation and id, an absence in the range is marked and never deleted, a change of content keeps the earlier one while a renamed sender or a downloaded file is not a change, and an import that does not hold together is refused. The intake reads the range from wacli and records the import with what it brought in one transaction, returns an import already recorded without asking wacli, says at which step a refused import stopped, and runs one import of a conversation at a time. A fourth migration step adds the two tables. `npm run check:wacli` also imports the real range twice into a database in memory and prints the counts. No screen calls it, no attachment is downloaded, and no conversation is tied to a job yet. | `accept-chat-import-idempotent`, `accept-chat-import-consistent`, `accept-chat-absence-is-marked`, `accept-chat-change-keeps-history`, `accept-chat-intake-whole`, `accept-chat-intake-repeatable`, `accept-chat-intake-one-at-a-time` |
| 8c. Fetching attachments (done) | The wacli connector fetches the file of one message's attachment, in wacli's read-only mode and into a file of a private folder named by hashing the message's ids, refuses the fetch unless wacli's answer says its archive was not changed and the file is there with the size it says, and keeps the file under the SHA-256 of its content, once, for its owner only. An attachment WhatsApp no longer serves, a message without one, a message the archive does not hold and a download that runs out of time are named, and a refused fetch leaves no file. `npm run check:wacli` also fetches a few attachments of the real range into a temporary folder, prints only counts and deletes the folder. Nothing records what was fetched, and no screen calls it. | `accept-chat-attachment-read-only`, `accept-chat-attachment-by-content`, `accept-chat-attachment-unavailable`, `accept-chat-attachment-verified` |
| 8d. The state of attachments (done) | The file of each message's attachment in the core and the store: not tried yet, unavailable with the status WhatsApp answered, or fetched with its hash, size and mime type, moving as an explicit chart allows, and recorded only for a message the product holds that carries an attachment. A fifth migration step adds the table. The intake fetches the images, documents and audio of a conversation's range that are not fetched yet, those not tried first, one after the other after the preflight, at most a limit of them, and records each outcome as it happens; a problem that may pass is counted and recorded as nothing, and the run stops only when wacli cannot be used. `npm run check:wacli` runs it twice on the real range into a temporary folder, prints the counts and deletes the folder. No screen shows the state, and no file is read or supplied by hand yet. | `accept-chat-attachment-lifecycle`, `accept-chat-attachment-record-consistent`, `accept-chat-attachments-to-fetch`, `accept-chat-attachments-fetched-one-by-one`, `accept-chat-attachments-repeatable` |
| 9a. Reaching the model (done) | The model access in a new part, `src/extraction/`, ported from Saldo's: Sign in with ChatGPT through the browser and a listener on 127.0.0.1, with the ID token verified with `jose` and the plan's scope required; the credential in memory only, behind an interface a later slice can back with an encrypted store, refreshed before it expires and revoked on disconnect; a streaming call whose input holds text, inline images and inline PDFs, with an optional JSON schema, that follows no redirect, carries no tool and retries a 401 once after a refresh; and OpenAI's refusals named. `npm run check:model` is the live probe: it asks for the total of an invented receipt as text, PNG and PDF and with a schema, and prints a verdict for each; the owner ran it on 9 December 2026 and all five variants passed, so photos and PDFs go to the model as they are and the fields come back in a schema. Nothing reads a document yet, nothing is stored and no screen shows it. | `accept-model-sign-in`, `accept-model-credential-in-memory` (renamed `accept-model-credential-refreshed` in 9b), `accept-model-call`, `accept-model-problems-named`, `accept-model-nothing-secret-printed` |
| 9b. A sign-in kept between runs (done) | The sign-in kept in `sign-in.json` in the data folder, which the environment names, outside the repository and the database: written whole through a renamed new file, with mode 600 in a folder of mode 700, not encrypted, and refused by name when anyone else may use the file or folder or when it holds another shape; read for every use. One host id and one issued client, reused by every later sign-in, so the account shows one work-ledger. The listener takes only a GET to its own host and port, at the exact path, with no parameter repeated. A sign-in refused after OpenAI issued tokens revokes them. `npm run sign-in` signs in and keeps the sign-in, leaving one that works unless asked with `--again`, and `--status` says what is kept without asking OpenAI; `npm run sign-out` revokes and forgets it; `npm run check:model -- --kept` runs the probe on it, with no browser and no sign-out. Each has a dry run on the stand-in, in a data folder of its own. Only the file-backed keeper may use the file system in extraction. Two programs refreshing at once are not guarded against. | `accept-model-credential-kept`, `accept-model-sign-in-reused`, `accept-model-listener-strict`, `accept-model-no-credential-left`, `accept-model-kept-probe` |
| 10a. Reading a document (done) | The reading of one document, a photo or a PDF, into checked fields, behind an interface. A reading in the core: kind, total, date, receiver and payer with their tax numbers, and items, each field read with its excerpt, absent or unreadable, checked on arrival and refused whole by the field at fault, and whether the items add up to the total. A reader in extraction that tells the document's type by its first bytes and refuses any other, an empty one or one too large without asking; sends the document with fixed instructions and a strict schema, and nothing else; and checks the answer against that schema, naming every problem. A scripted reader for the tests of what will use it. Three more invented documents: a quote, a proof of a PIX transfer and the receipt with a printed order. `npm run check:reading` reads the five on the kept sign-in and gives each a verdict; it has a dry run on the stand-in. Nothing is stored, no message text is read, no attachment is chosen and nothing is proposed. | `accept-reading-fields`, `accept-reading-checked`, `accept-reading-arithmetic`, `accept-reading-document-type`, `accept-reading-request`, `accept-reading-answer-checked`, `accept-reading-live-check` |
| 10b. Keeping readings (done) | What reading each fetched file gave, in the core and the store, by the SHA-256 of its content, so the same content is read once: not tried yet, failed with the problem and field and the model, unsupported with why, or read with the reading and the model, moving as an explicit chart allows, and recorded only for a content an attachment was fetched with. A sixth migration step adds the table, with the reading kept whole as JSON and read back only when the core takes it for a reading. The standing of every problem a reader names, beside the problems, says whether it is recorded as unsupported or failed, stops a run, or may pass. A kept file is given by its hash only when its content still has that hash. The intake reads the fetched images and documents of a conversation's range one after the other through a reader, the never tried first, at most a limit of them, records each outcome as it happens, sends nothing above 15 MiB, stops when the model access cannot be used or it is interrupted, and reports counts only. It may use the reader of extraction and nothing else of it. Nothing runs it against real attachments, no message text is read and nothing is proposed. | `accept-reading-kept-lifecycle`, `accept-reading-kept-consistent`, `accept-readings-to-read`, `accept-readings-one-by-one`, `accept-readings-repeatable`, `accept-kept-file-by-content`, and an example added to `accept-store-refuses-invalid-rows` |
| 10c. Remarks, and subtotals as lines (done) | The two faults of the first run on real documents. A reading holds its remarks, what else the document says that matters for the books, each the text of an excerpt as written, in the document's order, at most 300 characters and at most 20, refused whole by the remark's path otherwise; they are in the core's type and in the schema sent with the request and checked on the answer, so the store keeps them with the rest. An eighth migration step gives each reading kept before them an empty list. The instructions say that a document of several pages is one document to read whole, that lines given only as groups with a subtotal each are one line per group, and that the subtotals of groups whose lines are given are left out; they say what a remark is and what it is not. Two more invented documents, a quote of three groups with only their subtotals and a receipt of two pages with its terms of payment on the second, and the live check reads all seven and also checks, where an entry says so, the number of items, that they add up to the total, and that some remark holds given words. Nothing reads the remarks yet: item proposals do not use them. | `accept-reading-remarks`, `accept-reading-kept-without-remarks`, and `accept-reading-request` and `accept-reading-live-check` extended |
| 11a. Items in the ledger (done) | The economic item, as a purchase for a job, in the core and the store: its amount, what was bought, the day when known, the supplier's name and tax number when known, and the readings that support it by their hashes, each field checked and refused by name. Recording one records no payment and no obligation and changes no total (rule 4). A reimbursement is recorded only for an item of its job that the ledger holds, in the core and through a foreign key in the database, and the invented Friday gives each reimbursement the receipt it names. A proposal can record an item, all or nothing with its other changes. A seventh migration step adds the two tables and builds `obligations` again, and refuses a database holding a reimbursement, naming it, since no earlier version kept its item. Nothing reads a reading into an item, the item has no category, stage or bearer of the cost yet, and no screen shows it. | `accept-item-recorded`, `accept-item-proves-no-payment`, `accept-reimbursement-item-exists`, `accept-item-by-proposal`, an example added to `accept-store-refuses-invalid-rows`, and the refused migration added to `accept-store-migrates` |
| 11b. Proposing items from receipts (done) | For a conversation's range and a job the operator names, one proposal of an item from each receipt read with its total among the range's fetched images and documents, by the same rule of range, missing and distinct content as the files to read. The item comes from the reading alone: the total, the date when read and never the message's day, the receiver's name and tax number, each when read, the lines' descriptions joined in order or, with no line, the words that say what the document is, cut to 200 characters with an ellipsis and never through a character, and the content read as its evidence; it is always one the ledger accepts. A quote, a proof of payment, another document, a document whose kind was not read and a receipt with no total are not proposed, and are counted by why. The proposal's and the item's identifiers derive from the SHA-256 of the content read, so a content is proposed once, whatever the run, the conversation or the job, and a rejected proposal is not made again. The intake suggests them in one transaction, all or none, refuses a blank job by name and reports counts only; the store needed nothing new. The reading's line is now the type `Line`, apart from the ledger's `Item`. Nothing is recorded until a person confirms, no screen shows the proposals, nothing ties a conversation to a job, and no payment, obligation or match is proposed. | `accept-item-proposed-from-receipt`, `accept-item-proposal-only-receipts`, `accept-item-proposed-once`, `accept-item-proposal-confirms` |
| 12a. One run from a conversation to its proposals (done) | The operation that runs the import of a conversation's range, the fetching of its attachments, the reading of the files fetched and the proposing of items for a job, in that order and none with a limit, and reports each step as it gave it. A step that refuses stops the run and is named, with the reports of the steps before it; a fetch or a reading that stopped part-way does not, and what was read is proposed, also after the model access stopped the reading; a blank job is refused before anything runs. The period is two days of the job's time zone, both included, turned in the core into the range of instants the sources take, by the zone's own rules for each day. The database `work-ledger.db` and the folder `attachments` are kept in the data folder for their owner only, and refused by path when anyone else may use them. `npm run conversations` lists the conversations for the operator to find the job's group, and `npm run import` runs a period on the kept database and the kept sign-in, printing counts only, step by step, and how many proposals wait for a decision; both have a dry run on an invented archive and the stand-in. No screen shows the proposals yet, and nothing ties a conversation to a job. | `accept-run-steps-in-order`, `accept-run-stops-at-refusal`, `accept-run-goes-on-with-what-there-is`, `accept-run-repeatable`, `accept-period-in-job-time-zone`, `accept-database-private` |
| 12b. The bank's period into the kept database (done) | The command that imports the bank's period into the database kept in the data folder, beside the conversations. `npm run import:bank` checks Saldo first, then imports two plain days, both included, on the accounts given or on every account, through the bank's import of 6c, under an id made of the period and the time, and prints in counts and dates only what the import came to: the rows read, the movements new, kept already and missing since, the rows left out by why, up to when the bank's data is available, and the proposals to re-link a payment waiting; an import already recorded is told as such, and Saldo is asked nothing. A period that is not two real days in order is refused before anything is opened or asked; a data folder open to others, Saldo not ready and an import not made are told with what to do and a status that is not zero, and `npm run check:saldo` now tells Saldo's problems in the same words. A dry run imports the invented week from a scripted Saldo. No screen shows the movements, and nothing ties one to a job or a person. | `accept-bank-import-command`, `accept-bank-import-refusals`, `accept-bank-import-dry-run` |
| 12c. What the bank says of each movement (done) | Three facts Saldo gives on every row, read and kept with the movement: the kind of its account, a bank account or a credit card, the payment rail as the bank names it, and what Saldo takes the movement for, which its owner may have corrected there; the last two are the source's own open vocabularies, kept as written, and absent when it gives none. The connector pins the three fields like the others. They are part of a movement's content, so a different value is a change that keeps the earlier content, and they are no part of the rule that proposes replacing missing evidence. A tenth migration step adds the three columns, the kind constrained; a movement kept before has none of them, in the database and in the earlier contents an observation keeps, and takes them as a change from the next import that brings it. `npm run import:bank` says, in counts only, how many of the movements now kept in the period are on bank accounts and on cards, and how many Saldo takes for something other than income or expense. The invented week gains a Saturday with a redemption, the payment of a card's bill, a transfer between the owner's accounts and a purchase on a card. Nothing is computed from the facts yet: no total leaves out a movement between the owner's own accounts, and no screen shows them. | `accept-bank-facts-kept`, `accept-bank-facts-told`, and `accept-bank-read-posted-brl`, `accept-relink-candidates` and an example of `accept-store-refuses-invalid-rows` extended |
| 13a. The documents read, on screen (done) | Read-only screens over the kept database. `/documentos` lists every file read or tried, once, in the order of the messages that brought it, with the day in São Paulo and the sender of its first message, its kind or what became of the reading, its total, its date, and the state of the item proposed from it, and says how many there are of each kind; the home page links to it. `/documentos/<hash>` shows the document beside its reading: the file as a picture or as a PDF in a frame with a plain link, or that it is not there or of another type; each field with its value and excerpt or its state, the lines and whether they add up, with the difference, the remarks, or why the reading failed or the file can never be read; every message that brought it; the model; the proposal and its item; and the previous and next documents. `/arquivos/<hash>` serves a file only for a hash the records hold as fetched, only while its content has that hash and only as the PNG, JPEG or PDF its content shows, never cached or sniffed; the signature check moved from the reader to the core. Every text of a reading, a message or a proposal is escaped and kept out of attributes. The server takes the way to read a kept file as an option, since the web cannot reach the file system. `npm run serve` serves the kept database, with a dry run on the folder `WORK_LEDGER_DATA` names; the business of the summaries is an option until a screen writes. Nothing is decided on the screen yet. | `accept-documents-listed`, `accept-document-beside-reading`, `accept-file-served-by-content`, `accept-pages-show-text-as-text`, `accept-serve-kept-database` |
| 14a. People, and the ways they appear (done) | The party as a person in the core and the store: an id, the name shown and the identifiers they appear under, a chat sender, the key of a name and a tax number, each held by one person at most, giving one held already refused by who holds it; recording a person, giving and taking away an identifier and renaming, each checked and refused by name. The key of a name sets aside case, accents, punctuation, spacing and the words that close a name to say what kind of company it is. Everyone who appears in the kept conversations, bank movements and readings is listed once per way of appearing, with how often and when, in a fixed order, and what has no identity is counted apart; an appearance belongs to the person who holds one of its identifiers, to nobody, or is ambiguous between people. A ninth migration step adds the two tables, the identifiers unique there too, and people are read back through the core's rules. Nothing guesses who is who, nothing proposes or records a person, and no screen shows them. | `accept-person-identifiers`, `accept-name-key`, `accept-appearances`, `accept-appearance-known-as`, `accept-people-kept`, and an example added to `accept-store-refuses-invalid-rows` |
| 14b. Everyone the business deals with (done) | A pure derivation in the core of the list the people screen will show, each appearance in exactly one entry: every person recorded, in the order recorded, with the appearances that are theirs, also one who appears nowhere; then each appearance whose identifiers more than one person holds, alone with those people; then the appearances that are nobody's, joined when they share an identifier, directly or through others, each entry placed by its first appearance, with all its identifiers, each once, in the order first met, and shown by the first name the chat, then the bank, then the documents give. Nothing is joined to a person through an identifier the person does not hold. It decides and stores nothing: an entry of nobody's is not a person until someone says so, nothing proposes or records a person, and no screen shows the list. | `accept-everyone-once`, `accept-everyone-unknown-joined` |
| 14c. Proposals that change the people (done) | A proposal can carry changes to the people besides those to the ledger: record a person, give a person an identifier, take one away and rename a person, each the function of the people with its arguments, and the books the proposals are decided over hold the people. Confirming applies a proposal's changes, and correcting a correction's own, in order to the ledger and the people together, each seeing what those before it did, or none: a change the ledger or the people refuse, such as an identifier someone else holds by then, refuses the decision, naming the change by its place and why, and leaves the ledger, the people and the proposal as they were. Rejecting and deferring change neither. The store keeps a proposal's changes and a correction's as JSON, as before, so the new kinds needed no migration step, and the people a decision makes are written to their tables in the same transaction. It proposes nothing and adds no screen: nothing yet suggests a change to the people. | `accept-proposal-changes-people`, `accept-proposal-people-whole-or-none`, `accept-proposal-people-kept` |
| 14d. Proposing who is who (done) | A pure function of the core that proposes, for a person to confirm, that entries of everyone are the same, by two rules in this order: an identifier nobody holds that an appearance of a person carries, such as a name read beside their tax number, is proposed for that person, one proposal for each person and identifier; and a person and an entry of nobody's, or two entries of nobody's, are proposed as the same when a name key of one, of two words or more, has every word of it in a name key of the other, in the same order, as giving the person the entry's identifiers or recording one person with the identifiers of both, named and identified by the earlier. Never two people and never an ambiguous appearance; an entry whose name fits more than one other has none of its matches proposed and is counted apart; no fuzzy matching, initials or thresholds. Each proposal is named after what was found, so a finding is proposed once whatever the state of its proposal, and a rejected one does not come back; the report is in counts only. Nothing runs it on the kept database yet, nothing is recorded until a person confirms, and no screen shows the proposals. | `accept-who-shown-together`, `accept-who-name-inside`, `accept-who-proposed-once`, `accept-who-confirmed` |
| 14e. Who is who, at the end of each import (done) | Proposing who is who runs on the kept database at the end of each import, from everything kept, the conversations, the bank and the readings together, in a transaction of its own that keeps all its new proposals or none: as the last step of a conversation's run, after the items are proposed, which a run that stopped before does not reach; and after the bank's import, once made or found recorded already, never when Saldo was not ready or the import was not made, the import's own transaction staying as it was. A finding proposed already is not proposed again, so a run with nothing new kept proposes nothing, and a supplier's short name at the bank and its longer name with a tax number on a receipt are proposed as one person by the run of whichever import comes second. Both commands print the same block, in counts only: the entries looked at, the suggestions made now by rule, those proposed already, the entries whose name fits more than one, and how many proposals of who is who, told by their id, wait for a decision. Nothing is recorded until a person confirms, and no screen shows the proposals. | `accept-who-after-imports`, `accept-who-after-imports-told` |
| 15a. The shell and the visual system (done) | The first slice of the approved interface ([interface.md](interface.md), sections 4, 5 and 11): every page, the one for an address not known included, sits in one shell, a rail with the product's name, the business when one is named, the navigation with the current screen marked, written as data so a later screen is added in one place, and the promise that nothing is sent or paid from here; a link that skips to the content comes first; below 900 px the rail is a bar at the top whose navigation scrolls sideways, with no menu button, since no page has a script. The stylesheet has the design's tokens, type, sheets, ruled tables, focus outline and amounts, `R$` small and muted before a number in the monospaced face that never wraps, and the first truth badge, *Sugerido*, on a proposal that waits for a decision. The four existing pages are restyled with these parts and say what they said. The application serves its own fonts, IBM Plex Sans and Mono, Latin subset, as WOFF2 under `/letras/`, from two packages the programs that start it read once, and without them the pages use the system's fonts; a font may be kept by the browser for a day, every other answer is still never kept, and the content security policy gains fonts from the application and nothing else. No new screen, no script and no write. | `accept-shell-on-every-page`, `accept-nothing-from-outside`, and `accept-file-served-by-content` reworded |
| 15b. The money that moved in a period (done) | The engine of the money screen, in the core only. A bank movement is between the owner's own accounts, and counts neither as money in nor out, when its rail says it is the redemption of an investment or the payment of a card's bill, or its classification says the payment of a debt, a transfer between the owner's accounts or an investment, the rail looked at first and what said so kept; everything else counts, a purchase on a card on its day, since a card is one of the owner's accounts ([interface.md](interface.md), section 14). The money moved in a period is the movements the bank still brings whose day in São Paulo is in it, newest first, each in one of two totals, what counts and what moved between the owner's accounts. The periods the owner picks, the day, the week from its Monday, the fifteen days and the month, each ending on the day given as today, since the core has no clock. And how far the bank kept reaches: the last day imported and the latest time the source said its data was available up to, compared as times. On the kept data, in counts only, 64 of the 239 movements are between the owner's accounts, and in one month they were two thirds of the money that a plain sum would have called money in. No page shows any of it yet. | `accept-money-own-accounts`, `accept-money-moved-in-period`, `accept-period-presets`, `accept-bank-reach` |
| 15c. The money screen, movements (done) | `/dinheiro`, read-only and without a script, in the navigation after the jobs: the bank's movements of a period the owner picks, newest first, each with its day and time in São Paulo, who, the description and the bank's own text, the amount with its sign in its column, what a movement between the owner's accounts is and whether the rail or the source said so, a card's movement marked, and the second truth badge, *No banco*; above them what came in and what went out, counting only what counts, and one line saying what moved between the owner's accounts and stays out of those sums. The period and the filter are in the address: the day, the week, fifteen days and the month of today in São Paulo, by a clock the server is given, everything kept, or two days typed into a form, which the content security policy now lets the page send to the application itself; a choice that is none falls back to the month, and a pair of days that is not valid says so. Five filters, everything, money in, money out, between the owner's accounts and on a card, each with a foot row of what it adds up. With no import the page says how to make one, and a period that ends after the last day imported says up to when the bank was imported, with a way to everything imported. Below 600 px each movement is a stacked row with its amount in view, the table keeping its roles. On the kept data, in counts only, the page lists the 239 movements, 64 marked as between the owner's accounts and 39 as on a card. Nothing opens a movement's evidence yet, and nothing is linked to a person or an agreement. | `accept-money-screen`, `accept-money-period-in-address`, `accept-money-filters`, `accept-money-bank-reach-told`, and `accept-pages-show-text-as-text`, `accept-nothing-from-outside` and `accept-shell-on-every-page` extended |
| 15d. Hoje, the home page (done) | `/` is *Hoje*, read-only and without a script, first in the navigation; the list of jobs moved to `/obras`. Under the title, today's date in words in São Paulo, by the clock the server is given and from tables of the application's own, not the machine's locale. The period control of the money screen, shared and in the address the same way, and the same two figures for the period, each a link to the money screen under its filter, with the same line for what moved between the owner's accounts, the same line for a period past the last day imported, and the same empty state. Then, whatever the period: *A conferir*, how many proposals wait for a decision and how many of each kind, the first that fits of an item read from a receipt, who is who, a payment to re-link to the bank, and any other, a decided proposal not counted; *Fontes*, how far each source reaches, the bank's last day imported and up to when the source said its data was available, how many conversations were imported and the last day read, and how many documents were read and how many have no reading; and *Últimos movimentos*, the five latest that count, of everything kept. Nothing of what the engine cannot tell yet is shown, not even as a zero: to receive, to pay, the bulk banner, the next due dates. The reading and writing of the period, its control and the money of a period are now modules both screens share. Below 600 px the bar hides the product's name so the navigation fits, and the head is one column wherever the date and the control do not fit side by side, as measured. On the kept data, in counts only: 15 decisions wait, 11 items read from receipts and 4 of who is who; the bank reaches 4 December, one conversation was read up to 28 November, and 46 documents were read. Nothing can be decided from the screen yet. | `accept-home-is-today`, `accept-home-money`, `accept-home-waiting`, `accept-home-sources`, `accept-home-latest-movements`, and the claims that walk every page extended |
| 16a. A conferir, read-only (done) | `/conferir`, second in the navigation with the count of what waits on every page: every proposal that waits for a decision as a question in the owner's words, in the order kept, with chips for the kinds that have any, and one of them in the detail (`/conferir/<id>`, since slice 18b `/conferir/` and the code of the id): why it is asked, a strip from the evidence to what confirming would record, and the evidence. An item from a receipt shows the document read, with the component the document's page uses, and links to it; who is who, in its two forms, a new person or identifiers for someone recorded, shows the appearances that carry a proposed identifier, where each is, the names it was written as and its numbers, and never a chat sender's id; a re-link and any other proposal list their changes in words. An id that names nothing is not found, and a decided one says how and when. It decides nothing: no form, no button, and a request that is not a GET is refused as everywhere. Built before the people's screen, against the order first planned, because the kept data holds no recorded person yet: of the 70 entries the engine finds, 47 are only names at the bank, and people come to exist by deciding these questions. On the kept data, in counts only, the 15 proposals that wait each have their page, 11 items with their reading kept and 4 of who is who, none falling back to the list of changes. | `accept-review-queue`, `accept-review-filters`, `accept-review-item`, `accept-review-who-is-who`, `accept-review-other`, `accept-review-decided-and-unknown`, `accept-review-decides-nothing`, and `accept-home-waiting` and the claims that walk every page extended |
| 16b. Deciding on the screen (done) | The application's first write over the web. An item from a receipt and who is who, in both its forms, carry a bar of answers worded for the question: confirm, reject, and leave for later, which one already left for later does not offer again; a re-link and any other proposal carry none and say they cannot be decided here yet (payments are decided there since slices 21b and 24a). No script: a form, a POST to the proposal's own address, the only request that is not a GET the application takes, and a redirect to the next question with a line saying what was decided, its words worked out from the records, never from the address. The decision is `decide`'s, taken as the owner at the server's clock against the version the page showed, under the id of the page's request, in one transaction of the store: the same form sent twice is one decision, and one made on an older version, on a proposal decided meanwhile, or whose change the ledger or the people refuse, writes nothing and says why. A write is taken only from the application's own page: the name it was addressed to, an `Origin` that is exactly that name, `Sec-Fetch-Site` when sent, and the secret of this run, 32 random bytes made at the start, carried by the form and compared in constant time; anything else is refused before the store is read. The body is a form of at most 4096 bytes. Pages now send a referrer to the application itself, since with none the browser sends a form's origin as null, and may be shown in no frame. What it does not close: a program on the same machine can read a page and send its form. The line at the foot of every page now says that nothing is sent or paid and that decisions stay on this computer. No undo and no correcting yet. On the kept data, in counts only, each of the 15 waiting proposals shows its form with three answers, three forged requests were refused, and nothing was decided: deciding is the owner's. | `accept-decide-from-screen`, `accept-decide-writes-once`, `accept-decide-answers`, `accept-decide-only-from-own-page`, `accept-decide-nothing-else-writes`, `accept-decide-request-limits`, in place of `accept-review-decides-nothing` |
| 16c. Undoing a decision (done) | A decision is never erased, and the last one on a proposal can be undone: `undo` is a fifth action, from confirmed, corrected, rejected and left for later back to suggested, itself a decision in the history, taken against the version seen under an id that counts once. It takes back what the last decision applied, each change's reverse from the last to the first, all or none: an item recorded is taken out, refused while a reimbursement points at it; a person recorded is taken out, refused when the person kept is no longer exactly the one recorded or another proposal's applied changes name them; an identifier given is taken away. Every other kind of change has no reverse yet (a rename has one since slice 23a, an obligation since slice 25a, an allocation and the confirming of a payment's job since slice 25b), exhaustively by the type, and an undo that would need one is refused. The proposal then waits again, is not proposed a second time, and can be decided and undone again. The store keeps an undo in the history (migration step 11 rebuilds the decisions' table with the wider check, a database of step 10 reading the same) and lets an item, its evidence and a person go, deleted by key, the keys that refer to them still refusing while anything does. On the screen, *Desfazer* sits at the end of the line after a decision and on a decided proposal's page when the engine allows it, else one line says why not; a last chip, *Decididas*, lists what was decided, the most recent first; an undo answers with the proposal back in the queue and a line saying so. An identifier proposed for a person no longer recorded says so, offers only to dismiss it, and never shows the person's id. Left for later: the documents' pages still fall back to a sender's raw id when a message has no sender name. | `accept-undo-is-a-decision`, `accept-undo-refused-when-rested-on`, `accept-undo-no-reverse`, `accept-undo-kept`, `accept-undo-from-screen`, `accept-review-decided-list`, and the claims of the queue and of deciding reworded |
| 17a. A job shows its receipts (done) | A confirmed item is seen in its job. The jobs the ledger knows now include those named only by an item, after those of the payments and the obligations. `/obras` lists them whether or not a business is named, each with how many receipts it has and their total; a job's page shows, when a business is named, the three figures as before, and always *Recibos registrados*: the total and the count, saying that receipts show what was bought and not who paid, a ruled table of the items, the most recent day first and those with no day last, each with its supplier, description, amount and a link to each document of its evidence, and a foot row; one line says how many receipts read for this job still wait for a decision, linking to them, and what waits is never in the table or the total. A job that only waiting proposals name is not a job yet. After confirming an item, the line and the decided page link to the job. On the kept data nothing is confirmed yet, so no job is listed. | `accept-jobs-from-items`, `accept-job-items`, `accept-job-waiting-items`, `accept-job-without-business`, `accept-item-seen-in-job`, and the claims of the pages and of serving reworded |
| 18a. Pessoas, read-only (done) | `/pessoas`, third in the navigation: everyone the engine finds, one row per entry of `everyone`, a person recorded, an appearance that may be more than one person's, or appearances that are nobody's yet, each saying which it is; where each appears, in messages, movements and documents; what came in from them and went out to them at the bank, a zero side kept quiet; the last day they were seen; and how many waiting questions of who is who touch them. Recorded people come first, then those in the chat, in the documents and only at the bank, each by the money moved with them. Chips for recorded, in the chat, in the documents and only at the bank, and a line for what has no identity. One entry's page (`/pessoas/<key>`, since slice 18b `/pessoas/` and the code of the key): how it appears, with the cards A conferir shows, and its identifiers in words; its movements at the bank for a period, with the money screen's control, figures and table, counting only what counts; the documents it is the receiver or the payer of; and how many messages, between which days. An entry that is not a person yet says so and links to the question that would decide it. Nothing of the design's people screen the engine cannot tell yet is shown: balances, agreements, roles, the timeline, the statement, registering a payment. No chat sender's id and no person's id is text on any page any more: the documents' pages name a sender by the recorded person who holds the id, or as a sender with no name, and link to the entry. On the kept data, in counts only: 70 entries, none recorded yet, each with its page, 53 with money at the bank, 22 with documents and one in the chat. | `accept-people-list`, `accept-people-filters`, `accept-person-page`, `accept-person-money`, `accept-person-documents-and-chat`, `accept-people-waiting`, `accept-no-raw-ids-on-screen`, and the claims of the documents and of the pages reworded |
| 18b. Addresses hold no names (done) | A proposal's id and an entry's key hold a name, a tax number or a chat sender's id, and a job's name may be a client's; an address ends up in the browser's history, which a browser may send elsewhere. So a question, an entry of Pessoas and a job are named in an address by a code: the first 32 hexadecimal characters of the SHA-256 of the proposal's id, the entry's key or the job's name. Nothing keeps a code: the page asked for is the first whose code is the one in the address, and anything else is not found, the old addresses included. The decision form posts to the coded address and the command still names the proposal by its id; the redirect is written with codes. Every address the application writes, in a link, a form or a redirect, is of a fixed set of shapes, and a property over records of arbitrary text checks that none holds a name, an identifier or an id. The code is not a secret: it has no key, so someone who holds an address and guesses what it names can confirm the guess; it keeps the name itself out of the history. On the kept data, in counts only: 164 distinct addresses on the main pages, every one a fixed path or a code, and the 70 entries' and the questions' pages open. | `accept-addresses-hold-no-names`, and the claims of the queue, the decision, undo, an entry's page and the jobs reworded |
| 19a. A document and the bank movements that may be it (done) | The first thing that puts a document beside the bank. For a file read as a receipt or a proof of payment, with its total and its date read, `nearMovements` gives the movements the bank still brings of exactly that total, in either direction, whose day in São Paulo is at most three days before or after the document's date (`nearDays`); a quote, a document of another kind, or one with no total or no date has none. They come those of the same name first (the counterparty's name and the receiver's or the payer's, equal or one inside the other, the rule who is who already uses), then the nearest day. It also says whether the bank kept covers that window, by the periods of the imports. Nothing is decided and nothing is linked: the document's page gains *Movimentos parecidos no banco*, which says that none was confirmed as the document's payment and shows them in the money screen's table, each with how far it is from the document's date and whether the name is the same, or says that there is none, or that the bank was not imported for that date; an item's question in *A conferir* gains one line with their count, linking there. This is narrower than the matching of section 7, which will also use the job, the parties and the direction: that belongs to the proposal that links a movement to a payment. On the kept data, in counts only: of 46 documents, 30 are a receipt or a proof with total and date; 20 of them have exactly one such movement, 9 of those of the same name, none has more than one, 9 have none and for one the bank was not imported; 10 of the 11 items' questions show the line. | `accept-near-movements`, `accept-document-near-bank`, `accept-question-near-bank`, and the claims of an item's question, of the addresses and of what comes from outside reworded |
| 19b. A movement shows the documents that may be it (done) | The same fact from the other side. `nearDocuments` gives, for each movement, the documents among whose candidates it is, in the order the readings are kept; it is derived from `nearMovements`, so the two sides cannot disagree. Wherever the money screen's table lists a movement, in *Dinheiro* and in an entry's money under *Pessoas*, one with documents gains a quiet line under its description, *Parece com:* and a link per document saying what it is and its date, to the document's page at its movements. A movement with none gains nothing, and the document's own table is unchanged. Nothing is called a payment. On the kept data, in counts only: 20 movements show the line, each with one document, 20 documents in all, so every pairing found is one to one. | `accept-near-documents`, `accept-movement-near-documents`, and the claims of the candidates and of the money screen reworded |
| 20a. Register a person from Pessoas (done) | The application's second write. An entry of nobody's that no waiting question touches shows a field with its name and *Registrar como pessoa*; an entry a question touches links to the question instead, and a person's and an ambiguous appearance's page have no form. Registering is a proposal the owner makes and confirms at once (`registerPerson`): one change that records a person under `proposedPersonId` of the entry's first identifier, with the name given and the entry's identifiers, suggested under an id made from the request's and confirmed with the request's id as the command's, both or neither. It is kept with its decision like any other, listed among the decided, and undone the same way; undone, it waits in *A conferir* as a question whose reason says the owner registered and then undid it. The post goes through the same checks as a decision's, in the same order and by the same code (`own-form.ts`): the Host, the `Origin`, `Sec-Fetch-Site`, the content type, the body's limit and the secret of the run, then one transaction. It answers a redirect to the person's page, which says *Registrada* and links to the decision; `400` and the page with the name as typed for a name the people refuse; `409` and the page as it is when the entry changed meanwhile or a question now touches it; and not found for a code that names no entry. The same request again is done once: it redirects while the person it recorded is still recorded. On the kept data, where nothing was registered, in counts only: of 70 entries, 62 show the form and 8 link to their question; a post with no origin and one with a wrong secret are refused, and the records are unchanged. | `accept-register-person`, `accept-register-from-screen`, `accept-register-only-from-own-page`, and the claims of what writes, of the addresses, of the text on pages and of who is who reworded |
| 21a. A payment names its documents and its own side, and can be undone (done) | What the engine lacked for the owner to say that a bank movement paid a document; the core and the store only. `ownSide` is the business's own side among the parties of a payment or an obligation, whatever the business is called, and no person is recorded under it: this answers, for the bank, how the business says "this is me". A payment holds `documents`, the hashes of the documents read that show it, in order, possibly none, checked as an item's evidence is and kept in a table of their own; step 12 adds it and gives every payment kept in a proposal's text an empty list. Two more changes have a reverse: recording a payment is undone by taking it out (`removePayment`), refused when it changed since, or when an allocation ever made, a refund or a bank link names it; giving a payment its first bank link is undone by taking the link out (`unlinkBankEvidence`), refused once it was replaced. Within one proposal undo runs last to first, so the link goes before the payment. A person who is a party of a payment or an obligation the ledger holds is not taken out, checked against the ledger itself. The store removes what undo takes out by the mechanism of slice 16c. No proposal makes a payment yet and no screen changes. Tried on a copy of the kept database, deleted afterwards, in counts only: step 11 becomes 12, 20 tables become 21, the 467 rows and the proposals' text are unchanged, and everything reads back. | `accept-own-side`, `accept-payment-documents`, `accept-undo-payment`, and the claims of what has no reverse, of what undo refuses and of the bank confirmation's lifecycle reworded |
| 21b. The owner says which movement paid a document (done) | The application's third write, and the first payment recorded on the kept kind of data. On a document's page each candidate movement (slice 19a) has *É este o pagamento*. Pressing it is a proposal the owner makes and confirms at once (`payDocument`), under an id made from the request's, all or none: it records the other side as a person first when it is an entry of nobody's, as registering would; records a payment, under an id made from the movement's key, from the business's own side to the other or the reverse by the movement's direction, of the movement's amount, with no job of its own (since slice 21d it counts for the job of the document's item), proved by the document; and gives it that movement as its bank evidence. The other side is the document's party on that side, else the movement's counterparty, by the entry of everyone that holds it. It is refused, and the row has no button and says why, when the movement is between the owner's own accounts, when the other side cannot be told or may be more than one person's, or when a waiting question asks about it; and refused when the document or the movement already has a payment. Once paid, the section is *Pagamento*: when and to whom, the one movement, and a link to the decision, which is listed among the decided and undone like any other, the link going first, then the payment, then the person; undone, it waits in *A conferir* as a question that can be confirmed again or refused. The post takes the same checks as the other two writes by the same code, then one transaction; a bank's id never goes into a page, a movement being named in the form by a code. On the kept data, now at step 12 of the database, where nothing was paid, in counts only: of 46 documents, 17 offer the button, each of which would also register the other side, and 3 say who must be settled first; a post with no origin and one with a wrong secret are refused, and the records are unchanged. | `accept-pay-document`, `accept-pay-from-screen`, `accept-pay-only-from-own-page`, and the claims of the document's bank section, of the addresses, of what writes and of deciding from the screen reworded |
| 21c. A payment is seen wherever its movement, its document, its job and its person are (done) | Read-only. `movementPayments` gives, for a movement, the payment whose current bank evidence it is, with its documents. Likeness gives way to the fact: a movement that is a payment's evidence and a document a payment names are near nothing any more (`nearDocuments`), so *Parece com* never shows a pair that is linked. In the money table, in *Dinheiro* and in an entry's money, such a movement says *Pago:* or *Recebido:* and links to each document, as a fact and not in the muted look of a likeness. A job's page says under each receipt who paid it and when, linking to the document, and its figure says how much of the receipts the business paid, in how many (`jobReceipts`); the sentence that receipts do not say who paid stays for those with no payment and goes when all have one. The job's three figures are the own side's by default and appear only when a payment or an obligation of the job names the side viewed. An item's question says, in its bank line, that the document was paid and when. On the kept data, where nothing is paid, in counts only: the money screen still shows its 20 likenesses and no payment, no job is listed, no question says paid, serving says nothing of `--business`, and the records are unchanged. What was known and next here, that a payment took its job only when its document was paid, is slice 21d. | `accept-movement-pays`, `accept-payment-in-money`, `accept-job-paid-receipts`, `accept-job-own-side`, and the claims of the likenesses, of the money screen, of the question's bank line, of the job's items and of serving reworded |
| 21d. A payment follows the job of its document's item (done) | One rule so that the order does not matter. `paymentJob` gives the job a payment counts for: the job it was confirmed to belong to, when it has one, else the job of the first item, in the ledger's order, that has one of its documents in its evidence, else none. A job's totals, what is recorded for a side and the list of jobs use it; a job's receipts go on finding a payment by its document; the ledger's own rules still read only the confirmed job, so a payment is allocated to an obligation only once its job is confirmed. Paying a document no longer sets the payment's job. So paying a receipt and confirming its item as read give the same figures in either order (since slice 22b a corrected amount or day changes which movement can be said to pay it, so the order then matters), and undoing the item leaves the payment counted for no job. With it, the test of what serving prints reads by lines and no longer fails by chance. | `accept-payment-job`, and the claims of paying a document, of an uncertain job, of what an item proves, of the jobs and of the job's own view reworded |
| 22a. Correct what a receipt's question says before confirming it (done) | The engine's `correct` action reaches the screen for an item's question. Above the bar a closed disclosure, *Corrigir antes de confirmar*, holds the job, the amount, the day and the description as the proposal says them, with the jobs known as suggestions; the supplier is not corrected here. The fields are read in the web (an amount as the pages write it, a day as the browser's date field or as dd/mm/aaaa), and the corrected change is built in the core from the proposal's own, keeping the item's id, evidence and supplier (`itemCorrection`). A job typed that is a known one but for case and accents takes the known spelling, so no second job opens beside the first. A form that changes nothing is a confirmation: *corrected* always means something changed. It is decided under every rule of a decision (the page's own form, the version shown, the request's id, one transaction). Fields that do not read decide nothing: the page comes back with status 422, the disclosure open, what was typed kept and a line under each field at fault; the checks a decision passes before its changes are looked at were split out of `decide` (`admission`) so that an unknown, stale or already decided proposal is answered first, as for the bar, without copying a rule. The form that registers a person answers a refused name the same way now. After it the line says *Confirmada com correções.*, *Decididas* and the document's page show the item as corrected and each field's was and now, and undoing brings back what was read. While the disclosure is open the bar does not stick and its primary button steps back, so one primary is in view. On the kept data, in counts only: the 11 item questions offer the correction and the 4 others do not; a forged correction is refused with no Origin and with a wrong secret; the records are unchanged. What was known and next here, that a document was still looked for in the bank by the amount read, is slice 22b. | `accept-correct-item`, `accept-correct-item-refused`, `accept-corrected-shown`, and the claims of deciding from the screen, of its safety, of the addresses, of registering and of the document's page reworded |
| 22b. A document is looked for in the bank by what was registered from it (done) | What the owner registered is better evidence than what the model read. `lookedFor` gives the amount and the day a document is looked for by: those of the item the ledger holds with the document in its evidence, when there is one, else the total and the date read; an item whose day the owner emptied gives no day, and the document then has no bank section. An item that only waits changes nothing. `nearMovements` takes the ledger and uses it, the likeness on the money screen stays derived from it, and paying a document asks the same function, so a corrected receipt is paid with the movement of the corrected amount and not with that of the amount read. Since this slice the rows of slices 19a and 19b are to be read with "the amount and the day looked for" where they say the total and the date read. The document's page says what it looked for and, when that is not what was read, says so first: *Pelo valor registrado, R$ 490,00; o lido foi R$ 480,00.* The money table names a document by that same day in *Parece com* and in *Pago:*, so its name does not change when it is paid; the documents list and the document's page go on showing the reading. A payment said before a correction stays: it is the owner's statement, undone from *Decididas*. On the kept data, where no item is registered, in counts only, all as before: 30 of the 46 documents have a bank section, 17 offer the payment, none says that what was registered differs, the money screen shows its 20 likenesses, and the records are unchanged. | `accept-near-by-registered`, and the claims of the candidates, of the likenesses, of the question's bank line, of paying a document, of a payment's job and of a payment in the money table reworded |
| 23a. Give a person the name the business calls them by (done) | A person recorded by paying a document or registered from the bank's statement has the entry's name, often the bank's spelling in capitals. On a recorded person's page a closed disclosure, *Mudar o nome*, holds the name and says that only how the person appears changes, not what identifies them. It is the pattern of registering: an owner-made proposal under an id of its own form (`renamed:` and the request), suggested and confirmed at once, in one transaction, kept with its decision. The change `rename-person` now carries the name it replaces: it is applied only while the person still has that name (`renameFrom`, refusal `name-changed`), and that is also its reverse, which it had none of. So two renames are undone newest first, and a registration is undone only after its renames, each refusal saying what to undo first. The same name, once read, records nothing. A typed name is read one way by both forms now, trimmed and with inner whitespace collapsed; registering used to keep it as typed. The POST is told from a registration by `acao=renomear`; a name that cannot be taken is answered with status 422 under the field. After it the line says *Nome mudado.* with its undo, *Decididas* says *Nome mudado: A → B*, and the new name shows wherever the person is named, the money table's *Quem* excepted, which is the bank's own text; the person's address does not change. An undone rename waits among *Quem é quem* as a question that can be confirmed or refused. No kept database held a rename and nothing made one before, so no step of the schema was needed. On the kept data, in counts only: of the 70 entries 62 offer to register and none to rename, nobody being recorded; a forged rename is refused with no Origin and with a wrong secret; the records are unchanged. | `accept-rename-person`, `accept-rename-refused`, `accept-rename-shown`, and the claims of undoing, of the people's changes, of registering, of the addresses and of the writes reworded |
| 24a. The payments that can be told at a glance are asked in *A conferir* (done) | The owner said which movement paid a document one document at a time, and nothing told them which documents had a movement waiting. A pair (`pairs`) is a document and a movement that are each other's only likeness (the movement the document's only candidate, the document the only one near the movement), that `payees` accepts (not between the owner's accounts, not a payment already, the other side told without a question that waits), with the document unpaid and no payment proposal, in whatever state, already asking about the two. **Pairs are derived when the page is drawn and never stored**: nothing is proposed until the owner answers, so nothing goes stale when an import, a correction or a payment made elsewhere changes what pairs with what. *A conferir* lists them under a new chip, *Pagamentos*, with the stored payment questions, which leave *Outras*; *Tudo*, the nav's count and *Hoje* include them. A pair has its own address, `/conferir/par/` and the code of the document's hash and the movement's key, which answers 404 once it is no longer a pair. Its pane says why it is asked, shows the document as read and the movement, says when yes also registers the other side, and has two answers and no leaving for later. *É este o pagamento* is `payDocument`, posted to the document's address with the fixed word `volta=conferir`, answered back to the list. *Não é* (`declinePayment`) suggests the same proposal and rejects it at once: the owner's no is kept, listed in *Decididas*, undone like any decision, and the pair is the stored proposal's to ask from then on. A pair that is no longer one when the answer arrives writes nothing and the page says it changed. A payment question is worded by one function whether derived or stored, naming the document by its kind. On the document's page a movement the owner said no to says so, and one whose question waits says where, in place of the button. On the kept data, in counts only: 17 pairs are asked, each with its two answers, each would also register the other side, 6 with the same name; *Tudo* lists 32 with the 15 proposals; a forged answer is refused with no Origin and with a wrong secret; the records are unchanged. | `accept-pairs`, `accept-pairs-in-review`, `accept-pair-answered`, `accept-document-declined-movement`, and the claims of the queue, its filters and counts, of deciding and paying from the screen, of the addresses and of the writes reworded |
| 25a. Say what was agreed with a person (done) | The application knew what moved at the bank and what documents show, but nothing on screen recorded what anyone owes. First the engine: `removeObligation` takes an obligation back, refused when it is unknown, no longer exactly the one given, or rested on by an allocation, in force or withdrawn; it is the reverse `record-obligation` lacked, and the store keeps an obligation removed with no new step of the schema. Settlements are outside the ledger and nothing writes them yet, so they are not asked. Then the screen, in the pattern of renaming: on a recorded person's page a section *Combinados* lists every obligation between the person and the own side, newest first, each with its tag (*A receber*, *A pagar*), amount, job and what the ledger says was received or paid against it and what is left (`openBalance`), and a disclosure *Novo combinado* asks who pays, how much and for which job, the amount and the job read as a correction reads them. *Esta pessoa paga a você* records the person as debtor and the own side as creditor, a contract; *Você paga a esta pessoa* the reverse, a service. It is an owner-made proposal (`agreed:` and the request) suggested and confirmed at once, kept, listed in *Decididas*, undone like any other; undone, it waits among *Outras* as a question. A registration is not undone while an agreement names the person, and says so. A job's page lists the job's agreements with who each is with. Putting a payment towards an agreement is slice 25b. The shape is the simplest one, a single amount; an agreement has no words of its own and no dates yet. With it, two tests of slice 24a that failed by chance were made steady (a property that counted the generator's luck, and a comparison of two answers' `Date` headers). On the kept data, in counts only: nobody being recorded, none of the 70 entries shows *Combinados* and no job is listed; a forged agreement is refused with no Origin and with a wrong secret; the records are unchanged. | `accept-obligation-removed`, `accept-agree-from-screen`, `accept-agree-refused`, `accept-agreements-shown`, and the claims of undo, of the writes, of the addresses and of a person's page reworded |
| 25b. Say that a payment is of an agreement (done) | An agreement always said that nothing was paid. First the engine: `removeAllocation` takes an allocation out of the record (not `withdraw`, which keeps it for good and would keep the agreement from ever being undone), refused when unknown, changed or withdrawn; `unassignJob` takes back the confirming of a payment's job, refused while an allocation of the payment is in the record. They are the reverses `allocate` and `assign-job` lacked, undone in the reverse order; the store keeps an allocation removed, with no step of the schema. `removePayment` now says what rests on a payment before saying that it changed, so the owner is told what to undo first. Then the screen: on a recorded person's page each agreement lists the payments put towards it (day, amount, documents) and, while something is open, offers in a closed disclosure the payments that may be of it (`maySettle`: the payer is the debtor and the receiver the creditor, something is available, and the job the payment counts for is the agreement's or none), each with *É deste combinado*. The answer is an owner-made proposal (`settled:` and the request) confirmed at once: it confirms the payment's job when it had none, then allocates the lesser of what the payment has available and what the agreement has open. Kept, listed in *Decididas*, undone like any other; undone, it waits among *Pagamentos* as a question, and the person's page says so in place of the button. The agreement and the payment are not undone while the link stands, each refusal saying what to undo first. The job's figures follow the ledger. Known: an agreement the business pays is recorded as a service, so a supplier of material paid under one shows among *Serviços* on the job's page; what an agreement is for waits for the shapes and the profile. Looked at on the kept data for the first time on screen (the owner allowed it on 11 December 2026): nobody being recorded, nothing of this shows there yet; what was seen instead is recorded after this table. | `accept-allocation-removed`, `accept-may-settle`, `accept-settle-from-screen`, `accept-settled-shown`, and the claims of undo, of the writes and of the addresses reworded |
| 26a. The owner says "this is me" (done) | On real data the owner is among everyone the business deals with, under their own name as the bank and the documents write it, and who is who asks whether those records are one person: there was no true answer. The decision: **the business's own record is kept among the people, under the reserved id of the own side**. Its name is what the business is called and its identifiers are how it appears; it is recorded, given identifiers, renamed and removed by the changes the people already have, so the store and the history needed nothing new, and `recordPerson` stops refusing that id. It is not someone the business deals with: its entry is left out of *Pessoas* and its counts (`isOwnEntry`); who is who never makes a person of its appearances, though it may propose giving it an identifier; a movement whose other side it is, is between the owner's accounts for `payees`; the ledger's naming of the side does not keep the record from being removed. The owner makes it in two places. A who-is-who question that would record a new person has a third answer, *Sou eu*: a correction of the proposal (`thisIsMe`) that records the same name and identifiers under the own side, or adds what the own record lacks. An entry of nobody's has the same answer on its page (`registerAsOwn`, an owner-made proposal `mine:` and the request). Both are kept, listed in *Decididas* as *É você: …*, and undone like any decision. *Pessoas* shows the record above the list as *Você*; its page is an entry's, with its tag *você*, its name the business's, and no agreements. A question about the own record is asked in the second person (*«X» é você?*, *Sim, sou eu*). What was known and next here, that a transfer to the owner still counted as money out, is slice 26b. On the kept data, looked at on screen: the four who-is-who questions offer the answer, no *Você* row shows yet, a forged answer is refused with no Origin and with a wrong secret, and the records are unchanged. | `accept-own-record`, `accept-this-is-me-question`, `accept-this-is-me-entry`, `accept-own-record-shown`, and the claims of the own side, of paying, of the people's list and pages, of deciding and of the addresses reworded |
| 26b. Money sent to yourself is between your accounts (done) | What the owner said about themselves is a fact too. A movement is between the owner's own accounts when the bank's facts say so, as before, or when its counterparty is the business's own record: one of the appearances the record's identifiers gather, told by the one function that tells an entry's movements. `ownOf` gives the bank's reason first, then that the owner said so; `moneyMoved` takes that as a predicate (`ownerSaid(people, bank)`), which keeps the money free of the people, and every caller passes it, so every sum and list that leaves out what is between the owner's accounts leaves these out too: *Dinheiro*, *Hoje*, a person's money, a document's candidates, the pairs. A row says why: *Para uma conta sua: você disse que este nome é seu.* Undoing "this is me" brings the movements back into the sums. With no own record nothing changes. On the kept data, where none exists yet: the money screen, its 20 likenesses and the 17 pairs are as before, and the records are unchanged. | `accept-own-record-between-accounts`, and the claims of the own record, of the money screen, of *Hoje*, of a person's money and of paying a document reworded |
| 27a. Read what one day of a conversation asks (done) | The first slice of the design "Reading what a conversation asks" (section 6): no store, no proposal and no screen yet. `dayOf` gives a conversation's messages of one day in the business's zone, numbered from 1, with up to five messages of context before them numbered below zero so that none can be cited; `daySent` is the exact text sent, and its hash is the reading's key. An answer is a list of asks of four kinds, each citing the messages that say it, the attachments it is about, an amount and what it is for as fields with excerpts, and for a payment notice its parts. `checkedAsks` refuses the whole answer under twelve named checks: every number a message of the day, every excerpt in its message word for word, every amount written in its excerpt as people write amounts (the reading of a written amount moved from the web into the core, the correction form accepting what it accepted). The reader is in the shape of the documents' (`ConversationReader`, a scripted stand-in for tests), with instructions written for the four kinds and invented one-line illustrations, no trade's words. `npm run check:asks` reads three invented days through the real model. Run on 11 December 2026 with the kept sign-in: the three days were read as their fixture says, with no refusal: a contractor's day gave a reimbursement about the receipt sent, a payment request about the quote, a payment notice with its three parts and an agreed amount; a baker's day an agreed price, a deposit asked and its payment told; a day of greetings no ask. What was next here is slice 27b. | `accept-conversation-day`, `accept-asks-schema`, `accept-asks-checked`, `accept-conversation-reader`, `accept-check-asks` |
| 27b. The days of a conversation are read and kept (done) | The checks of an answer and its schema moved into the core (`asks-check.ts`), so that a kept reading is checked again when it is used: the extraction keeps the reader, its instructions and the parsing of the model's text. A day record (`kept-days.ts`) is a conversation's day, the hash of what was sent, the model and the instant, and either what the day asks or the name of the problem with its check and field, never content; one per day, a later reading replacing it. `dayStatusOf` is the one function that says whether a day is to be read: unread, stale (its text changed: the context before a day is part of what is sent, so a changed message re-reads its day and the days whose context holds it) or failed in a way worth trying again; a refusal by a check is final while the text is the same. The store keeps the records (step 13, a table of their own) and checks only their shape when reading a row; the core checks a current record against its day. `dayReader` reads the days of a range oldest first, keeps each, goes on after a day's bad answer and stops on a problem of access or an interruption, keeping what was read; its report is counts. An import reads the days of its range as its last, sixth step; `npm run read:days` reads the days of a conversation already kept, reaching neither WhatsApp nor the files. Run on the kept data on 11 December 2026, the first real messages sent to the model, as the owner allowed: of the 24 days with messages, 23 were read, into 37 asks (10 reimbursements, 12 payment requests, 15 payment notices, several listing their parts) and one day was refused by a check, an amount being written with the word *mil* and not in figures. Looked at by the designer: the asks are what the days say; which of two kinds a forwarded quote is, is the owner's to say when asked. What was next here is slice 27c. | `accept-asks-in-core`, `accept-day-record`, `accept-day-records-kept`, `accept-days-read`, `accept-import-reads-days`, `accept-read-days-command` |
| 27c. A reimbursement asked in the chat becomes a question (done) | The first use of the days read. A reimbursement asked (`reimbursementsAsked`) is derived when the page is drawn, never stored, as a pair is: a reimbursement ask of a day record that is read and current, about a message whose file was read as a document, whose item the ledger holds and no reimbursement names yet; asked by one side only (the other side, who paid up front and is repaid by the business, or the owner, who is then owed); the other side told without asking, a recorded person or an entry of nobody's that yes also registers; and no proposal already asking. *A conferir* lists them under a new chip, *Pedidos*, counted in *Tudo*, the nav and *Hoje*; each has its own address, the code of the item's id, which answers 404 once it is no longer one. The pane says why it is asked, shows the messages that asked with the words of what it is for marked, the receipt as registered, and when the amount said in the chat is not the item's, both. Yes is an owner-made proposal (`reimbursed:` and the request) confirmed at once that records the obligation the ledger has had for this from the start, for the item's amount and job; no is the same proposal rejected at once. Both are kept, listed, undone; undone, the stored proposal asks in the same words. The person's and the job's *Combinados* show it as any agreement, with what it reimburses, and a payment to the person can be said to be of it. A receipt's own question and its document's page say when the chat asked for it to be paid back, since the question comes only once the item is registered. With it, an amount written with the word *mil* is read by the check of an excerpt (not by the forms), and the hash of a day is made by one function of the store. On the kept data, looked at on screen: no item being registered yet, no question from the chat is asked; 7 of the 11 receipt questions and 9 of the 46 documents say the chat asked for them to be paid back; the records are unchanged. | `accept-reimbursement-asked`, `accept-reimbursement-in-review`, `accept-reimbursement-answered`, `accept-reimbursement-shown`, and the claims of the checks, the reader, the queue and its filters, *Hoje*, the addresses and the writes extended |
| 27d. A payment said in the chat to cover several things is put towards each (done) | The owner often pays several reimbursements with one transfer and says so in the chat, each thing with its amount; the days read keep that as a payment notice with its parts. A payment told (`paymentsTold`) is derived when the page is drawn, never stored: a notice of a current day with parts, whose payment is known (the one its attached proof proves, or else the one recorded payment between the two sides of that amount within a day), paid by whoever said it, and of which at least one part is matched: a part matches the one obligation between the same sides that the payment may be of and whose open balance is the part's amount. The matched obligations are of one job, add up to no more than the payment has available, and no proposal already asks about the payment and the notice. A payment and an obligation are in one question at most. *Pedidos* lists it with the reimbursements asked, newest day first; its pane shows the messages with each part marked, the payment with its documents and its bank movement, and a ruled list of what it covers, part by part, matched or said to have no reimbursement of that amount, with the total and what is left. Yes is an owner-made proposal (`told:` and the request) confirmed at once: the payment's job confirmed when it had none, then one allocation per matched part; no is the same proposal rejected. Kept, listed, undone like any decision; undone, it asks again while the ledger would still take every allocation, else says what changed and can only be dismissed. With it, two mutants CI found in slice 27c were closed by tests, and a test's time limit went from five to thirty seconds, properties failing by chance under load. On the kept data, where no payment is recorded yet: nothing of this is asked, the 32 questions are as before, a forged answer is refused, the records are unchanged. | `accept-payment-told`, `accept-payment-told-in-review`, `accept-payment-told-answered`, and the claims of the queue, its filters, *Hoje*, the addresses and the writes extended |
| 27e. An amount agreed in the chat, and reading a refused day again (done) | The last of the four kinds. An agreement told (`agreementsTold`) is derived when the page is drawn: an agreed-amount ask of a current day that states an amount, in a conversation whose other side is a recorded person, that no proposal already answers. Both sides usually say it, so the other side is the one other sender among its messages. The ask says neither who pays nor for which job: *Pedidos* shows the messages with the amount and its purpose marked and, in the pane, the three fields of *Novo combinado* with the amount filled, read and refused by the same functions. Yes records the same obligation as an agreement said by hand, under a proposal of its own form (`settled-amount:` and the request) that remembers the ask by the obligation's id; no is the same proposal rejected, kept so that the ask is not asked again. Undone, a yes waits as an agreement undone does; an undone no can only be dismissed again, since nobody chose its side or job. A day's record that a check refused is read again when asked (`npm run read:days -- … --again`; an import never does), since checks and instructions change between versions. On the kept data: the one day refused over an amount written with *mil* was read again and gave three asks, the agreed amount among them, so all 24 days are read (10 reimbursements, 14 payment requests, 15 payment notices, 1 agreed amount); the other side not being recorded yet, no agreement is asked; the records are unchanged. | `accept-read-days-again`, `accept-agreement-told`, `accept-agreement-told-in-review`, `accept-agreement-told-answered`, and the claims of the day record, the command, the queue, the addresses and the writes extended |
| 28a. The business says what it calls a piece of work (done) | The structure is the same for any business; its words are not, and every screen said *obra*. A `WorkWord` is a singular, a plural and a gender, read from what is typed (letters, spaces and hyphens, 1 to 30 characters) or taken from seven presets; `workSaid` gives the forms a sentence needs with the article and the contractions of the gender (*nesta obra*, *neste serviço*), only those a screen uses. The profile is kept as one row (step 14 of the schema); none kept reads as the default, *obra*, with which every screen reads as before. It is read with the records and reaches each page as its other facts do; the navigation's label, the list and a job's page, the fields and their error lines, and the lines of *A conferir* and *Decididas* use it. Addresses do not change. *Perfil do negócio* (`/perfil`) shows how the business appears, the presets as cards with *Outro* for a word of the business's own, and a sample of three real sentences in the kept word. Saving is a write under every check of the other forms but **not a proposal**: a word is a preference about the screens, not a fact about money or people, so it has no history and saving another is the undo. A word that cannot be taken answers 422 under its field. A property walks the pages for any generated word of either gender and finds none of the default's forms nor a wrong article. On the kept data: brought to step 14 with no profile row, every screen reads as before, the page shows the default chosen, a forged save is refused, the records are unchanged. | `accept-work-word`, `accept-profile-kept`, `accept-screens-use-work-word`, `accept-profile-page`, and the claims of the shell, the addresses and the writes reworded |
| 29a. What the business owes and is owed, person by person (done) | Read-only. The application recorded agreements and what was paid towards them and said nowhere how much is owed. `balanceWith` gives, for a person, the open balances of what they owe the business and of what the business owes them, from the obligations between the two only: no payment without an agreement, no bank movement, no document enters it. The two sides are never netted into one number, as received and paid are never added. A person's page shows the figure in its head: *A receber*, *A pagar*, both side by side, or *Em dia* when everything agreed is settled; with no agreement nothing, a figure being absent and never a zero. *Pessoas* gains a column *Saldo* and a chip *Com saldo*; *Hoje* a sheet *Combinados em aberto* with the two totals and how many people each is with, absent when nothing is open, saying that it is only what was agreed and registered here, not the bank's balance. The words are *a receber* and *a pagar*, the tags the agreements already carry, in place of the design's "me deve / devo"; the list is not yet sorted by what is open. With it the list of *Pessoas* stacks at more widths, the new column having made the table too wide between a phone and a desk. On the kept data, where nothing is agreed yet: the column shows and is empty, no chip and no sheet appear, the records are unchanged. | `accept-balance-with-person`, `accept-person-balance-shown`, `accept-people-balance-column`, `accept-home-open-agreements`, and the claims of the people's list, its filters and the addresses extended |
| 30a. Conversation on a person's page (done) | The read-only *Conversa* timeline shares the period with *Dinheiro*. It shows all participants in the conversations the person spoke in, documents inside messages, bank movements and the current outcome of each request. Changing the period, deciding or undoing a question changes what is shown on the next visit. | `accept-stream-with-person`, `accept-stream-annotations`, `accept-conversation-page`, `accept-conversation-links` |
| 30b. Find a name or an amount (done) | The rail's *Nome ou valor* field finds a person by any of their names and a movement or document by the exact amount. Results use the money table, the documents' links with the amount the bank looks for, and the codes of *Pessoas*. The form posts to `/buscar` so the browser's history holds no search term in the address or page title. The application searches the records locally and writes nothing. The results page works with scripts off. Reading a question is a separate slice. | `accept-find-name`, `accept-find-page`, `accept-find-here`, and the claims of the shell, the addresses and the requests extended |
| 31a. Source coverage and history (done) | The read-only page at `/fontes` combines the coverage from Hoje with a history of completed bank and chat imports. It explains the command-line operations and what leaves the machine. The stored records say nothing about which connections are currently online. | `accept-sources-page` |
| 31b. Run imports from Fontes (done) | `npm run serve` accepts a period and a choice of source through a checked form. A chat also requires consent to reading, the conversation ID and job. Each request runs the existing import program with fixed arguments without a shell, passing on dry-run mode and keeping its output private. The demonstration stays offline. | `accept-import-from-sources` |
| Pending card purchases (done) | The connector keeps non-forecast BRL card debits marked pending in a separate history, in `pending_card_purchases` since database version 15. A purchase leaves the list if a new read of its days and accounts omits it or the same transaction posts, even on another date. A replacement id creates an independent observation. There is no guess from an amount or merchant. Only posted movements enter totals, receipt matching and payment evidence. *Dinheiro* shows the outstanding purchases under *Tudo* and *No cartão*. | `accept-pending-cards`, `accept-pending-cards-shown` |
| 28b. Business preferences (done) | A second form in Perfil saves client and closing labels, closing rhythm, agreement shapes and modules. A missing selection keeps the defaults for older profiles. |
| 32a. Browse agreements (done) | *Combinados* at `/combinados` separates *A receber* from *A pagar*. Each agreement opens to its progress, balance and the payments allocated to it, with links to the evidence, the person and the job. The existing jobs screen keeps the profile's word. The first shape is a single amount and progress follows the allocations in force. The ledger supplies no due date yet. | `accept-agreement-list`, `accept-agreement-page` and the navigation and address claims |
| 30c. Ask a question (done) | The same field posts a question to `/pergunta`. Common questions work offline. An operator can enable a separate *Ler com ChatGPT* button with `npm run serve -- --question-model <slug>` and the existing sign-in. This sends only the question for a closed set of filters, never books, names from the records, or chat history. A dry run disables it. Native controls correct the filters in one submission. The application resolves names and calculates the answer on this machine from the same movements and balances as the pages, or quotes matching messages. Work narrows the movements to linked payments net of refunds and reimbursements. Open agreements have no due date yet, so a period on those asks the owner to choose *Total*. | `accept-read-question`, `accept-question-period`, `accept-ask-here`, `accept-model-question`, `accept-answer-money`, `accept-question-work`, `accept-answer-chat`. |
| 33a. Agreement plans (done) | Profile preferences are kept from schema 16, plan terms from 17, and declared cash days from 18. Each dated charge is its own payable obligation. Stages split one total over monthly dates, a fixed monthly term repeats a price, a pack has one price for its units, each purchase adds to a tab, and a pool shares one total among the chosen people. The first shares receive any indivisible centavos. |
| Cash declared by the owner (done) | A person's *Em dinheiro* section accepts an amount received or paid, a civil day, a job and an optional agreement. The decision records a statement, shown apart from bank movements. The payment enters the job totals with the amount marked as declared. An allocation applies up to the open balance of an agreement in the same direction and job. Undo reverses both together. The new nullable `payments.stated_day` column in schema 18 leaves the day of earlier statements unknown. | `accept-cash`, `accept-cash-shown` |
| 32b. Statement and settlement history (done) | *Ver extrato* on a person's page shows the bank movements for their chosen period. A separate section covers all their agreements, grouped by job and direction. These lines have no effective day. The owner can close a version of the displayed amounts and reopen it with a reason, keeping the history. The code of the lines, state and revision protects against stale forms. Confirmed versions protect the obligations and allocations they refer to from undo. The closing rhythm supplies the initial bank period unless the owner chose one. | `accept-person-statement-page`, `accept-person-statements`, `accept-close-statement`, `accept-closing-rhythm` |
| Agenda (done) | With the profile module on, `npm run serve -- --agenda arquivo.ics` reads a local iCalendar export on each visit to `/agenda`. Neither the calendar nor the books change. The business sees one week by day. UTC events use São Paulo time, while floating times and all-day dates stay local. The optional `X-WORK-LEDGER-JOB` or otherwise the event summary must match an existing job exactly before its link, customer and payment status appear. Repeated appointments for one job count its open amount only once in today's summary. | `accept-calendar-import`, `accept-agenda-week`, `accept-agenda-on`. |
| 32c. Balances by due date (done) | In *Dinheiro*, choose *A receber* or *A pagar* to group current balances by person and compare due dates with the period end. Proposed allocations stay in the open balance, separately from overdue amounts. Entries without a due date have their own column. Each person expands to the agreements and parts behind the figures. | `accept-balance-aging`, `accept-money-aging` |
| Movement review filters (done) | *Dinheiro* separates *Sugeridos* from *Sem explicação* among counted movements without a current payment link. Each suggestion points to an existing question in *A conferir*. Pair uniqueness and whether a proposed bank link still works are checked against the full records before filtering by day. Period figures stay fixed while the table totals follow the selection. |
| 32d. Upcoming charges on Hoje (done) | Whenever an open charge has a due date, *Hoje* shows the two current balances and the people behind them, linked to the matching views in *Dinheiro*. Below *A conferir*, a single calendar-ordered list combines past due charges with the next fourteen days, linking to the person and agreement. Suggested amounts appear separately. The bank period changes only *Entrou* and *Saiu*. | `accept-home-balance-figures`, `accept-home-maturities` |
| Agreement schedules and running accounts (done) | Each charge has a stable link to its own evidence. The surrounding schedule uses only current obligations and allocations, so reversing a payment reopens its part. Stages and monthly charges stay with the person, pools name every participant. A running account groups separate requests for the same work and parties, adding at maturity and subtracting each payment share on its known day. Filters follow the profile's enabled shapes. | `accept-schedule`, `accept-running-account`, `accept-filter-shape`. |
| Exact payments (done) | Unique matches between recorded payments and open balances can be reviewed together on *A conferir*. The person, job, direction and amount must match. Saving checks the full set again inside the transaction. The owner can reverse each allocation independently. | `accept-exact-payments` |
| Bank totals on Hoje (done) | *Hoje* uses the movement filters in *Dinheiro* for its unexplained counts and shows how much of the period's incoming money reimburses expenses. | `accept-home-movements` |

*What the tests cost, 12 December 2026.* CI's mutation parts began to run out their time: a mutant is run against every
test that covers it, and a few tests that walk every page had grown slow, one to forty-five seconds. A profile showed
most of that time in the product: the offset of a zone and the time of day each built a date format on every call, on
every page. Each zone's format is now built once (`days.ts`, `format.ts`). The page-walking tests no longer check the
same address or send the same form twice in one walk, and draw fewer worlds where each already walks everything; no
assertion went, and mutation on the files they protect still kills every mutant. The suite's test time went from 194
to 86 seconds.

*Seen on the kept data, 11 December 2026 (the first look on screen; no detail of it is recorded here).* The screens
read as designed. Two things do not. Every item waits under the placeholder job name the import was run with: the
import takes one job for a whole conversation and nothing renames a job or says it before the questions are asked.
And the owner is among the entries of *Pessoas* and of *Quem é quem*, under their own name as the bank and the
documents write it, with no way to say "this is me": slice 26a is the answer. The placeholder job name was replaced in the waiting
questions on the same day, at the owner's word, by the name the owner gave.

After the summary screen the order is coarse and is settled at each review. Rule 7 is now complete, conversations are
read and kept, the attachments of a range are fetched and the state of each is kept, the model can be reached with a
sign-in kept between runs and takes photos, PDFs and a schema for its answer, one document can be read into checked
fields and remarks, the fetched files of a range are read and what each gave is kept by its content, the ledger keeps the items
that receipts show, which reimbursements point at, an item is proposed from each receipt read, and one run takes a
conversation's period from wacli to those proposals on a database kept in the data folder, where a command keeps the
bank's period too, each movement with the kind of its account, its rail and what the source takes it for,
a screen shows each document read beside its reading, and the
people the business deals with are kept with the identifiers they appear
under, beside everyone who appears in the chat, the bank and the documents, and everyone the business deals with is
listed once, the appearances of nobody's that share an identifier as one entry, a proposal can change the people,
so that saying who is who is decided like everything else and leaves its history, and the core proposes who is who
from the entries of `everyone`, by what is shown together and by one name inside another, at the end of each import,
which says what it came to in counts. The interface's design was approved on 10 December 2026, and what follows is
its build order ([interface.md](interface.md), section 12): the shell and the visual system, then *Dinheiro* and
*Hoje* read-only on the kept data; *Pessoas*; deciding proposals on the screen (13b), the application's first write
over the web, which needs each request checked as coming from its own page, and where a document whose kind was not
read gets its kind from a person; matching payments to the bank, among the parties; reading the messages of a
conversation, which is where an agreement, a reimbursement request and who paid up front come from; the other shapes
of agreement; the business's profile; and the calendar.

## 9. Planned acceptance claims

These are the claims the first three slices will prove. Later slices add theirs when they are planned.

| # | Identifier | Claim | Rule |
|---|---|---|---|
| 1 | `accept-allocation-within-payment` | The active allocations of a payment never exceed its available amount; an allocation that would is refused. | 1 |
| 2 | `accept-open-balance` | An obligation's open balance is its recognised amount minus its confirmed allocations and never goes below zero: a R$ 500 obligation with R$ 300 allocated shows R$ 200 open, and an allocation above the open balance is refused. | 1 |
| 3 | `accept-split-payment` | One R$ 800 payment allocated R$ 480 and R$ 320 settles both obligations and has nothing left available. | 1 |
| 4 | `accept-excess-to-identify` | A R$ 900 payment with R$ 850 allocated shows R$ 50 available to identify. | 1 |
| 5 | `accept-reimbursement-needs-parties` | A reimbursement obligation is refused unless it names who paid up front, who repays and the item. | 4 |
| 6 | `accept-advance-then-obligation` | A R$ 100 payment with no obligation is an advance; allocating it to a later R$ 250 obligation leaves R$ 150 open, and a further R$ 150 settles it. | 8 |
| 7 | `accept-received-by-kind` | For the invented Friday the contractor received R$ 5,800 from the client: R$ 5,000 contract price and R$ 800 reimbursed material. | 2, 3 |
| 8 | `accept-advance-to-recover` | The R$ 800 of material paid up front shows as an advance to recover until the reimbursement is allocated, and as recovered after. | 3 |
| 9 | `accept-declared-cost-separate` | Recording R$ 1,200 paid to an electrician shows it under the job's costs as the contractor's statement, and leaves the R$ 5,800 received unchanged. | 3 |
| 10 | `accept-uncertain-job-excluded` | A payment whose job is not confirmed, and none of whose documents is an item's evidence, is in no job's total; one whose job is not confirmed cannot be allocated to an obligation; one confirmed to the job without a purpose counts under "to identify". | 2 |
| 11 | `accept-confirm-idempotent` | Confirming the same proposal twice leaves one decision, the same allocations and the same totals. | 6 |
| 12 | `accept-stale-version-refused` | A change made against an outdated version is refused and changes nothing. | 6 |
| 13 | `accept-refund-adjusts-payment` | A refund lowers the original payment's net amount, keeps its history, and returns the deposit example's advance to zero. | 5 |
| 14 | `accept-reopen-is-revision` | Reopening a closed settlement creates a revision with a reason; the closed version stays readable, and a refund touching it opens a divergence. | 5 |
| 15 | `accept-confirm-all-or-nothing` | Confirming a proposal applies every one of its changes to the ledger, or none of them when one is refused. | 6 |

**Checks on the pilot period**, which are measurements rather than claims a test can hold:

- Reconcile what the product says the contractor received, to the centavo, with what the client paid. Record each difference
  with a cause or as an explicit pending item.
- Record the time spent preparing and reviewing the period, and how many links were suggested, accepted, corrected, and
  left without evidence.
- Record the contractor's reaction against the signs of section 2.

## 10. Open decisions

| Question | Proposal and consequence |
|---|---|
| Which model reads receipts and messages? | Decided: the operator's own ChatGPT plan, through a ChatGPT sign-in, as Saldo's assistant already does in TypeScript. Content is sent unmasked (section 7). Slice 9a built the access and a live probe, `npm run check:model`, which asks for the total of an invented receipt as text, as an inline PNG, as an inline PDF, and as text and PNG with a JSON schema; the owner ran it on 9 December 2026 and every variant passed. So photos and PDFs of receipts go to the model as they are, with no local text-recognition step, and the fields come back in a JSON schema, still checked on arrival. Slice 10a reads one document that way; whether the model reads the invented quote, proof and instructed receipt correctly is for the owner's run of `npm run check:reading` to show. |
| What comes after slice 3: storage, or something to look at? | Decided: storage first, which is done, then a read-only summary screen over the invented Friday, so there is something visible before any connector exists. |
| How does the bank connector guarantee it never writes to Saldo? | Require Saldo's current line and its read-only mode, and refuse to run without it. A trial showed that line migrates an existing database cleanly. Its earlier line has no such mode and migrates the database on start, so supporting it would mean copying the database and running the tool against the copy. |
| Whose bank account is the source? | In the pilot, the client's, as evidence of what the contractor received. The product is meant to read the contractor's own account, and connecting it is the first step after the pilot. Until then the contractor's costs come only from what they record by hand. |
| What does closing a Friday mean? | Confirming one version of the settlement between client and contractor. Pending items and amounts outside it may remain visible. A later change creates a revision. |
| What evidence is enough to enter the totals? | The screen states the origin of every amount. Bank totals require a posted movement. Costs and settlements may rest on documents or a confirmed statement, with that difference visible on the line. |
| When do suppliers' conversations come in? | After the dedicated group is validated. They widen the reach and also the work of telling jobs apart. |
| What counts as validation with the contractor? | The three signs of section 2. Without any of them, the next step is to load a week of the contractor's own receipts before building screens for the contractor. |
| How do credit-card purchases enter the model? | Decided by the owner on 10 December 2026: a card is one of the owner's accounts. A purchase on it counts as paid on the day it was made, paying the card's bill is a movement between the owner's accounts and is not counted again, and movements between the owner's accounts are shown apart from what came in and went out (slice 15b). Pending purchases appear separately in *Dinheiro*. To see them for days imported before schema version 15, import those days again. Earlier runs kept only a count. |
| How much of the model to build now? | Only what one job needs. The extensions at the end of section 4 are described and not implemented, at the price of a schema migration when a second job or remote access arrives. |

# Acceptance

Each line is a claim that a test proves. The identifier at the end of the line is cited in the test's title; `npm run lint`
fails when a claim has no test or a test cites an identifier that is not listed here.

- A money amount is a whole number of centavos: a fractional, non-finite or out-of-range value is refused, and a sum gives the same total in any order. {#accept-money-exact}
- The allocations of a payment never add up to more than its amount: an allocation above what the payment has available is refused. {#accept-allocation-within-payment}
- An obligation's open balance is its amount minus what was allocated to it and never goes below zero: a R$ 500 obligation with R$ 300 allocated shows R$ 200 open, and an allocation above the open balance is refused. {#accept-open-balance}
- One R$ 800 payment allocated R$ 480 and R$ 320 settles both obligations and has nothing left available. {#accept-split-payment}
- A R$ 900 payment with R$ 850 allocated shows R$ 50 available to identify. {#accept-excess-to-identify}
- A reimbursement is refused unless it names who paid up front, who repays and the item. {#accept-reimbursement-needs-parties}
- A R$ 100 payment with no obligation stays wholly available as an advance; allocating it to a later R$ 250 obligation leaves R$ 150 open, and a further R$ 150 settles it. {#accept-advance-then-obligation}
- For the invented Friday the contractor received R$ 5,800 from the client: R$ 5,000 contract price and R$ 800 reimbursed material. {#accept-received-by-kind}
- The R$ 800 of material paid up front shows as an advance to recover until the reimbursement is allocated, and as recovered after. {#accept-advance-to-recover}
- Recording R$ 1,200 paid to an electrician shows it under the job's costs as the contractor's statement, and leaves the R$ 5,800 received unchanged. {#accept-declared-cost-separate}
- A payment whose job is not confirmed is in no job's total and cannot be allocated to an obligation; one confirmed to the job without a purpose counts under "to identify". {#accept-uncertain-job-excluded}
- Confirming a proposal applies every one of its changes to the ledger, or none of them when one is refused. {#accept-confirm-all-or-nothing}
- Confirming the same proposal twice leaves one decision, the same allocations and the same totals. {#accept-confirm-idempotent}
- A change made against an outdated version is refused and changes nothing. {#accept-stale-version-refused}
- A refund lowers the original payment's net amount, keeps its history, and returns the deposit example's advance to zero. {#accept-refund-adjusts-payment}
- Reopening a closed settlement creates a revision with a reason; the closed version stays readable, and a refund touching it opens a divergence. {#accept-reopen-is-revision}
- What is written to the database is read back the same, after every change and after the database is closed and opened again. {#accept-store-round-trip}
- A change is written to the database whole or not at all: a refused change, or one that fails part way, leaves the database as it was. {#accept-store-all-or-nothing}
- The database itself refuses a row that breaks a rule it can state, such as an amount that is not a positive whole number, a party paying itself, an allocation to a payment that does not exist, a reimbursement without an item, a bank import that ends before it starts, a bank transaction kept twice, or a payment's evidence that is not a kept bank transaction. {#accept-store-refuses-invalid-rows}
- The summary page shows the invented Friday in Portuguese: R$ 5.800,00 received, of which R$ 5.000,00 contract price and R$ 800,00 reimbursed material; R$ 1.200,00 paid, marked as the contractor's statement; and the advances still to recover. {#accept-summary-shows-friday}
- The application listens on the loopback address only and answers only requests addressed to it by its own name. {#accept-local-only}
- What comes from the data is shown on a page as text, never as markup. {#accept-page-shows-data-as-text}
- Every call to Saldo is made in its read-only mode, and the bank connector refuses to run against a Saldo that lacks it. {#accept-bank-read-only}
- The bank connector's preflight says when Saldo last completed a synchronisation, or names what a person must fix: Saldo not installed or not answering, too old to have the read-only mode, a database to migrate, or an answer it does not expect. {#accept-bank-preflight}
- The bank connector keeps only posted movements in BRL, never a forecast, as whole centavos, with the direction taken from the transaction type; it refuses an amount with a fraction of a centavo rather than rounding it, and counts the rows it left out by reason. {#accept-bank-read-posted-brl}
- A read covers the whole period page by page, and is refused as incomplete unless every page is the one asked for, the total holds from page to page, the rows read equal it, no transaction comes twice, and Saldo's status is the same after the read as before it. {#accept-bank-read-complete}
- A change in any field the bank connector reads is reported by the field's name, with the row's position, instead of being read wrongly. {#accept-bank-contract-pinned}
- Importing a range again brings nothing new: each bank transaction is kept once under its source and transaction id, a second import of the same reading leaves every observation as the first left it and counts nothing, and an import already recorded changes nothing. {#accept-bank-import-idempotent}
- A kept transaction that a later read of its range no longer brings is marked as missing since the import that first found it gone, and never removed; one outside the range, on an account not asked for or from another source is untouched; one that comes back is no longer missing. {#accept-bank-absence-is-marked}
- When a transaction comes again under the same id with different content, the observation takes the new content and keeps the earlier ones, oldest first. {#accept-bank-change-keeps-history}
- An import whose range is not two days in order, or whose movements fall outside its range, its accounts or its source, repeat a transaction, or carry a malformed date or a non-positive amount, is refused and changes nothing. {#accept-bank-import-consistent}
- A database made by an earlier version of the schema opens with its records intact and gains what the newer version adds, ending with the same schema as a new database. {#accept-store-migrates}
- An import of the bank reads the range and records it whole: the import and every observation it touches are written together, and a read that is refused, a read that does not hold together, or a write the database fails part way writes nothing. {#accept-bank-intake-whole}
- An import already recorded is returned without reading the bank again, and the same reading imported again under a new id adds, changes and marks nothing. {#accept-bank-intake-repeatable}
- While one import is running another is refused at once, without asking the bank, and can run when the first has ended, however it ended: recorded, refused, or failed with an error. {#accept-bank-intake-one-at-a-time}
- A payment is linked only to a bank transaction that is kept, that the bank still brings, of the payment's own amount before refunds, and that is not the current evidence of a payment; a payment has one bank evidence at a time, and linking a second is refused. {#accept-bank-link-needs-evidence}
- When the bank no longer brings the transaction supporting a payment, the payment, its allocations, its net and available amounts and the job's totals stay as they were, and its bank confirmation is to re-link. {#accept-missing-evidence-keeps-payment}
- Replacing the evidence of a payment keeps the payment and its allocations and keeps the earlier link as history; it is refused while the bank still brings the current evidence, against a link that is no longer the current one, and to a transaction that is not kept, missing, of another amount or direction, or the current evidence of a payment. {#accept-relink-replaces-evidence}
- A payment's bank confirmation moves only as its chart allows: none, confirmed, to re-link, re-linked, and from to re-link back to what it was when the bank brings the transaction again; a link or a replacement the chart does not allow is refused. {#accept-bank-confirmation-lifecycle}
- Evidence is linked or replaced through a proposal the operator confirms, and a suggestion changes nothing; one confirmed after its ground has moved, because the evidence came back, another replacement was made or the transaction went missing, is refused and changes nothing, and no decision changes the bank. {#accept-relink-by-decision}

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
- The database itself refuses a row that breaks a rule it can state, such as an amount that is not a positive whole number, a party paying itself, an allocation to a payment that does not exist, or a reimbursement without an item. {#accept-store-refuses-invalid-rows}
- The summary page shows the invented Friday in Portuguese: R$ 5.800,00 received, of which R$ 5.000,00 contract price and R$ 800,00 reimbursed material; R$ 1.200,00 paid, marked as the contractor's statement; and the advances still to recover. {#accept-summary-shows-friday}
- The application listens on the loopback address only and answers only requests addressed to it by its own name. {#accept-local-only}
- What comes from the data is shown on a page as text, never as markup. {#accept-page-shows-data-as-text}

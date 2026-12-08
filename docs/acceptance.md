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

# Acceptance

Each line is a claim that a test proves. The identifier at the end of the line is cited in the test's title; `npm run lint`
fails when a claim has no test or a test cites an identifier that is not listed here.

- A money amount is a whole number of centavos: a fractional, non-finite or out-of-range value is refused, and a sum gives the same total in any order. {#accept-money-exact}

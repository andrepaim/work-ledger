# Recorded answers of Saldo, with invented content

Every value in these files is invented: the identifiers, account names, descriptions, counterparties, notes, amounts and
dates describe no real person, account or movement. The identifiers are UUIDs made up to be recognisable as such.

The shape is Saldo's own, version 0.1.0. It was obtained by running read-only commands against a real installation
(`saldo --json --read-only status` and `saldo --json --read-only transaction list ...`) and extracting, with a script,
only the keys, their order, the type of each value and the patterns of values (such as `2026-01-09T17:40:01.051Z` for a
date). No real value was copied. The error messages are Saldo's own text, taken from answers to a malformed date, a
database file created empty for the purpose, and an unknown option.

| File | What Saldo prints | Where |
|---|---|---|
| `status.json` | `status` with the read-only mode on, after a completed synchronisation | stdout, exit code 0 |
| `transactions-friday.json` | `transaction list --from 2026-01-05 --to 2026-01-11 --limit 500 --offset 0 --sort date --dir asc`: the invented Friday's R$ 800,00 and R$ 5.000,00 received, a bill paid, a pending card purchase and a card purchase in USD, and on the Saturday morning an investment redeemed, which Saldo does not classify, the card's bill paid, a transfer to the owner's savings in the same bank, which its owner corrected to an internal transfer, and a purchase on the card, whose rail the bank does not name. The R$ 5.000,00 was renamed by its owner, so its `description` is not the bank's own text in `importedDescription` | stdout, exit code 0 |
| `error-conflict.json` | Any read command against a database that needs migrating | stderr, exit code 4 |
| `error-no-read-only-option.json` | Any command, on a Saldo too old to have `--read-only` | stderr, exit code 2 |
| `error-validation.json` | `transaction list` given a date that does not exist | stderr, exit code 2 |

Saldo has no older release installed here, so `error-no-read-only-option.json` follows the way the current release
reports any unknown option, which the older source code shares; it was not recorded from an older release.

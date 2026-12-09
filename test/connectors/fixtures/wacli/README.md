# Recorded answers of wacli, with invented content

Every value in these files is invented: the JIDs, message ids, names, texts, captions, file names, paths, cursors and
times describe no real person, conversation or message. Phone numbers are `55000000000NN`, groups
`550000000000-17000000NN@g.us`, and message ids `3EB0` followed by zeros and a counter.

The shape is wacli's own, version 0.26.0. It was obtained by running read-only commands against a real installation
(`wacli --read-only --json doctor`, `... chats list --limit <n>` and `... messages list --chat <jid> --after <time>
--before <time> --asc --limit <n> [--cursor <cursor>]`) and extracting, with a script, only the keys, their order, the
type of each value, counts, the distinct values of enumerations (kinds, media types, mime types), and the patterns of
identifiers and times (such as `2026-01-09T15:05:10Z`). The answer of `... media download --chat <jid> --id <id>
--output <file>` was recorded the same way, with the file written to a temporary folder, measured, never opened, and
deleted. No real value was copied. Placeholders that wacli writes itself
were confirmed by comparing them with candidate strings, never by printing them: `[Audio]` as the text of every audio
message, `Sent <media type>` and `(message)` as display texts, `Reacted ` at the start of a reaction's display text, and
`> ` at the start of a quoting message's. The error texts are wacli's own, taken from answers to an unknown flag, a
malformed time, a cursor of an archive that had changed, and downloads of a photo over a year old, of a message
without media, of a message id the archive does not hold, and of a file given less time than it needed.

The answers are printed on stdout, with exit code 0, as `{ "success": true, "data": ..., "error": null }`; a failure
is printed on stderr, with exit code 1 and nothing on stdout, as `{ "success": false, "data": null, "error": "..." }`.

| File | What wacli prints |
|---|---|
| `doctor.json` | `doctor`, signed in, nothing syncing, with seven conversations and twelve messages in the archive |
| `chats.json` | `chats list --limit 8`: the kitchen group, the contractor, a newsletter, a broadcast list, a supplier and a group with no message yet, and one conversation of unknown kind, most recent first. A conversation with no message has Go's zero time as `last_message_ts` |
| `messages-friday.json` | `messages list` of the kitchen group on the invented Friday, oldest first, in one page: the contractor's photos of the receipts for gravel (R$ 480,00) and sand (R$ 320,00), the request to be reimbursed, the client's answer quoting it, a thumbs up from the architect, a sticker, a voice message, a forwarded PDF, a revoked message, the client's proof of payment, an edited thank you, and a row with neither text nor media, in the same second as the one before |
| `messages-friday-first-two.json` | The first page of the same read asked with `--limit 2`, with a cursor to the next |
| `messages-none.json` | `messages list` for a range with no message: wacli gives `null`, not an empty list |
| `error-unknown-flag.json` | Any command on a wacli that lacks `--read-only` |
| `error-archive-changed.json` | `messages list --cursor` once the archive has changed since the cursor was given |
| `error-time-format.json` | `messages list` given a time that is not one |
| `media-download.json` | `media download` of the contractor's photo of the receipt for gravel, in the read-only mode, into the file the connector names after the message: 27 bytes, fetched from WhatsApp (`source` `server`), and recorded nowhere |
| `error-media-expired.json` | `media download` of a file WhatsApp no longer serves, with status 403; 404 and 410 read the same but for the number |
| `error-no-media.json` | `media download` of a message with no media |
| `error-not-in-archive.json` | `media download` of a message id, or in a conversation, the archive does not hold |
| `error-deadline.json` | `media download` stopped by its `--timeout` |

Two things in them were not seen in the real archive, whose listing held no revoked or deleted message: the revoked row
of the Friday follows the shape of the other rows, with `Revoked` true, no text, and `(message)` as its display text.
wacli has no older release installed here, so `error-unknown-flag.json` follows the way the current release reports any
unknown flag; it was not recorded from a wacli without the read-only mode. That release prints the envelope only when
`--json` comes before the unknown flag, which is why the connector passes `--json` before `--read-only`.

The file the tests fetch is never a real one: the scripted wacli writes a few invented bytes, such as
`invented receipt for gravel`, to the path it is given, as wacli writes the file it downloads.

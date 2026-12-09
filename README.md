# work-ledger

Financial management for small service businesses. The product is described in [docs/design.md](docs/design.md); what is
already proven is listed in [docs/acceptance.md](docs/acceptance.md).

## Checks

Every change passes these checks before it lands. Each one exits non-zero when it fails.

| Command | What it checks |
|---|---|
| `npm run lint` | Strict types, formatting and code rules, the boundaries between modules, and that acceptance claims and tests match. |
| `npm test` | Unit and property tests. |
| `npm run mutate` | Mutation testing: every artificial change to the code must break some test. The threshold is 100%. |
| `npm run build` | Compiles `src/` to `dist/`. |
| `npm run check` | `lint`, `test` and `mutate`, in that order. |

The same steps run as `./saytw lint`, `./saytw test`, `./saytw build` and `./saytw mutate`.

Tests call the product code only inside a test, so mutation testing can tell which tests cover a mutant and runs only
those. Nothing that runs as a test file loads, in a `describe` body, in an `it.each` table or in `beforeAll` calls it: a
fixture built with the product code is a function, or a value made for each test with `perTest` from
`test/per-test.ts`. A mutant in code that ran outside every test is "static", and mutation testing runs the whole suite
for it. `npm run mutate` warns when such mutants would take much of its time, with
`Detected N static mutants (P% of total)`; the JSON reporter marks each mutant `static: true` or `false`.

A mutant whose tests do not finish in time counts as caught, by timeout. That is right for a mutant that makes the
code loop for ever, and wrong for one whose tests are only slow because every processor is busy: it could have
survived. So each mutant is allowed thirty seconds beyond its tests' usual time, which leaves only the real loops timing
out.

### Rules that `lint` enforces

- **The core is pure.** `src/core/` computes from its arguments: it reads no clock, environment, network or file, takes no
  randomness of its own, and depends on nothing outside itself. The rules live in `biome.jsonc`, `lint/` and
  `.dependency-cruiser.cjs`.
- **The store uses the core only.** `src/store/` keeps the records in SQLite and depends on no other part of the
  application. The pages and the server in `src/web/` use the core and the store. The connectors in `src/connectors/`
  run their source tools with Node's built-ins and use the core, and nothing else. The intake in `src/intake/` runs an
  import end to end with the core, the store and the connectors, and nothing else; none of them depends on it, and like
  the core it reads no clock and takes no randomness: the time and the import's id come from the caller.
  Extraction in `src/extraction/` reaches the model with Node's built-ins and `jose`, which verifies the sign-in, and uses
  the core, and nothing else; the core, the store and the connectors do not depend on it, and it imports no file system, so
  nothing in it writes the sign-in to disk.
- **Every acceptance claim has a test.** Each line of `docs/acceptance.md` ends with a `{#accept-...}` identifier that a test
  cites in its title. A claim with no test, or a test citing an identifier that does not exist, fails.

## Seeing it

`npm run demo` serves the summary of an invented job at <http://127.0.0.1:4320/>. The data is made up, lives in memory and
is gone when the program stops. The interface is in Portuguese.

`npm run check:saldo [-- from to]` tries the bank connector on the [Saldo](docs/design.md#contracts-with-the-sources)
installed on this machine, in its read-only mode, for a period given as two `YYYY-MM-DD` dates or, by default, the current
month. It prints only counts and facts about the read, never a description, amount, identifier or account. It is not one
of the checks: CI has no Saldo.

`npm run check:wacli [-- position [fetches]]` tries the conversation connector on the
[wacli](docs/design.md#contracts-with-the-sources) installed on this machine, in its read-only mode: it lists the
conversations and reads the one at the given position, by default the first, over the 30 days up to its last message,
then imports that range twice into a database in memory. It then fetches the attachments of the first images,
documents and audio messages read, by default at most 5, into a new folder under the system's temporary directory, and
deletes the folder with everything in it before it ends. It prints only counts and facts about the read, the imports
and the fetches, never a text, name, phone number, identifier, file name, path, hash or mime type. It is not one of the
checks either.

`npm run check:model [-- [--model <slug>] [--dry-run]]` tries the model on your own ChatGPT plan, through
[Sign in with ChatGPT](docs/design.md#reaching-the-model): it prints an address on OpenAI's sign-in and tries to open it in
your browser (with `wslview`, `explorer.exe` or `xdg-open`, whichever this machine has), waits up to five minutes for you to sign in and allow work-ledger to use
your plan, lists the models your account may use, and asks the first one, or the one named, for the total of the
[invented receipt](test/extraction/fixtures/README.md) five ways: as text, as an inline PNG, as an inline PDF, and as text
and as the PNG with a JSON schema for the answer. Each gets a verdict: `PASS` when the answer gives the total, `REFUSED`
with OpenAI's status, error code and parameter, or `FAIL` with what happened; a summary follows. The sign-in is kept in
memory only and is revoked at OpenAI at the end, also after a failure or Ctrl-C, and the last line says whether OpenAI
confirmed the revocation. It prints the sign-in address, the models' names and the model's answers about the invented
receipt, never a token, a code or anything about the account. `--dry-run` runs the same code against a scripted stand-in
for OpenAI on 127.0.0.1, without a browser; the stand-in refuses the PDF so that each kind of line shows. Only the owner
of the plan can run it for real: it is not one of the checks.

## Setting up a machine

```sh
./saytw setup   # installs the Node version pinned in .mise.toml
npm ci
npm run check
```

Requires Node 22.18 or newer. `./saytw` downloads [sayt](https://github.com/bonisoft3/sayt) on first run.

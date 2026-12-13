# Developing Work Ledger

[Project overview](../README.md) · [Run the app](usage.md) · [Acceptance claims](acceptance.md)

## Setting up a machine

From the repository root, install the pinned Node.js version and dependencies.

```sh
./saytw setup
npm ci
```

`./saytw` downloads [sayt](https://github.com/bonisoft3/sayt) on first run. The project pins Node.js 22.23.1 in
[.mise.toml](../.mise.toml) and [mise.lock](../mise.lock). With a compatible Node.js installation (22.18 or later),
you can run the npm commands directly.

## Working on a change

Keep changes small enough to review together. Write the test first and give its acceptance claim an identifier in
[acceptance.md](acceptance.md). Use invented fixtures for every example, including screenshots and logs that might
reach the repository. For visual changes, check the actual application in a browser at wide and narrow widths.
[Practice imports](usage.md#practice-with-invented-data) exercise the server without any personal accounts.

## Checks

| Command | What it checks |
|---|---|
| `npm run lint` | Strict TypeScript, Biome formatting and code rules, dependencies and acceptance claims. |
| `npm test` | Vitest unit, property and integration tests. |
| `npm run mutate` | Stryker mutation testing with a 100% threshold. |
| `npm run build` | Compiles `src/` to `dist/`. |
| `npm run check` | `lint`, `test` and `mutate`, in that order. |

The same steps run as `./saytw lint`, `./saytw test`, `./saytw build` and `./saytw mutate`.

### Writing tests

Call product code inside each test so Stryker can identify the tests that cover each mutant. Keep those calls
out of module initialization, `describe` bodies, `it.each` tables and `beforeAll` hooks. Build fixtures with a
function or use [perTest](../test/per-test.ts) to create a value once per test.

A mutant in code that runs outside any test is *static*. Stryker may need to run the whole suite for it. Watch
for `Detected N static mutants (P% of total)` warnings. If you enable the JSON reporter, look at each mutant's
`static` flag.

Timeouts count as detected mutations. A timeout can indicate a real loop or simply an overloaded machine. The
configuration adds 30 seconds to each mutant's test budget to reduce false positives.

### Rules that lint enforces

[Biome](../biome.jsonc), the [randomness rule](../lint/no-random.grit) and
[dependency-cruiser](../.dependency-cruiser.cjs) enforce the following boundaries.

| Module | Dependencies and constraints |
| --- | --- |
| `src/core/` | Pure functions of their inputs. No clock, randomness, environment, files, network or external packages. |
| `src/store/` | SQLite storage. Its sole application dependency is the core. |
| `src/web/` | Pages and server depend on the core and store. |
| `src/connectors/` | Run source tools using Node built-ins and the core. |
| `src/intake/` | Coordinate the core, store, connectors and `src/extraction/reader.ts`. The caller provides time and import IDs. |
| `src/extraction/` | Use the core, Node built-ins and `jose` for sign-in verification. Only `chatgpt/file-keeper.ts` imports the file system. |

Each entry in [acceptance.md](acceptance.md) ends with an identifier in the form `{#accept-...}`. Cite it in a
test title. [The checker](../scripts/acceptance.ts) scans test files for citations and rejects duplicate claims,
uncited claims and unknown citations.

## Running locally

```sh
npm run lint
npm test
npm run build
```

Run a single suite with `npm test -- test/core/balances.test.ts`. To apply formatting and automatic fixes, run
`npm run format` and inspect the diff. `npm run check` includes the full mutation run. Run the build separately.

Full mutation runs can exhaust a development machine's memory. Focus local runs on the files or lines you changed,
with a low worker count. For example, run the following from the repository root.

```sh
npm run mutate -- --concurrency 2 --mutate "src/core/balances.ts"
```

[Stryker](../stryker.config.json) runs Vitest with per-test coverage and the TypeScript checker. Its scope is
`src/**/*.ts` and `scripts/acceptance.ts`. Investigate surviving mutations, uncovered code and suspicious timeouts.
During mutation runs, [test/setup.ts](../test/setup.ts) tells fast-check to stop at the first failure. In ordinary
tests, fast-check shrinks the counterexample to help explain it.

Run a targeted mutation check for a small change while writing tests. For instance, to exercise question parsing
against its dedicated tests, run `npm run mutate -- --concurrency 2 --mutate "src/core/questions.ts" --testFiles "test/core/questions.test.ts"`.
A surviving mutant may exercise a path covered by a different suite. Recheck it with all relevant tests.
Each CI mutation job uses the full test suite to establish coverage for its part of the code.

## Refresh the tour

Use only invented data. Run `npm run demo` for the kitchen summary and the answer to **Quem me deve?**.
Open **Combinados** and verify that the R$ 150 cement reimbursement is still open. Open **Cliente Inventado →
Ver extrato** and capture the statement before confirming it. Check that **Quanto entrou no total?** gives R$ 5,800. These checks exercise the same people, agreements and payments across pages.

Stop the demo and use [a new practice directory](usage.md#practice-with-invented-data). Capture the gravel
receipt, **A conferir** and **Dinheiro → Total** under both **Entradas** and **No cartão**. Then register
the R$ 480 gravel receipt and capture **A conferir → Pedidos**. Leave all source tools in dry-run mode.
Check that screenshots are legible at README width and that links still resolve after renaming any file.

## Continuous integration

[GitHub Actions](../.github/workflows/ci.yml) runs on pull requests, pushes to `main` and manual dispatch. The
`check` job installs the locked dependencies, lints, runs the tests and builds the application. Separate jobs
divide the mutation scope among workers. Keep their file lists disjoint. When moving a file into a dedicated job,
exclude it from the matching catch-all job. If a job approaches its time limit, profile the repeated tests and
split the work while preserving the threshold.

For a feature branch without a pull request, dispatch the workflow after pushing the branch. Check that the run
completed with conclusion `success` and its `headSha` matches the commit to merge. A cancelled or timed-out run
doesn't pass.

```sh
gh workflow run ci.yml --ref "$(git branch --show-current)"
gh run list --workflow ci.yml --branch "$(git branch --show-current)"
gh run view RUN_ID --json status,conclusion,headSha
git rev-parse HEAD
```

For a failed run, inspect `gh run view RUN_ID --log-failed` for the failing tests and any `[Survived]` entries.
The [live connector checks](usage.md#checking-the-connections) use personal installations or account access and
stay outside CI.

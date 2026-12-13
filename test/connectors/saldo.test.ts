import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { preflight, readPeriod, readSettled } from "../../src/connectors/saldo.ts";
import { fridayMovements, pendingCard, weekMovements } from "../core/support.ts";
import {
  failed,
  friday,
  fridayRow,
  fridayRows,
  fridayWeek,
  holding,
  invented,
  type Json,
  listing,
  manyRows,
  offsetOf,
  page,
  printed,
  recorded,
  scripted,
  status,
  unanswered,
} from "./support.ts";

const statusWith = (changes: Json) => printed({ ...status, ...changes });
const sync = status["latestSync"] as Json;
const fridayOnly = () => printed(friday);
const read = (rows: readonly unknown[]) => readPeriod(scripted(holding(rows)).run, fridayWeek);

describe("accept-bank-read-only: every call to Saldo is made in its read-only mode", () => {
  it("asks for the status in read-only mode, with JSON output", async () => {
    const saldo = scripted(() => printed(status));
    await preflight(saldo.run);

    expect(saldo.calls).toEqual([["--json", "--read-only", "status"]]);
  });

  it("reads a period in read-only mode, with an explicit period, 500 rows a page, ascending by date", async () => {
    const saldo = scripted(fridayOnly);
    await readPeriod(saldo.run, fridayWeek);

    expect(saldo.calls).toEqual([listing(0)]);
  });

  it("asks only for the accounts it is given, each one by name", async () => {
    const saldo = scripted(fridayOnly);
    await readPeriod(saldo.run, { ...fridayWeek, accounts: ["checking", "card"] });

    expect(saldo.calls).toEqual([listing(0, ["checking", "card"])]);
  });

  it("starts every call with --json --read-only and never asks for forecasts, however the read goes", async () => {
    const outcomes = fc.constantFrom("rows", "garbled", "refused", "not-json");
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 1600 }),
        fc.array(fc.string(), { maxLength: 3 }),
        outcomes,
        async (count, accounts, lastPage) => {
          const rows = manyRows(count);
          const saldo = scripted((args) => {
            const offset = offsetOf(args);
            const last = offset + 500 >= count;
            if (last && lastPage === "garbled") {
              return printed({ total: count });
            }
            if (last && lastPage === "refused") {
              return failed(2, recorded("error-validation.json"));
            }
            if (last && lastPage === "not-json") {
              return printed(undefined);
            }
            return holding(rows)(args);
          });
          await preflight(saldo.run);
          await readPeriod(saldo.run, { ...fridayWeek, accounts });

          for (const call of saldo.calls) {
            expect(call.slice(0, 2)).toEqual(["--json", "--read-only"]);
            expect(call).not.toContain("--include-forecast");
          }
          expect(saldo.calls.length).toBe(1 + Math.max(1, Math.ceil(count / 500)));
        },
      ),
      { numRuns: 30 },
    );
  });

  it("refuses a Saldo too old to have the read-only mode, before reading anything", async () => {
    const tooOld = scripted(() => failed(2, recorded("error-no-read-only-option.json")));

    expect(await preflight(tooOld.run)).toEqual({ ok: false, refusal: { problem: "no-read-only-mode" } });
    expect(await readPeriod(tooOld.run, fridayWeek)).toEqual({ ok: false, refusal: { problem: "no-read-only-mode" } });
  });

  it("refuses a Saldo whose status does not say the read-only mode is on", async () => {
    const { readOnly: _, ...withoutMode } = status;
    const refusal = { ok: false, refusal: { problem: "no-read-only-mode" } };

    expect(await preflight(scripted(() => printed(withoutMode)).run)).toEqual(refusal);
    expect(await preflight(scripted(() => statusWith({ readOnly: {} })).run)).toEqual(refusal);
    expect(await preflight(scripted(() => statusWith({ readOnly: { turnedOnBy: true } })).run)).toEqual(refusal);
    expect(await preflight(scripted(() => statusWith({ readOnly: null })).run)).toEqual(refusal);
  });
});

describe("accept-bank-preflight: the preflight says when Saldo last synchronised, or names what is wrong", () => {
  const sees = async (reply: Parameters<typeof scripted>[0]) => preflight(scripted(reply).run);

  it("says when the latest synchronisation completed, as Saldo wrote it", async () => {
    expect(await sees(() => printed(status))).toEqual({
      ok: true,
      value: { latestSync: { status: "completed", completedAt: "2026-01-10T11:58:41.507112+00:00" } },
    });
  });

  it("says when there is no completed synchronisation to rely on", async () => {
    const running = { ...sync, status: "running", completedAt: null };
    const failure = { ...sync, status: "failed", error: "PLUGGY_UNAVAILABLE" };

    expect(await sees(() => statusWith({ latestSync: null }))).toEqual({
      ok: true,
      value: { latestSync: { status: "never" } },
    });
    expect(await sees(() => statusWith({ latestSync: running }))).toEqual({
      ok: true,
      value: { latestSync: { status: "running" } },
    });
    expect(await sees(() => statusWith({ latestSync: failure }))).toEqual({
      ok: true,
      value: { latestSync: { status: "failed" } },
    });
  });

  it.each([
    ["an unknown state", { ...sync, status: "paused" }, "latestSync.status"],
    ["no state", { completedAt: sync["completedAt"] }, "latestSync.status"],
    ["something other than a record", "completed", "latestSync.status"],
    ["no completion time", { ...sync, completedAt: null }, "latestSync.completedAt"],
    ["a completion time that is not text", { ...sync, completedAt: 1767981521507 }, "latestSync.completedAt"],
    ["a completion time that is not a time", { ...sync, completedAt: "yesterday" }, "latestSync.completedAt"],
  ])("names the field when the latest synchronisation has %s", async (_what, latestSync, field) => {
    expect(await sees(() => statusWith({ latestSync }))).toEqual({
      ok: false,
      refusal: { problem: "unexpected-answer", field },
    });
  });

  it("names a Saldo that is not installed, and one that did not answer", async () => {
    expect(await sees(() => unanswered("not-installed"))).toEqual({
      ok: false,
      refusal: { problem: "not-installed" },
    });
    expect(await sees(() => unanswered("no-answer"))).toEqual({ ok: false, refusal: { problem: "no-answer" } });
  });

  it("names a database that needs migrating", async () => {
    expect(await sees(() => failed(4, recorded("error-conflict.json")))).toEqual({
      ok: false,
      refusal: { problem: "database-needs-migrating" },
    });
  });

  it("passes on any other refusal with Saldo's own code and message", async () => {
    expect(await sees(() => failed(2, recorded("error-validation.json")))).toEqual({
      ok: false,
      refusal: {
        problem: "refused",
        code: "VALIDATION_ERROR",
        message: "from is not a real calendar date: 2026-13-01",
      },
    });
  });

  it("names an answer that is not JSON, whether Saldo ended well or not", async () => {
    const notJson = { ok: false, refusal: { problem: "not-json" } };

    expect(await sees(() => ({ ok: true, value: { exitCode: 0, stdout: "saldo 0.1.0\n", stderr: "" } }))).toEqual(
      notJson,
    );
    expect(await sees(() => failed(1, "TypeError: something broke\n    at main"))).toEqual(notJson);
    expect(await sees(() => failed(1, ""))).toEqual(notJson);
  });

  it.each([
    ["no error", {}, "error.code"],
    ["an error that is not a record", { error: "CONFLICT" }, "error.code"],
    ["a code that is not text", { error: { code: 4, message: "behind" } }, "error.code"],
    ["no message", { error: { code: "CONFLICT" } }, "error.message"],
  ])("names the field of a refusal with %s", async (_what, envelope, field) => {
    expect(await sees(() => failed(4, JSON.stringify(envelope)))).toEqual({
      ok: false,
      refusal: { problem: "unexpected-answer", field },
    });
  });

  it("reads the refusal from stderr only, as Saldo prints it", async () => {
    const onStdout = { ok: true, value: { exitCode: 4, stdout: recorded("error-conflict.json"), stderr: "" } } as const;

    expect(await sees(() => onStdout)).toEqual({ ok: false, refusal: { problem: "not-json" } });
  });
});

describe("accept-bank-read-posted-brl: only posted movements in reais are kept, in centavos, with their direction and what the bank says of them", () => {
  it("accept-pending-cards: captures only current BRL card debits apart from the posted movements", async () => {
    const rows = [
      fridayRow(0),
      fridayRow(0, { id: "forecast", isForecast: 1 }),
      fridayRow(0, { id: "other currency", currency: "USD" }),
      fridayRow(0, { id: "bank", accountType: "BANK" }),
      fridayRow(0, { id: "refund", transactionType: "CREDIT" }),
      fridayRow(0, { id: "posted", status: "POSTED" }),
    ];
    expect(await read(rows)).toEqual({
      ok: true,
      value: {
        pendingCards: [pendingCard()],
        movements: [{ ...pendingCard(), transaction: "posted" }],
        leftOut: { pending: 4, otherCurrency: 0, forecast: 1 },
        rows: 6,
        pages: 1,
      },
    });
  });

  it("keeps the Friday's two transfers received and the bill paid, and the Saturday's four movements, and counts the rest as left out", async () => {
    expect(await readPeriod(scripted(fridayOnly).run, fridayWeek)).toEqual({
      ok: true,
      value: {
        movements: weekMovements(),
        pendingCards: [pendingCard()],
        leftOut: { pending: 1, otherCurrency: 1, forecast: 0 },
        pages: 1,
        rows: 9,
      },
    });
  });

  it("keeps a bank account's movement and a card's, each with its rail and classification as Saldo gives them", async () => {
    const outcome = await readPeriod(scripted(fridayOnly).run, fridayWeek);
    const facts = (outcome.ok ? outcome.value.movements : []).map(({ accountKind, rail, classification }) => [
      accountKind,
      rail,
      classification,
    ]);

    expect(facts).toEqual([
      ["bank", "PIX", "income"],
      ["bank", "PIX", "income"],
      ["bank", "BOLETO", "expense"],
      ["bank", "RESGATE_APLIC_FINANCEIRA", undefined],
      ["bank", "PAGAMENTO_FATURA", "debt_payment"],
      ["bank", "TRANSFERENCIA_MESMA_INSTITUICAO", "internal_transfer"],
      ["card", undefined, "expense"],
    ]);
  });

  it("keeps a rail and a classification that are empty text as Saldo wrote them, and any word of their vocabularies", async () => {
    const rows = [
      fridayRow(2, { rail: "", classification: "" }),
      fridayRow(3, { rail: "UM_TRILHO_NOVO", classification: "uma_classe_nova" }),
    ];
    const outcome = await read(rows);

    expect(outcome).toMatchObject({
      ok: true,
      value: {
        movements: [
          { ...fridayMovements()[0], rail: "", classification: "" },
          { ...fridayMovements()[1], rail: "UM_TRILHO_NOVO", classification: "uma_classe_nova" },
        ],
      },
    });
  });

  it("takes the direction from the transaction type, whatever the sign of the raw amount", async () => {
    const rows = [
      fridayRow(2, { rawAmount: -800, transactionType: "CREDIT" }),
      fridayRow(4, { rawAmount: 89.9, transactionType: "DEBIT" }),
    ];
    const outcome = await read(rows);

    expect(outcome.ok && outcome.value.movements.map((movement) => movement.direction)).toEqual(["in", "out"]);
  });

  it("leaves out a forecast, even a posted one in reais", async () => {
    const outcome = await read([fridayRow(2, { isForecast: 1 }), fridayRow(3)]);

    expect(outcome).toMatchObject({
      ok: true,
      value: { movements: [fridayMovements()[1]], leftOut: { pending: 0, otherCurrency: 0, forecast: 1 } },
    });
  });

  it("counts each row left out once: as a forecast first, then as pending, then as another currency", async () => {
    const rows = [
      fridayRow(2, { id: invented(1), isForecast: 1, status: "PENDING", currency: "USD" }),
      fridayRow(2, { id: invented(2), status: "PENDING", currency: "USD" }),
      fridayRow(2, { id: invented(3), currency: "EUR" }),
    ];

    expect(await read(rows)).toMatchObject({
      ok: true,
      value: { movements: [], leftOut: { pending: 1, otherCurrency: 1, forecast: 1 } },
    });
  });

  it("converts any amount of whole centavos exactly", async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 10_000_000_000_000 }), async (cents) => {
        const outcome = await read([fridayRow(2, { amount: cents / 100 })]);

        expect(outcome.ok && outcome.value.movements[0]?.amount).toBe(cents);
      }),
    );
  });

  it("refuses an amount with a fraction of a centavo rather than rounding it", async () => {
    const fraction = fc.tuple(fc.integer({ min: 0, max: 1_000_000_00 }), fc.integer({ min: 1, max: 9 }));
    await fc.assert(
      fc.asyncProperty(fraction, async ([cents, tenth]) => {
        const amount = Number(`${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}${tenth}`);

        expect(await read([fridayRow(2, { amount })])).toEqual({
          ok: false,
          refusal: { problem: "unexpected-answer", field: "rows[0].amount" },
        });
      }),
    );
  });

  it.each([0, -800, 1e20])("refuses an amount of %s", async (amount) => {
    expect(await read([fridayRow(2, { amount })])).toEqual({
      ok: false,
      refusal: { problem: "unexpected-answer", field: "rows[0].amount" },
    });
  });

  it("keeps exactly the posted, non-forecast rows in reais, in the order read, and counts every other row", async () => {
    const kind = fc.record({
      status: fc.constantFrom("POSTED", "POSTED", "PENDING"),
      currency: fc.constantFrom("BRL", "BRL", "USD"),
      isForecast: fc.constantFrom(0, 0, 0, 1),
      transactionType: fc.constantFrom("CREDIT", "DEBIT"),
      counterparty: fc.option(fc.string(), { nil: null }),
      accountType: fc.constantFrom("BANK", "CREDIT"),
      rail: fc.option(fc.string(), { nil: null }),
      classification: fc.option(fc.string(), { nil: null }),
      cents: fc.integer({ min: 1, max: 100_000_000_00 }),
    });
    const count = fc.oneof(fc.integer({ min: 0, max: 1600 }), fc.constantFrom(499, 500, 501, 1000, 1001));
    await fc.assert(
      fc.asyncProperty(fc.array(kind, { minLength: 1, maxLength: 20 }), count, async (kinds, size) => {
        const rows = Array.from({ length: size }, (_, index) => {
          const { cents, ...fields } = kinds[index % kinds.length] as (typeof kinds)[number];
          return fridayRow(2, {
            ...fields,
            id: invented(index),
            amount: cents / 100,
            description: `row ${index}`,
            importedDescription: `ROW ${index}`,
          });
        });
        const kept = rows.filter(
          (row) => row["status"] === "POSTED" && row["currency"] === "BRL" && !row["isForecast"],
        );
        const outcome = await read(rows);

        expect(outcome.ok).toBe(true);
        if (outcome.ok) {
          const { movements, leftOut } = outcome.value;
          expect(movements).toEqual(
            kept.map((row) => ({
              source: "saldo",
              transaction: row["id"],
              account: row["accountId"],
              date: row["date"],
              amount: Math.round((row["amount"] as number) * 100),
              direction: row["transactionType"] === "CREDIT" ? "in" : "out",
              description: row["description"],
              bankDescription: row["importedDescription"],
              counterparty: row["counterparty"] ?? undefined,
              accountKind: row["accountType"] === "BANK" ? "bank" : "card",
              rail: row["rail"] ?? undefined,
              classification: row["classification"] ?? undefined,
            })),
          );
          expect(outcome.value.pendingCards.map((each) => each.transaction)).toEqual(
            rows
              .filter(
                (row) =>
                  row["status"] === "PENDING" &&
                  row["currency"] === "BRL" &&
                  !row["isForecast"] &&
                  row["accountType"] === "CREDIT" &&
                  row["transactionType"] === "DEBIT",
              )
              .map((row) => row["id"]),
          );
          expect(leftOut.pending + leftOut.otherCurrency + leftOut.forecast).toBe(size - kept.length);
          expect(leftOut.forecast).toBe(rows.filter((row) => row["isForecast"] === 1).length);
        }
      }),
      { numRuns: 40 },
    );
  });
});

describe("accept-bank-read-complete: a read covers the whole period, or is refused as incomplete", () => {
  it.each([
    [0, [0]],
    [1, [0]],
    [499, [0]],
    [500, [0]],
    [501, [0, 500]],
    [1000, [0, 500]],
    [1201, [0, 500, 1000]],
  ])("reads %s rows with calls at offsets %j", async (count, offsets) => {
    const rows = manyRows(count);
    const saldo = scripted(holding(rows));
    const outcome = await readPeriod(saldo.run, fridayWeek);

    expect(saldo.calls).toEqual(offsets.map((offset) => listing(offset)));
    expect(outcome).toMatchObject({ ok: true, value: { pages: offsets.length, rows: count } });
    expect(outcome.ok && outcome.value.movements.map((movement) => movement.transaction)).toEqual(
      rows.map((row) => row["id"]),
    );
  });

  const incomplete = (reason: string) => ({ ok: false, refusal: { problem: "incomplete", reason } });

  it("refuses a read whose total changes from one page to the next", async () => {
    const rows = manyRows(600);
    const saldo = scripted((args) =>
      offsetOf(args) === 0 ? holding(rows)(args) : printed(page(rows.slice(500), { total: 601, offset: 500 })),
    );

    expect(await readPeriod(saldo.run, fridayWeek)).toEqual(incomplete("total-changed"));
    expect(saldo.calls.length).toBe(2);
  });

  it("refuses a page that holds a different number of rows than it was asked for", async () => {
    const clamped = scripted(() => printed({ ...friday, limit: 100 }));
    const asString = scripted(() => printed({ ...friday, limit: "500" }));

    expect(await readPeriod(clamped.run, fridayWeek)).toEqual(incomplete("limit-not-as-asked"));
    expect(await readPeriod(asString.run, fridayWeek)).toEqual(incomplete("limit-not-as-asked"));
  });

  it("refuses a page that starts somewhere other than it was asked to", async () => {
    const rows = manyRows(700);
    const saldo = scripted(() => printed(page(rows.slice(0, 500), { total: 700, offset: 0 })));

    expect(await readPeriod(saldo.run, fridayWeek)).toEqual(incomplete("offset-not-as-asked"));
    expect(saldo.calls.map(offsetOf)).toEqual([0, 500]);
  });

  it("refuses a read that brings fewer rows than the total, or more", async () => {
    const rows = manyRows(5);

    expect(await readPeriod(scripted(() => printed(page(rows, { total: 6, offset: 0 }))).run, fridayWeek)).toEqual(
      incomplete("rows-differ-from-total"),
    );
    expect(await readPeriod(scripted(() => printed(page(rows, { total: 4, offset: 0 }))).run, fridayWeek)).toEqual(
      incomplete("rows-differ-from-total"),
    );
  });

  it("refuses a read with the same transaction twice, in one page or across pages", async () => {
    const twiceInOnePage = [fridayRow(2), fridayRow(3), fridayRow(2)];
    const rows = manyRows(501);
    const acrossPages = [...rows.slice(0, 500), rows[0] as Json];

    expect(await read(twiceInOnePage)).toEqual(incomplete("repeated-transaction"));
    expect(await read(acrossPages)).toEqual(incomplete("repeated-transaction"));
  });

  it("refuses the whole read when a later page fails", async () => {
    const rows = manyRows(900);
    const saldo = scripted((args) =>
      offsetOf(args) === 0 ? holding(rows)(args) : failed(4, recorded("error-conflict.json")),
    );

    expect(await readPeriod(saldo.run, fridayWeek)).toEqual({
      ok: false,
      refusal: { problem: "database-needs-migrating" },
    });
  });

  it("asks for as many pages as the first total calls for, however the total moves later", async () => {
    const rows = manyRows(600);
    const saldo = scripted((args) =>
      printed(
        page(rows.slice(offsetOf(args), offsetOf(args) + 500), {
          total: offsetOf(args) === 0 ? 600 : 5000,
          offset: offsetOf(args),
        }),
      ),
    );

    expect(await readPeriod(saldo.run, fridayWeek)).toEqual(incomplete("total-changed"));
    expect(saldo.calls.map(offsetOf)).toEqual([0, 500]);
  });
});

describe("accept-bank-read-complete: a read is kept only if Saldo stood still while it was made", () => {
  type Reply = ReturnType<typeof printed>;
  const later = { ...sync, startedAt: "2026-01-10T12:30:00.000000+00:00" };
  const running = { ...sync, status: "running", completedAt: null };

  /** A Saldo that answers each call for its status with the next of `statuses`, and each read with `reading`. */
  const saldo = (statuses: readonly Reply[], reading: Reply = fridayOnly()) => {
    let asked = 0;
    return scripted((args) => {
      if (args[2] !== "status") {
        return reading;
      }
      asked += 1;
      return statuses[asked - 1] ?? unanswered("no-answer");
    });
  };
  const asksStatus = ["--json", "--read-only", "status"];

  it("asks how Saldo stands, reads the period, asks again, and keeps the read when nothing changed", async () => {
    const { run, calls } = saldo([printed(status), printed(status)]);

    expect(await readSettled(run, fridayWeek)).toEqual({
      ok: true,
      value: {
        movements: weekMovements(),
        pendingCards: [pendingCard()],
        leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
        pages: 1,
        rows: 9,
        latestSync: { status: "completed", completedAt: "2026-01-10T11:58:41.507112+00:00" },
      },
    });
    expect(calls).toEqual([asksStatus, listing(0), asksStatus]);
  });

  it.each([
    ["a synchronisation completed", { latestSync: { ...later, completedAt: "2026-01-10T12:30:40.000000+00:00" } }],
    ["a synchronisation started", { latestSync: { ...later, ...running } }],
    ["a transaction was added", { transactions: 419 }],
    ["a correction was made", { overrides: 5 }],
  ])("refuses the read when %s while it was made", async (_what, change) => {
    const { run } = saldo([printed(status), statusWith(change)]);

    expect(await readSettled(run, fridayWeek)).toEqual({
      ok: false,
      refusal: { problem: "incomplete", reason: "changed-during-read" },
    });
  });

  it("keeps a read made while a synchronisation was still fetching, which writes nothing until it completes", async () => {
    const { run } = saldo([statusWith({ latestSync: running }), statusWith({ latestSync: running })]);

    expect(await readSettled(run, fridayWeek)).toMatchObject({
      ok: true,
      value: { rows: 9, latestSync: { status: "running" } },
    });
  });

  it("reads nothing when Saldo does not answer, or cannot be read in its read-only mode", async () => {
    const absent = saldo([unanswered("not-installed")]);
    const tooOld = saldo([statusWith({ readOnly: {} })]);

    expect(await readSettled(absent.run, fridayWeek)).toEqual({ ok: false, refusal: { problem: "not-installed" } });
    expect(await readSettled(tooOld.run, fridayWeek)).toEqual({ ok: false, refusal: { problem: "no-read-only-mode" } });
    expect(absent.calls).toEqual([asksStatus]);
    expect(tooOld.calls).toEqual([asksStatus]);
  });

  it("passes on a refused read without asking how Saldo stands again", async () => {
    const short = printed(page([fridayRow(2)], { total: 2, offset: 0 }));
    const { run, calls } = saldo([printed(status), printed(status)], short);

    expect(await readSettled(run, fridayWeek)).toEqual({
      ok: false,
      refusal: { problem: "incomplete", reason: "rows-differ-from-total" },
    });
    expect(calls).toEqual([asksStatus, listing(0)]);
  });

  it("names what went wrong when Saldo cannot say how it stands after the read", async () => {
    const { run } = saldo([printed(status), unanswered("no-answer")]);

    expect(await readSettled(run, fridayWeek)).toEqual({ ok: false, refusal: { problem: "no-answer" } });
  });
});

describe("accept-bank-contract-pinned: a change in a field the connector reads is named, not read wrongly", () => {
  const unexpected = (field: string) => ({ ok: false, refusal: { problem: "unexpected-answer", field } });
  const rowFields = [
    "id",
    "date",
    "amount",
    "transactionType",
    "currency",
    "status",
    "isForecast",
    "accountId",
    "description",
    "importedDescription",
    "counterparty",
    "accountType",
    "rail",
    "classification",
  ];

  it.each(rowFields)("names %s when a row lacks it", async (field) => {
    const { [field]: _, ...row } = fridayRow(2);

    expect(await read([fridayRow(3), row])).toEqual(unexpected(`rows[1].${field}`));
  });

  it.each([
    ["id", 103],
    ["date", 1767980401051],
    ["amount", "800.00"],
    ["transactionType", 1],
    ["currency", null],
    ["status", true],
    ["isForecast", false],
    ["accountId", ["a1"]],
    ["description", null],
    ["importedDescription", 7],
    ["counterparty", { name: "Cliente" }],
    ["accountType", null],
    ["rail", 7],
    ["classification", false],
  ])("names %s when it has the wrong type", async (field, value) => {
    expect(await read([fridayRow(2, { [field]: value })])).toEqual(unexpected(`rows[0].${field}`));
  });

  it.each([
    ["transactionType", "TRANSFER"],
    ["transactionType", "credit"],
    ["status", "CANCELLED"],
    ["status", "posted"],
    ["isForecast", 2],
    ["isForecast", "0"],
    ["date", "2026-01-09"],
    ["date", "2026-01-09T17:40:01Z"],
    ["date", "2026-01-09T14:40:01.051-03:00"],
    ["date", "not a date"],
    ["accountType", "SAVINGS"],
    ["accountType", "credit"],
    ["accountType", ""],
  ])("names %s when it holds %j", async (field, value) => {
    expect(await read([fridayRow(2, { [field]: value })])).toEqual(unexpected(`rows[0].${field}`));
  });

  it("names the row by its position in the whole period", async () => {
    const rows = manyRows(600);
    rows[502] = { ...(rows[502] as Json), amount: 8.001 };

    expect(await read(rows)).toEqual(unexpected("rows[502].amount"));
  });

  it("names a row that is not a record", async () => {
    expect(await read([fridayRow(2), null])).toEqual(unexpected("rows[1].id"));
  });

  it.each([
    ["no total", { ...friday, total: undefined }, "total"],
    ["a total that is text", { ...friday, total: "5" }, "total"],
    ["a negative total", { ...friday, total: -1 }, "total"],
    ["a fractional total", { ...friday, total: 4.5 }, "total"],
    ["no rows", { ...friday, rows: undefined }, "rows"],
    ["rows that are not a list", { ...friday, rows: { 0: fridayRows[2] } }, "rows"],
    ["something other than a record", [friday], "total"],
    ["nothing", null, "total"],
  ])("names the field of a page with %s", async (_what, answer, field) => {
    expect(await readPeriod(scripted(() => printed(answer)).run, fridayWeek)).toEqual(unexpected(field));
  });

  it("reads the same movements whatever the fields it does not read hold, or when they are absent", async () => {
    const readFields = new Set(rowFields);
    const garble = (row: Json, value: unknown) =>
      Object.fromEntries(
        Object.entries(row).flatMap(([field, held]) =>
          readFields.has(field) ? [[field, held]] : value === "drop" ? [] : [[field, value]],
        ),
      );
    const answer = (value: unknown) => ({
      total: fridayRows.length,
      limit: 500,
      offset: 0,
      rows: fridayRows.map((row) => garble(row, value)),
    });

    for (const value of ["drop", null, -1, "anything", { nested: [1] }]) {
      expect(await readPeriod(scripted(() => printed(answer(value))).run, fridayWeek)).toMatchObject({
        ok: true,
        value: { movements: weekMovements() },
      });
    }
  });

  it("names an answer that is not JSON", async () => {
    const saldo = scripted(() => ({ ok: true, value: { exitCode: 0, stdout: '{"total": 5, "rows": [', stderr: "" } }));

    expect(await readPeriod(saldo.run, fridayWeek)).toEqual({ ok: false, refusal: { problem: "not-json" } });
  });

  it("passes on a refusal of the read with Saldo's code and message", async () => {
    expect(await readPeriod(scripted(() => failed(2, recorded("error-validation.json"))).run, fridayWeek)).toEqual({
      ok: false,
      refusal: {
        problem: "refused",
        code: "VALIDATION_ERROR",
        message: "from is not a real calendar date: 2026-13-01",
      },
    });
  });
});

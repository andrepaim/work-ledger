import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type Bank,
  emptyBank,
  type ImportRequest,
  keptIn,
  kindsOf,
  type Movement,
  type Observation,
  recordImport,
} from "../../src/core/bank.ts";
import { centavos } from "../../src/core/money.ts";
import { perTest } from "../per-test.ts";
import {
  accepted,
  asksFor,
  beforeFacts,
  fridayMovements,
  fridayTransactions,
  pendingCard,
  reading,
  someReading,
} from "./support.ts";

// The invented Friday's week as the bank brings it: read on Saturday, re-read on Monday without the R$ 800,00
// transfer, and re-read on Tuesday with it again. Every identifier, account, text and amount is invented.

const transfer = () => fridayMovements()[0];
const stage = () => fridayMovements()[1];
const bill = () => fridayMovements()[2];
const noRows = { forecast: 0, pending: 0, otherCurrency: 0 };

const saturdayRead = perTest(() =>
  reading("saturday", fridayMovements(), {
    rows: 5,
    leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
  }),
);
const mondayRead = perTest(() =>
  reading("monday", [stage(), bill()], {
    at: "2026-01-12T12:00:00.000Z",
    availableUpTo: "2026-01-12T11:30:00.000000+00:00",
  }),
);
const tuesdayRead = perTest(() =>
  reading("tuesday", fridayMovements(), { at: "2026-01-13T12:00:00.000Z", availableUpTo: undefined }),
);

const imported = (bank: Bank, request: ImportRequest) => accepted(recordImport(bank, request));
const run = (requests: readonly ImportRequest[], bank = emptyBank) => requests.reduce(imported, bank);

const saturday = perTest(() => run([saturdayRead()]));
const monday = perTest(() => run([mondayRead()], saturday()));
const tuesday = perTest(() => run([tuesdayRead()], monday()));

const kept = (movement: Movement, fields: Partial<Observation> = {}): Observation => ({
  movement,
  firstImport: "saturday",
  missingSince: undefined,
  previous: [],
  ...fields,
});

const counts = (fields: Partial<Record<"added" | "changed" | "missing" | "returned", number>>) => ({
  added: 0,
  changed: 0,
  missing: 0,
  returned: 0,
  ...fields,
});

const resultOf = (bank: Bank) => bank.imports.at(-1)?.result;

/** Something only another bank source would carry. The connector knows one source, so it takes a cast to make. */
const elsewhere = "elsewhere" as string as Movement["source"];

describe("keeping a bank read", () => {
  it("starts with no import and no observation", () => {
    expect(emptyBank).toEqual({ imports: [], observations: [], pendingCards: [] });
  });

  it("keeps each of the Friday's movements as an observation, in the order read, first brought by the import", () => {
    expect(saturday().observations).toEqual([kept(transfer()), kept(stage()), kept(bill())]);
  });

  it("records the import with its range, accounts, time, availability, rows read and left out, and what it did", () => {
    expect(saturday().imports).toEqual([
      {
        id: "saturday",
        source: "saldo",
        from: "2026-01-05",
        to: "2026-01-11",
        accounts: [],
        at: "2026-01-10T12:00:00.000Z",
        availableUpTo: "2026-01-10T11:58:41.507112+00:00",
        rows: 5,
        leftOut: { forecast: 0, pending: 1, otherCurrency: 1 },
        result: counts({ added: 3 }),
      },
    ]);
  });

  it("appends each later import, with its own result, and keeps the earlier ones as they were", () => {
    expect(tuesday().imports.map((each) => [each.id, each.availableUpTo, each.result])).toEqual([
      ["saturday", "2026-01-10T11:58:41.507112+00:00", counts({ added: 3 })],
      ["monday", "2026-01-12T11:30:00.000000+00:00", counts({ missing: 1 })],
      ["tuesday", undefined, counts({ returned: 1 })],
    ]);
  });

  it("appends a transaction not seen before after those already kept, first brought by the import that read it", () => {
    const extra = { ...transfer(), transaction: "00000000-0000-4000-8000-000000000106" };
    const bank = imported(saturday(), reading("sunday", [extra, transfer()]));

    expect(bank.observations).toEqual([
      kept(transfer()),
      kept(stage(), { missingSince: "sunday" }),
      kept(bill(), { missingSince: "sunday" }),
      kept(extra, { firstImport: "sunday" }),
    ]);
    expect(resultOf(bank)).toEqual(counts({ added: 1, missing: 2 }));
  });

  it("keeps an import that reads nothing, marking what it no longer brings", () => {
    const bank = imported(saturday(), reading("empty", [], { rows: 0, leftOut: noRows }));

    expect(bank.observations.map((each) => each.missingSince)).toEqual(["empty", "empty", "empty"]);
    expect(resultOf(bank)).toEqual(counts({ missing: 3 }));
  });
});

describe("accept-bank-import-idempotent: importing a range again brings nothing new", () => {
  it("returns the bank as it was when the same import comes again", () => {
    expect(recordImport(saturday(), saturdayRead())).toEqual({ ok: true, value: saturday() });
    expect(accepted(recordImport(tuesday(), mondayRead()))).toBe(tuesday());
  });

  it("returns the bank as it was for an import already recorded, whatever the request now holds", () => {
    const changed = { ...mondayRead(), from: "not a day", movements: [{ ...stage(), amount: centavos(0) }] };

    expect(accepted(recordImport(monday(), changed))).toBe(monday());
  });

  it("leaves every observation as it was when the same reading is imported again, and counts nothing", () => {
    const again = imported(saturday(), { ...saturdayRead(), id: "saturday-again" });

    expect(again.observations).toEqual(saturday().observations);
    expect(again.imports).toHaveLength(2);
    expect(resultOf(again)).toEqual(counts({}));
  });

  it("keeps each transaction once under its source and identifier, however often it is read", () => {
    const bank = run([saturdayRead(), mondayRead(), tuesdayRead(), { ...tuesdayRead(), id: "wednesday" }]);

    expect(bank.observations.map((each) => each.movement.transaction)).toEqual([
      transfer().transaction,
      stage().transaction,
      bill().transaction,
    ]);
  });

  it("keeps the same identifier from another source as another observation", () => {
    const fromElsewhere = { ...transfer(), source: elsewhere };
    const bank = imported(saturday(), reading("other", [fromElsewhere], { source: elsewhere }));

    expect(bank.observations).toEqual([...saturday().observations, kept(fromElsewhere, { firstImport: "other" })]);
  });

  it("leaves a second import of the same reading with nothing to count and the observations as the first left them", () => {
    fc.assert(
      fc.property(fc.array(someReading, { maxLength: 6 }), someReading, (earlier, request) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const first = imported(before, { ...request, id: "first" });
        const second = imported(first, { ...request, id: "second" });

        expect(second.observations).toEqual(first.observations);
        expect(resultOf(second)).toEqual(counts({}));
      }),
    );
  });

  it("holds exactly one observation for each transaction ever read, and never removes one", () => {
    fc.assert(
      fc.property(fc.array(someReading, { maxLength: 10 }), (requests) => {
        let bank = emptyBank;
        const read = new Set<string>();
        for (const [index, request] of requests.entries()) {
          const before = bank.observations.map((each) => each.movement.transaction);
          bank = imported(bank, { ...request, id: `i${index}` });
          for (const movement of request.movements) {
            read.add(movement.transaction);
          }
          const after = bank.observations.map((each) => each.movement.transaction);

          expect(after.slice(0, before.length)).toEqual(before);
          expect(new Set(after).size).toBe(after.length);
          expect(new Set(after)).toEqual(read);
        }
      }),
    );
  });
});

describe("accept-bank-absence-is-marked: a transaction a re-read no longer brings is marked, never removed", () => {
  it("marks the R$ 800,00 missing since Monday's re-read of the week, and keeps it", () => {
    expect(monday().observations).toEqual([kept(transfer(), { missingSince: "monday" }), kept(stage()), kept(bill())]);
    expect(resultOf(monday())).toEqual(counts({ missing: 1 }));
  });

  it("no longer marks it missing when Tuesday's re-read brings it again, and keeps the import that first brought it", () => {
    expect(tuesday().observations).toEqual(saturday().observations);
    expect(resultOf(tuesday())).toEqual(counts({ returned: 1 }));
  });

  it("keeps the import that first found it gone, however many later re-reads also miss it", () => {
    const bank = run(
      [
        { ...mondayRead(), id: "monday-again" },
        { ...mondayRead(), id: "monday-once-more" },
      ],
      monday(),
    );

    expect(bank.observations[0]).toEqual(kept(transfer(), { missingSince: "monday" }));
    expect(bank.imports.slice(1).map((each) => each.result)).toEqual([counts({ missing: 1 }), counts({}), counts({})]);
  });

  it("counts one that returns with different content both as returned and as changed", () => {
    const renamed = { ...transfer(), description: "Reembolso de brita e areia" };
    const bank = imported(monday(), reading("tuesday", [renamed, stage(), bill()]));

    expect(bank.observations[0]).toEqual(kept(renamed, { previous: [transfer()] }));
    expect(resultOf(bank)).toEqual(counts({ changed: 1, returned: 1 }));
  });

  it("leaves untouched an observation before the range, after it, on an account not asked for, or from another source", () => {
    const fromElsewhere = { ...transfer(), source: elsewhere };
    const bank = imported(saturday(), reading("other", [fromElsewhere], { source: elsewhere }));
    const untouched = [
      ["before the range", { from: "2026-01-10", to: "2026-01-11" }],
      ["after the range", { from: "2026-01-05", to: "2026-01-08" }],
      ["on another account", { accounts: ["00000000-0000-4000-8000-0000000000a2"] }],
    ] as const;

    for (const [, scope] of untouched) {
      const after = imported(bank, reading("narrow", [], scope));

      expect(after.observations).toEqual(bank.observations);
      expect(resultOf(after)).toEqual(counts({}));
    }
    const all = imported(bank, reading("week", []));

    expect(all.observations.map((each) => each.missingSince)).toEqual(["week", "week", "week", undefined]);
  });

  it("marks what is in the range on the first day and on the last, on an account asked for", () => {
    const first = { ...transfer(), transaction: "first-day", date: "2026-01-05T00:00:00.000Z" };
    const last = { ...transfer(), transaction: "last-day", date: "2026-01-11T23:59:59.999Z" };
    const bank = imported(emptyBank, reading("week", [first, last]));
    const after = imported(bank, reading("again", [], { accounts: [transfer().account, "another"] }));

    expect(after.observations.map((each) => each.missingSince)).toEqual(["again", "again"]);
  });

  it("marks an observation in the range of an import missing exactly when the reading did not bring it", () => {
    fc.assert(
      fc.property(fc.array(someReading, { maxLength: 6 }), someReading, (earlier, request) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const after = imported(before, { ...request, id: "last" });
        const brought = new Set(request.movements.map((movement) => movement.transaction));

        for (const observation of after.observations) {
          const was = before.observations.find(
            (each) => each.movement.transaction === observation.movement.transaction,
          );
          if (brought.has(observation.movement.transaction)) {
            expect(observation.missingSince).toBeUndefined();
          } else if (asksFor(request, observation.movement)) {
            expect(observation.missingSince).toBe(was?.missingSince ?? "last");
          } else {
            expect(observation).toEqual(was);
          }
        }
      }),
    );
  });

  it("counts what each import did from how the observations moved", () => {
    fc.assert(
      fc.property(fc.array(someReading, { maxLength: 6 }), someReading, (earlier, request) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const after = imported(before, { ...request, id: "last" });
        const pairs = before.observations.map((was, index) => [was, after.observations[index]] as const);

        expect(resultOf(after)).toEqual({
          added: after.observations.length - before.observations.length,
          changed: pairs.filter(([was, now]) => now?.previous.length !== was.previous.length).length,
          missing: pairs.filter(([was, now]) => was.missingSince === undefined && now?.missingSince === "last").length,
          returned: pairs.filter(([was, now]) => was.missingSince !== undefined && now?.missingSince === undefined)
            .length,
        });
      }),
    );
  });
});

describe("accept-bank-change-keeps-history: a transaction that comes again with other content keeps the earlier", () => {
  it.each<[string, () => Partial<Movement>]>([
    ["account", () => ({ account: "00000000-0000-4000-8000-0000000000a2" })],
    ["date", () => ({ date: "2026-01-09T17:40:02.051Z" })],
    ["amount", () => ({ amount: centavos(800_01) })],
    ["direction", () => ({ direction: "out" })],
    ["description", () => ({ description: "Reembolso de brita e areia" })],
    ["bank description", () => ({ bankDescription: "PIX RECEBIDO" })],
    ["counterparty", () => ({ counterparty: undefined })],
    ["kind of account", () => ({ accountKind: "card" })],
    ["rail", () => ({ rail: "TED" })],
    ["rail, now not given", () => ({ rail: undefined })],
    ["classification", () => ({ classification: "internal_transfer" })],
    ["classification, now not given", () => ({ classification: undefined })],
  ])("takes the new content when the %s differs, and keeps the earlier one", (_field, change) => {
    const changed = { ...transfer(), ...change() };
    const bank = imported(saturday(), reading("sunday", [changed, stage(), bill()]));

    expect(bank.observations).toEqual([kept(changed, { previous: [transfer()] }), kept(stage()), kept(bill())]);
    expect(resultOf(bank)).toEqual(counts({ changed: 1 }));
  });

  it("keeps every earlier content, oldest first, and leaves alone the observations whose content is the same", () => {
    const renamed = { ...stage(), description: "Etapa 1" };
    const restored = { ...stage(), description: "Etapa 1 da cozinha", counterparty: undefined };
    const bank = run(
      [reading("sunday", [transfer(), renamed, bill()]), reading("monday", [transfer(), restored, bill()])],
      saturday(),
    );

    expect(bank.observations).toEqual([
      kept(transfer()),
      kept(restored, { previous: [stage(), renamed] }),
      kept(bill()),
    ]);
  });

  it("keeps the earlier content of one a narrower re-read brings changed, and marks the rest of that range", () => {
    const moved = { ...transfer(), amount: centavos(80_00) };
    const bank = imported(monday(), reading("narrow", [moved], { from: "2026-01-09", to: "2026-01-09" }));

    expect(bank.observations[0]).toEqual(kept(moved, { previous: [transfer()] }));
    expect(resultOf(bank)).toEqual(counts({ changed: 1, returned: 1, missing: 2 }));
  });
});

describe("accept-bank-facts-kept: a movement keeps its kind of account, rail and classification, and one kept before them takes them as a change", () => {
  it("keeps each movement with the kind of its account, its rail and its classification as read", () => {
    expect(
      saturday().observations.map(({ movement }) => [movement.accountKind, movement.rail, movement.classification]),
    ).toEqual([
      ["bank", "PIX", "income"],
      ["bank", "PIX", "income"],
      ["bank", "BOLETO", "expense"],
    ]);
  });

  it("takes them from the next import that brings one kept before them, keeping the earlier content without them", () => {
    const before = run([reading("saturday", fridayMovements().map(beforeFacts), { rows: 5 })]);
    const bank = imported(before, reading("sunday", fridayMovements()));

    expect(bank.observations).toEqual([
      kept(transfer(), { previous: [beforeFacts(transfer())] }),
      kept(stage(), { previous: [beforeFacts(stage())] }),
      kept(bill(), { previous: [beforeFacts(bill())] }),
    ]);
    expect(resultOf(bank)).toEqual(counts({ changed: 3 }));
  });

  it("changes nothing when one kept without them comes again without them", () => {
    const before = run([reading("saturday", [beforeFacts(transfer())])]);
    const bank = imported(before, reading("sunday", [beforeFacts(transfer())]));

    expect(bank.observations).toEqual(before.observations);
    expect(resultOf(bank)).toEqual(counts({}));
  });
});

describe("accept-bank-facts-told: the movements kept of a range, counted by kind of account and by classification", () => {
  const facts = (accountKind: Movement["accountKind"], classification: string | undefined, transaction: string) => ({
    ...transfer(),
    transaction,
    accountKind,
    classification,
  });

  it("counts the movements on bank accounts, on cards and of a kind not known yet", () => {
    const movements = [
      facts("bank", "income", "a"),
      facts("card", "expense", "b"),
      facts("bank", "expense", "c"),
      facts(undefined, undefined, "d"),
      facts("card", "expense", "e"),
      facts("card", "expense", "f"),
    ];

    expect(kindsOf(movements)).toEqual({ bank: 2, card: 3, kindNotKnown: 1, notIncomeOrExpense: 0 });
  });

  it("counts those the source takes for something other than income or expense, and not those it does not classify", () => {
    const movements = [
      facts("bank", "income", "a"),
      facts("bank", "expense", "b"),
      facts("bank", "internal_transfer", "c"),
      facts("card", "debt_payment", "d"),
      facts("bank", undefined, "e"),
      facts("bank", "", "f"),
      facts("bank", "Income", "g"),
    ];

    expect(kindsOf(movements).notIncomeOrExpense).toBe(4);
  });

  it("counts nothing of no movement", () => {
    expect(kindsOf([])).toEqual({ bank: 0, card: 0, kindNotKnown: 0, notIncomeOrExpense: 0 });
  });

  it("counts every movement once by the kind of its account, and the rest by a plain filter", () => {
    fc.assert(
      fc.property(someReading, ({ movements }) => {
        const counted = kindsOf(movements);
        const unclassified = new Set([undefined, "income", "expense"]);

        expect(counted.bank + counted.card + counted.kindNotKnown).toBe(movements.length);
        expect(counted.notIncomeOrExpense).toBe(
          movements.filter((each) => !unclassified.has(each.classification)).length,
        );
      }),
    );
  });

  it("takes the movements kept of a range: from its source, on its days and accounts, that the bank still brings", () => {
    const fromElsewhere = { ...transfer(), source: elsewhere, transaction: "elsewhere" };
    const bank = run([reading("other", [fromElsewhere], { source: elsewhere }), mondayRead()], saturday());

    expect(keptIn(bank.observations, mondayRead())).toEqual([stage(), bill()]);
    expect(keptIn(bank.observations, { ...mondayRead(), from: "2026-01-10" })).toEqual([]);
    expect(keptIn(bank.observations, { ...mondayRead(), accounts: ["00000000-0000-4000-8000-0000000000a2"] })).toEqual(
      [],
    );
    expect(keptIn(bank.observations, { ...mondayRead(), source: elsewhere })).toEqual([fromElsewhere]);
    expect(keptIn(tuesday().observations, tuesdayRead())).toEqual(fridayMovements());
  });

  it("takes exactly the movements the latest import of a range brought, in the order kept", () => {
    fc.assert(
      fc.property(fc.array(someReading, { maxLength: 6 }), someReading, (earlier, request) => {
        const before = run(earlier.map((each, index) => ({ ...each, id: `i${index}` })));
        const after = imported(before, { ...request, id: "last" });
        const brought = new Set(request.movements.map((movement) => movement.transaction));

        expect(keptIn(after.observations, request).map((movement) => movement.transaction)).toEqual(
          after.observations.map((each) => each.movement.transaction).filter((each) => brought.has(each)),
        );
      }),
    );
  });
});

describe("accept-bank-import-consistent: an import that does not hold together is refused and changes nothing", () => {
  const refusal = (request: Partial<ImportRequest>) =>
    recordImport(saturday(), { ...reading("sunday", fridayMovements()), ...request });
  const only = (movement: Partial<Movement>) => ({ movements: [{ ...transfer(), ...movement }] });

  it.each<[string, () => Partial<ImportRequest>, unknown]>([
    ["a first day that is not a day", () => ({ from: "2026-1-05" }), { reason: "malformed-day", field: "from" }],
    [
      "a first day with something before it",
      () => ({ from: "x2026-01-05" }),
      { reason: "malformed-day", field: "from" },
    ],
    [
      "a first day with something after it",
      () => ({ from: "2026-01-05x" }),
      { reason: "malformed-day", field: "from" },
    ],
    [
      "a first day with a time",
      () => ({ from: "2026-01-05T00:00:00.000Z" }),
      { reason: "malformed-day", field: "from" },
    ],
    ["a last day that is not a day", () => ({ to: "11/01/2026" }), { reason: "malformed-day", field: "to" }],
    ["a last day with something before it", () => ({ to: " 2026-01-11" }), { reason: "malformed-day", field: "to" }],
    ["a last day with something after it", () => ({ to: "2026-01-11 " }), { reason: "malformed-day", field: "to" }],
    ["a range that ends before it starts", () => ({ from: "2026-01-12" }), { reason: "range-reversed" }],
    [
      "a date with no time",
      () => only({ date: "2026-01-09" }),
      { reason: "malformed-date", transaction: fridayTransactions.transfer },
    ],
    [
      "a date in seconds",
      () => only({ date: "2026-01-09T17:40:01Z" }),
      { reason: "malformed-date", transaction: fridayTransactions.transfer },
    ],
    [
      "a date with an offset",
      () => only({ date: "2026-01-09T14:40:01.051-03:00" }),
      { reason: "malformed-date", transaction: fridayTransactions.transfer },
    ],
    [
      "a date with something before it",
      () => only({ date: "x2026-01-09T17:40:01.051Z" }),
      { reason: "malformed-date", transaction: fridayTransactions.transfer },
    ],
    [
      "a date with something after it",
      () => only({ date: "2026-01-09T17:40:01.051Zx" }),
      { reason: "malformed-date", transaction: fridayTransactions.transfer },
    ],
    [
      "a movement on the day before the range",
      () => only({ date: "2026-01-04T23:59:59.999Z" }),
      { reason: "outside-range", transaction: fridayTransactions.transfer },
    ],
    [
      "a movement on the day after the range",
      () => only({ date: "2026-01-12T00:00:00.000Z" }),
      { reason: "outside-range", transaction: fridayTransactions.transfer },
    ],
    [
      "a movement on an account not asked for",
      () => ({ ...only({}), accounts: ["00000000-0000-4000-8000-0000000000a2"] }),
      { reason: "outside-accounts", transaction: fridayTransactions.transfer },
    ],
    [
      "a movement from another source",
      () => only({ source: elsewhere }),
      { reason: "other-source", transaction: fridayTransactions.transfer },
    ],
    [
      "the same transaction twice",
      () => ({ movements: [transfer(), stage(), { ...transfer(), amount: centavos(1) }] }),
      { reason: "repeated-transaction", transaction: fridayTransactions.transfer },
    ],
    [
      "an amount of zero",
      () => only({ amount: centavos(0) }),
      { reason: "amount-not-positive", transaction: fridayTransactions.transfer },
    ],
    [
      "a negative amount",
      () => only({ amount: centavos(-800_00) }),
      { reason: "amount-not-positive", transaction: fridayTransactions.transfer },
    ],
  ])("refuses %s", (_what, request, reason) => {
    expect(refusal(request())).toEqual({ ok: false, refusal: reason });
  });

  it("names the first movement at fault, after the ones that hold", () => {
    const late = { ...bill(), date: "2026-01-12T09:00:00.000Z" };

    expect(refusal({ movements: [transfer(), stage(), late] })).toEqual({
      ok: false,
      refusal: { reason: "outside-range", transaction: bill().transaction },
    });
  });

  it("accepts a range of one day, and movements on the first and last day of a range, on the accounts asked for", () => {
    const first = { ...transfer(), transaction: "first-day", date: "2026-01-05T00:00:00.000Z" };
    const last = { ...transfer(), transaction: "last-day", date: "2026-01-11T23:59:59.999Z" };
    const accounts = ["00000000-0000-4000-8000-0000000000a2", transfer().account];

    expect(refusal({ from: "2026-01-09", to: "2026-01-09" }).ok).toBe(true);
    expect(refusal({ movements: [first, last], accounts }).ok).toBe(true);
  });

  it("refuses a reading with one movement out of place, whatever the rest holds", () => {
    fc.assert(
      fc.property(someReading, fc.nat(), (request, at) => {
        const misplaced = { ...transfer(), transaction: "misplaced", date: "2027-01-01T00:00:00.000Z" };
        const movements = [...request.movements];
        movements.splice(at % (movements.length + 1), 0, misplaced);

        expect(recordImport(saturday(), { ...request, id: "bad", movements })).toEqual({
          ok: false,
          refusal: { reason: "outside-range", transaction: "misplaced" },
        });
      }),
    );
  });
});

describe("accept-pending-cards: pending purchases have their own observation history", () => {
  const pending = (id: string, ...pendingCards: Movement[]) => reading(id, [], { pendingCards });
  it("keeps reimports idempotent and records corrections, disappearance and reappearance only in scope", () => {
    const card = pendingCard();
    const changed = { ...card, description: "Materials", amount: centavos(254_90) };
    const first = imported(emptyBank, pending("saturday", card));
    expect(first.pendingCards).toEqual([kept(card)]);
    expect(first.observations).toEqual([]);
    expect(resultOf(first)).toEqual(counts({}));
    expect(imported(first, pending("saturday", changed))).toEqual(first);
    const same = run(
      [
        pending("again", card),
        reading("other-account", [], { accounts: ["other"] }),
        reading("other-day", [], { from: "2026-01-07" }),
      ],
      first,
    );
    expect(same.pendingCards).toEqual(first.pendingCards);
    const next = imported(same, pending("monday", changed));
    expect(next.pendingCards).toEqual([kept(changed, { previous: [card] })]);
    const gone = run([pending("tuesday"), pending("wednesday")], next);
    expect(gone.pendingCards).toEqual([kept(changed, { previous: [card], missingSince: "tuesday" })]);
    expect(imported(gone, pending("returned", changed)).pendingCards).toEqual(next.pendingCards);
  });

  it("tracks a posting under a new id, keeping the absent authorization as history", () => {
    const card = pendingCard();
    const posted = { ...card, transaction: "new-id" };
    const bank = run([pending("saturday", card), reading("posted", [posted])]);
    expect(bank.pendingCards).toEqual([kept(card, { missingSince: "posted" })]);
    expect(bank.observations).toEqual([kept(posted, { firstImport: "posted" })]);
    expect(resultOf(bank)).toEqual(counts({ added: 1 }));
  });

  it("changes state exactly once when an id moves to another day outside the scope, in either direction", () => {
    const card = pendingCard();
    const later = { ...card, date: "2026-01-09T20:00:00.000Z", amount: centavos(151_00) };
    const other = { ...card, transaction: "unrelated" };
    const posted = run([pending("saturday", card, other), reading("posted", [later], { from: "2026-01-09" })]);
    expect(posted.pendingCards).toEqual([kept(card, { missingSince: "posted" }), kept(other)]);
    expect(posted.observations).toEqual([kept(later, { firstImport: "posted" })]);
    const reverted = imported(posted, { ...pending("unposted", card), to: "2026-01-06" });
    expect(reverted.observations).toEqual([kept(later, { firstImport: "posted", missingSince: "unposted" })]);
    expect(reverted.pendingCards).toEqual([kept(card), kept(other, { missingSince: "unposted" })]);
  });

  it("refuses an id appearing both posted and pending", () => {
    const row = pendingCard();
    expect(recordImport(emptyBank, reading("both", [row], { pendingCards: [row] }))).toEqual({
      ok: false,
      refusal: { reason: "repeated-transaction", transaction: row.transaction },
    });
  });

  it.each<[Partial<Movement>, string]>([
    [{ accountKind: "bank" }, "not-card-purchase"],
    [{ direction: "in" }, "not-card-purchase"],
    [{ accountKind: undefined }, "not-card-purchase"],
    [{ date: "2026-01-01T12:00:00.000Z" }, "outside-range"],
    [{ date: "Jan 9" }, "malformed-date"],
  ])("refuses an invalid pending row %j", (fields, reason) => {
    const row = { ...pendingCard(), ...fields };
    expect(recordImport(emptyBank, pending("bad", row))).toEqual({
      ok: false,
      refusal: { reason, transaction: row.transaction },
    });
  });
});

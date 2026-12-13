import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Bank, emptyBank, type ImportRequest, keptIn, type Movement, recordImport } from "../../src/core/bank.ts";
import { jobTimeZone, type Period } from "../../src/core/days.ts";
import { centavos } from "../../src/core/money.ts";
import { bankReach, moneyMoved, ownOf } from "../../src/core/money-moved.ts";
import { perTest } from "../per-test.ts";
import {
  accepted,
  beforeFacts,
  fridayMovements,
  fridayTransactions,
  nothingSaid,
  reading,
  saturdayMovements,
  saturdayTransactions,
  weekMovements,
} from "./support.ts";

// The invented Friday's week as the bank brings it, with a few more invented movements for the cases it lacks: the
// card's side of the bill, money put into an investment, and a transfer received late on the Friday evening in São
// Paulo, which is already the Saturday in UTC. Every identifier, account, text and amount is invented.

/** Rails and classifications to try: the five cases, others, and near misses of them. */
const rails = ["RESGATE_APLIC_FINANCEIRA", "PAGAMENTO_FATURA", "PIX", "pagamento_fatura", "", undefined];
const classifications = [
  "debt_payment",
  "internal_transfer",
  "investment",
  "income",
  "expense",
  "Investment",
  undefined,
];

const zeros = { in: centavos(0), out: centavos(0), movements: 0 };

/** An invented movement on the bank account, received by PIX as income, unless `fields` says otherwise. */
const invented = (transaction: string, fields: Partial<Movement> = {}): Movement => ({
  source: "saldo",
  transaction,
  account: "00000000-0000-4000-8000-0000000000a1",
  date: "2026-01-10T12:00:00.000Z",
  amount: centavos(100_00),
  direction: "in",
  description: "Movimento inventado",
  bankDescription: "MOVIMENTO INVENTADO",
  counterparty: undefined,
  accountKind: "bank",
  rail: "PIX",
  classification: "income",
  ...fields,
});

/** The R$ 300,00 of the bill as the card's account shows it: money in, said by the rail, not classified. */
const cardSide = () =>
  invented("00000000-0000-4000-8000-000000000120", {
    account: "00000000-0000-4000-8000-0000000000a2",
    date: "2026-01-10T08:46:00.000Z",
    amount: centavos(300_00),
    accountKind: "card",
    rail: "PAGAMENTO_FATURA",
    classification: undefined,
  });

/** R$ 2.000,00 put into an investment, whose rail the bank does not name. */
const invested = () =>
  invented("00000000-0000-4000-8000-000000000121", {
    date: "2026-01-10T09:10:00.000Z",
    amount: centavos(2_000_00),
    direction: "out",
    rail: undefined,
    classification: "investment",
  });

/** R$ 150,00 received at 22:30 of the Friday in São Paulo, 01:30 of the Saturday in UTC. */
const lateFriday = () =>
  invented("00000000-0000-4000-8000-000000000122", { date: "2026-01-10T01:30:00.000Z", amount: centavos(150_00) });

const imported = (bank: Bank, request: ImportRequest) => accepted(recordImport(bank, request));

/** A bank that kept `movements`, read in one import of the Friday's week. */
const bankOf = (movements: readonly Movement[]) => imported(emptyBank, reading("saturday", movements));

const week = perTest(() => bankOf(weekMovements()));

const transactionsOf = (bank: Bank, period: Period | undefined) =>
  moneyMoved(bank, period, jobTimeZone, nothingSaid).rows.map((row) => row.movement.transaction);

describe("accept-money-own-accounts: what moves between the owner's own accounts counts as neither in nor out", () => {
  it("tells the invented Saturday's redemption and card bill by the rail, and its transfer by the classification", () => {
    const [redemption, cardBill, toSavings, fuel] = saturdayMovements();

    expect(ownOf(redemption, nothingSaid)).toEqual({ why: "redemption", saidBy: "rail" });
    expect(ownOf(cardBill, nothingSaid)).toEqual({ why: "card-bill", saidBy: "rail" });
    expect(ownOf(toSavings, nothingSaid)).toEqual({ why: "transfer", saidBy: "classification" });
    expect(ownOf(fuel, nothingSaid)).toBeUndefined();
  });

  it("looks at the rail before the classification: the bill paid from the bank account is said by its rail", () => {
    const cardBill = saturdayMovements()[1];

    expect(cardBill.classification).toBe("debt_payment");
    expect(ownOf(cardBill, nothingSaid)).toEqual({ why: "card-bill", saidBy: "rail" });
    expect(ownOf({ ...cardBill, rail: "PIX" }, nothingSaid)).toEqual({ why: "card-bill", saidBy: "classification" });
    expect(ownOf({ ...cardBill, rail: undefined }, nothingSaid)).toEqual({
      why: "card-bill",
      saidBy: "classification",
    });
  });

  it("tells the card's side of a bill by its rail and money put into an investment by its classification", () => {
    expect(ownOf(cardSide(), nothingSaid)).toEqual({ why: "card-bill", saidBy: "rail" });
    expect(ownOf(invested(), nothingSaid)).toEqual({ why: "investment", saidBy: "classification" });
  });

  it("counts the rest: the Friday's income and bill, a purchase on a card, and movements whose facts are not known", () => {
    for (const movement of fridayMovements()) {
      expect(ownOf(movement, nothingSaid)).toBeUndefined();
    }
    expect(ownOf(saturdayMovements()[3], nothingSaid)).toBeUndefined();
    for (const movement of [...weekMovements(), cardSide(), invested()]) {
      expect(ownOf(beforeFacts(movement), nothingSaid)).toBeUndefined();
    }
  });

  it.each([
    ["the redemption's rail in lower case", { rail: "resgate_aplic_financeira" }],
    ["the bill's rail after a space", { rail: " PAGAMENTO_FATURA" }],
    ["the bill's rail before a space", { rail: "PAGAMENTO_FATURA " }],
    ["the bill's classification with a hyphen", { classification: "debt-payment" }],
    ["the transfer's classification capitalised", { classification: "Internal_transfer" }],
    ["the transfer's classification before a space", { classification: "internal_transfer " }],
    ["the investment's classification in upper case", { classification: "INVESTMENT" }],
    ["the redemption's rail as the classification", { classification: "RESGATE_APLIC_FINANCEIRA" }],
    ["the bill's rail as the classification", { classification: "PAGAMENTO_FATURA" }],
    ["the transfer's classification as the rail", { rail: "internal_transfer" }],
    ["the bill's classification as the rail", { rail: "debt_payment" }],
    ["the investment's classification as the rail", { rail: "investment" }],
    ["an empty rail and classification", { rail: "", classification: "" }],
  ] as const)("matches the source's text exactly, so %s counts", (_what, fields) => {
    expect(ownOf(invented("t", fields), nothingSaid)).toBeUndefined();
  });

  /** The five cases, in the order they are looked at. */
  const cases = [
    { field: "rail", text: "RESGATE_APLIC_FINANCEIRA", why: "redemption" },
    { field: "rail", text: "PAGAMENTO_FATURA", why: "card-bill" },
    { field: "classification", text: "debt_payment", why: "card-bill" },
    { field: "classification", text: "internal_transfer", why: "transfer" },
    { field: "classification", text: "investment", why: "investment" },
  ] as const;

  it("takes the first of the five cases that holds, in their order, and counts a movement for which none holds", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...rails),
        fc.constantFrom(...classifications),
        fc.constantFrom("bank" as const, "card" as const, undefined),
        fc.constantFrom("in" as const, "out" as const),
        (rail, classification, accountKind, direction) => {
          const movement = invented("t", { rail, classification, accountKind, direction });
          const first = cases.find(({ field, text }) => movement[field] === text);

          expect(ownOf(movement, nothingSaid)).toEqual(
            first === undefined ? undefined : { why: first.why, saidBy: first.field },
          );
          if (rail === "RESGATE_APLIC_FINANCEIRA" || rail === "PAGAMENTO_FATURA") {
            expect(ownOf(movement, nothingSaid)?.saidBy).toBe("rail");
          }
        },
      ),
    );
  });
});

describe("accept-money-moved-in-period: the money that moved in a period", () => {
  it("lists the invented week newest first, each on its day in São Paulo, with what moved between the owner's accounts kept apart", () => {
    const moved = moneyMoved(week(), undefined, jobTimeZone, nothingSaid);
    const { transfer, stage, bill } = fridayTransactions;
    const { redemption, cardBill, toSavings, fuel } = saturdayTransactions;

    expect(
      moved.rows.map(({ movement, day, own }) => [movement.transaction, day, own && "why" in own ? own.why : own]),
    ).toEqual([
      [fuel, "2026-01-10", undefined],
      [toSavings, "2026-01-10", "transfer"],
      [cardBill, "2026-01-10", "card-bill"],
      [redemption, "2026-01-10", "redemption"],
      [bill, "2026-01-09", undefined],
      [stage, "2026-01-09", undefined],
      [transfer, "2026-01-09", undefined],
    ]);
    expect(moved.rows.map((row) => row.movement)).toEqual(
      [...weekMovements()].sort((left, right) => Date.parse(right.date) - Date.parse(left.date)),
    );
    expect(moved.counted).toEqual({ in: centavos(5_800_00), out: centavos(134_90), movements: 4 });
    expect(moved.own).toEqual({ in: centavos(1_000_00), out: centavos(800_00), movements: 3 });
  });

  it("counts the Friday alone, and the Saturday alone with its purchase on the card as money out on its day", () => {
    const friday = moneyMoved(week(), { from: "2026-01-09", to: "2026-01-09" }, jobTimeZone, nothingSaid);
    const saturday = moneyMoved(week(), { from: "2026-01-10", to: "2026-01-10" }, jobTimeZone, nothingSaid);

    expect(friday.counted).toEqual({ in: centavos(5_800_00), out: centavos(89_90), movements: 3 });
    expect(friday.own).toEqual(zeros);
    expect(saturday.counted).toEqual({ in: centavos(0), out: centavos(45_00), movements: 1 });
    expect(saturday.own).toEqual({ in: centavos(1_000_00), out: centavos(800_00), movements: 3 });
  });

  it("includes both ends of the period", () => {
    const friday = Object.values(fridayTransactions).reverse();
    const saturday = Object.values(saturdayTransactions).reverse();

    expect(transactionsOf(week(), { from: "2026-01-09", to: "2026-01-10" })).toEqual([...saturday, ...friday]);
    expect(transactionsOf(week(), { from: "2026-01-08", to: "2026-01-09" })).toEqual(friday);
    expect(transactionsOf(week(), { from: "2026-01-10", to: "2026-01-11" })).toEqual(saturday);
    expect(transactionsOf(week(), { from: "2026-01-11", to: "2026-01-31" })).toEqual([]);
    expect(transactionsOf(week(), { from: "2025-12-01", to: "2026-01-08" })).toEqual([]);
  });

  it("puts a movement late in the evening in São Paulo on its São Paulo day, where the import's scope puts it on its UTC day", () => {
    const bank = bankOf([...weekMovements(), lateFriday()]);
    const late = lateFriday().transaction;

    expect(moneyMoved(bank, { from: "2026-01-09", to: "2026-01-09" }, jobTimeZone, nothingSaid).rows[0]).toEqual({
      movement: lateFriday(),
      day: "2026-01-09",
      own: undefined,
    });
    expect(transactionsOf(bank, { from: "2026-01-10", to: "2026-01-10" })).not.toContain(late);
    expect(
      keptIn(bank.observations, { source: "saldo", from: "2026-01-10", to: "2026-01-10", accounts: [] }),
    ).toContainEqual(lateFriday());
  });

  it("reads the day of the bank's instants, which carry milliseconds, in the zone given", () => {
    const lastOfFriday = invented("last", { date: "2026-01-10T02:59:59.999Z" });
    const firstOfSaturday = invented("first", { date: "2026-01-10T03:00:00.000Z" });
    const bank = bankOf([lastOfFriday, firstOfSaturday]);

    expect(moneyMoved(bank, undefined, jobTimeZone, nothingSaid).rows.map((row) => row.day)).toEqual([
      "2026-01-10",
      "2026-01-09",
    ]);
    expect(moneyMoved(bank, undefined, "UTC", nothingSaid).rows.map((row) => row.day)).toEqual([
      "2026-01-10",
      "2026-01-10",
    ]);
    expect(moneyMoved(week(), undefined, "Asia/Kolkata", nothingSaid).rows.map((row) => row.day)).toEqual([
      "2026-01-10",
      "2026-01-10",
      "2026-01-10",
      "2026-01-10",
      "2026-01-10",
      "2026-01-09",
      "2026-01-09",
    ]);
  });

  it("leaves out what the bank no longer brings, and takes it again when it comes back", () => {
    const withoutStage = weekMovements().filter((each) => each.transaction !== fridayTransactions.stage);
    const monday = imported(week(), reading("monday", withoutStage, { at: "2026-01-12T12:00:00.000Z" }));
    const tuesday = imported(monday, reading("tuesday", weekMovements(), { at: "2026-01-13T12:00:00.000Z" }));

    expect(transactionsOf(monday, undefined)).not.toContain(fridayTransactions.stage);
    expect(moneyMoved(monday, undefined, jobTimeZone, nothingSaid).counted).toEqual({
      in: centavos(800_00),
      out: centavos(134_90),
      movements: 3,
    });
    expect(moneyMoved(tuesday, undefined, jobTimeZone, nothingSaid)).toEqual(
      moneyMoved(week(), undefined, jobTimeZone, nothingSaid),
    );
  });

  it("keeps movements of the same instant in the order they are kept", () => {
    const at = (transaction: string, date: string) => invented(transaction, { date });
    const bank = bankOf([
      at("a", "2026-01-09T12:00:00.000Z"),
      at("b", "2026-01-09T12:00:00.000Z"),
      at("c", "2026-01-09T12:00:00.001Z"),
      at("d", "2026-01-09T12:00:00.000Z"),
      at("e", "2026-01-09T11:59:59.999Z"),
    ]);

    expect(transactionsOf(bank, undefined)).toEqual(["c", "a", "b", "d", "e"]);
  });

  it("counts a purchase on a card as money out, and every movement whose facts are not known, in or out", () => {
    const moved = moneyMoved(bankOf(weekMovements().map(beforeFacts)), undefined, jobTimeZone, nothingSaid);

    expect(moved.counted).toEqual({ in: centavos(6_800_00), out: centavos(934_90), movements: 7 });
    expect(moved.own).toEqual(zeros);
  });

  it("keeps the card's side of the bill and money put into an investment apart", () => {
    const moved = moneyMoved(bankOf([...weekMovements(), cardSide(), invested()]), undefined, jobTimeZone, nothingSaid);

    expect(moved.counted).toEqual({ in: centavos(5_800_00), out: centavos(134_90), movements: 4 });
    expect(moved.own).toEqual({ in: centavos(1_300_00), out: centavos(2_800_00), movements: 5 });
  });

  it.each([
    ["ends before it starts", { from: "2026-01-10", to: "2026-01-09" }],
    ["starts on a day that is not one", { from: "2026-01-00", to: "2026-01-31" }],
    ["ends on a day that is not one", { from: "2026-01-01", to: "2026-01-32" }],
    ["starts on a day written otherwise", { from: "2026-1-09", to: "2026-01-10" }],
    ["ends on a day written otherwise", { from: "2026-01-09", to: "2026-01-10T23:59:59.999Z" }],
  ])("gives no row and zeros for a period that %s", (_what, period) => {
    expect(moneyMoved(week(), period, jobTimeZone, nothingSaid)).toEqual({ rows: [], counted: zeros, own: zeros });
  });

  it("gives no row and zeros for a bank that kept nothing", () => {
    expect(moneyMoved(emptyBank, undefined, jobTimeZone, nothingSaid)).toEqual({
      rows: [],
      counted: zeros,
      own: zeros,
    });
  });

  /** The day of an instant in São Paulo, by `Intl`. */
  const saoPauloDay = (instant: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: jobTimeZone }).format(Date.parse(instant));

  const firstTime = Date.UTC(2026, 0, 4, 0, 0, 0);
  const days = ["2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"];

  /** A bank of up to twelve movements kept over five days, each at any millisecond, some missing. */
  const someBank: fc.Arbitrary<Bank> = fc
    .array(
      fc.record({
        // Instants repeat often, so that movements of the same instant come up.
        time: fc.oneof(
          fc.integer({ min: firstTime, max: firstTime + 5 * 86_400_000 }),
          fc.constantFrom(firstTime + 3 * 3_600_000, firstTime + 27 * 3_600_000 - 1),
        ),
        amount: fc.integer({ min: 1, max: 10_000_000 }).map(centavos),
        direction: fc.constantFrom("in" as const, "out" as const),
        accountKind: fc.constantFrom("bank" as const, "card" as const, undefined),
        rail: fc.constantFrom(...rails),
        classification: fc.constantFrom(...classifications),
        missing: fc.boolean(),
      }),
      { maxLength: 12 },
    )
    .map((drawn) => ({
      imports: [],
      pendingCards: [],
      observations: drawn.map(({ time, missing, ...fields }, index) => ({
        movement: invented(`t${index}`, { date: new Date(time).toISOString(), ...fields }),
        firstImport: "first",
        missingSince: missing ? "later" : undefined,
        previous: [],
      })),
    }));

  const somePeriod: fc.Arbitrary<Period> = fc
    .tuple(fc.nat(days.length - 1), fc.nat(days.length - 1))
    .map(([first, last]) => ({
      from: days[Math.min(first, last)] as string,
      to: days[Math.max(first, last)] as string,
    }));

  it("lists every movement the bank still brings whose São Paulo day is in the period, each once, with its day and what it is", () => {
    fc.assert(
      fc.property(someBank, fc.option(somePeriod, { nil: undefined }), (bank, period) => {
        const moved = moneyMoved(bank, period, jobTimeZone, nothingSaid);
        const expected = bank.observations
          .filter(({ missingSince }) => missingSince === undefined)
          .map(({ movement }) => movement)
          .filter((movement) => {
            const day = saoPauloDay(movement.date);
            return period === undefined || (period.from <= day && day <= period.to);
          });

        expect(moved.rows.map((row) => row.movement.transaction).sort()).toEqual(
          expected.map((movement) => movement.transaction).sort(),
        );
        for (const row of moved.rows) {
          expect(row.day).toBe(saoPauloDay(row.movement.date));
          expect(row.own).toEqual(ownOf(row.movement, nothingSaid));
        }
      }),
      { numRuns: 300 },
    );
  });

  it("puts each movement in exactly one of the two totals, which add up to the plain sums by direction, in whole centavos", () => {
    fc.assert(
      fc.property(someBank, fc.option(somePeriod, { nil: undefined }), (bank, period) => {
        const { rows, counted, own } = moneyMoved(bank, period, jobTimeZone, nothingSaid);
        const total = (direction: Movement["direction"], which: (row: (typeof rows)[number]) => boolean) =>
          rows
            .filter((row) => row.movement.direction === direction && which(row))
            .reduce((sum, row) => sum + row.movement.amount, 0);
        const all = () => true;
        const isCounted = (row: (typeof rows)[number]) => row.own === undefined;
        const isOwn = (row: (typeof rows)[number]) => row.own !== undefined;

        expect(counted.movements + own.movements).toBe(rows.length);
        expect(counted.movements).toBe(rows.filter(isCounted).length);
        expect(counted).toEqual({
          in: total("in", isCounted),
          out: total("out", isCounted),
          movements: counted.movements,
        });
        expect(own).toEqual({ in: total("in", isOwn), out: total("out", isOwn), movements: own.movements });
        expect(counted.in + own.in).toBe(total("in", all));
        expect(counted.out + own.out).toBe(total("out", all));
        for (const value of [counted.in, counted.out, own.in, own.out]) {
          expect(Number.isSafeInteger(value)).toBe(true);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("never loses a row when the period is widened, and loses none of a period when given none", () => {
    fc.assert(
      fc.property(someBank, somePeriod, fc.nat(3), fc.nat(3), (bank, period, before, after) => {
        const index = (day: string) => days.indexOf(day);
        const wider = {
          from: days[Math.max(index(period.from) - before, 0)] as string,
          to: days[Math.min(index(period.to) + after, days.length - 1)] as string,
        };
        const rows = transactionsOf(bank, period);

        expect(transactionsOf(bank, wider)).toEqual(expect.arrayContaining(rows));
        expect(transactionsOf(bank, undefined)).toEqual(expect.arrayContaining(transactionsOf(bank, wider)));
      }),
      { numRuns: 300 },
    );
  });

  it("orders the rows newest first by their instant, those of the same instant in the order they are kept", () => {
    fc.assert(
      fc.property(someBank, (bank) => {
        const { rows } = moneyMoved(bank, undefined, jobTimeZone, nothingSaid);
        const keptAt = (movement: Movement) => bank.observations.findIndex((each) => each.movement === movement);

        for (const [index, row] of rows.entries()) {
          const next = rows[index + 1];
          if (next !== undefined) {
            const apart = Date.parse(row.movement.date) - Date.parse(next.movement.date);
            expect(apart).toBeGreaterThanOrEqual(0);
            if (apart === 0) {
              expect(keptAt(row.movement)).toBeLessThan(keptAt(next.movement));
            }
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it("orders the instants the bank writes, as text by localeCompare, in the order of their times, from year 0 to 9999", () => {
    const someInstant = fc
      .integer({ min: new Date(0).setUTCFullYear(0, 0, 1), max: new Date(0).setUTCFullYear(9999, 11, 31) })
      .map((time) => ({ time, text: new Date(time).toISOString() }));
    fc.assert(
      fc.property(someInstant, someInstant, (left, right) => {
        expect(left.text).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
        expect(Math.sign(left.text.localeCompare(right.text))).toBe(Math.sign(left.time - right.time));
      }),
      { numRuns: 1000 },
    );
  });
});

describe("accept-bank-reach: how far the bank kept reaches", () => {
  /** A bank of imports of no movement, each covering the days and saying the time given. */
  const importsOf = (reads: readonly (readonly [string, string, string | undefined])[]) =>
    reads.reduce(
      (bank, [from, to, availableUpTo], index) => imported(bank, reading(`i${index}`, [], { from, to, availableUpTo })),
      emptyBank,
    );

  it("says nothing of a bank with no import", () => {
    expect(bankReach(emptyBank)).toEqual({ importedTo: undefined, availableUpTo: undefined });
  });

  it("gives the invented week's last day and the time Saldo said its data was available up to, as written", () => {
    expect(bankReach(week())).toEqual({
      importedTo: "2026-01-11",
      availableUpTo: "2026-01-10T11:58:41.507112+00:00",
    });
  });

  it("takes the last day any import covered, not the last import's", () => {
    const bank = importsOf([
      ["2026-01-05", "2026-01-11", undefined],
      ["2026-01-01", "2026-01-09", undefined],
    ]);

    expect(bankReach(bank)).toEqual({ importedTo: "2026-01-11", availableUpTo: undefined });
  });

  it("compares the times as times, whatever their offset, and returns the latest as written", () => {
    const bank = importsOf([
      ["2026-01-05", "2026-01-11", "2026-01-10T11:58:41.507112+00:00"],
      ["2026-01-05", "2026-01-11", "2026-01-10T09:00:00.000-03:00"],
      ["2026-01-05", "2026-01-11", undefined],
      ["2026-01-05", "2026-01-11", "2026-01-10T11:59:00Z"],
    ]);

    expect(bankReach(bank).availableUpTo).toBe("2026-01-10T09:00:00.000-03:00");
  });

  it.each([
    [["2026-01-10T11:58:41.5Z", "2026-01-10T11:58:41.507112+00:00"], "2026-01-10T11:58:41.507112+00:00"],
    [["2026-01-10T11:58:41.507112+00:00", "2026-01-10T11:58:41.5Z"], "2026-01-10T11:58:41.507112+00:00"],
    [["2026-01-10T12:00:00Z", "2026-01-10T09:00:00.000000-03:00"], "2026-01-10T09:00:00.000000-03:00"],
    [["2026-01-10T09:00:00.000000-03:00", "2026-01-10T12:00:00Z"], "2026-01-10T12:00:00Z"],
    [["2026-01-10T12:00:00Z", "Sat Jan 10 2026 12:00:00"], "2026-01-10T12:00:00Z"],
    [["Sat Jan 10 2026 12:00:00", "2026-01-09T12:00:00Z"], "2026-01-09T12:00:00Z"],
    [["Sat Jan 10 2026 12:00:00", "Sun Jan 11 2026 08:00:00"], "Sun Jan 11 2026 08:00:00"],
    [["Sun Jan 11 2026 08:00:00", "Sat Jan 10 2026 12:00:00"], "Sat Jan 10 2026 12:00:00"],
  ])(
    "of %j takes %s: the latest to the millionth of a second, the one kept later of equal times, and one it cannot read as a time only when it can read none, the one kept last",
    (said, latest) => {
      const bank = importsOf(said.map((each) => ["2026-01-05", "2026-01-11", each] as const));

      expect(bankReach(bank).availableUpTo).toBe(latest);
    },
  );

  /** A time from 9 to 12 January 2026 written in one of the forms the source may give, with its offset. */
  const someSaid = fc
    .record({
      time: fc.integer({ min: Date.UTC(2026, 0, 9), max: Date.UTC(2026, 0, 12) }),
      offset: fc.constantFrom(0, -180, 330),
      zulu: fc.boolean(),
      digits: fc.constantFrom(0, 3, 6),
    })
    .map(({ time, offset, zulu, digits }) => {
      const wall = new Date(time + offset * 60_000).toISOString();
      const fraction = digits === 0 ? "" : `.${wall.slice(20, 23)}${"000".slice(0, digits - 3)}`;
      const zone = offset === 0 && zulu ? "Z" : offset === 0 ? "+00:00" : offset < 0 ? "-03:00" : "+05:30";
      return `${wall.slice(0, 19)}${fraction}${zone}`;
    });

  it("gives the latest day covered and the latest time said, the one kept last of equal times, for any imports", () => {
    const someDay = fc.integer({ min: 1, max: 28 }).map((day) => `2026-02-${String(day).padStart(2, "0")}`);
    fc.assert(
      fc.property(
        fc.array(fc.tuple(someDay, someDay, fc.option(someSaid, { nil: undefined })), { maxLength: 6 }),
        (drawn) => {
          const reads = drawn.map(([one, other, said]) =>
            one < other ? ([one, other, said] as const) : ([other, one, said] as const),
          );
          const reach = bankReach(importsOf(reads));
          const said = reads.flatMap(([, , each]) => (each === undefined ? [] : [each]));
          const latest = Math.max(...said.map((each) => Date.parse(each)));

          expect(reach.importedTo).toBe(
            reads
              .map(([, to]) => to)
              .sort()
              .at(-1),
          );
          expect(reach.availableUpTo).toBe(said.filter((each) => Date.parse(each) === latest).at(-1));
        },
      ),
      { numRuns: 300 },
    );
  });
});

import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { appearancesOf } from "../../src/core/appearances.ts";
import { type Bank, emptyBank, type Movement, recordImport } from "../../src/core/bank.ts";
import { emptyConversations } from "../../src/core/conversation.ts";
import { jobTimeZone, type Period } from "../../src/core/days.ts";
import { isOwnEntry, moneyWith, ownerSaid } from "../../src/core/entries.ts";
import { everyone, type Someone } from "../../src/core/everyone.ts";
import type { ReadingRecord } from "../../src/core/kept-readings.ts";
import { emptyLedger, ownSide } from "../../src/core/ledger.ts";
import { centavos } from "../../src/core/money.ts";
import { moneyMoved, ownOf } from "../../src/core/money-moved.ts";
import { nearMovements } from "../../src/core/near-movements.ts";
import { pairs } from "../../src/core/pairs.ts";
import { payees } from "../../src/core/pay.ts";
import { type Identifier, nameKey, type People, type Person } from "../../src/core/people.ts";
import type { Books } from "../../src/core/proposals.ts";
import { checkedReading } from "../../src/core/reading.ts";
import { hashOf } from "./conversation-support.ts";
import { absent, receipt } from "./reading-support.ts";
import { accepted, nothingSaid, reading } from "./support.ts";

// What the owner said about themselves is a fact of the money too: an invented owner, Dona Inventada, who sends money
// to her own accounts at banks the import does not know, under her short name, and receives from her long one; a
// client who pays the business; a payment with no name. Every id, name, number, amount and text here is invented.

const ownerName: Identifier = { kind: "name", value: "dona inventada" };
const ownerLong: Identifier = { kind: "name", value: "dona maria inventada" };
const ownerTax: Identifier = { kind: "tax-number", value: "00000000191" };
const clientName: Identifier = { kind: "name", value: "cliente inventado" };

/** The business's own record, holding `identifiers`. */
const own = (...identifiers: readonly Identifier[]): Person => ({ id: ownSide, name: "Dona Inventada", identifiers });

const client: Person = { id: "person:cliente", name: "Cliente Inventado", identifiers: [clientName] };

/** An invented movement on the bank account on 15 January 2026, out by PIX as an expense, unless `fields` say. */
const moved = (transaction: string, fields: Partial<Movement> = {}): Movement => ({
  source: "saldo",
  transaction,
  account: "00000000-0000-4000-8000-0000000000a1",
  date: "2026-01-15T15:00:00.000Z",
  amount: centavos(100_00),
  direction: "out",
  description: "Pix inventado",
  bankDescription: "PIX INVENTADO",
  counterparty: undefined,
  accountKind: "bank",
  rail: "PIX",
  classification: "expense",
  ...fields,
});

/** R$ 1.500,00 sent to the owner's short name, as the bank writes it. */
const toOwner = () => moved("to-owner", { counterparty: "DONA INVENTADA", amount: centavos(1_500_00) });
/** R$ 2.000,00 received from the owner's short name written another way, the same key. */
const fromOwner = () =>
  moved("from-owner", {
    counterparty: "Dona Inventada Ltda",
    amount: centavos(2_000_00),
    direction: "in",
    classification: "income",
  });
/** R$ 300,00 sent to the owner's long name. */
const toLong = () => moved("to-long", { counterparty: "DONA MARIA INVENTADA", amount: centavos(300_00) });
/** R$ 5.000,00 received from the client. */
const fromClient = () =>
  moved("from-client", {
    counterparty: "CLIENTE INVENTADO",
    amount: centavos(5_000_00),
    direction: "in",
    classification: "income",
  });
/** R$ 89,90 paid with no name. */
const unnamed = () => moved("unnamed", { amount: centavos(89_90) });

const all = () => [toOwner(), fromOwner(), toLong(), fromClient(), unnamed()];

/** A bank that kept `movements`, read in one import of January 2026. */
const bankOf = (movements: readonly Movement[]) =>
  accepted(recordImport(emptyBank, reading("january", movements, { from: "2026-01-01", to: "2026-01-31" })));

const transactions = (rows: readonly { readonly movement: Movement }[]) =>
  rows.map(({ movement }) => movement.transaction);

/** Everyone of `people`, with the appearances of `bank` and of `readings`. */
const entriesOf = (people: People, bank: Bank, readings: readonly ReadingRecord[] = []) =>
  everyone(people, appearancesOf(emptyConversations, bank, readings).appearances);

/** The receipt of R$ 1.500,00 of 14 January 2026 read with only the name `receiver` as its receiver. */
const receiptTo = (receiver: string): ReadingRecord => ({
  hash: hashOf(1),
  state: "read",
  reading: accepted(
    checkedReading({
      ...receipt,
      total: { state: "read", value: 1_500_00, excerpt: "TOTAL R$ 1.500,00" },
      receiver: { name: { state: "read", value: receiver, excerpt: receiver }, taxNumber: absent },
    }),
  ),
  model: "m",
  at: "2026-01-14T12:00:00.000Z",
});

/** Books holding `bank` and `people`, with nothing else kept. */
const booksOf = (bank: Bank, people: People): Books => ({ ledger: emptyLedger, bank, people, proposals: [] });

/** The other side of paying `record` by `movement`, on the books of `bank` and `people`, as `payees` tells it. */
function sideOf(record: ReadingRecord, movement: Movement, bank: Bank, people: People) {
  if (record.state !== "read") {
    throw new Error("the receipt is read");
  }
  const { appearances } = appearancesOf(emptyConversations, bank, [record]);
  return payees(booksOf(bank, people), appearances)(record.reading, movement);
}

describe("accept-own-record-between-accounts: a movement whose other side is the business's own record is between the owner's accounts", () => {
  it("tells it by the identifiers of the own record, as an entry's movements are told: a name it holds, however written", () => {
    const bank = bankOf(all());
    const told = (people: People) => all().map(ownerSaid(people, bank));

    expect(told([client, own(ownerName)])).toEqual([true, true, false, false, false]);
    expect(told([own(ownerName, ownerLong), client])).toEqual([true, true, true, false, false]);
    expect(told([own(ownerLong)])).toEqual([false, false, true, false, false]);
  });

  it("tells none with no own record, with one that holds no name the bank writes, and of a person who is not the business", () => {
    const bank = bankOf(all());
    const none = [false, false, false, false, false];
    const told = (people: People) => all().map(ownerSaid(people, bank));

    expect(told([])).toEqual(none);
    expect(told([client])).toEqual(none);
    expect(told([own()])).toEqual(none);
    expect(told([own(ownerTax)])).toEqual(none);
    expect(told([{ ...own(ownerName, ownerLong), id: "person:dona" }])).toEqual(none);
  });

  it("gives the owner's reason when the bank's facts say nothing, and the bank's when both hold", () => {
    const said = ownerSaid([own(ownerName)], bankOf(all()));

    expect(ownOf(toOwner(), said)).toEqual({ saidBy: "owner" });
    expect(ownOf(fromOwner(), said)).toEqual({ saidBy: "owner" });
    expect(ownOf({ ...toOwner(), classification: "internal_transfer" }, said)).toEqual({
      why: "transfer",
      saidBy: "classification",
    });
    expect(ownOf({ ...toOwner(), rail: "PAGAMENTO_FATURA" }, said)).toEqual({ why: "card-bill", saidBy: "rail" });
    expect(ownOf(fromClient(), said)).toBeUndefined();
    expect(ownOf(toOwner(), nothingSaid)).toBeUndefined();
  });

  it("keeps such movements out of what counts and in what moved between the owner's accounts", () => {
    const bank = bankOf(all());
    const money = moneyMoved(bank, undefined, jobTimeZone, ownerSaid([client, own(ownerName)], bank));
    const before = moneyMoved(bank, undefined, jobTimeZone, ownerSaid([client], bank));

    expect(money.rows.map(({ movement, own }) => [movement.transaction, own])).toEqual([
      ["to-owner", { saidBy: "owner" }],
      ["from-owner", { saidBy: "owner" }],
      ["to-long", undefined],
      ["from-client", undefined],
      ["unnamed", undefined],
    ]);
    expect(money.counted).toEqual({ in: centavos(5_000_00), out: centavos(389_90), movements: 3 });
    expect(money.own).toEqual({ in: centavos(2_000_00), out: centavos(1_500_00), movements: 2 });
    expect(before.counted).toEqual({ in: centavos(7_000_00), out: centavos(1_889_90), movements: 5 });
    expect(before.own).toEqual({ in: centavos(0), out: centavos(0), movements: 0 });
    expect(
      moneyMoved(bank, { from: "2026-01-16", to: "2026-01-31" }, jobTimeZone, ownerSaid([own(ownerName)], bank)),
    ).toEqual(moneyMoved(bank, { from: "2026-01-16", to: "2026-01-31" }, jobTimeZone, nothingSaid));
  });

  it("leaves all of the own record's money out of what counts on its page, and another's money as it was", () => {
    const bank = bankOf(all());
    const people = [client, own(ownerName)];
    const said = ownerSaid(people, bank);
    const [person, owner] = entriesOf(people, bank) as readonly [Someone, Someone];
    const ownMoney = moneyWith(bank, owner, undefined, jobTimeZone, said);

    expect(isOwnEntry(owner)).toBe(true);
    expect(transactions(ownMoney.rows)).toEqual(["to-owner", "from-owner"]);
    expect(ownMoney.counted).toEqual({ in: centavos(0), out: centavos(0), movements: 0 });
    expect(ownMoney.own).toEqual({ in: centavos(2_000_00), out: centavos(1_500_00), movements: 2 });
    expect(moneyWith(bank, person, undefined, jobTimeZone, said)).toEqual(
      moneyWith(bank, person, undefined, jobTimeZone, nothingSaid),
    );
  });

  it("is still a candidate near a document, its row saying why it is between the owner's accounts", () => {
    const bank = bankOf(all());
    const said = ownerSaid([own(ownerName)], bank);
    const near = nearMovements(bank, emptyLedger, receiptTo("Depósito Exemplo"), jobTimeZone, said);

    expect(near?.candidates).toEqual([
      { row: { movement: toOwner(), day: "2026-01-15", own: { saidBy: "owner" } }, daysAfter: 1, sameName: false },
    ]);
  });

  it("pays nobody, whatever the document names, and so is no pair", () => {
    const bank = bankOf([toOwner()]);
    const record = receiptTo("Depósito Exemplo");
    const { appearances } = appearancesOf(emptyConversations, bank, [record]);

    expect(sideOf(record, toOwner(), bank, [own(ownerName)])).toEqual({
      ok: false,
      refusal: { reason: "own-accounts" },
    });
    expect(sideOf(record, toOwner(), bank, [])).toMatchObject({ ok: true, value: { registers: true } });
    expect(pairs(booksOf(bank, [own(ownerName)]), appearances, [record], jobTimeZone)).toEqual([]);
    expect(pairs(booksOf(bank, []), appearances, [record], jobTimeZone)).toHaveLength(1);
  });

  it("refuses still a document that names the business as the other side, though the bank names another", () => {
    const toDepot = moved("to-depot", { counterparty: "DEPOSITO EXEMPLO", amount: centavos(1_500_00) });
    const bank = bankOf([toDepot]);
    const record = receiptTo("Dona Inventada");

    expect(ownOf(toDepot, ownerSaid([own(ownerName)], bank))).toBeUndefined();
    expect(sideOf(record, toDepot, bank, [own(ownerName)])).toEqual({ ok: false, refusal: { reason: "own-accounts" } });
    expect(sideOf(record, toDepot, bank, [{ ...own(ownerName), id: "person:dona" }])).toMatchObject({
      ok: true,
      value: { registers: false },
    });
  });
});

describe("accept-own-record-between-accounts: properties of what the owner said", () => {
  /** The names the bank writes, of four keys and one with none. */
  const counterparties = [
    "DONA INVENTADA",
    "Dona Inventada Ltda",
    "DONA MARIA INVENTADA",
    "Cliente Inventado",
    "MERCADO CENTRAL",
    "---",
    undefined,
  ];
  /** The keys of those names that a person may hold. */
  const keys = ["dona inventada", "dona maria inventada", "cliente inventado", "mercado central"];

  const firstTime = Date.UTC(2026, 0, 12);
  const days = ["2026-01-11", "2026-01-12", "2026-01-13", "2026-01-14", "2026-01-15"];

  /** A bank of up to twelve movements over four days, to any of the names, of any of the bank's facts, some missing. */
  const someBank: fc.Arbitrary<Bank> = fc
    .array(
      fc.record({
        time: fc.integer({ min: firstTime, max: firstTime + 4 * 86_400_000 }),
        amount: fc.integer({ min: 1, max: 10_000_000 }).map(centavos),
        direction: fc.constantFrom("in" as const, "out" as const),
        counterparty: fc.constantFrom(...counterparties),
        rail: fc.constantFrom("PIX", "PAGAMENTO_FATURA", "RESGATE_APLIC_FINANCEIRA", undefined),
        classification: fc.constantFrom("expense", "income", "internal_transfer", "investment", undefined),
        missing: fc.boolean(),
      }),
      { maxLength: 12 },
    )
    .map((drawn) => ({
      imports: [],
      pendingCards: [],
      observations: drawn.map(({ time, missing, ...fields }, index) => ({
        movement: moved(`t${index}`, { date: new Date(time).toISOString(), ...fields }),
        firstImport: "first",
        missingSince: missing ? "later" : undefined,
        previous: [],
      })),
    }));

  const somePeriod: fc.Arbitrary<Period | undefined> = fc.option(
    fc
      .tuple(fc.nat(days.length - 1), fc.nat(days.length - 1))
      .map(([first, last]) => ({ from: String(days[Math.min(first, last)]), to: String(days[Math.max(first, last)]) })),
    { nil: undefined },
  );

  /** Each key held by nobody, by a person of their own, or, when `owned`, by the business's own record. */
  const holders = (owned: boolean) =>
    fc.tuple(...keys.map(() => fc.constantFrom(...(owned ? ["nobody", "person", "own"] : ["nobody", "person"]))));

  /** The people the holders say: a person for each key a person holds, then the own record when `owned`. */
  const peopleOf = (held: readonly string[], owned: boolean): People => {
    const holding = (holder: string) =>
      keys.filter((_, index) => held[index] === holder).map((value): Identifier => ({ kind: "name", value }));
    const persons = holding("person").map((identifier) => ({
      id: `person:${identifier.value}`,
      name: identifier.value,
      identifiers: [identifier],
    }));
    return owned ? [...persons, own(...holding("own"))] : persons;
  };

  it("gives, for any bank and any people without an own record, what it gave when nothing was said", () => {
    fc.assert(
      fc.property(someBank, somePeriod, holders(false), (bank, period, held) => {
        const said = ownerSaid(peopleOf(held, false), bank);

        expect(moneyMoved(bank, period, jobTimeZone, said)).toEqual(moneyMoved(bank, period, jobTimeZone, nothingSaid));
        for (const { movement } of bank.observations) {
          expect(said(movement)).toBe(false);
        }
      }),
      { numRuns: 300 },
    );
  });

  it("parts the rows, for any bank and any own record, into those that count and those the bank's facts or the owner say are between accounts", () => {
    fc.assert(
      fc.property(someBank, somePeriod, holders(true), (bank, period, held) => {
        const people = peopleOf(held, true);
        const ownKeys = keys.filter((_, index) => held[index] === "own");
        const { rows, counted, own: between } = moneyMoved(bank, period, jobTimeZone, ownerSaid(people, bank));
        const isOwners = ({ counterparty }: Movement) => {
          const key = counterparty === undefined ? undefined : nameKey(counterparty);
          return key !== undefined && ownKeys.includes(key);
        };
        const total = (direction: Movement["direction"], which: (own: boolean) => boolean) =>
          rows
            .filter((row) => row.movement.direction === direction && which(row.own !== undefined))
            .reduce((sum, row) => sum + row.movement.amount, 0);

        expect(transactions(rows)).toEqual(transactions(moneyMoved(bank, period, jobTimeZone, nothingSaid).rows));
        for (const { movement, own: why } of rows) {
          const bankSays = ownOf(movement, nothingSaid);
          expect(why).toEqual(bankSays ?? (isOwners(movement) ? { saidBy: "owner" } : undefined));
        }
        expect(counted).toEqual({
          in: total("in", (own) => !own),
          out: total("out", (own) => !own),
          movements: rows.filter((row) => row.own === undefined).length,
        });
        expect(between).toEqual({
          in: total("in", (own) => own),
          out: total("out", (own) => own),
          movements: rows.filter((row) => row.own !== undefined).length,
        });
        expect(counted.movements + between.movements).toBe(rows.length);
        expect(counted.in + between.in).toBe(total("in", () => true));
        expect(counted.out + between.out).toBe(total("out", () => true));
      }),
      { numRuns: 300 },
    );
  });
});

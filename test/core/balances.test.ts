import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { agreementsWith } from "../../src/core/agreements.ts";
import {
  type Balance,
  balances,
  balanceWith,
  type PersonBalance,
  standingOf,
  totalBalance,
} from "../../src/core/balances.ts";
import {
  allocate,
  type Ledger,
  type Obligation,
  openBalance,
  ownSide,
  type Payment,
  recordRefund,
  withdraw,
} from "../../src/core/ledger.ts";
import { centavos, sum } from "../../src/core/money.ts";
import type { Person } from "../../src/core/people.ts";
import { accepted, allocation, ledgerOf, owed, paid, reais } from "./support.ts";

// What the business and each person owe each other, from the obligations and what is still open of them: an invented
// client, supplier and painter, invented amounts and jobs. Every id, name and amount is invented.

const client: Person = { id: "person:cliente", name: "Cliente Inventada", identifiers: [] };
const supplier: Person = { id: "person:deposito", name: "Depósito Inventado", identifiers: [] };
const painter: Person = { id: "person:pintor", name: "Pintor Inventado", identifiers: [] };
const own: Person = { id: ownSide, name: "Empreiteiro Inventado", identifiers: [] };

/** An obligation of `amount` reais: `person` owing the business when `way` is `in`, the business owing them when `out`. */
const agreed = (id: string, person: Person, way: "in" | "out", amount: number, job = "cozinha"): Obligation =>
  owed(id, amount, {
    debtor: way === "in" ? person.id : ownSide,
    creditor: way === "in" ? ownSide : person.id,
    job,
  });

/** A payment of `amount` reais towards `obligation`, from its debtor to its creditor, for its job. */
const towards = (id: string, obligation: Obligation, amount: number): Payment =>
  paid(id, amount, { payer: obligation.debtor, receiver: obligation.creditor, job: obligation.job });

/** A balance with nothing open and no obligation, `fields` aside. */
const balance = (fields: Partial<Balance> = {}): Balance => ({
  agreements: 0,
  toReceive: centavos(0),
  receiving: 0,
  toPay: centavos(0),
  paying: 0,
  ...fields,
});

describe("accept-balance-with-person: what the business and a person owe each other, side by side, from what is open of what was agreed", () => {
  it("adds up, each way, what is open of the obligations between the person and the business, and how many are open", () => {
    const kitchen = agreed("o1", client, "in", 5000);
    const bathroom = agreed("o2", client, "in", 1200, "banheiro");
    const paint = agreed("o3", client, "out", 300);
    const settled = agreed("o4", client, "in", 100);
    const deposit = towards("p1", kitchen, 2000);
    const whole = towards("p2", settled, 100);
    const ledger = ledgerOf(
      [deposit, whole],
      [kitchen, bathroom, paint, settled],
      [allocation(deposit, kitchen, 2000), allocation(whole, settled, 100)],
    );

    expect(balanceWith(ledger, client.id)).toEqual({
      agreements: 4,
      toReceive: reais(4200),
      receiving: 2,
      toPay: reais(300),
      paying: 1,
    });
  });

  it("counts only the obligations with the business: no one of the person's with someone else, no payment without an agreement", () => {
    const theirs = owed("o1", 700, { debtor: client.id, creditor: supplier.id });
    const loose = paid("p1", 900, { payer: client.id, receiver: ownSide, job: undefined });
    const other = paid("p2", 400, { payer: ownSide, receiver: client.id });
    const ledger = ledgerOf([loose, other], [theirs, agreed("o2", supplier, "out", 250)]);

    expect(balanceWith(ledger, client.id)).toEqual(balance());
    expect(balanceWith(ledger, supplier.id)).toEqual(balance({ agreements: 1, toPay: reais(250), paying: 1 }));
  });

  it("takes what is open after the allocations in force: a withdrawn one leaves the obligation open again", () => {
    const kitchen = agreed("o1", client, "in", 500);
    const transfer = towards("p1", kitchen, 500);
    const allocated = ledgerOf([transfer], [kitchen], [allocation(transfer, kitchen, 500, "a1")]);

    expect(balanceWith(allocated, client.id)).toEqual(balance({ agreements: 1 }));
    expect(balanceWith(accepted(withdraw(allocated, "a1")), client.id)).toEqual(
      balance({ agreements: 1, toReceive: reais(500), receiving: 1 }),
    );
  });

  it("stands as none with no obligation, settled with nothing open, and by which side has something open, never netted", () => {
    expect(standingOf(balance())).toBe("none");
    expect(standingOf(balance({ agreements: 2 }))).toBe("settled");
    expect(standingOf(balance({ agreements: 1, toReceive: reais(10), receiving: 1 }))).toBe("owes-me");
    expect(standingOf(balance({ agreements: 1, toPay: reais(10), paying: 1 }))).toBe("i-owe");
    expect(
      standingOf(balance({ agreements: 2, toReceive: reais(10), receiving: 1, toPay: reais(10), paying: 1 })),
    ).toBe("both");
  });

  it("gives every person recorded their balance, in the order recorded, never the business's own record", () => {
    const ledger = ledgerOf([], [agreed("o1", supplier, "out", 250), agreed("o2", client, "in", 80)]);

    expect(balances(ledger, [client, own, supplier, painter])).toEqual([
      { person: client, balance: balance({ agreements: 1, toReceive: reais(80), receiving: 1 }) },
      { person: supplier, balance: balance({ agreements: 1, toPay: reais(250), paying: 1 }) },
      { person: painter, balance: balance() },
    ]);
  });

  it("totals each side over the people, with how many people have something open on it, each person counted once", () => {
    const people: readonly PersonBalance[] = [
      {
        person: client,
        balance: balance({ agreements: 3, toReceive: reais(400), receiving: 2, toPay: reais(50), paying: 1 }),
      },
      { person: supplier, balance: balance({ agreements: 1, toPay: reais(250), paying: 1 }) },
      { person: painter, balance: balance({ agreements: 1 }) },
      { person: own, balance: balance() },
    ];

    expect(totalBalance(people)).toEqual({
      toReceive: reais(400),
      receivingPeople: 1,
      toPay: reais(300),
      payingPeople: 2,
    });
    expect(totalBalance([])).toEqual({ toReceive: 0, receivingPeople: 0, toPay: 0, payingPeople: 0 });
  });
});

describe("accept-balance-with-person: the balances of any ledger", () => {
  const people = [client, supplier, painter] as const;
  const parties = [...people.map(({ id }) => id), ownSide, "someone-else"] as const;
  const jobs = ["cozinha", "banheiro"] as const;
  const amount = fc.integer({ min: 1, max: 500_00 });
  const pair = fc
    .constantFrom(...parties)
    .chain((from) => fc.constantFrom(...parties.filter((party) => party !== from)).map((to) => [from, to] as const));
  const payment = fc.record({ amount, pair, job: fc.constantFrom(...jobs, undefined) });
  const obligation = fc.record({ amount, pair, job: fc.constantFrom(...jobs) });
  const attempt = fc.record({ payment: fc.nat(5), obligation: fc.nat(5), amount });
  const undo = fc.record({ withdraw: fc.nat(10), refund: fc.nat(5), amount });

  /** A ledger of payments and obligations among the people, the business and someone else, allocated, withdrawn and refunded at random. */
  const ledgers = fc
    .tuple(
      fc.array(payment, { maxLength: 6 }),
      fc.array(obligation, { maxLength: 6 }),
      fc.array(attempt, { maxLength: 20 }),
      fc.array(undo, { maxLength: 6 }),
    )
    .map(([payments, obligations, attempts, undone]) => {
      const paidList = payments.map(
        ({ amount, pair: [payer, receiver], job }, index): Payment => ({
          id: `p${index}`,
          payer,
          receiver,
          amount: centavos(amount),
          job,
          origin: "bank",
          documents: [],
        }),
      );
      const owedList = obligations.map(
        ({ amount, pair: [debtor, creditor], job }, index): Obligation => ({
          id: `o${index}`,
          debtor,
          creditor,
          amount: centavos(amount),
          job,
          purpose: { kind: "contract" },
        }),
      );
      const allocated = attempts.reduce(
        (ledger, each) => {
          const outcome = allocate(ledger, {
            id: `a${ledger.allocations.length}`,
            payment: `p${each.payment}`,
            obligation: `o${each.obligation}`,
            amount: centavos(each.amount),
          });
          return outcome.ok ? outcome.value : ledger;
        },
        ledgerOf(paidList, owedList),
      );
      return undone.reduce((ledger, each, index) => {
        const withdrawn = withdraw(ledger, `a${each.withdraw}`);
        const before = withdrawn.ok ? withdrawn.value : ledger;
        const refunded = recordRefund(before, {
          id: `r${index}`,
          payment: `p${each.refund}`,
          amount: centavos(each.amount),
        });
        return refunded.ok ? refunded.value : before;
      }, allocated);
    });

  /** What is open of the obligations between `person` and the business, all of them, either way. */
  const openWith = (ledger: Ledger, person: string) =>
    sum(agreementsWith(ledger, person).map((each) => openBalance(ledger, each)));

  it("has, for each person, both sides adding up to what is open of everything agreed with them", () => {
    fc.assert(
      fc.property(ledgers, fc.constantFrom(...people), (ledger, person) => {
        const { toReceive, toPay, receiving, paying, agreements } = balanceWith(ledger, person.id);
        const open = agreementsWith(ledger, person.id).filter((each) => openBalance(ledger, each) > 0);

        expect(toReceive + toPay).toBe(openWith(ledger, person.id));
        expect(receiving + paying).toBe(open.length);
        expect(receiving).toBe(open.filter(({ debtor }) => debtor === person.id).length);
        expect(agreements).toBe(agreementsWith(ledger, person.id).length);
      }),
    );
  });

  it("totals the sum over the people, a person with no obligation standing as none and counted in no total", () => {
    fc.assert(
      fc.property(ledgers, fc.subarray([...people, own]), (ledger, recorded) => {
        const each = balances(ledger, recorded);
        const total = totalBalance(each);
        const withSome = (side: "receiving" | "paying") => each.filter(({ balance }) => balance[side] > 0).length;

        expect(total).toEqual({
          toReceive: sum(each.map(({ balance }) => balance.toReceive)),
          receivingPeople: withSome("receiving"),
          toPay: sum(each.map(({ balance }) => balance.toPay)),
          payingPeople: withSome("paying"),
        });
        for (const { balance: none } of each.filter(({ balance }) => standingOf(balance) === "none")) {
          expect(none).toEqual(balance());
        }
        expect(each.map(({ person }) => person)).toEqual(recorded.filter(({ id }) => id !== ownSide));
      }),
    );
  });

  it("lowers, by allocating towards an obligation, exactly one side of exactly one person by the amount allocated", () => {
    const allocating = fc.record({ payment: fc.nat(5), obligation: fc.nat(5), amount });
    fc.assert(
      fc.property(ledgers, allocating, (ledger, each) => {
        const outcome = allocate(ledger, {
          id: "the-allocation",
          payment: `p${each.payment}`,
          obligation: `o${each.obligation}`,
          amount: centavos(each.amount),
        });
        fc.pre(outcome.ok);
        const after = outcome.ok ? outcome.value : ledger;
        const target = ledger.obligations.find(({ id }) => id === `o${each.obligation}`);
        const changes = people.flatMap((person) => {
          const [was, is] = [balanceWith(ledger, person.id), balanceWith(after, person.id)];
          return [
            { person: person.id, side: "toReceive", by: was.toReceive - is.toReceive },
            { person: person.id, side: "toPay", by: was.toPay - is.toPay },
          ].filter(({ by }) => by !== 0);
        });
        const party = target?.debtor === ownSide ? target.creditor : target?.debtor;
        const side = target?.debtor === ownSide ? "toPay" : "toReceive";
        const between = target?.debtor === ownSide || target?.creditor === ownSide;

        expect(changes).toEqual(
          between && people.some(({ id }) => id === party) ? [{ person: party, side, by: each.amount }] : [],
        );
      }),
    );
  });
});

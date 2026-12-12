import { agreementsWith } from "./agreements.ts";
import { type Ledger, openBalance, ownSide } from "./ledger.ts";
import { type Centavos, sum } from "./money.ts";
import type { People, Person } from "./people.ts";

// What the business and each person owe each other: what is still open of what was agreed between them, each way, the
// two ways side by side and never netted into one number, as received and paid are never added together. Only the
// obligations count, through what the allocations in force left open of them: no payment without an agreement, no bank
// movement and no document enters it.

/**
 * What is open between a person and the business's own side: how many obligations there are between them at all
 * (`agreements`); what the person still owes the business (`toReceive`) and of how many obligations (`receiving`); and
 * what the business still owes the person (`toPay`) and of how many (`paying`).
 */
export type Balance = {
  readonly agreements: number;
  readonly toReceive: Centavos;
  readonly receiving: number;
  readonly toPay: Centavos;
  readonly paying: number;
};

/**
 * The balance between the person `person` and the business on `ledger`: over the obligations between them
 * (`agreementsWith`), the open balance (`openBalance`) of each that is still open, added up apart for those the person
 * owes and those the business owes.
 */
export function balanceWith(ledger: Ledger, person: string): Balance {
  const agreed = agreementsWith(ledger, person);
  const open = agreed.flatMap((obligation) => {
    const left = openBalance(ledger, obligation);
    return left > 0 ? [{ owed: obligation.creditor === ownSide, left }] : [];
  });
  const receiving = open.filter(({ owed }) => owed).map(({ left }) => left);
  const paying = open.filter(({ owed }) => !owed).map(({ left }) => left);
  return {
    agreements: agreed.length,
    toReceive: sum(receiving),
    receiving: receiving.length,
    toPay: sum(paying),
    paying: paying.length,
  };
}

/**
 * Where a person stands with the business: nothing agreed with them at all (`none`); agreements, nothing open
 * (`settled`); something open only for them to pay (`owes-me`), only for the business to pay (`i-owe`), or each way
 * (`both`).
 */
export type Standing = "none" | "settled" | "owes-me" | "i-owe" | "both";

/** Where the person of `balance` stands (`Standing`). */
export function standingOf({ agreements, receiving, paying }: Balance): Standing {
  if (agreements === 0) {
    return "none";
  }
  if (receiving === 0) {
    return paying === 0 ? "settled" : "i-owe";
  }
  return paying === 0 ? "owes-me" : "both";
}

/** A person recorded and their balance with the business. */
export type PersonBalance = { readonly person: Person; readonly balance: Balance };

/** The balance (`balanceWith`) of each person of `people`, in their order, but the business's own record. */
export function balances(ledger: Ledger, people: People): readonly PersonBalance[] {
  return people
    .filter(({ id }) => id !== ownSide)
    .map((person) => ({ person, balance: balanceWith(ledger, person.id) }));
}

/**
 * What is open over everyone, each way: what is to be received and from how many people, and what is to be paid and to
 * how many, a person counted on each side they have something open on.
 */
export type TotalBalance = {
  readonly toReceive: Centavos;
  readonly receivingPeople: number;
  readonly toPay: Centavos;
  readonly payingPeople: number;
};

/** The sums of both sides of `each`, with how many of them have something open on each side. */
export function totalBalance(each: readonly PersonBalance[]): TotalBalance {
  const all = each.map(({ balance }) => balance);
  return {
    toReceive: sum(all.map(({ toReceive }) => toReceive)),
    receivingPeople: all.filter(({ receiving }) => receiving > 0).length,
    toPay: sum(all.map(({ toPay }) => toPay)),
    payingPeople: all.filter(({ paying }) => paying > 0).length,
  };
}

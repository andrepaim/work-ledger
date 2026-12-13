import type { Bank, Movement, Observation } from "./bank.ts";
import { compareTimes, dayIn, isDay, type Period, timeOf } from "./days.ts";
import { type Centavos, sum } from "./money.ts";

/**
 * Why the bank's facts say a movement is between the owner's own accounts, and which of them: its rail, or what the
 * source takes it for.
 */
export type BankOwn = {
  readonly why: "redemption" | "card-bill" | "transfer" | "investment";
  readonly saidBy: "rail" | "classification";
};

/**
 * Why a movement is between the owner's own accounts: the bank's facts say so (`BankOwn`), or the owner did, having
 * said that its other side is the business itself.
 */
export type Own = BankOwn | { readonly saidBy: "owner" };

/**
 * Whether the owner said that the other side of a movement is the business itself: its counterparty is the business's
 * own record, as `ownerSaid` (`entries.ts`) tells it from the people.
 */
export type OwnerSaid = (movement: Movement) => boolean;

/** A movement of the bank, with its day and, when it is between the owner's own accounts, why. */
export type MoneyRow = {
  readonly movement: Movement;
  /** The day of the movement in the zone, `YYYY-MM-DD`. */
  readonly day: string;
  readonly own: Own | undefined;
};

/** How much came in and went out, in how many movements. */
export type Moved = { readonly in: Centavos; readonly out: Centavos; readonly movements: number };

export type MoneyMoved = {
  readonly rows: readonly MoneyRow[];
  /** What counts as money in and out. */
  readonly counted: Moved;
  /** What moved between the owner's own accounts, kept apart. */
  readonly own: Moved;
};

/** How far the bank kept reaches. */
export type BankReach = { readonly importedTo: string | undefined; readonly availableUpTo: string | undefined };

/**
 * What a movement is between the owner's own accounts for, or `undefined` when it counts as money in or out: the first
 * case that holds, in the order they are looked at, each by the text, exact, that the rail or the classification has:
 * an investment redeemed and a card's bill paid, on the card's side, by the rail; a card's bill paid, on the bank
 * account's side, a transfer and money put into an investment, by the classification. So the rail is looked at before
 * the classification. A card is one of the owner's accounts: a purchase on it counts, and paying its bill does not
 * count again. When none of these holds, a movement the owner said is to or from the business itself (`ownerSaid`) is
 * between the owner's own accounts by the owner's word; so the bank's facts win when both hold. Any other movement,
 * one whose facts are not known among them, counts.
 */
export function ownOf(movement: Movement, ownerSaid: OwnerSaid): Own | undefined {
  const cases: readonly (readonly [BankOwn["saidBy"], string, BankOwn["why"]])[] = [
    ["rail", "RESGATE_APLIC_FINANCEIRA", "redemption"],
    ["rail", "PAGAMENTO_FATURA", "card-bill"],
    ["classification", "debt_payment", "card-bill"],
    ["classification", "internal_transfer", "transfer"],
    ["classification", "investment", "investment"],
  ];
  const found = cases.find(([saidBy, text]) => movement[saidBy] === text);
  if (found !== undefined) {
    return { why: found[2], saidBy: found[0] };
  }
  return ownerSaid(movement) ? { saidBy: "owner" } : undefined;
}

/**
 * The movements the bank still brings whose day in `zone` is in `period`, both days included, or every one when there
 * is no period, newest first, those of the same instant in the order they are kept; and what they add up to, what
 * counts as money in and out apart from what moved between the owner's own accounts, as `ownOf` tells it with what the
 * owner said (`ownerSaid`). A period that is not two real days in order holds no day, so it gives no row and zeros: the
 * caller that read it decides what to say of it.
 *
 * Unlike the import's scope, which counts days as the source does, by their UTC day, a movement late in the evening in
 * São Paulo is on its São Paulo day. The bank's instants all have the form `2026-01-09T17:40:01.051Z`, held to it when
 * they are imported, so their order as text, which `localeCompare` gives as the rest of the core orders instants, is
 * their order in time.
 */
export function moneyMoved(bank: Bank, period: Period | undefined, zone: string, ownerSaid: OwnerSaid): MoneyMoved {
  return moneyOf(
    currentRows(bank.observations, period, zone).map((row) => ({ ...row, own: ownOf(row.movement, ownerSaid) })),
  );
}

/** Both posted and pending rows use the business's day and stable instant order. Only posted rows go to moneyOf. */
export function currentRows(observations: readonly Observation[], period: Period | undefined, zone: string) {
  return observations
    .filter((each) => each.missingSince === undefined)
    .map(({ movement }) => ({ movement, day: dayIn(movement.date, zone) }))
    .filter((row) => within(period, row.day))
    .toSorted((left, right) => right.movement.date.localeCompare(left.movement.date));
}

/**
 * Some rows of `moneyMoved`, in their order, with what they add up to: what counts as money in and out apart from what
 * moved between the owner's own accounts.
 */
export function moneyOf(rows: readonly MoneyRow[]): MoneyMoved {
  return {
    rows,
    counted: movedOf(rows.filter((row) => row.own === undefined)),
    own: movedOf(rows.filter((row) => row.own !== undefined)),
  };
}

/**
 * How far the bank kept reaches: the last day any import covered, as the source counts days, and the latest time the
 * source said its data was available up to, as it wrote it; each `undefined` when no import says it. The times are
 * compared as times, whatever their offset, and of the same time the one kept last is given. One that is not a time
 * `timeOf` reads comes before every one that is, so it is given only when no import says a time it reads.
 */
export function bankReach(bank: Bank): BankReach {
  return {
    importedTo: bank.imports
      .map((each) => each.to)
      .toSorted()
      .at(-1),
    availableUpTo: bank.imports.reduce<string | undefined>(
      (latest, { availableUpTo }) =>
        availableUpTo !== undefined && notAfter(latest, availableUpTo) ? availableUpTo : latest,
      undefined,
    ),
  };
}

/**
 * Whether the time `earlier` says, if any, is not after the one `later` says. A text that is not a time `timeOf` reads
 * comes before every time, and is not after another such text.
 */
function notAfter(earlier: string | undefined, later: string): boolean {
  if (earlier === undefined) {
    return true;
  }
  const [from, to] = [timeOf(earlier), timeOf(later)];
  if (to === undefined) {
    return from === undefined;
  }
  return from === undefined || compareTimes(from, to) <= 0;
}

function within(period: Period | undefined, day: string): boolean {
  return period === undefined || (isDay(period.from) && isDay(period.to) && period.from <= day && day <= period.to);
}

function movedOf(rows: readonly MoneyRow[]): Moved {
  const by = (direction: Movement["direction"]) =>
    sum(rows.filter((row) => row.movement.direction === direction).map((row) => row.movement.amount));
  return { in: by("in"), out: by("out"), movements: rows.length };
}

import { type Agreement, agreeWith } from "./agreements.ts";
import { isDay, monthFrom } from "./days.ts";
import { centavos } from "./money.ts";
import { accepted, type Outcome, refused } from "./outcome.ts";
import type { People } from "./people.ts";
import type { Plan } from "./plan.ts";
import type { Books } from "./proposals.ts";

export type Schedule = Omit<Agreement, "person" | "plan"> &
  Pick<Plan, "shape" | "due" | "count"> & { readonly people: People };

function valid({ shape, count, people, due }: Schedule): boolean {
  if (!isDay(due) || !Number.isInteger(count) || count > 60) return false;
  if (shape === "pool") return count >= 2 && count === people.length && new Set(people.map((p) => p.id)).size === count;
  if (people.length !== 1) return false;
  return shape === "single" || shape === "tab" ? count === 1 : count >= 2;
}

/** The price is per month for a subscription, for the full package for a pack, or divided evenly
 * for stages and shared expenses. Each due date uses the original day, clamped to that month's end.
 * Build on immutable copies so refusing any part leaves the entire request unapplied. */
export function planAgreement(books: Books, schedule: Schedule): Outcome<Books, "terms" | "conflict"> {
  if (!valid(schedule)) return refused("terms");
  const { shape, people, request, amount, count, due } = schedule;
  const { multiple, parts, shares, total } = division(schedule);
  if (amount < shares || !Number.isSafeInteger(total)) return refused("terms");
  let next = books;
  for (let index = 0; index < parts; index++) {
    const part = index + 1;
    const day = multiple ? monthFrom(due, index) : due;
    const person = people[shape === "pool" ? index : 0];
    if (!person || !isDay(day)) return refused("terms");
    const value = Math.floor(amount / shares) + (index < amount % shares ? 1 : 0);
    const outcome = agreeWith(next, {
      ...schedule,
      request: `plan:${request}:${part}`,
      person,
      amount: centavos(value),
      plan: { shape, due: day, group: request, part, count },
    });
    if (!outcome.ok) return refused("conflict");
    next = outcome.value;
  }
  return accepted(next);
}

function division({ shape, count, amount }: Schedule) {
  const multiple = shape === "staged" || shape === "recurring";
  const parts = multiple || shape === "pool" ? count : 1;
  return {
    multiple,
    parts,
    total: shape === "recurring" ? amount * parts : amount,
    shares: shape === "recurring" ? 1 : parts,
  };
}

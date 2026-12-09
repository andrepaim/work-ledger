/**
 * How many days `to` comes after `from`, negative when it comes before. Each is a day of the Gregorian calendar as
 * `YYYY-MM-DD`, or an instant that starts with its UTC day, as the bank's source gives it: `2026-01-09T17:40:01.051Z`
 * counts as `2026-01-09`, whatever its time.
 */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/**
 * A number for the day that grows by one from each day to the next, so that only the difference of two means
 * anything. Years are counted from March, so that a leap day ends its year: the days of the whole years before, then
 * of the months since March and of the day itself.
 */
function dayNumber(day: string): number {
  const month = Number(day.slice(5, 7));
  const year = Number(day.slice(0, 4)) - (month <= 2 ? 1 : 0);
  const sinceMarch = (month + 9) % 12;
  const leapDays = Math.floor(year / 4) - Math.floor(year / 100) + Math.floor(year / 400);
  return 365 * year + leapDays + Math.floor((153 * sinceMarch + 2) / 5) + Number(day.slice(8, 10));
}

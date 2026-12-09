/**
 * How many days `to` comes after `from`, negative when it comes before. Each is a day of the Gregorian calendar as
 * `YYYY-MM-DD`, or an instant that starts with its UTC day, as the bank's source gives it: `2026-01-09T17:40:01.051Z`
 * counts as `2026-01-09`, whatever its time.
 */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

/** Whether `text` is a day of the Gregorian calendar written as `YYYY-MM-DD`, from 0000-01-01 to 9999-12-31. */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return false;
  }
  const month = Number(text.slice(5, 7));
  const day = Number(text.slice(8, 10));
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(Number(text.slice(0, 4)), month);
}

/** How many days the month has in the year. */
function daysIn(year: number, month: number): number {
  if (month === 2) {
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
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

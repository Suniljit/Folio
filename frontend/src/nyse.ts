/**
 * NYSE holidays and 1pm closes, worked out from the exchange's standing rules.
 * One-off closures (a day of mourning, say) are not covered.
 */

const SUN = 0;
const MON = 1;
const THU = 4;
const FRI = 5;
const SAT = 6;

const OPEN = 9 * 60 + 30;
const CLOSE = 16 * 60;
const EARLY_CLOSE = 13 * 60;

// Calendar arithmetic only, so it is done in UTC. Months are 1 to 12.
const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day));
const weekday = (year: number, month: number, day: number) => utc(year, month, day).getUTCDay();
const key = (date: Date) => date.toISOString().slice(0, 10);

function nthWeekday(year: number, month: number, day: number, n: number): Date {
  const first = 1 + ((day - weekday(year, month, 1) + 7) % 7);
  return utc(year, month, first + 7 * (n - 1));
}

function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h =
    (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  return utc(year, month, ((h + l - 7 * m + 114) % 31) + 1);
}

/** A holiday on a weekend is taken on the nearest weekday. */
function observed(year: number, month: number, day: number): Date {
  const shift = { [SAT]: -1, [SUN]: 1 }[weekday(year, month, day)] ?? 0;
  return utc(year, month, day + shift);
}

function holidays(year: number): Set<string> {
  const goodFriday = easter(year);
  goodFriday.setUTCDate(goodFriday.getUTCDate() - 2);
  const lastMondayOfMay = utc(year, 5, 31 - ((weekday(year, 5, 31) - MON + 7) % 7));
  const days = [
    nthWeekday(year, 1, MON, 3), // Martin Luther King Jr. Day
    nthWeekday(year, 2, MON, 3), // Washington's Birthday
    goodFriday,
    lastMondayOfMay, // Memorial Day
    observed(year, 6, 19), // Juneteenth
    observed(year, 7, 4),
    nthWeekday(year, 9, MON, 1), // Labor Day
    nthWeekday(year, 11, THU, 4), // Thanksgiving
    observed(year, 12, 25),
  ];
  // New Year's Day on a Saturday is not made up: the Friday before stays open.
  if (weekday(year, 1, 1) !== SAT) days.push(observed(year, 1, 1));
  return new Set(days.map(key));
}

function isEarlyClose(year: number, month: number, day: number): boolean {
  const thanksgiving = nthWeekday(year, 11, THU, 4);
  if (month === 11) return day === thanksgiving.getUTCDate() + 1;
  const eve = (month === 7 && day === 3) || (month === 12 && day === 24);
  const dow = weekday(year, month, day);
  return eve && dow >= MON && dow < FRI;
}

export function nyseOpen(now: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const [year, month, day] = [value("year"), value("month"), value("day")];

  const dow = weekday(year, month, day);
  if (dow === SUN || dow === SAT || holidays(year).has(key(utc(year, month, day)))) return false;
  const minutes = value("hour") * 60 + value("minute");
  return minutes >= OPEN && minutes < (isEarlyClose(year, month, day) ? EARLY_CLOSE : CLOSE);
}

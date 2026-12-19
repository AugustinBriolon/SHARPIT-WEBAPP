/**
 * Public holidays of metropolitan France, yyyy-MM-dd (ADR-208): the eight fixed dates and the
 * three that follow Easter. Computed, not fetched: the week engine reads them for every week.
 */

/** Easter Sunday in the Gregorian calendar (Meeus, Jones and Butcher), as [month, day]. */
function easterSunday(year: number): [number, number] {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return [month, day];
}

const iso = (date: Date) => date.toISOString().slice(0, 10);

export function frenchPublicHolidays(year: number): string[] {
  const [month, day] = easterSunday(year);
  const afterEaster = (days: number) => iso(new Date(Date.UTC(year, month - 1, day + days)));
  const fixed = ['01-01', '05-01', '05-08', '07-14', '08-15', '11-01', '11-11', '12-25'];
  return [
    ...fixed.map((date) => `${year}-${date}`),
    afterEaster(1), // Easter Monday
    afterEaster(39), // Ascension
    afterEaster(50), // Whit Monday
  ].sort();
}

/** The French public holidays between two days, both included. */
export function frenchPublicHolidaysBetween(from: string, to: string): string[] {
  const years = [];
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year += 1) {
    years.push(year);
  }
  return years.flatMap(frenchPublicHolidays).filter((date) => date >= from && date <= to);
}

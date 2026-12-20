import i18n from '../i18n';

/*
 * Dates in the reader's language. The API sends instants (ISO with Z) and calendar dates
 * (YYYY-MM-DD, such as a date of birth). Calendar dates are shown in UTC so they never shift a day.
 */

const cache = new Map<string, Intl.DateTimeFormat>();
function formatter(options: Intl.DateTimeFormatOptions) {
  const key = i18n.language + JSON.stringify(options);
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat(i18n.language, options)));
  return f;
}

const isCalendarDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** "14 Mar 2026" style. */
export function formatDate(value: string | Date): string {
  const utc = typeof value === 'string' && isCalendarDate(value);
  return formatter({ day: 'numeric', month: 'short', year: 'numeric', ...(utc ? { timeZone: 'UTC' } : {}) }).format(new Date(value));
}

/** Date and time, for events such as who opened a record. */
export function formatDateTime(value: string | Date): string {
  return formatter({ day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

/** Time of day only, for something ending today ("until 14:30"). */
export function formatTime(value: string | Date): string {
  return formatter({ hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

/** Weekday, date and time, for appointments ("Mon, 4 Jan 2027, 10:30"). */
export function formatAppointment(value: string | Date): string {
  return formatter({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

/** The local calendar date and time of day for date and time inputs ("2027-01-04", "10:30"). */
export function toLocalInputs(value: string | Date): { date: string; time: string } {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** The instant for a local date and time from date and time inputs, or null when either is missing. */
export function fromLocalInputs(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const d = new Date(`${date}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// All times are IST. A Date here holds IST wall-clock time in its UTC fields,
// so results don't depend on the machine's timezone.
export const DAY = 86_400_000;

export const nowIst = () => new Date(Date.now() + 5.5 * 3_600_000);

/** Parse a sheet timestamp; null if blank or unreadable. */
export function parse(stamp: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(stamp.trim());
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])) : null;
}

export const stamp = (d: Date) => d.toISOString().slice(0, 16).replace("T", " ");

export const startOfDay = (d: Date) => new Date(Math.floor(d.getTime() / DAY) * DAY);

export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);

export const isWorkingDay = (d: Date) => d.getUTCDay() !== 0 && d.getUTCDay() !== 6;

/** The bot only sends Monday to Friday, 09:30-18:00. */
export function inSendWindow(d: Date) {
  const minutes = d.getUTCHours() * 60 + d.getUTCMinutes();
  return isWorkingDay(d) && minutes >= 570 && minutes < 1080;
}

/** Monday 00:00 of the week containing d. */
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -((d.getUTCDay() + 6) % 7));

export const startOfMonth = (d: Date, offset = 0) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));

export function addWorkingDays(d: Date, days: number) {
  while (days > 0) {
    d = addDays(d, 1);
    if (isWorkingDay(d)) days -= 1;
  }
  return d;
}

export const format = (d: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(d);

export function timeAgo(d: Date, now: Date) {
  const minutes = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

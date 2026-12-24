// Every number on the dashboard is computed here from the rows.
import {
  DAY, addDays, addWorkingDays, format, isWorkingDay, parse,
  startOfDay, startOfMonth, startOfWeek,
} from "./time";
import type { Config } from "./config";
import type { Contact } from "./types";

export const RANGES = { week: "This week", month: "This month", all: "All time" } as const;
export type Range = keyof typeof RANGES;

export const HEAT_HOURS = [9.5, 10.5, 11.5, 12.5, 13.5, 14.5, 15.5, 16.5, 17.5];
const NEW_REPLY_DAYS = 7;

const stamps = (rows: Contact[], columns: (keyof Contact)[]) =>
  rows.flatMap((r) => columns.map((c) => parse(r[c])).filter((d): d is Date => d !== null));

export const sendTimes = (rows: Contact[]) => stamps(rows, ["sent_at", "followup_1_at", "followup_2_at"]);
export const replyTimes = (rows: Contact[]) => stamps(rows, ["replied_at"]);

const between = (times: Date[], from: Date, to: Date) => times.filter((t) => t >= from && t < to).length;

/** Percent change, or null when there is nothing to compare with. */
const change = (current: number, previous: number) =>
  previous ? Math.round(((current - previous) / previous) * 100) : null;

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

/** Sends in the range, compared with the same stretch of the previous week or month. */
export function sentInRange(rows: Contact[], range: Range, now: Date) {
  const sends = sendTimes(rows);
  if (range === "all") return { total: sends.length, change: null };
  const from = range === "week" ? startOfWeek(now) : startOfMonth(now);
  const previous = range === "week" ? addDays(from, -7) : startOfMonth(now, -1);
  const previousEnd = new Date(Math.min(previous.getTime() + (now.getTime() - from.getTime()), from.getTime()));
  const total = between(sends, from, addDays(now, 1));
  return { total, change: change(total, between(sends, previous, previousEnd)) };
}

export function contactCounts(rows: Contact[]) {
  const count = (status: Contact["status"]) => rows.filter((r) => r.status === status).length;
  const stages = [count("sent"), count("followup_1"), count("followup_2")];
  const active = stages[0] + stages[1] + stages[2];
  return {
    emailed: rows.filter((r) => r.sent_at).length,
    replied: count("replied"),
    noReply: count("no_reply"),
    queued: count(""),
    stages: [
      { label: "First email", share: percent(stages[0], active) },
      { label: "Follow-up 1", share: percent(stages[1], active) },
      { label: "Follow-up 2", share: percent(stages[2], active) },
    ],
    active,
  };
}

export function replyRate(rows: Contact[], now: Date) {
  const emailed = rows.filter((r) => r.sent_at);
  const thisMonth = emailed.filter((r) => (parse(r.sent_at) ?? 0) >= startOfMonth(now));
  const rate = (list: Contact[]) =>
    list.length ? percent(list.filter((r) => r.status === "replied").length, list.length) : null;
  return { overall: rate(emailed), month: rate(thisMonth) };
}

export function activity(rows: Contact[], now: Date) {
  const sends = sendTimes(rows);
  const today = startOfDay(now);
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const columns = days.map((day) => ({
    label: format(day, { day: "numeric", month: "short" }),
    counts: HEAT_HOURS.map((hour) => {
      const from = new Date(day.getTime() + hour * 3_600_000);
      return between(sends, from, new Date(from.getTime() + 3_600_000));
    }),
  }));
  const week = startOfWeek(now);
  const thisWeek = between(sends, week, addDays(now, 1));
  const lastWeek = between(sends, addDays(week, -7), new Date(now.getTime() - 7 * DAY));
  return {
    columns,
    thisWeek,
    change: change(thisWeek, lastWeek),
    max: Math.max(1, ...columns.flatMap((c) => c.counts)),
  };
}

/** Sends and replies for the last 7 weeks or months; the last bucket is the current one. */
export function series(rows: Contact[], by: "week" | "month", now: Date) {
  const sends = sendTimes(rows);
  const replies = replyTimes(rows);
  return Array.from({ length: 7 }, (_, i) => {
    const offset = i - 6;
    const from = by === "week" ? addDays(startOfWeek(now), offset * 7) : startOfMonth(now, offset);
    const to = by === "week" ? addDays(from, 7) : startOfMonth(now, offset + 1);
    return {
      label: format(from, by === "week" ? { day: "numeric", month: "short" } : { month: "short" }),
      sent: between(sends, from, to),
      replies: between(replies, from, to),
    };
  });
}

export function recentReplies(rows: Contact[]) {
  return rows
    .flatMap((contact) => {
      const at = contact.status === "replied" ? parse(contact.replied_at) : null;
      return at ? [{ contact, at }] : [];
    })
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 5);
}

const isNewReply = (r: Contact, now: Date) =>
  r.status === "replied" && (parse(r.replied_at) ?? 0) >= addDays(now, -NEW_REPLY_DAYS);

export const newReplyCount = (rows: Contact[], now: Date) => rows.filter((r) => isNewReply(r, now)).length;


/**
 * Emails the bot can still send today: due follow-ups and queued contacts, capped by the limit.
 * `by` is how far ahead a follow-up may fall due; the default is the rest of today.
 */
export function leftToday(rows: Contact[], config: Config, now: Date, by = addDays(startOfDay(now), 1)) {
  if (!isWorkingDay(now)) return 0;
  const today = startOfDay(now);
  const due = rows.filter((r) => {
    const [last, days] =
      r.status === "sent" ? [r.sent_at, config.followup1Days]
      : r.status === "followup_1" ? [r.followup_1_at, config.followup2Days]
      : ["", 0];
    const from = parse(last);
    return from !== null && addWorkingDays(from, days) <= by;
  }).length;
  const sentToday = between(sendTimes(rows), today, addDays(today, 1));
  const waiting = due + rows.filter((r) => r.status === "").length;
  return Math.max(0, Math.min(waiting, config.dailyLimit - sentToday));
}

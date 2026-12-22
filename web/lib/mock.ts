// Fake contacts for mock mode. Dates are relative to now so the charts stay filled.
import { addDays, addWorkingDays, isWorkingDay, startOfDay, stamp } from "./time";
import { getConfig } from "./config";
import type { Contact, Status } from "./types";

const FIRST = ["Aarav", "Diya", "Kabir", "Meera", "Rohan", "Ananya", "Vikram", "Isha", "Arjun", "Nisha",
  "Dev", "Priya", "Sameer", "Tara", "Neil", "Sana", "Karan", "Leela", "Omar", "Ritu"];
const LAST = ["Sharma", "Iyer", "Mehta", "Rao", "Kapoor", "Nair", "Bose", "Verma", "Menon", "Gill"];
const COMPANIES = ["Acme Labs", "Northwind AI", "Kiteline", "Blueorbit", "Quanta Works", "Ferrostack",
  "Lumen Data", "Paperplane", "Vectorfield", "Mosaic Robotics", "Tidewater", "Greenfork", "Example Company"];

// [status, working days since the first email] for each emailed contact
const EMAILED: [Status, number][] = [
  ["sent", 0], ["sent", 0], ["sent", 1], ["sent", 1], ["sent", 1], ["sent", 2], ["sent", 3],
  ["replied", 1], ["replied", 2], ["replied", 4], ["replied", 7], ["replied", 12], ["replied", 24], ["replied", 41],
  ["followup_1", 4], ["followup_1", 5], ["followup_1", 6], ["followup_1", 7], ["followup_1", 8],
  ["followup_2", 9], ["followup_2", 10], ["followup_2", 11], ["followup_2", 13],
  ["no_reply", 16], ["no_reply", 19], ["no_reply", 26], ["no_reply", 33], ["no_reply", 52], ["no_reply", 70],
  ["bounced", 3], ["bounced", 29],
];

export function mockContacts(now: Date): Contact[] {
  const config = getConfig();
  // small seeded generator, so the same data shows on every reload
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  // the latest day with an open send window behind it (at least 11:00 if that is today)
  let latest = startOfDay(now);
  if (now.getTime() - latest.getTime() < 660 * 60_000) latest = addDays(latest, -1);
  while (!isWorkingDay(latest)) latest = addDays(latest, -1);

  const workingDaysAgo = (days: number) => {
    let d = latest;
    while (days > 0) {
      d = addDays(d, -1);
      if (isWorkingDay(d)) days -= 1;
    }
    return d;
  };
  // a time inside the 09:30-18:00 window, never in the future
  const at = (day: Date) => {
    const time = day.getTime() + (570 + Math.floor(random() * 510)) * 60_000;
    return new Date(Math.min(time, now.getTime() - 60_000 * (1 + Math.floor(random() * 90))));
  };

  const rows: [Status, number | null][] = [
    ...EMAILED,
    ...Array.from({ length: 8 }, (): [Status, null] => ["", null]),
    ["skip", null],
  ];

  return rows.map(([status, age], i) => {
    const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 3) % LAST.length]}`;
    const company = COMPANIES[(i * 5) % COMPANIES.length];
    const contact: Contact = {
      name,
      email: `${name.toLowerCase().replace(" ", ".")}@${company.toLowerCase().replace(/ /g, "")}.example`,
      company, template: "", status, sent_at: "", followup_1_at: "", followup_2_at: "",
      replied_at: "", message_ids: "", notes: "",
    };
    if (age === null) return contact;

    const sent = at(workingDaysAgo(age));
    contact.sent_at = stamp(sent);
    contact.message_ids = `<mock-${i}@iitb.ac.in>`;
    let last = sent;
    const followUp = (days: number) => {
      const due = addWorkingDays(startOfDay(last), days);
      if (due > latest) return "";
      last = at(due);
      return stamp(last);
    };
    const wanted = status === "replied" ? (age > 10 ? 1 : 0)
      : status === "followup_1" ? 1
      : status === "followup_2" || status === "no_reply" ? 2 : 0;
    if (wanted >= 1) contact.followup_1_at = followUp(config.followup1Days);
    if (wanted >= 2) contact.followup_2_at = followUp(config.followup2Days);
    if (status === "replied") {
      const reply = last.getTime() + (1 + random() * 20) * 3_600_000;
      contact.replied_at = stamp(new Date(Math.min(reply, now.getTime() - 3_600_000)));
    }
    if (status === "bounced") contact.notes = "Bounce from mailer-daemon";
    return contact;
  });
}

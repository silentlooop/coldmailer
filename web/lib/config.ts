// Mirrors the settings and defaults in the bot's config.py.
import { env } from "./env";

export function getConfig() {
  const values = env();
  const number = (key: string, fallback: number) =>
    /^\d+$/.test(values[key] ?? "") ? Number(values[key]) : fallback;
  return {
    dailyLimit: number("DAILY_LIMIT", 15),
    maxNewPerCompany: number("MAX_NEW_PER_COMPANY_PER_DAY", 2),
    followup1Days: number("FOLLOWUP_1_DAYS", 4),
    followup2Days: number("FOLLOWUP_2_DAYS", 5),
    noReplyDays: number("NO_REPLY_DAYS", 5),
    paceBurst: number("PACE_BURST", 2),
    paceRefillSeconds: number("PACE_REFILL_SECONDS", 300),
    testRecipient: values.TEST_RECIPIENT ?? "",
    lastTestRecipient: values.LAST_TEST_RECIPIENT ?? "",
    sheetTab: values.SHEET_TAB ?? "",
    senderName: values.SENDER_NAME || "Demo Student",
    senderEmail: values.LDAP_ID ? `${values.LDAP_ID}@iitb.ac.in` : "demo@example.com",
  };
}

export type Config = ReturnType<typeof getConfig>;

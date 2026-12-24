// Saves the settings that are safe to change from the dashboard into the bot's .env.
// Login details are never read into a form or written from one.
import { chmod, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { updateEnv } from "./envfile";
import { botDir, isMock } from "./env";
import { sendStatus } from "./sender";
import { EMAIL, SheetError } from "./sheet";
import { openTable } from "./table";

export const NUMBERS = [
  { key: "DAILY_LIMIT", label: "Emails per day", min: 1, max: 100 },
  { key: "MAX_NEW_PER_COMPANY_PER_DAY", label: "New contacts per company a day", min: 1, max: 20 },
  { key: "FOLLOWUP_1_DAYS", label: "Working days before follow-up 1", min: 0, max: 60 },
  { key: "FOLLOWUP_2_DAYS", label: "Working days before follow-up 2", min: 0, max: 60 },
  { key: "NO_REPLY_DAYS", label: "Working days before no reply", min: 0, max: 60 },
] as const;

export type SettingsInput = Record<(typeof NUMBERS)[number]["key"] | "SENDER_NAME", string>;

/** Each mode has its own tab, so test sends never mark a real contact as emailed. */
export const TABS = { test: "test", working: "outreach" };

// a quote, backslash or line break would change how the rest of the file is read
const plain = (value: string) => value !== "" && !/['\\\r\n]/.test(value);

async function save(changes: Record<string, string>) {
  if (isMock()) throw new SheetError("Editing is off with mock data.");
  // a running send has already read its settings, so a change would not reach it
  if ((await sendStatus()).running) throw new SheetError("Emails are sending. Stop or wait, then change settings.");

  const file = path.join(botDir, ".env");
  const temp = `${file}.tmp`;
  const { mode } = await stat(file);
  await writeFile(temp, updateEnv(await readFile(file, "utf8"), changes));
  await chmod(temp, mode);
  await rename(temp, file);
}

export async function saveSettings(input: SettingsInput) {
  const changes: Record<string, string> = {};
  for (const { key, label, min, max } of NUMBERS) {
    const value = String(input[key]).trim();
    if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) {
      throw new SheetError(`${label}: enter a number from ${min} to ${max}.`);
    }
    changes[key] = value;
  }
  changes.SENDER_NAME = String(input.SENDER_NAME).trim();
  if (!plain(changes.SENDER_NAME)) throw new SheetError("Name can't be empty or contain quotes or backslashes.");
  await save(changes);
}

/** A test address sends everything there; an empty one emails the real contacts. */
export async function setTestRecipient(address: string, previous: string) {
  const recipient = address.trim();
  if (recipient && !(EMAIL.test(recipient) && plain(recipient))) throw new SheetError("Enter a valid email address.");

  // a missing tab would leave every page unable to load, so try it first
  const tab = recipient ? TABS.test : TABS.working;
  if (!isMock()) {
    const header = await openTable(tab)
      .read()
      .then((rows) => rows[0] ?? [])
      .catch(() => null);
    if (!header?.some((h) => h.trim().toLowerCase() === "email")) {
      throw new SheetError(`Couldn't find a tab "${tab}" with an email column.`);
    }
  }
  // the old address is kept so test mode can be switched back on
  await save({ TEST_RECIPIENT: recipient, SHEET_TAB: tab, ...(previous && { LAST_TEST_RECIPIENT: previous }) });
}

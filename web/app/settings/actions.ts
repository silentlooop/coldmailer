"use server";

import { revalidatePath } from "next/cache";
import { getConfig } from "@/lib/config";
import { saveSettings, setTestRecipient, type SettingsInput } from "@/lib/settings";
import { SheetError } from "@/lib/sheet";

export type Result = { error: string } | { ok: true };

async function run(change: () => Promise<void>): Promise<Result> {
  try {
    await change();
  } catch (error) {
    if (error instanceof SheetError) return { error: error.message };
    console.error(error);
    return { error: "Couldn't save. Check the server log." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function save(input: SettingsInput): Promise<Result> {
  return run(() => saveSettings(input));
}

/** Pass an empty address to switch to working mode. */
export async function setMode(testRecipient: string): Promise<Result> {
  return run(() => setTestRecipient(String(testRecipient), getConfig().testRecipient));
}

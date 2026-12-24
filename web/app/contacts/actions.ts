"use server";

import { revalidatePath } from "next/cache";
import { sendStatus, startSending, stopSending } from "@/lib/sender";
import { SheetError, addContact, markContact } from "@/lib/sheet";
import type { ContactRef } from "@/lib/types";

export type Result = { error: string } | { ok: true };

async function run(change: () => Promise<void>): Promise<Result> {
  try {
    await change();
  } catch (error) {
    if (error instanceof SheetError) return { error: error.message };
    console.error(error);
    return { error: "Couldn't update the sheet. Check the server log." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function status() {
  return sendStatus();
}

export async function add(input: { name: string; email: string; company: string }): Promise<Result> {
  return run(() => addContact({ name: String(input.name), email: String(input.email), company: String(input.company) }));
}

export async function mark(ref: ContactRef, status: "skip" | "replied"): Promise<Result> {
  if (status !== "skip" && status !== "replied") return { error: "Unknown action." };
  return run(() => markContact(ref, status));
}

export async function send(): Promise<Result> {
  return run(startSending);
}

export async function stop(): Promise<Result> {
  return run(stopSending);
}

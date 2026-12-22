// Server-only access to the contact rows. Only mock data is wired up so far.
import { mockContacts } from "./mock";
import { nowIst } from "./time";
import type { Contact } from "./types";

export async function getContacts(): Promise<Contact[]> {
  if (process.env.USE_MOCK_DATA === "false") {
    throw new Error("Reading the Google Sheet isn't built yet. Set USE_MOCK_DATA=true.");
  }
  return mockContacts(nowIst());
}

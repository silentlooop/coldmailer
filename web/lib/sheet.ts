// Server-only access to the contacts. The only writes are adding a contact
// and marking one as skip or replied.
import { cache } from "react";
import { openTable, type Table } from "./table";
import { nowIst, stamp } from "./time";
import { COLUMNS, type Contact, type ContactRef, type Status } from "./types";

// same rule the bot applies before sending
export const EMAIL = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** A problem the user can fix; its message is safe to show. */
export class SheetError extends Error {}

async function load(table: Table) {
  const [header = [], ...rows] = await table.read();
  const names = header.map((h) => h.trim().toLowerCase());
  if (!names.includes("email")) throw new SheetError("The tab needs an `email` column in row 1.");
  const contacts = rows.map((cells, i) => {
    const contact = Object.fromEntries(
      COLUMNS.map((column) => [column, (cells[names.indexOf(column)] ?? "").trim()]),
    ) as Contact;
    const status = contact.status.toLowerCase();
    contact.status = (status === "queued" ? "" : status) as Status;
    return { row: i + 2, contact };
  });
  return { names, contacts: contacts.filter((c) => c.contact.email) };
}

/** All contacts, read once per request. */
export const getContacts = cache(async () => (await load(openTable())).contacts.map((c) => c.contact));

export async function addContact(input: { name: string; email: string; company: string }) {
  const name = input.name.trim();
  const email = input.email.trim();
  const company = input.company.trim();
  if (!name || !company) throw new SheetError("Enter a name and a company.");
  if (!EMAIL.test(email)) throw new SheetError("Enter a valid email address.");

  const table = openTable();
  const { names, contacts } = await load(table);
  if (contacts.some((c) => c.contact.email.toLowerCase() === email.toLowerCase())) {
    throw new SheetError("That email is already in the sheet.");
  }
  if (!names.includes("name") || !names.includes("company")) {
    throw new SheetError("The tab needs `name` and `company` columns in row 1.");
  }
  const values: Record<string, string> = { name, email, company };
  await table.append(names.map((column, i) => (names.indexOf(column) === i ? (values[column] ?? "") : "")));
}

/** Set a status, but only if the row is still as the user saw it. */
export async function markContact(ref: ContactRef, status: "skip" | "replied") {
  const table = openTable();
  const { names, contacts } = await load(table);
  const matches = contacts.filter(
    ({ contact }) =>
      contact.email.toLowerCase() === ref.email.toLowerCase() &&
      contact.company === ref.company &&
      contact.message_ids === ref.message_ids &&
      contact.status === ref.status,
  );
  if (matches.length === 0) throw new SheetError("This row changed in the sheet. Reload and try again.");
  if (status === "replied" && !matches[0].contact.sent_at) {
    throw new SheetError("This contact hasn't been emailed yet.");
  }

  const { row, contact } = matches[0];
  const fields: [string, string][] = [["status", status]];
  if (status === "replied" && !contact.replied_at) fields.push(["replied_at", stamp(nowIst())]);
  const cells = fields.map(([column, value]) => ({ row, column: names.indexOf(column) + 1, value }));
  if (cells.some((c) => c.column === 0)) {
    throw new SheetError("The bot hasn't added its columns yet. Run it once, then try again.");
  }
  await table.write(cells);
}

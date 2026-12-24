import AddContact from "@/components/contacts/add-contact";
import ContactsTable from "@/components/contacts/contacts-table";
import SendPanel from "@/components/contacts/send-panel";
import PageTitle from "@/components/page-title";
import { getConfig } from "@/lib/config";
import { isMock } from "@/lib/env";
import { sendStatus } from "@/lib/sender";
import { getContacts } from "@/lib/sheet";
import { leftToday } from "@/lib/stats";
import { inSendWindow, nowIst } from "@/lib/time";

export default async function Contacts({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q = "", status = "all" } = await searchParams;
  const contacts = await getContacts();
  const config = getConfig();
  const now = nowIst();
  const pending = leftToday(contacts, config, now, now);
  const blocked = isMock()
    ? "Sending is off with mock data."
    : !inSendWindow(now)
      ? "The bot sends on weekdays, 09:30–18:00 IST."
      : pending === 0
        ? "Nothing to send right now."
        : "";
  return (
    <>
      <PageTitle title="Contacts" subtitle={`${contacts.length} ${contacts.length === 1 ? "person" : "people"} in your sheet.`}>
        <AddContact />
      </PageTitle>
      <SendPanel initial={await sendStatus()} pending={pending} blocked={blocked} testRecipient={config.testRecipient} />
      {/* a new search from the header resets the filters */}
      <ContactsTable key={`${q}|${status}`} contacts={contacts} initialQuery={q} initialStatus={status} />
    </>
  );
}

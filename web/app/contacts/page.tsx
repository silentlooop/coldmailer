import AddContact from "@/components/contacts/add-contact";
import ContactsTable from "@/components/contacts/contacts-table";
import PageTitle from "@/components/page-title";
import { getContacts } from "@/lib/sheet";

export default async function Contacts({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const { q = "", status = "all" } = await searchParams;
  const contacts = await getContacts();
  return (
    <>
      <PageTitle title="Contacts" subtitle={`${contacts.length} people in your sheet.`}>
        <AddContact />
      </PageTitle>
      {/* a new search from the header resets the filters */}
      <ContactsTable key={`${q}|${status}`} contacts={contacts} initialQuery={q} initialStatus={status} />
    </>
  );
}

import { notFound } from "next/navigation";

const TITLES: Record<string, string> = {
  contacts: "Contacts", templates: "Templates", "follow-ups": "Follow-ups", replies: "Replies", settings: "Settings",
};

export default async function Section({ params }: { params: Promise<{ section: string }> }) {
  const title = TITLES[(await params).section];
  if (!title) notFound();
  return (
    <>
      <h1 className="text-3xl font-bold tracking-tight md:text-4xl">{title}</h1>
      <p className="rounded-3xl bg-white p-8 text-sm text-neutral-600">This screen isn&apos;t built yet.</p>
    </>
  );
}

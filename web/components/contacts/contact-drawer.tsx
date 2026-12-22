"use client";

import { useState, useTransition } from "react";
import { mark } from "@/app/contacts/actions";
import StatusChip from "@/components/status-chip";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Contact } from "@/lib/types";

const TIMELINE = [
  ["sent_at", "First email"],
  ["followup_1_at", "Follow-up 1"],
  ["followup_2_at", "Follow-up 2"],
  ["replied_at", "Replied"],
] as const;

export default function ContactDrawer({ contact, onClose }: { contact: Contact; onClose: () => void }) {
  const [confirm, setConfirm] = useState<"skip" | "replied" | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const actions = [
    { status: "replied" as const, label: "Mark as replied", show: !!contact.sent_at && contact.status !== "replied" },
    { status: "skip" as const, label: "Mark as skip", show: ["", "sent", "followup_1", "followup_2"].includes(contact.status) },
  ].filter((a) => a.show);

  function apply(status: "skip" | "replied") {
    const { email, company, message_ids } = contact;
    start(async () => {
      const result = await mark({ email, company, message_ids, status: contact.status }, status);
      setError("error" in result ? result.error : "");
      setConfirm(null);
    });
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="text-xl font-bold">{contact.name || contact.email}</SheetTitle>
          <SheetDescription className="break-all">{contact.company} · {contact.email}</SheetDescription>
          <div className="mt-2"><StatusChip status={contact.status} /></div>
        </SheetHeader>

        <div className="space-y-6 px-4 pb-4">
          <ol className="space-y-4 border-l pl-4">
            {TIMELINE.map(([column, label]) => (
              <li key={column} className="relative">
                <span className={`absolute top-1.5 -left-[21px] size-2.5 rounded-full ${contact[column] ? "bg-ink" : "bg-neutral-300"}`} />
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs text-neutral-500">{contact[column] ? `${contact[column]} IST` : "–"}</p>
              </li>
            ))}
          </ol>

          <div>
            <h3 className="text-sm font-semibold">Notes</h3>
            <p className="mt-1 text-sm break-words text-neutral-600">{contact.notes || "No notes"}</p>
          </div>

          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

          {confirm ? (
            <div className="rounded-2xl bg-neutral-100 p-4">
              <p className="text-sm">
                Mark as {confirm === "skip" ? "skipped" : "replied"}? The bot will stop emailing them, and this can only
                be undone in the sheet.
              </p>
              <div className="mt-3 flex gap-2">
                <button disabled={pending} onClick={() => apply(confirm)} className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {pending ? "Saving…" : "Confirm"}
                </button>
                <button disabled={pending} onClick={() => setConfirm(null)} className="rounded-full px-4 py-2 text-sm">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {actions.map((a) => (
                <button key={a.status} onClick={() => setConfirm(a.status)} className="rounded-full border px-4 py-2 text-sm font-semibold">
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

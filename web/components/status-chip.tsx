import type { Status } from "@/lib/types";

export const STATUS_LABELS: Record<Status, string> = {
  "": "Queued", sent: "Sent", followup_1: "Follow-up 1", followup_2: "Follow-up 2",
  replied: "Replied", no_reply: "No reply", bounced: "Bounced", skip: "Skipped",
};

const STYLES: Record<Status, string> = {
  "": "ring-1 ring-neutral-300 ring-inset", sent: "bg-sage/15", followup_1: "bg-sage/15",
  followup_2: "bg-sage/15", replied: "bg-sage text-white!", no_reply: "bg-neutral-200",
  bounced: "bg-red-100 text-red-800", skip: "bg-neutral-200",
};

export default function StatusChip({ status }: { status: Status }) {
  // the sheet is hand-edited, so it may hold a status the bot doesn't know
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap text-ink ${STYLES[status] ?? "bg-neutral-200"}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

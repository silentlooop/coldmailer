import { Reply } from "lucide-react";
import Avatar from "@/components/avatar";
import { Card, Empty } from "./card";
import type { recentReplies } from "@/lib/stats";
import { timeAgo } from "@/lib/time";

export default function RecentReplies({ replies, now }: { replies: ReturnType<typeof recentReplies>; now: Date }) {
  return (
    <Card title="Recent Replies" icon={Reply} link={{ href: "/contacts?status=replied", label: "View all replies" }}
      className="md:col-span-2 xl:col-span-3">
      {replies.length === 0 ? (
        <Empty>No replies yet</Empty>
      ) : (
        <ul className="divide-y">
          {replies.map(({ contact, at }) => (
            <li key={contact.email} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Avatar name={contact.name} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{contact.name}</p>
                <p className="truncate text-xs text-neutral-500">{contact.company}</p>
              </div>
              <span className="ml-auto text-xs whitespace-nowrap text-neutral-500">{timeAgo(at, now)}</span>
              <span className="rounded-full bg-lime px-3 py-1 text-xs font-semibold">Replied</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

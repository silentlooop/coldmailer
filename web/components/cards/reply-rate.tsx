import { MessageCircle } from "lucide-react";
import { Card, Empty, Stat } from "./card";
import type { replyRate } from "@/lib/stats";

export default function ReplyRate({ rate }: { rate: ReturnType<typeof replyRate> }) {
  return (
    <Card title="Reply Rate" icon={MessageCircle} link={{ href: "/contacts?status=replied", label: "View replies" }}>
      {rate.overall === null ? (
        <Empty>No emails sent yet</Empty>
      ) : (
        <div className="mt-auto flex items-end justify-between gap-2">
          <Stat value={`${rate.overall}%`} unit="all time" />
          <p className="text-right text-xs">
            <span className="block text-neutral-500">Avg this month</span>
            <span className="font-semibold">{rate.month === null ? "–" : `${rate.month}%`}</span>
          </p>
        </div>
      )}
    </Card>
  );
}

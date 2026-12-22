import { ListOrdered } from "lucide-react";
import { Card, Empty, Stat } from "./card";

export default function Queue({ queued, dailyLimit }: { queued: number; dailyLimit: number }) {
  const days = Math.ceil(queued / dailyLimit);
  return (
    <Card title="Queue" icon={ListOrdered} link={{ href: "/contacts?status=queued", label: "View queue" }}>
      {queued === 0 ? (
        <Empty>No contacts queued</Empty>
      ) : (
        <div className="mt-auto flex items-end justify-between gap-2">
          <Stat value={queued} unit="waiting" />
          <p className="text-right text-xs">
            <span className="block text-neutral-500">At {dailyLimit} a day</span>
            <span className="font-semibold">~{days} {days === 1 ? "day" : "days"}</span>
          </p>
        </div>
      )}
    </Card>
  );
}

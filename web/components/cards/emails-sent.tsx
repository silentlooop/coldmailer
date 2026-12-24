import { Send } from "lucide-react";
import { Card, Empty, Stat } from "./card";
import type { contactCounts, sentInRange } from "@/lib/stats";

type Props = {
  sent: ReturnType<typeof sentInRange>;
  counts: ReturnType<typeof contactCounts>;
  period: string;
};

const BAR = ["bg-lavender", "bg-ink", "bg-lime"];

export default function EmailsSent({ sent, counts, period }: Props) {
  // bubble area follows the count; the limits keep each number readable and uncovered
  const size = (n: number, max: number) =>
    `${Math.min(max, Math.max(32, Math.sqrt(n / Math.max(1, counts.emailed)) * 66))}%`;
  const bubbles = [
    { label: "sent", value: counts.emailed, max: 66, style: "bg-lavender text-ink left-0 top-0" },
    { label: "no reply", value: counts.noReply, max: 36, style: "bg-ink text-white right-0 top-[8%]" },
    { label: "replied", value: counts.replied, max: 44, style: "bg-lime text-ink left-[44%] bottom-0 z-[1]" },
  ];

  return (
    <Card title="Emails Sent" icon={Send} className="xl:row-span-2">
      <Stat value={sent.total} unit={`sent ${period}`} change={sent.change} />
      {counts.emailed === 0 ? (
        <Empty>No emails sent yet</Empty>
      ) : (
        <>
          <div className="relative mx-auto my-auto aspect-[1/0.82] w-full max-w-80" role="img"
            aria-label={bubbles.map((b) => `${b.value} ${b.label}`).join(", ")}>
            {bubbles.filter((b) => b.value > 0).map((b) => (
              <div key={b.label} style={{ width: size(b.value, b.max) }}
                className={`absolute flex aspect-square flex-col items-center justify-center rounded-full ring-2 ring-white ${b.style}`}>
                <span className="text-2xl font-bold tracking-tighter sm:text-3xl">{b.value}</span>
                <span className="text-[11px]">{b.label}</span>
              </div>
            ))}
          </div>
          <ul className="space-y-4">
            {counts.stages.map((stage, i) => (
              <li key={stage.label}>
                <div className="flex items-end justify-between">
                  <span className="text-3xl leading-none font-semibold tracking-tighter">
                    {stage.share}<span className="ml-1 text-xs font-normal text-neutral-500">%</span>
                  </span>
                  <span className="text-xs">{stage.label}</span>
                </div>
                <div className="mt-2 h-3 rounded-full bg-neutral-100">
                  <div className={`h-full rounded-full ${BAR[i]}`} style={{ width: `${stage.share}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-neutral-500">Share of {counts.active} contacts still in sequence</p>
        </>
      )}
    </Card>
  );
}

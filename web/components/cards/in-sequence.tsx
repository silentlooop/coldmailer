import { Card, Empty } from "./card";
import type { contactCounts } from "@/lib/stats";

export default function InSequence({ counts }: { counts: ReturnType<typeof contactCounts> }) {
  return (
    <Card title="In sequence">
      {counts.active === 0 ? (
        <Empty>No one is waiting on a reply</Empty>
      ) : (
        <ul className="space-y-4">
          {counts.stages.map((stage) => (
            <li key={stage.label}>
              <div className="flex justify-between text-sm">
                <span>{stage.label}</span>
                <span className="text-neutral-500">{stage.share}%</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-mist">
                <div className="h-full rounded-full bg-sage" style={{ width: `${stage.share}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

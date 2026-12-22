import { Grid3x3 } from "lucide-react";
import { Card, Empty, Stat } from "./card";
import { HEAT_HOURS, type activity } from "@/lib/stats";

// no sends, then light to dark
const SHADES = ["bg-neutral-100", "bg-lavender/40", "bg-lavender/70", "bg-lavender", "bg-[#7c66dc]"];

const clock = (hour: number) => `${String(Math.floor(hour)).padStart(2, "0")}:30`;

export default function SendingActivity({ data }: { data: ReturnType<typeof activity> }) {
  const empty = data.columns.every((c) => c.counts.every((n) => n === 0));
  return (
    <Card title="Sending Activity" icon={Grid3x3} link={{ href: "/contacts", label: "View contacts" }}
      className="md:col-span-2 xl:col-span-1">
      <Stat value={data.thisWeek} unit="this week" change={data.change} />
      {empty ? (
        <Empty>No emails sent in the last 14 days</Empty>
      ) : (
        <div className="mt-auto pt-4">
          <div className="flex gap-2">
            <div className="flex flex-col justify-between text-[10px] text-neutral-500">
              <span>{clock(HEAT_HOURS[0])}</span>
              <span>18:00</span>
            </div>
            <div className="grid flex-1 grid-cols-14 gap-1">
              {data.columns.map((column) => (
                <div key={column.label} className="flex flex-col items-center gap-1">
                  {column.counts.map((n, i) => (
                    <span key={i} title={`${column.label}, ${clock(HEAT_HOURS[i])}: ${n} sent`}
                      className={`aspect-square w-full max-w-3.5 rounded-full ${SHADES[n ? Math.ceil((n / data.max) * 4) : 0]}`} />
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex justify-between pl-9 text-[10px] text-neutral-500">
            <span>{data.columns[0].label}</span>
            <span>{data.columns[13].label}</span>
          </div>
        </div>
      )}
    </Card>
  );
}

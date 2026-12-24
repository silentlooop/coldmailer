import { Card, Empty } from "./card";
import { HEAT_HOURS, type activity } from "@/lib/stats";

// no sends, then light to dark
const SHADES = ["bg-mist", "bg-sage/25", "bg-sage/50", "bg-sage/75", "bg-sage"];

const clock = (hour: number) => `${String(Math.floor(hour)).padStart(2, "0")}:30`;

export default function SendingActivity({ data }: { data: ReturnType<typeof activity> }) {
  const empty = data.columns.every((c) => c.counts.every((n) => n === 0));
  return (
    <Card title="Sending activity" className="md:col-span-2"
      action={<span className="text-xs text-neutral-500">{data.thisWeek} this week</span>}>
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

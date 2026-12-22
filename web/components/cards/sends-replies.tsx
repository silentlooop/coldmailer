"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, type BarShapeProps } from "recharts";
import { Card, Empty } from "./card";
import type { series } from "@/lib/stats";

type Data = ReturnType<typeof series>;

const COLORS = { sent: "#ddf26b", replies: "#b8a9f5" };

export default function SendsReplies({ weekly, monthly }: { weekly: Data; monthly: Data }) {
  const [by, setBy] = useState<"week" | "month">("week");
  const data = by === "week" ? weekly : monthly;
  const total = (key: "sent" | "replies") => data.reduce((sum, d) => sum + d[key], 0);

  // the current period is solid, earlier ones are striped
  const shape = (key: "sent" | "replies") =>
    function PillBar({ x, y, width, height, index }: BarShapeProps) {
      if (!height) return <g />;
      return (
        <rect x={x} y={y} width={width} height={height} rx={Math.min(width, height) / 2}
          fill={index === data.length - 1 ? COLORS[key] : `url(#stripes-${key})`} />
      );
    };

  const toggle = (
    <div className="mr-1 flex rounded-full bg-white/10 p-1 text-xs">
      {(["week", "month"] as const).map((value) => (
        <button key={value} onClick={() => setBy(value)} aria-pressed={by === value}
          className={`rounded-full px-3 py-1 ${by === value ? "bg-white text-ink" : "text-white/80"}`}>
          {value === "week" ? "Weekly" : "Monthly"}
        </button>
      ))}
    </div>
  );

  return (
    <Card dark title="Sends & Replies" icon={BarChart3} action={toggle}
      link={{ href: "/contacts?status=replied", label: "View replies" }} className="md:col-span-2">
      {total("sent") === 0 ? (
        <Empty>No emails sent yet</Empty>
      ) : (
        <>
          <div className="flex gap-10">
            {(["sent", "replies"] as const).map((key) => (
              <div key={key} className="border-l-4 pl-3" style={{ borderColor: COLORS[key] }}>
                <p className="text-4xl leading-none font-semibold tracking-tighter">{total(key)}</p>
                <p className="mt-1 text-xs text-white/60">{key === "sent" ? "emails sent" : "replies"}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} barGap={2} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  {(["sent", "replies"] as const).map((key) => (
                    <pattern key={key} id={`stripes-${key}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill={COLORS[key]} opacity="0.12" />
                      <rect width="2" height="6" fill={COLORS[key]} opacity="0.4" />
                    </pattern>
                  ))}
                </defs>
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0}
                  tick={{ fill: "#a3a3a3", fontSize: 11 }} />
                <Tooltip cursor={{ fill: "#ffffff0d" }} itemStyle={{ color: "#fff" }}
                  contentStyle={{ background: "#2c2c2e", border: 0, borderRadius: 12, fontSize: 12 }} />
                <Bar dataKey="sent" name="Sent" shape={shape("sent")} maxBarSize={24} isAnimationActive={false} />
                <Bar dataKey="replies" name="Replies" shape={shape("replies")} maxBarSize={24} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Card>
  );
}

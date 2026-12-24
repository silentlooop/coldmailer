"use client";

import { useState } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, type BarShapeProps } from "recharts";
import { Card, Empty } from "./card";
import type { series } from "@/lib/stats";

type Data = ReturnType<typeof series>;

const COLORS = { sent: "#3f6b45", replies: "#0f1110" };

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
    <div className="flex rounded-full border p-1">
      {(["week", "month"] as const).map((value) => (
        <button key={value} onClick={() => setBy(value)} aria-pressed={by === value}
          className={`button-text rounded-full px-3 py-0.5 ${by === value ? "bg-ink text-white" : "text-neutral-600"}`}>
          {value === "week" ? "Weekly" : "Monthly"}
        </button>
      ))}
    </div>
  );

  return (
    <Card title="Sends & replies" action={toggle} className="md:col-span-2">
      {total("sent") === 0 ? (
        <Empty>No emails sent yet</Empty>
      ) : (
        <>
          <div className="flex gap-10">
            {(["sent", "replies"] as const).map((key) => (
              <div key={key} className="border-l-4 pl-3" style={{ borderColor: COLORS[key] }}>
                <p className="font-serif text-4xl leading-none">{total(key)}</p>
                <p className="mt-1 text-xs text-neutral-500">{key === "sent" ? "emails sent" : "replies"}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} barGap={2} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <defs>
                  {(["sent", "replies"] as const).map((key) => (
                    <pattern key={key} id={`stripes-${key}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill={COLORS[key]} opacity="0.15" />
                      <rect width="2" height="6" fill={COLORS[key]} opacity="0.5" />
                    </pattern>
                  ))}
                </defs>
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0}
                  tick={{ fill: "#737373", fontSize: 11 }} />
                <Tooltip cursor={{ fill: "#0f11100a" }}
                  contentStyle={{ border: "1px solid #e6e6e1", borderRadius: 12, fontSize: 12 }} />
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

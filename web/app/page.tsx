import RangeMenu from "@/components/range-menu";
import PageTitle from "@/components/page-title";
import InSequence from "@/components/cards/in-sequence";
import Numbers from "@/components/cards/numbers";
import RecentReplies from "@/components/cards/recent-replies";
import SendingActivity from "@/components/cards/sending-activity";
import SendsReplies from "@/components/cards/sends-replies";
import { getConfig } from "@/lib/config";
import { getContacts } from "@/lib/sheet";
import { RANGES, activity, contactCounts, leftToday, recentReplies, replyRate, sentInRange, series, type Range } from "@/lib/stats";
import { format, nowIst } from "@/lib/time";

export default async function Overview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: value = "" } = await searchParams;
  const range: Range = Object.hasOwn(RANGES, value) ? (value as Range) : "week";
  const rows = await getContacts();
  const now = nowIst();
  const config = getConfig();
  const counts = contactCounts(rows);
  const sent = sentInRange(rows, range, now);
  const rate = replyRate(rows, now);
  const days = Math.ceil(counts.queued / config.dailyLimit);
  const change = sent.change == null ? "" : `, ${sent.change > 0 ? "+" : ""}${sent.change}%`;

  return (
    <>
      <PageTitle title="Your outreach," accent="at a glance." subtitle={format(now, { day: "numeric", month: "long", year: "numeric" })}>
        <RangeMenu range={range} />
      </PageTitle>

      <Numbers items={[
        { label: "Queued", value: counts.queued, note: counts.queued ? `about ${days} ${days === 1 ? "day" : "days"} to clear` : "nothing waiting" },
        { label: "Sent", value: sent.total, note: `${RANGES[range].toLowerCase()}${change}` },
        { label: "Reply rate", value: rate.overall === null ? "–" : `${rate.overall}%`, note: rate.month === null ? "all time" : `${rate.month}% this month` },
        { label: "Left today", value: leftToday(rows, config, now), note: `of ${config.dailyLimit} a day` },
      ]} />

      <div className="grid gap-4 md:grid-cols-3">
        <SendsReplies weekly={series(rows, "week", now)} monthly={series(rows, "month", now)} />
        <RecentReplies replies={recentReplies(rows)} now={now} />
        <SendingActivity data={activity(rows, now)} />
        <InSequence counts={counts} />
      </div>
    </>
  );
}

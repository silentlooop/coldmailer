import RangeMenu from "@/components/range-menu";
import EmailsSent from "@/components/cards/emails-sent";
import Queue from "@/components/cards/queue";
import RecentReplies from "@/components/cards/recent-replies";
import ReplyRate from "@/components/cards/reply-rate";
import SendingActivity from "@/components/cards/sending-activity";
import SendsReplies from "@/components/cards/sends-replies";
import { getConfig } from "@/lib/config";
import { getContacts } from "@/lib/sheet";
import { RANGES, activity, contactCounts, recentReplies, replyRate, sentInRange, series, type Range } from "@/lib/stats";
import { format, nowIst } from "@/lib/time";

export default async function Overview({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: value = "" } = await searchParams;
  const range: Range = Object.hasOwn(RANGES, value) ? (value as Range) : "week";
  const rows = await getContacts();
  const now = nowIst();
  const config = getConfig();
  const counts = contactCounts(rows);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">Outreach Overview</h1>
          <p className="mt-1 text-sm text-neutral-600">Your internship outreach at a glance.</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-neutral-600">{format(now, { day: "numeric", month: "long", year: "numeric" })}</span>
          <RangeMenu range={range} />
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <EmailsSent sent={sentInRange(rows, range, now)} counts={counts} period={RANGES[range].toLowerCase()} />
        <div className="grid gap-3">
          <ReplyRate rate={replyRate(rows, now)} />
          <Queue queued={counts.queued} dailyLimit={config.dailyLimit} />
        </div>
        <SendingActivity data={activity(rows, now)} />
        <SendsReplies weekly={series(rows, "week", now)} monthly={series(rows, "month", now)} />
        <RecentReplies replies={recentReplies(rows)} now={now} />
      </div>
    </>
  );
}

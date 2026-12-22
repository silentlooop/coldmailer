import { Lock } from "lucide-react";
import PageTitle from "@/components/page-title";
import { botStatus } from "@/lib/bot";
import { getConfig } from "@/lib/config";
import { isMock } from "@/lib/env";
import { getContacts } from "@/lib/sheet";
import { getTemplates } from "@/lib/templates";

function Panel({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section className="rounded-3xl bg-white p-6">
      <h2 className="mb-2 flex items-center gap-2 font-semibold">
        {title} <Lock aria-label="Read-only" className="size-3.5 text-neutral-400" />
      </h2>
      <dl className="divide-y text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-3">
            <dt className="text-neutral-600">{label}</dt>
            <dd className="text-right font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default async function Settings() {
  const config = getConfig();
  const status = await botStatus(config);
  const templates = await getTemplates(await getContacts());
  const days = (n: number) => `${n} working ${n === 1 ? "day" : "days"}`;

  return (
    <>
      <PageTitle title="Settings" subtitle="Read-only. Change limits in the bot's .env and emails in its templates folder." />
      {config.testRecipient && (
        <p className="rounded-2xl bg-lime px-5 py-3 text-sm font-semibold">
          Test mode: every email goes to {config.testRecipient}
        </p>
      )}
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Panel title="Sending" rows={[
          ["Send window", "Mon–Fri, 09:30–18:00 IST"],
          ["Daily limit", `${config.dailyLimit} emails`],
          ["Follow-up 1", `${days(config.followup1Days)} after the first email`],
          ["Follow-up 2", `${days(config.followup2Days)} after follow-up 1`],
        ]} />
        <Panel title="Bot status" rows={[
          ["Data", isMock() ? "Mock data" : "Google Sheet"],
          ...(status
            ? ([
                ["State", status.stopped ? `Stopped: login failed at ${status.stopped.at}` : status.backoffUntil ? `Paused until ${status.backoffUntil}` : "No errors recorded"],
                ["Last reply check", status.lastCheck ?? "Never"],
                ["Tokens left today", `${status.tokensLeft} of ${config.dailyLimit}`],
              ] as [string, string][])
            : []),
        ]} />
      </div>

      <section className="rounded-3xl bg-white p-6">
        <h2 className="mb-2 font-semibold">Templates</h2>
        {templates.length === 0 ? (
          <p className="py-4 text-sm text-neutral-500">No templates yet</p>
        ) : (
          <div className="divide-y">
            {templates.map((t) => (
              <details key={t.file} className="py-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  {t.file}
                  <span className="ml-2 font-normal text-neutral-500">
                    {t.contacts} {t.contacts === 1 ? "contact" : "contacts"}
                  </span>
                </summary>
                {t.subject && <p className="mt-3 text-sm font-bold">{t.subject}</p>}
                <p className="mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap">{t.body}</p>
              </details>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

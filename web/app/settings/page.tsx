import PageTitle from "@/components/page-title";
import ModeSwitch from "@/components/settings/mode-switch";
import SettingsForm from "@/components/settings/settings-form";
import { botStatus } from "@/lib/bot";
import { getConfig } from "@/lib/config";
import { isMock } from "@/lib/env";
import { NUMBERS, TABS } from "@/lib/settings";
import { getContacts } from "@/lib/sheet";
import { getTemplates } from "@/lib/templates";

export default async function Settings() {
  const config = getConfig();
  const status = await botStatus(config);
  const templates = await getTemplates(await getContacts());
  const values = {
    DAILY_LIMIT: String(config.dailyLimit),
    MAX_NEW_PER_COMPANY_PER_DAY: String(config.maxNewPerCompany),
    FOLLOWUP_1_DAYS: String(config.followup1Days),
    FOLLOWUP_2_DAYS: String(config.followup2Days),
    NO_REPLY_DAYS: String(config.noReplyDays),
    SENDER_NAME: config.senderName,
  };

  return (
    <>
      <PageTitle title="Your" accent="settings." subtitle="Emails are sent on weekdays, 09:30–18:00 IST." />
      {isMock() ? (
        <p className="rounded-3xl border p-6 text-sm">Editing is off with mock data.</p>
      ) : (
        <ModeSwitch testRecipient={config.testRecipient} suggested={config.lastTestRecipient} tab={config.sheetTab} nextTab={config.testRecipient ? TABS.working : TABS.test} />
      )}
      <SettingsForm
        disabled={isMock()}
        values={values}
        fields={[{ key: "SENDER_NAME", label: "Your name" }, ...NUMBERS]}
      />
      {status && (
        <p className="rounded-3xl border px-6 py-4 text-sm">
          <span className="font-semibold">Bot: </span>
          {status.stopped
            ? `stopped, login failed at ${status.stopped.at}`
            : status.backoffUntil
              ? `paused until ${status.backoffUntil}`
              : "no errors"}
          . Last reply check: {status.lastCheck ?? "never"}. Left today: {status.tokensLeft} of {config.dailyLimit}.
        </p>
      )}

      <section className="rounded-3xl border p-6">
        <h2 className="mb-2 font-serif text-2xl">Templates</h2>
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

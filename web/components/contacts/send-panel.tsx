"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Send } from "lucide-react";
import { send, status, stop, type Result } from "@/app/contacts/actions";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { SendStatus } from "@/lib/sender";

type Props = { initial: SendStatus; pending: number; blocked: string; testRecipient: string };

export default function SendPanel({ initial, pending, blocked, testRecipient }: Props) {
  const router = useRouter();
  const [current, setCurrent] = useState(initial);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  // follow the bot while it runs, reloading the table after each email
  useEffect(() => {
    if (!current.running) return;
    const timer = setInterval(async () => {
      const next = await status();
      setCurrent(next);
      if (next.sent !== current.sent || !next.running) router.refresh();
    }, 4000);
    return () => clearInterval(timer);
  }, [current.running, current.sent, router]);

  function act(action: () => Promise<Result>) {
    start(async () => {
      const result = await action();
      setError("error" in result ? result.error : "");
      setConfirming(false);
      setCurrent(await status());
    });
  }

  const emails = `${pending} ${pending === 1 ? "email" : "emails"}`;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-3xl border px-5 py-4">
      <p className="mr-auto text-sm" role="status">
        {current.running ? (
          <span className="font-semibold">{current.sent} sent. {current.message}</span>
        ) : (
          <>
            <span className="font-semibold">{blocked ? "Send pending emails" : `${emails} ready to send`}</span>
            <span className="block text-xs text-neutral-500">
              {current.message ? `Last run: ${current.sent} sent. ${current.message}` : blocked}
            </span>
          </>
        )}
        {error && <span className="block text-xs text-red-700">{error}</span>}
      </p>

      {current.running ? (
        <button disabled={busy} onClick={() => act(stop)} className="h-11 rounded-full border px-5 text-sm font-semibold disabled:opacity-50">
          Stop
        </button>
      ) : (
        <Dialog open={confirming} onOpenChange={setConfirming}>
          <DialogTrigger disabled={!!blocked} title={blocked} className="flex h-11 items-center gap-2 rounded-full bg-sage px-5 text-sm font-semibold text-white disabled:bg-mist disabled:text-neutral-500">
            <Send className="size-4" /> Send pending
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Send {emails}?</DialogTitle>
              <DialogDescription>
                {testRecipient ? `Test mode: every email goes to ${testRecipient}.` : "These go to your real contacts."}{" "}
                The bot sends 2 at once, then one every few minutes. Keep your Mac awake until it finishes.
              </DialogDescription>
            </DialogHeader>
            <button disabled={busy} onClick={() => act(send)} className="h-10 rounded-full bg-ink text-sm font-semibold text-white disabled:opacity-50">
              {busy ? "Starting…" : "Send"}
            </button>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

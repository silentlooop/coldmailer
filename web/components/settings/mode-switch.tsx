"use client";

import { useState, useTransition } from "react";
import { setMode } from "@/app/settings/actions";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Props = { testRecipient: string; suggested: string; tab: string };

export default function ModeSwitch({ testRecipient, suggested, tab }: Props) {
  const testing = testRecipient !== "";
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState(suggested);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await setMode(testing ? "" : address);
      if ("error" in result) setError(result.error);
      else setOpen(false);
    });
  }

  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-3xl px-6 py-5 ${testing ? "bg-lime" : "bg-ink text-white"}`}>
      <p className="mr-auto">
        <span className="block font-bold">{testing ? "Test mode" : "Working mode"}</span>
        <span className="text-sm">
          {testing ? `Every email goes to ${testRecipient}.` : "Emails go to your real contacts."} Sheet tab: {tab}
        </span>
      </p>
      <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); setAddress(suggested); }}>
        <DialogTrigger className={`h-11 rounded-full px-5 text-sm font-semibold ${testing ? "bg-ink text-white" : "bg-white text-ink"}`}>
          Switch to {testing ? "working" : "test"} mode
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Switch to {testing ? "working" : "test"} mode?</DialogTitle>
            <DialogDescription>
              {testing
                ? `Emails will go to the real people in the "${tab}" tab. If that tab has rows marked sent during testing, delete them first, or those people get follow-ups.`
                : "Every email will go to the address below instead of your contacts."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            {!testing && (
              <label className="block text-sm font-medium">
                Test email address
                <input type="email" required value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 h-10 w-full rounded-xl border px-3 font-normal" />
              </label>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button disabled={pending} className="h-10 w-full rounded-full bg-ink text-sm font-semibold text-white disabled:opacity-50">
              {pending ? "Saving…" : `Switch to ${testing ? "working" : "test"} mode`}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

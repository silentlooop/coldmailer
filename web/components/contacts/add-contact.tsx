"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { add } from "@/app/contacts/actions";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const FIELDS = [
  { name: "name", label: "Name", type: "text" },
  { name: "email", label: "Email", type: "email" },
  { name: "company", label: "Company", type: "text" },
] as const;

export default function AddContact() {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => {
      const result = await add({
        name: String(form.get("name")),
        email: String(form.get("email")),
        company: String(form.get("company")),
      });
      if ("error" in result) setError(result.error);
      else setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); setError(""); }}>
      <DialogTrigger className="flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-white">
        <Plus className="size-4" /> Add contact
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add contact</DialogTitle>
          <DialogDescription>The bot will email this person when their turn comes.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          {FIELDS.map((field) => (
            <label key={field.name} className="block text-sm font-medium">
              {field.label}
              <input name={field.name} type={field.type} required className="mt-1 h-10 w-full rounded-xl border px-3 font-normal" />
            </label>
          ))}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button disabled={pending} className="h-10 w-full rounded-full bg-ink text-sm font-semibold text-white disabled:opacity-50">
            {pending ? "Adding…" : "Add to queue"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

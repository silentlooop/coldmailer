"use client";

import { useState, useTransition } from "react";
import { save, type Result } from "@/app/settings/actions";
import type { SettingsInput } from "@/lib/settings";

type Field = { key: keyof SettingsInput; label: string; min?: number; max?: number };

export default function SettingsForm({ fields, values, disabled }: { fields: Field[]; values: SettingsInput; disabled: boolean }) {
  const [form, setForm] = useState(values);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => setResult(await save(form)));
  }

  return (
    <form onSubmit={submit} className="rounded-3xl bg-white p-6">
      <fieldset disabled={disabled || pending} className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ key, label, min, max }) => (
          <label key={key} className="block text-sm font-medium">
            {label}
            <input
              type={min === undefined ? "text" : "number"}
              min={min}
              max={max}
              required
              value={form[key]}
              onChange={(e) => { setForm({ ...form, [key]: e.target.value }); setResult(null); }}
              className="mt-1 h-10 w-full rounded-xl border px-3 font-normal disabled:bg-neutral-100"
            />
          </label>
        ))}
      </fieldset>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button disabled={disabled || pending} className="h-10 rounded-full bg-ink px-6 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        <p role="status" className={`text-sm ${result && "error" in result ? "text-red-700" : "text-neutral-600"}`}>
          {result && ("error" in result ? result.error : "Saved.")}
        </p>
      </div>
    </form>
  );
}

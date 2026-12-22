"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import ContactDrawer from "./contact-drawer";
import StatusChip, { STATUS_LABELS } from "@/components/status-chip";
import type { Contact } from "@/lib/types";

const select = "h-11 rounded-full bg-white px-4 text-sm";

// rows can share an email, so the company is part of the identity
const idOf = (c: Contact) => `${c.email}|${c.company}`;

type Props = { contacts: Contact[]; initialQuery: string; initialStatus: string };

export default function ContactsTable({ contacts, initialQuery, initialStatus }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState(initialStatus);
  const [company, setCompany] = useState("all");
  const [openId, setOpenId] = useState("");

  const companies = [...new Set(contacts.map((c) => c.company).filter(Boolean))].sort();
  const needle = query.trim().toLowerCase();
  const rows = contacts.filter(
    (c) =>
      (status === "all" || (c.status || "queued") === status) &&
      (company === "all" || c.company === company) &&
      `${c.name} ${c.email} ${c.company}`.toLowerCase().includes(needle),
  );
  const open = contacts.find((c) => idOf(c) === openId);

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-neutral-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter contacts"
            placeholder="Name, email or company" className="h-11 w-full rounded-full bg-white pr-4 pl-11 text-sm" />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className={select}>
          <option value="all">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value || "queued"}>{label}</option>
          ))}
        </select>
        <select value={company} onChange={(e) => setCompany(e.target.value)} aria-label="Company" className={select}>
          <option value="all">All companies</option>
          {companies.map((name) => <option key={name}>{name}</option>)}
        </select>
      </div>

      <div className="overflow-x-auto rounded-3xl bg-white p-2">
        {rows.length === 0 ? (
          <p className="py-12 text-center text-sm text-neutral-500">
            {contacts.length ? "No contacts match" : "No contacts yet"}
          </p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-neutral-500">
              <tr>
                <th className="p-3 font-medium">Name</th>
                <th className="p-3 font-medium">Company</th>
                <th className="hidden p-3 font-medium md:table-cell">Email</th>
                <th className="p-3 font-medium">Status</th>
                <th className="hidden p-3 font-medium lg:table-cell">First sent</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c, i) => (
                <tr key={`${idOf(c)}|${i}`} onClick={() => setOpenId(idOf(c))} className="cursor-pointer border-t hover:bg-neutral-50">
                  <td className="p-3 font-semibold">
                    <button className="text-left">{c.name || "(no name)"}</button>
                  </td>
                  <td className="p-3">{c.company}</td>
                  <td className="hidden p-3 text-neutral-600 md:table-cell">{c.email}</td>
                  <td className="p-3"><StatusChip status={c.status} /></td>
                  <td className="hidden p-3 text-neutral-600 lg:table-cell">{c.sent_at || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {open && <ContactDrawer key={openId} contact={open} onClose={() => setOpenId("")} />}
    </>
  );
}

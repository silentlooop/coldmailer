"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarClock, FileText, LayoutGrid, MailCheck, Reply, Send, Settings, Users } from "lucide-react";

type Props = { queued: number; newReplies: number; leftToday: number };

export default function Sidebar({ queued, newReplies, leftToday }: Props) {
  const path = usePathname();
  const items = [
    { href: "/", label: "Overview", icon: LayoutGrid },
    { href: "/contacts", label: "Contacts", icon: Users, badge: queued },
    { href: "/templates", label: "Templates", icon: FileText },
    { href: "/follow-ups", label: "Follow-ups", icon: CalendarClock },
    { href: "/replies", label: "Replies", icon: Reply, badge: newReplies },
    { href: "/settings", label: "Settings", icon: Settings },
  ];

  return (
    <aside className="fixed inset-y-0 left-0 z-10 flex w-[76px] flex-col gap-8 overflow-y-auto bg-ink p-3 text-white lg:w-60 lg:p-4">
      <Link href="/" className="flex items-center justify-center gap-2 pt-3 text-xl font-bold lg:justify-start lg:px-2">
        <Send className="size-6 text-lime" />
        <span className="hidden lg:inline">coldmailer</span>
      </Link>

      <nav className="space-y-1.5">
        {items.map(({ href, label, icon: Icon, badge }) => (
          <Link
            key={href}
            href={href}
            title={label}
            aria-current={path === href ? "page" : undefined}
            className={`relative flex h-11 items-center justify-center gap-3 rounded-full text-sm font-medium lg:justify-start lg:px-4 ${
              path === href ? "bg-white text-ink" : "text-white/80 hover:bg-white/10"
            }`}
          >
            <Icon className="size-[18px]" />
            <span className="sr-only lg:not-sr-only">{label}</span>
            {!!badge && (
              <span className="absolute -top-0.5 right-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-lime px-1 text-[11px] font-semibold text-ink lg:static lg:ml-auto">
                {badge}
              </span>
            )}
          </Link>
        ))}
      </nav>

      <div className="mt-auto hidden rounded-3xl bg-lime p-4 text-ink lg:block">
        <MailCheck className="mb-3 size-8" />
        <p className="text-lg leading-tight font-bold">Today&apos;s queue: {leftToday} {leftToday === 1 ? "email" : "emails"} left</p>
        <p className="mt-1 text-xs">The bot sends these on weekdays, 09:30–18:00.</p>
        <Link href="/contacts" className="mt-4 block rounded-full bg-ink py-2.5 text-center text-sm font-semibold text-white hover:bg-black">
          View queue
        </Link>
      </div>
    </aside>
  );
}

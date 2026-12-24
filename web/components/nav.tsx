"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";

export default function Nav({ queued }: { queued: number }) {
  const path = usePathname();
  const items = [
    { href: "/", label: "Overview" },
    { href: "/contacts", label: "Contacts", badge: queued },
    { href: "/settings", label: "Settings" },
  ];

  return (
    <header className="sticky top-0 z-10 bg-white/80 backdrop-blur">
      <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto] items-center gap-3 px-4 py-4 md:grid-cols-[1fr_auto_1fr] md:px-7">
        <Link href="/" className="font-serif text-2xl">coldmailer</Link>
        <nav className="order-last col-span-2 flex justify-self-center rounded-full border p-1 md:order-none md:col-span-1">
          {items.map(({ href, label, badge }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm ${path === href ? "bg-mist font-medium" : "hover:bg-mist"}`}>
              {label}
              {!!badge && <span className="text-xs text-sage">{badge}</span>}
            </Link>
          ))}
        </nav>
        {/* opens the send panel, which asks before anything is sent */}
        <Link href="/contacts" className="flex h-10 items-center gap-2 justify-self-end rounded-full bg-ink px-5 text-sm font-medium text-white">
          Send pending <ArrowUpRight className="size-4" />
        </Link>
      </div>
    </header>
  );
}

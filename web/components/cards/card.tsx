import Link from "next/link";
import { MoreVertical, type LucideIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Props = {
  title: string;
  icon: LucideIcon;
  link: { href: string; label: string };
  action?: React.ReactNode;
  dark?: boolean;
  className?: string;
  children: React.ReactNode;
};

export function Card({ title, icon: Icon, link, action, dark, className = "", children }: Props) {
  return (
    <section className={`flex min-w-0 flex-col rounded-3xl p-5 ${dark ? "bg-ink text-white" : "bg-white"} ${className}`}>
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${dark ? "bg-white/10" : "bg-neutral-100"}`}>
          <Icon className="size-[18px]" />
        </span>
        <h2 className="font-semibold">{title}</h2>
        <div className="ml-auto flex items-center gap-1">
          {action}
          <DropdownMenu>
            <DropdownMenuTrigger aria-label={`${title} options`} className={`rounded-full p-1.5 ${dark ? "hover:bg-white/10" : "hover:bg-neutral-100"}`}>
              <MoreVertical className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem render={<Link href={link.href} />}>{link.label}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      {children}
    </section>
  );
}

/** Large number with a small unit and an optional change badge. */
export function Stat({ value, unit, change }: { value: number | string; unit: string; change?: number | null }) {
  const text = typeof value === "number"
    ? new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value).toLowerCase()
    : value;
  return (
    <p className="flex items-end gap-1.5">
      <span className="text-5xl leading-none font-bold tracking-tighter">{text}</span>
      <span className="flex flex-col items-start gap-1">
        {change != null && (
          <span className="rounded-full bg-lime px-2 py-0.5 text-[11px] font-semibold text-ink">
            {change > 0 ? "+" : ""}{change}%
          </span>
        )}
        <span className="text-xs text-neutral-500">{unit}</span>
      </span>
    </p>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-neutral-500">{children}</p>;
}

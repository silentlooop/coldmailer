import Form from "next/form";
import Link from "next/link";
import { Bell, ChevronDown, Search } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import Avatar from "@/components/avatar";

type Props = { user: { name: string; email: string }; newReplies: number };

export default function Header({ user, newReplies }: Props) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <DropdownMenu>
        <DropdownMenuTrigger className="flex items-center gap-3 rounded-full text-left">
          <Avatar name={user.name} />
          <span>
            <span className="block text-sm font-semibold">{user.name}</span>
            <span className="block text-xs text-neutral-600">{user.email}</span>
          </span>
          <ChevronDown className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuItem render={<Link href="/settings" />}>Settings</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="flex flex-1 items-center justify-end gap-2">
        <Form action="/contacts" className="relative w-full max-w-64">
          <Search className="absolute top-1/2 left-4 size-4 -translate-y-1/2 text-neutral-500" />
          <input
            name="q"
            aria-label="Search contacts"
            placeholder="Search contacts"
            className="h-11 w-full rounded-full bg-white pr-4 pl-11 text-sm placeholder:text-neutral-500"
          />
        </Form>
        <Link href="/contacts?status=replied" aria-label={`${newReplies} new replies`} className="relative flex size-11 shrink-0 items-center justify-center rounded-full bg-white">
          <Bell className="size-[18px]" />
          {newReplies > 0 && (
            <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-lime text-[10px] font-semibold">
              {newReplies}
            </span>
          )}
        </Link>
      </div>
    </header>
  );
}

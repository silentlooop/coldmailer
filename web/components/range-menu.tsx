"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RANGES, type Range } from "@/lib/stats";

export default function RangeMenu({ range }: { range: Range }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-medium">
        {RANGES[range]} <ChevronDown className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {Object.entries(RANGES).map(([key, label]) => (
          <DropdownMenuItem key={key} render={<Link href={`/?range=${key}`} />}>{label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

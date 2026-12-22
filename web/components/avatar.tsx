export default function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  return (
    <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-lavender text-sm font-bold text-ink">
      {initials}
    </span>
  );
}

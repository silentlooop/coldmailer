import Avatar from "@/components/avatar";

export default function Header({ name, email }: { name: string; email: string }) {
  return (
    <header className="flex items-center gap-3">
      <Avatar name={name} />
      <div>
        <p className="text-sm font-semibold">{name}</p>
        <p className="text-xs text-neutral-600">{email}</p>
      </div>
    </header>
  );
}

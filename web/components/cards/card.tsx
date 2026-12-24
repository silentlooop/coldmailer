type Props = {
  title: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
};

export function Card({ title, action, className = "", children }: Props) {
  return (
    <section className={`flex min-w-0 flex-col rounded-3xl border p-6 ${className}`}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="flex flex-1 items-center justify-center py-8 text-center text-sm text-neutral-500">{children}</p>;
}

type Item = { value: number | string; label: string; note: string };

/** The headline numbers in one row, split by hairlines. */
export default function Numbers({ items }: { items: Item[] }) {
  return (
    <dl className="grid grid-cols-2 gap-px border-y bg-border md:grid-cols-4">
      {items.map(({ value, label, note }) => (
        <div key={label} className="bg-white px-2 py-6 text-center">
          <dt className="text-sm">{label}</dt>
          <dd className="my-2 font-serif text-6xl leading-none">{value}</dd>
          <dd className="text-xs text-neutral-500">{note}</dd>
        </div>
      ))}
    </dl>
  );
}

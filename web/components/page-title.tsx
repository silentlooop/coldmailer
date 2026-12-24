type Props = { title: string; accent: string; subtitle: string; children?: React.ReactNode };

/** Serif heading whose second line is set in grey-green italic. */
export default function PageTitle({ title, accent, subtitle, children }: Props) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-serif text-5xl leading-none tracking-tight md:text-6xl">
          {title}
          <span className="block text-sage/70 italic">{accent}</span>
        </h1>
        <p className="mt-3 text-sm text-neutral-600">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

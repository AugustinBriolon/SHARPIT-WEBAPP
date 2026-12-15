import type { ReactNode } from 'react';

/** One card of the console: a title, its content, and the one sentence that says how to read it. */
export function AdminPanel({
  title,
  aside,
  note,
  className = '',
  children,
}: {
  title: string;
  aside?: ReactNode;
  note?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`analysis-panel flex min-w-0 flex-col px-5 py-4 ${className}`}>
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="text-card-title">{title}</h2>
        {aside ? <div className="text-label">{aside}</div> : null}
      </header>
      <div className="mt-3 flex-1">{children}</div>
      {note ? <p className="text-label mt-3">{note}</p> : null}
    </section>
  );
}

/** A table row of the console: a name, a quiet detail, and a figure aligned right. */
export function AdminRow({
  label,
  detail,
  value,
}: {
  label: ReactNode;
  detail?: ReactNode;
  value: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 text-sm">
      <p className="min-w-0 truncate">
        {label}
        {detail ? <span className="text-muted-foreground ml-2 text-xs">{detail}</span> : null}
      </p>
      <p className="text-data shrink-0">{value}</p>
    </div>
  );
}

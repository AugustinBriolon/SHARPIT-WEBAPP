import { cn } from '@sharpit/app/lib/utils';
import { DATA } from '@/components/landing/landing-parts';

export function NumberField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block" htmlFor={id}>
      <span className="text-foreground text-sm font-medium">{label}</span>
      <input
        id={id}
        inputMode="decimal"
        value={value}
        className={cn(
          DATA,
          'border-border bg-card text-foreground mt-2 block h-12 w-full rounded-xl border px-4 text-base',
          'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
        )}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="text-muted-foreground mt-1 block text-xs">{hint}</span>
    </label>
  );
}

export function ResultTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: [string, string];
  rows: { name: string; value: string }[];
}) {
  return (
    <table
      aria-live="polite"
      className="mt-6 w-full border-collapse text-left text-sm sm:text-base"
    >
      <caption className="text-muted-foreground mb-2 text-left text-sm">{caption}</caption>
      <thead>
        <tr className="border-border/60 text-muted-foreground border-b">
          <th className="py-2 pr-3 font-medium">{head[0]}</th>
          <th className="py-2 text-right font-medium">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name} className="border-border/40 border-b">
            <th className="text-foreground py-3 pr-3 font-medium">{row.name}</th>
            <td className={cn(DATA, 'text-foreground py-3 text-right whitespace-nowrap')}>
              {row.value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const TOOL_CARD =
  'border-border/80 bg-muted/20 my-8 max-w-3xl rounded-2xl border p-6 sm:p-8';

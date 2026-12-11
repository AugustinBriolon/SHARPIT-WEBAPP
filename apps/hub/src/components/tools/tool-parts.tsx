'use client';

import { useState } from 'react';
import { cn } from '@sharpit/app/lib/utils';
import { DATA } from '@/components/landing/landing-parts';

export const TOOL_CARD =
  'border-border/80 bg-muted/20 my-8 max-w-3xl rounded-2xl border p-5 sm:p-8';

const PRESS =
  'motion-safe:transition-[scale] motion-safe:duration-150 motion-safe:ease-out enabled:active:scale-[0.97]';

/** A choice between a few ways to compute, as native radios: arrows and screen readers work. */
export function Segmented<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="text-foreground text-sm font-medium">{legend}</legend>
      <div className="bg-muted/60 mt-2 grid auto-cols-fr grid-flow-col gap-1 rounded-xl p-1">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'text-muted-foreground relative flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-2 text-center text-sm',
              'transition-[background-color,color] duration-150',
              'has-checked:bg-background has-checked:text-foreground',
              'has-focus-visible:ring-ring has-focus-visible:ring-2',
            )}
          >
            <input
              checked={value === option.value}
              className="sr-only"
              name={name}
              type="radio"
              value={option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function NumberField({
  id,
  label,
  hint,
  unit,
  value,
  onChange,
  placeholder,
  inputMode = 'decimal',
}: {
  id: string;
  label: string;
  hint: string;
  unit: string;
  value: string;
  placeholder?: string;
  /** A duration needs « : », which the decimal keypad lacks. */
  inputMode?: 'decimal' | 'text';
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label className="text-foreground text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <div className="relative mt-2">
        <input
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          id={id}
          inputMode={inputMode}
          placeholder={placeholder}
          value={value}
          className={cn(
            DATA,
            'border-border bg-background text-foreground placeholder:text-muted-foreground/60 block h-12 w-full rounded-xl border pr-16 pl-4 text-base',
            'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
          )}
          onChange={(event) => onChange(event.target.value)}
        />
        <span
          className="text-muted-foreground pointer-events-none absolute inset-y-0 right-4 flex items-center text-sm"
          aria-hidden
        >
          {unit}
        </span>
      </div>
      <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed" id={`${id}-hint`}>
        {hint}
      </p>
    </div>
  );
}

/** Steps from quiet to hard, in the foreground ink only: surfaces stay neutral. */
const INTENSITY = [
  'bg-foreground/10',
  'bg-foreground/20',
  'bg-foreground/35',
  'bg-foreground/55',
  'bg-foreground/80',
];

/**
 * The zones side by side, with each boundary's value under its seam. Equal widths: Z1 has no
 * real floor, so proportional widths would claim one. The segments fill once, as the result
 * first appears.
 */
export function ZoneScale({
  label,
  zones,
  edges,
}: {
  label: string;
  zones: string[];
  edges: (string | null)[];
}) {
  return (
    <figure aria-label={label} className="mt-8">
      <div className="flex gap-1">
        {zones.map((zone, i) => (
          <div key={zone} className="flex-1">
            <div
              style={{ transitionDelay: `${i * 70}ms` }}
              className={cn(
                'h-3 origin-left rounded-full',
                INTENSITY[i] ?? INTENSITY.at(-1),
                'motion-safe:transition-[scale] motion-safe:duration-700 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] motion-safe:starting:scale-x-0',
              )}
            />
            <p className="text-muted-foreground mt-2 text-center text-xs">{zone}</p>
          </div>
        ))}
      </div>
      <div className={cn(DATA, 'text-foreground relative mt-1 h-5 text-xs')} aria-hidden>
        {edges.map((edge, i) =>
          edge === null ? null : (
            <span
              key={i}
              style={{ left: `${(i / zones.length) * 100}%` }}
              className={cn(
                'absolute',
                i > 0 && '-translate-x-1/2',
                i === zones.length && '-translate-x-full',
              )}
            >
              {edge}
            </span>
          ),
        )}
      </div>
    </figure>
  );
}

export type ResultRow = { name: string; detail: string[]; value: string; sub?: string };

/** The result, read as a table: one line per zone or intensity, its use under its name. */
export function ResultTable({
  caption,
  head,
  rows,
}: {
  caption: string;
  head: [string, string];
  rows: ResultRow[];
}) {
  return (
    <table aria-live="polite" className="mt-6 w-full border-collapse text-left">
      <caption className="text-foreground mb-1 text-left text-base">{caption}</caption>
      <thead>
        <tr className="border-border/60 text-muted-foreground border-b text-xs">
          <th className="py-2 pr-3 font-normal">{head[0]}</th>
          <th className="py-2 text-right font-normal">{head[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.name} className="border-border/40 border-b align-top last:border-b-0">
            <th className="py-3.5 pr-3 font-normal">
              <span className="text-foreground block text-sm font-medium sm:text-base">
                {row.name}
              </span>
              {row.detail.map((line) => (
                <span
                  key={line}
                  className="text-muted-foreground mt-0.5 block text-xs leading-relaxed sm:text-sm"
                >
                  {line}
                </span>
              ))}
            </th>
            <td className={cn(DATA, 'py-3.5 text-right whitespace-nowrap')}>
              <span className="text-foreground block text-sm sm:text-base">{row.value}</span>
              {row.sub ? (
                <span className="text-muted-foreground mt-0.5 block text-xs sm:text-sm">
                  {row.sub}
                </span>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Every number the result shows, worked out with the person's own values. */
export function WorkedCalculation({ lines, note }: { lines: string[]; note: string }) {
  return (
    <details className="group border-border/60 mt-6 border-t pt-4">
      <summary className="text-foreground flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium">
        Voir le calcul
        <span
          className="text-muted-foreground text-lg leading-none group-open:rotate-45 motion-safe:transition-[rotate] motion-safe:duration-200"
          aria-hidden
        >
          +
        </span>
      </summary>
      <ul className={cn(DATA, 'text-muted-foreground mt-2 space-y-1.5 text-xs sm:text-sm')}>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">{note}</p>
    </details>
  );
}

/** The page's URL already holds the inputs: copying it shares the result. */
export function CopyResultLink() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      className={cn(
        'border-border text-foreground hover:bg-muted/60 mt-6 inline-flex min-h-11 items-center rounded-full border px-4 text-sm',
        'transition-[background-color] duration-150',
        'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none',
        PRESS,
      )}
      onClick={copy}
    >
      <span aria-live="polite">{copied ? 'Lien copié' : 'Copier le lien de ce résultat'}</span>
    </button>
  );
}

import { NextResponse } from 'next/server';

/** A real calendar day, « 2027-02-31 » refused. */
export function isDayId(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().startsWith(value)
  );
}

export function eveningsFailed(error: unknown) {
  console.error('[api/v1/evenings]', { ok: false, hasError: Boolean(error) });
  return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
}

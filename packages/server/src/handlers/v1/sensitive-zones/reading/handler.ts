import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { programmeById } from '@sharpit/app/lib/physical-health/programmes/catalog';
import { readDeclaration } from '@sharpit/app/lib/physical-health/programmes/read-declaration';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import { PHYSICAL_NOTE_LIMITS } from '@sharpit/server/lib/validators/physical-note';

const bodySchema = z.object({ text: z.string().trim().min(1).max(PHYSICAL_NOTE_LIMITS.title) });

/**
 * What a pain written in the athlete's words says (ADR-231): the place, the side, the kind, the
 * spelling put right. No model, nothing stored: the declaration fills itself, the athlete decides.
 */
export async function POST(request: NextRequest) {
  try {
    await getCurrentAthleteId();
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: 'Texte à lire manquant' }, { status: 400 });
    }
    const { programmeIds, ...reading } = readDeclaration(parsed.data.text);
    const locale = currentLocale();
    return NextResponse.json({
      apiVersion: 1,
      ...reading,
      programmes: programmeIds.flatMap((id) => {
        const programme = programmeById(id);
        return programme ? [{ id, name: programme.name[locale] }] : [];
      }),
    });
  } catch (error) {
    console.error('[api/v1/sensitive-zones/reading]', error);
    return NextResponse.json({ error: 'Impossible de lire ce texte' }, { status: 500 });
  }
}

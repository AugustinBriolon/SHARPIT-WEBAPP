import { NextRequest, NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { buildSleepViewModel } from '@sharpit/server/lib/presentation/sleep/sleep';
import { projectV1Sleep } from '@sharpit/server/lib/presentation/v1/sleep';
import { loadSleepReading } from '@sharpit/server/lib/sleep/sleep-reading-load';
import { loadTomorrowSessionHint } from '@sharpit/server/lib/planned-session/tomorrow-session-hint';

/**
 * Canonical Sleep payload for native clients (ADR-040). The web drill-down keeps reading
 * `/api/presentation/sleep`; both come from the same view model.
 */
export async function GET(request: NextRequest) {
  const trainingDayId = new URL(request.url).searchParams.get('trainingDayId');

  if (!trainingDayId || !/^\d{4}-\d{2}-\d{2}$/.test(trainingDayId)) {
    return NextResponse.json(
      { error: 'trainingDayId est requis et doit être au format YYYY-MM-DD' },
      { status: 400 },
    );
  }

  try {
    const athleteId = await getCurrentAthleteId();
    const [viewModel, tomorrow, reading] = await Promise.all([
      buildSleepViewModel(athleteId, trainingDayId),
      loadTomorrowSessionHint(athleteId, trainingDayId),
      // The night is worth showing without its months.
      loadSleepReading(athleteId, trainingDayId).catch((error: unknown) => {
        console.error('[api/v1/sleep] reading', { name: (error as Error)?.name });
        return null;
      }),
    ]);
    return NextResponse.json(projectV1Sleep(viewModel, trainingDayId, tomorrow, reading));
  } catch (error) {
    console.error('[api/v1/sleep]', error);
    return NextResponse.json({ error: 'Impossible de produire la vue Sommeil' }, { status: 500 });
  }
}

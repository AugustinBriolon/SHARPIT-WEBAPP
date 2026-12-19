import { NextRequest, NextResponse, after } from 'next/server';
import { addDays, format } from 'date-fns';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  admitPlanRequest,
  generatePlan,
  preparePlan,
  type PlanPayload,
} from '@sharpit/server/handlers/coach/plan/handler';
import {
  createPlanJob,
  getLatestPlanJob,
  getPlanJob,
  isPlanJobStoreConfigured,
  updatePlanJob,
} from '@sharpit/server/lib/coach/plan/plan-jobs';
import {
  coachGenerationErrorDetails,
  planGenerationErrorMessage,
} from '@sharpit/server/lib/coach/plan/plan-generation-errors';
import { sendPushToAthlete } from '@sharpit/server/lib/push/athlete-push';
import { prisma } from '@sharpit/db/client';
import { resolveNotificationPrefs } from '@sharpit/server/lib/notifications/notification-prefs';
import { redis } from '@sharpit/server/lib/redis';

/** What the app opens on the notification's tap: Plan, with its generator. */
export const PLAN_READY_PATH = '/plan/generator';

/** Drafts are written at most this often: Redis is not a stream. */
const DRAFT_WRITE_INTERVAL_MS = 700;

/** The sessions written so far, each on its day: the coach writes an offset, the app draws a week. */
function draftSessions(partial: unknown, start: Date): unknown[] {
  const sessions = (partial as { sessions?: unknown })?.sessions;
  return (Array.isArray(sessions) ? sessions : []).map((session) =>
    typeof session?.dayOffset === 'number'
      ? { ...session, date: format(addDays(start, session.dayOffset), 'yyyy-MM-dd') }
      : session,
  );
}

/** A job's push is sent once, even when the generation's end is written twice. */
const PLAN_READY_PUSH_TTL_SECONDS = 24 * 3600;

/** « Ta semaine est prête » once the week the athlete asked for is written. */
export function weekReadyAlert(count: number): { title: string; body: string } {
  return {
    title: '📅 Ta semaine est prête',
    body: `${count} séance${count > 1 ? 's' : ''} t’attend${count > 1 ? 'ent' : ''}. Garde celles qui te vont, puis ajoute-les.`,
  };
}

/** Plan pushes follow « Rappel de séance », as the plan horizon's do. */
async function wantsPlanPushes(athleteId: string): Promise<boolean> {
  const profile = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: { notificationPrefs: true, deletedAt: true },
  });
  return (
    !!profile &&
    !profile.deletedAt &&
    resolveNotificationPrefs(profile.notificationPrefs).sessionReminder
  );
}

export async function tellAthleteTheWeekIsReady(
  athleteId: string,
  jobId: string,
  plan: PlanPayload,
) {
  if (!(await wantsPlanPushes(athleteId))) {
    return;
  }
  const key = `push:plan-ready:${athleteId}:${jobId}`;
  if (redis && (await redis.set(key, 1, { nx: true, ex: PLAN_READY_PUSH_TTL_SECONDS })) !== 'OK') {
    return;
  }
  const delivery = await sendPushToAthlete(athleteId, {
    aps: {
      alert: weekReadyAlert(plan.sessions.length),
      sound: 'default',
      'thread-id': 'plan-generation',
      category: 'PLAN_WEEK_READY',
    },
    url: PLAN_READY_PATH,
  }).catch((error) => {
    console.error('[coach/plan/jobs] push', error);
    return null;
  });
  console.info('[coach/plan/jobs] week ready push', delivery);
  // Nothing reached a device: the claim is freed, as the other pushes do.
  if (redis && delivery && delivery.sent === 0 && delivery.failed > 0) {
    await redis.del(key).catch(() => {});
  }
}

/**
 * Starts a week in the background and answers at once with its id. The generation runs after
 * the response (`after`), writing its drafts, then the week or the failure, where the app reads
 * them back — so leaving the app loses nothing, and a push says when the week is ready.
 */
export async function POST(req: NextRequest) {
  if (!isPlanJobStoreConfigured()) {
    return NextResponse.json(
      { error: 'Génération en arrière-plan indisponible.' },
      { status: 503 },
    );
  }
  const request = await admitPlanRequest(req);
  if (!request.ok) {
    return request.response;
  }
  const { athleteId, plan: asked } = request;
  const job = await createPlanJob(athleteId, asked.goalId ?? null);

  after(async () => {
    // One write at a time: each reads the job then stores it whole, so a draft landing late put a
    // finished week back to « running », and the athlete waited for one that was ready.
    let writes = Promise.resolve();
    const write = (patch: Parameters<typeof updatePlanJob>[2]) => {
      writes = writes
        .then(() => updatePlanJob(athleteId, job.id, patch))
        .catch((error) => console.error('[coach/plan/jobs] write', error));
      return writes;
    };
    let lastDraft = 0;
    const began = performance.now();
    const stages: Record<string, number> = {};
    const mark = (stage: string, since: number) => {
      stages[stage] = Math.round(performance.now() - since);
      return performance.now();
    };
    try {
      let at = performance.now();
      const prepared = await preparePlan(athleteId, asked);
      at = mark('prepare', at);
      void write({
        stage: 'thinking',
        facts: prepared.facts,
        startDate: format(prepared.start, 'yyyy-MM-dd'),
        days: prepared.days,
      });
      const plan = await generatePlan(athleteId, prepared, {
        onPartial: (partial) => {
          const now = Date.now();
          if (now - lastDraft < DRAFT_WRITE_INTERVAL_MS) {
            return;
          }
          lastDraft = now;
          void write({ stage: 'writing', drafts: draftSessions(partial, prepared.start) });
        },
        onWritten: () => void write({ stage: 'checking' }),
      });
      at = mark('generate', at);
      await write({ status: 'ready', plan, drafts: plan.sessions });
      at = mark('writeReady', at);
      // A push that cannot go out never fails the week already stored.
      await tellAthleteTheWeekIsReady(athleteId, job.id, plan).catch((error) =>
        console.error('[coach/plan/jobs] push', error),
      );
      mark('push', at);
      // When the week was ready for the athlete, and what came after it (ADR-206).
      console.info('[coach/plan/jobs] timing', {
        ...stages,
        readyAfter: stages.prepare + stages.generate + stages.writeReady,
        total: Math.round(performance.now() - began),
      });
    } catch (error) {
      const details = coachGenerationErrorDetails(error);
      console.error('[coach/plan/jobs]', error, details ? { zod: details } : undefined);
      await write({ status: 'failed', error: planGenerationErrorMessage(error) });
    }
  });

  return NextResponse.json({ job }, { status: 202 });
}

/** The athlete's latest generation, to pick up after the app was closed. */
export async function GET() {
  const athleteId = await getCurrentAthleteId();
  return NextResponse.json({ job: await getLatestPlanJob(athleteId) });
}

export async function getJob(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const athleteId = await getCurrentAthleteId();
  const { id } = await params;
  const job = await getPlanJob(athleteId, id);
  return job
    ? NextResponse.json({ job })
    : NextResponse.json({ error: 'Génération introuvable.' }, { status: 404 });
}

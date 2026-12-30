import { currentLocale, inAthleteLocale } from '@sharpit/server/lib/locale/locale-context';
import { intlTag, type AthleteLocale } from '@sharpit/shared/locale';
import { prisma } from '@sharpit/db/client';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import { shiftDay } from '@sharpit/app/lib/plan-gate/transition';
import { todayIsoDate } from '@sharpit/app/lib/health/activity-status';
import {
  generatePlan,
  prepareScheduledPlan,
  type PlanPayload,
} from '@sharpit/server/handlers/coach/plan/handler';
import {
  insertGeneratedWeek,
  parseGeneratedWeek,
} from '@sharpit/server/handlers/coach/plan/insert/handler';
import {
  createPlanJob,
  getPlanJob,
  updatePlanJob,
  type PlanJob,
} from '@sharpit/server/lib/coach/plan/plan-jobs';
import {
  daysToWrite,
  planHorizonStep,
  type PlanHorizonState,
  type PlanHorizonStep,
} from '@sharpit/server/lib/coach/plan/plan-horizon-step';
import { getActivityStatusStoreDb } from '@sharpit/server/lib/health/activity-status-service';
import { resolveNotificationPrefs } from '@sharpit/server/lib/notifications/notification-prefs';
import { athleteHasAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { sendPushToAthlete } from '@sharpit/server/lib/push/athlete-push';
import { postToCoachInbox } from '@sharpit/server/lib/coach/coach-inbox';
import { raceRecoveredFrom } from '@sharpit/server/lib/plan-gate/transitions';
import { getGoals } from '@sharpit/server/lib/queries';
import { redis } from '@sharpit/server/lib/redis';
import { rebaseActiveSeason } from '@sharpit/server/lib/training/season/rebase-season-service';

/** The automatic week lives until it starts: three days to look, a little more for safety. */
const HORIZON_TTL_SECONDS = 5 * 24 * 3600;
/** Where a tap on the horizon's pushes lands: Plan, with the generator holding the week. */
const GENERATOR_PATH = '/plan/generator';
const PLAN_PATH = '/plan';

const stateKey = (athleteId: string) => `plan-horizon:${athleteId}`;

async function readState(athleteId: string): Promise<PlanHorizonState | null> {
  return redis ? redis.get<PlanHorizonState>(stateKey(athleteId)) : null;
}

async function writeState(athleteId: string, state: PlanHorizonState): Promise<void> {
  await redis?.set(stateKey(athleteId), state, { ex: HORIZON_TTL_SECONDS });
}

/**
 * How long the weeks keep coming once the race is behind (ADR-250). They used to stop on race day,
 * the day an athlete most needs to be told what to do.
 * shortcut: a fixed length, to raise once athletes are seen training between two goals.
 */
const WEEKS_AFTER_RACE = 12;

/** Athletes the horizon looks after: a plan running toward its race, or whose race is recent. */
async function athletesWithRunningPlan(today: string): Promise<string[]> {
  const since = shiftDay(today, -7 * WEEKS_AFTER_RACE);
  const plans = await prisma.trainingPlan.findMany({
    where: { status: 'ACTIVE', raceDate: { gte: new Date(`${since}T00:00:00Z`) } },
    select: { athleteId: true },
    distinct: ['athleteId'],
  });
  return plans.map((plan) => plan.athleteId);
}

async function lastPlannedDay(athleteId: string, today: string): Promise<string | null> {
  const last = await prisma.plannedSession.findFirst({
    where: { athleteId, date: { gte: new Date(`${today}T00:00:00Z`) } },
    orderBy: { date: 'desc' },
    select: { date: true },
  });
  return last ? dayKeyFromDate(last.date) : null;
}

/** The macro week the new week falls in: its load, phase and focus steer the coach. */
async function macroWeekFor(athleteId: string, startDate: string) {
  // Only the week that holds the day: past the race, its light week and its phase are over.
  const sevenDaysBefore = new Date(`${shiftDay(startDate, -7)}T00:00:00Z`);
  const plan = await prisma.trainingPlan.findFirst({
    where: { athleteId, status: 'ACTIVE' },
    orderBy: { createdAt: 'desc' },
    select: {
      goalId: true,
      weeks: {
        where: { weekStart: { lte: new Date(`${startDate}T00:00:00Z`), gt: sevenDaysBefore } },
        orderBy: { weekStart: 'desc' },
        take: 1,
        select: { targetLoad: true, phase: true, focus: true },
      },
    },
  });
  const week = plan?.weeks[0];
  return {
    goalId: plan?.goalId ?? null,
    targetLoad: week?.targetLoad ?? null,
    planPhase: week?.phase ?? null,
    planFocus: week?.focus ?? null,
  };
}

async function mayNotify(athleteId: string): Promise<boolean> {
  const profile = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: { notificationPrefs: true },
  });
  return resolveNotificationPrefs(profile?.notificationPrefs).sessionReminder;
}

async function push(athleteId: string, title: string, body: string, url: string) {
  if (!(await mayNotify(athleteId))) {
    return;
  }
  await sendPushToAthlete(athleteId, {
    aps: { alert: { title, body }, sound: 'default', 'thread-id': 'plan-horizon' },
    url,
  }).catch((error) => console.error('[plan-horizon] push', error));
}

/** « lundi 8 décembre » / « Monday 8 December ». */
function dayName(day: string, locale: AthleteLocale): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString(intlTag(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

/**
 * The horizon's three pushes, titled apart from « Ta semaine est prête », which answers a week the
 * athlete asked for.
 */
export const PLAN_HORIZON_COPY = {
  fr: {
    readyTitle: '📅 Ta prochaine semaine est prête',
    ready: (count: number, start: string) =>
      `${count} séance${count > 1 ? 's' : ''} à partir du ${start}. Garde celles qui te vont.`,
    remindTitle: '📅 Ta prochaine semaine t’attend',
    remind: (start: string) =>
      `Elle commence ${start}. Sans réponse, je l’ajoute telle quelle demain.`,
    appliedTitle: '📅 Ta semaine est dans ton plan',
    applied: (count: number) =>
      count > 1
        ? `J’ai ajouté les ${count} séances proposées. Tu peux encore les ajuster dans Plan.`
        : 'J’ai ajouté la séance proposée. Tu peux encore l’ajuster dans Plan.',
  },
  en: {
    readyTitle: '📅 Your next week is ready',
    ready: (count: number, start: string) =>
      `${count} session${count > 1 ? 's' : ''} from ${start}. Keep the ones that suit you.`,
    remindTitle: '📅 Your next week is waiting',
    remind: (start: string) =>
      `It starts ${start}. If you don’t answer, I’ll add it as is tomorrow.`,
    appliedTitle: '📅 Your week is in your plan',
    applied: (count: number) =>
      count > 1
        ? `I added the ${count} sessions I suggested. You can still adjust them in Plan.`
        : 'I added the session I suggested. You can still adjust it in Plan.',
  },
} as const;

/** A season that cannot be read again keeps its weeks: the horizon's step still runs. */
async function rebaseSeasonQuietly(athleteId: string, today: string): Promise<void> {
  await rebaseActiveSeason(athleteId, today).catch((error) =>
    console.error('[plan-horizon] rebase', athleteId, error),
  );
}

async function generateWeek(athleteId: string, startDate: string): Promise<void> {
  // Written on a Friday for the Monday: the season is read again first, not three days too late.
  await rebaseSeasonQuietly(athleteId, startDate);
  const macro = await macroWeekFor(athleteId, startDate);
  const prepared = await prepareScheduledPlan(athleteId, {
    startDate: new Date(`${startDate}T00:00:00`),
    days: daysToWrite(startDate),
    goalId: macro.goalId,
    targetLoad: macro.targetLoad,
    planPhase: macro.planPhase,
    planFocus: macro.planFocus,
  });
  const job = await createPlanJob(athleteId, macro.goalId, { ttlSeconds: HORIZON_TTL_SECONDS });
  await writeState(athleteId, { jobId: job.id, startDate, remindedAt: null, appliedAt: null });
  try {
    const plan = await generatePlan(athleteId, prepared, { onPartial: () => {} });
    await updatePlanJob(athleteId, job.id, { status: 'ready', plan, drafts: plan.sessions });
    const locale = currentLocale();
    const copy = PLAN_HORIZON_COPY[locale];
    await push(
      athleteId,
      copy.readyTitle,
      copy.ready(plan.sessions.length, dayName(startDate, locale)),
      GENERATOR_PATH,
    );
  } catch (error) {
    console.error('[plan-horizon] generate', athleteId, error);
    await updatePlanJob(athleteId, job.id, { status: 'failed', error: 'generation failed' });
  }
}

async function applyWeek(athleteId: string, state: PlanHorizonState, job: PlanJob): Promise<void> {
  const plan = job.plan as PlanPayload | null;
  const body = parseGeneratedWeek({ goalId: job.goalId, sessions: plan?.sessions ?? [] });
  if (!body) {
    console.error('[plan-horizon] apply: unreadable week', athleteId, job.id);
    return;
  }
  const inserted = await insertGeneratedWeek(athleteId, body, { skipsForbidden: true });
  if ('response' in inserted) {
    console.error('[plan-horizon] apply refused', athleteId, inserted.response.status);
    return;
  }
  await writeState(athleteId, { ...state, appliedAt: new Date().toISOString() });
  const copy = PLAN_HORIZON_COPY[currentLocale()];
  await push(athleteId, copy.appliedTitle, copy.applied(inserted.ids.length), PLAN_PATH);
}

async function remind(athleteId: string, state: PlanHorizonState): Promise<void> {
  await writeState(athleteId, { ...state, remindedAt: new Date().toISOString() });
  const locale = currentLocale();
  const copy = PLAN_HORIZON_COPY[locale];
  await push(
    athleteId,
    copy.remindTitle,
    copy.remind(dayName(state.startDate, locale)),
    GENERATOR_PATH,
  );
}

async function weekAlreadyPlanned(
  athleteId: string,
  state: PlanHorizonState | null,
): Promise<boolean> {
  if (!state) {
    return false;
  }
  const count = await prisma.plannedSession.count({
    where: { athleteId, date: { gte: new Date(`${state.startDate}T00:00:00Z`) } },
  });
  return count > 0;
}

/** Reads one athlete's facts and takes today's step; never throws past one athlete. */
export async function runPlanHorizonFor(
  athleteId: string,
  today: string,
): Promise<PlanHorizonStep['kind'] | 'skipped'> {
  const status = await getActivityStatusStoreDb(prisma, athleteId, today);
  if (status.status !== 'active') {
    return 'skipped';
  }
  // The automatic next week is coaching: Pro-only (ADR-097).
  const [hasAiConsent, isPro] = await Promise.all([
    athleteHasAiProcessingConsent(athleteId),
    isProAthlete(athleteId),
  ]);
  if (!hasAiConsent || !isPro) {
    return 'skipped';
  }
  const [last, state] = await Promise.all([lastPlannedDay(athleteId, today), readState(athleteId)]);
  const job = state ? await getPlanJob(athleteId, state.jobId) : null;
  const step = planHorizonStep({
    today,
    lastPlannedDay: last,
    state,
    jobStatus: job?.status ?? null,
    weekAlreadyPlanned: await weekAlreadyPlanned(athleteId, state),
  });
  switch (step.kind) {
    case 'generate':
      await generateWeek(athleteId, step.startDate);
      break;
    case 'remind':
      await remind(athleteId, state!);
      break;
    case 'apply':
      await applyWeek(athleteId, state!, job!);
      break;
    case 'none':
      break;
  }
  return step.kind;
}

export const NEXT_GOAL_COPY = {
  fr: {
    title: '🏁 Ta récupération est terminée',
    body: 'Choisis ta prochaine course, je construis la suite. D’ici là, je garde ta forme.',
    action: 'Choisir un objectif',
  },
  en: {
    title: '🏁 Your recovery is done',
    body: 'Pick your next race and I’ll build toward it. Until then, I’ll keep you in shape.',
    action: 'Pick a goal',
  },
} as const;

const GOALS_PATH = '/goals';

/** « On vise quoi ? », once, the day after a race's recovery ends with no other race ahead. */
export async function askForNextGoal(athleteId: string, today: string): Promise<boolean> {
  const recovered = raceRecoveredFrom(await getGoals(athleteId), today);
  if (!recovered || !(await isProAthlete(athleteId))) {
    return false;
  }
  const copy = NEXT_GOAL_COPY[currentLocale()];
  const posted = await postToCoachInbox(athleteId, {
    kind: 'goal',
    key: `next-goal:${recovered.goalId}`,
    text: `${copy.title}. ${copy.body}`,
    action: { label: copy.action, url: GOALS_PATH },
  });
  if (posted !== 'posted') {
    return false;
  }
  await push(athleteId, copy.title, copy.body, GOALS_PATH);
  return true;
}

/** The daily pass: every athlete with a running plan, one at a time (each may ask the coach). */
export async function runPlanHorizon(now: Date = new Date()) {
  const today = todayIsoDate(now);
  const summary: Record<string, number> = {};
  const isMonday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
  for (const athleteId of await athletesWithRunningPlan(today)) {
    if (isMonday) {
      await rebaseSeasonQuietly(athleteId, today);
    }
    const kind = await inAthleteLocale(athleteId, async () => {
      const taken = await runPlanHorizonFor(athleteId, today);
      await askForNextGoal(athleteId, today).catch((error) =>
        console.error('[plan-horizon] next goal', athleteId, error),
      );
      return taken;
    }).catch((error) => {
      console.error('[plan-horizon]', athleteId, error);
      return 'error' as const;
    });
    summary[kind] = (summary[kind] ?? 0) + 1;
  }
  return summary;
}

/** What Résumé says about the plan's end: a written week waiting, or nothing to say. */
export type PlanHorizonView = { startDate: string; sessionCount: number } | null;

export async function readPlanHorizonView(
  athleteId: string,
  today: string = todayIsoDate(),
): Promise<PlanHorizonView> {
  const state = await readState(athleteId);
  if (!state || state.appliedAt || state.startDate <= today) {
    return null;
  }
  const [job, planned] = await Promise.all([
    getPlanJob(athleteId, state.jobId),
    weekAlreadyPlanned(athleteId, state),
  ]);
  const plan = job?.status === 'ready' ? (job.plan as PlanPayload | null) : null;
  if (!plan || planned) {
    return null;
  }
  return { startDate: state.startDate, sessionCount: plan.sessions.length };
}

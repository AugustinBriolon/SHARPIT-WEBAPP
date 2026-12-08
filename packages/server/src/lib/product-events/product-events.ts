import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '@sharpit/db/client';

/**
 * The journey steps the data tables do not keep by themselves (ADR-186). The rest of the funnel —
 * first activity synced, sessions done — is read from `Activity` and `PlannedSession`.
 */
export const SERVER_PRODUCT_EVENTS = [
  'signed_up',
  'onboarding_completed',
  'plan_week_added',
  'subscription_started',
] as const;

/** What the app may report: only what happens on the phone and nowhere else. */
export const CLIENT_PRODUCT_EVENTS = [
  'app_opened',
  'paywall_viewed',
  // The on-device note suggestion (iOS ADR 0054): shown, then taken. Counts only — neither the
  // note nor the kind read in it leaves the phone. Kept / shown under 80 % retires the feature.
  'note_suggestion_shown',
  'note_suggestion_accepted',
] as const;

export const PRODUCT_EVENT_NAMES = [...SERVER_PRODUCT_EVENTS, ...CLIENT_PRODUCT_EVENTS] as const;

export type ProductEventName = (typeof PRODUCT_EVENT_NAMES)[number];

/** A few flat details; a value never carries health data or free text from the athlete. */
const propsSchema = z
  .record(z.string().max(40), z.union([z.string().max(80), z.number(), z.boolean()]))
  .refine((props) => Object.keys(props).length <= 8);

export const clientProductEventSchema = z.object({
  name: z.enum(CLIENT_PRODUCT_EVENTS),
  props: propsSchema.optional(),
});

/** Records one event. A measurement must never break what it measures: failures only log. */
export async function recordProductEvent(
  athleteId: string,
  name: ProductEventName,
  props?: Record<string, string | number | boolean>,
): Promise<void> {
  try {
    await prisma.productEvent.create({
      data: { athleteId, name, props: props as Prisma.InputJsonValue | undefined },
    });
  } catch (error) {
    console.error('[product-events] failed to record', name, error);
  }
}

/**
 * `app_opened` counts days, not launches: the app reports every foreground, the table keeps one
 * row per athlete and UTC day.
 */
export async function recordClientProductEvent(
  athleteId: string,
  event: z.infer<typeof clientProductEventSchema>,
  now = new Date(),
): Promise<void> {
  if (event.name === 'app_opened') {
    const dayStart = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
    const seen = await prisma.productEvent.findFirst({
      where: { athleteId, name: 'app_opened', createdAt: { gte: dayStart } },
      select: { id: true },
    });
    if (seen) {
      return;
    }
  }
  await recordProductEvent(athleteId, event.name, event.props);
}

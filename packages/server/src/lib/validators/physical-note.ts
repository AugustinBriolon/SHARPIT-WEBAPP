import {
  BodySide,
  FunctionalImpact,
  PainCourse,
  PainMoment,
  PhysicalCategory,
  PhysicalStatus,
} from '@prisma/client';
import { z } from 'zod';
import { programmeById } from '@sharpit/app/lib/physical-health/programmes/catalog';

/**
 * Every field reaches the coach's prompt: caps keep one note from inflating each coach call.
 * Native forms mirror them (SHARPIT-APP sensitive-zone sheet).
 */
export const PHYSICAL_NOTE_LIMITS = {
  title: 120,
  bodyPart: 80,
  description: 2000,
  checkinComment: 1000,
} as const;

const optionalString = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === '' ? null : v));

const optionalSeverity = z.coerce.number().int().min(0).max(10).optional().nullable();

const baseSchema = z.object({
  category: z.nativeEnum(PhysicalCategory),
  status: z.nativeEnum(PhysicalStatus).optional(),
  title: z.string().min(1, 'Titre requis').max(PHYSICAL_NOTE_LIMITS.title),
  bodyPart: optionalString(PHYSICAL_NOTE_LIMITS.bodyPart),
  side: z.nativeEnum(BodySide).optional(),
  severity: optionalSeverity,
  description: optionalString(PHYSICAL_NOTE_LIMITS.description),
  affectsTraining: z.coerce.boolean().optional(),
  /** What the athlete can still do (ADR-068) — drives the training strategy with severity. */
  functionalImpact: z.nativeEnum(FunctionalImpact).optional().nullable(),
  startDate: z.coerce.date().optional(),
  resolvedAt: z.coerce.date().optional().nullable(),
});

export const createPhysicalNoteSchema = baseSchema;
export const updatePhysicalNoteSchema = baseSchema.partial().extend({
  /** The programme followed for the zone; null stops it (ADR-232). */
  programmeId: z
    .string()
    .refine((id) => !!programmeById(id), 'Programme inconnu')
    .nullable()
    .optional(),
  /** The phase the athlete says they are ready for (ADR-238). */
  programmePhase: z.enum(['rebuild', 'return']).optional(),
});

export const createCheckinSchema = z.object({
  severity: optionalSeverity,
  comment: optionalString(PHYSICAL_NOTE_LIMITS.checkinComment),
  date: z.coerce.date().optional(),
  /**
   * What the athlete could actually do. Distinct from severity on purpose:
   * pain 2/10 but unable to run is not pain 7/10 with the session completed.
   * Absent → derived from severity, as before.
   */
  functionalImpact: z.nativeEnum(FunctionalImpact).optional().nullable(),
  /** When the pain was felt (ADR-214). Absent → unknown, read by the time between readings. */
  moment: z.nativeEnum(PainMoment).optional().nullable(),
  /** What a pain felt at the warm-up or during the session did next (ADR-267). */
  course: z.nativeEnum(PainCourse).optional().nullable(),
  /** The session the reading is tied to, done or planned (ADR-214). */
  activityId: z.string().min(1).max(64).optional().nullable(),
  plannedSessionId: z.string().min(1).max(64).optional().nullable(),
});

export type CreatePhysicalNoteInput = z.infer<typeof createPhysicalNoteSchema>;
export type UpdatePhysicalNoteInput = z.infer<typeof updatePhysicalNoteSchema>;
export type CreateCheckinInput = z.infer<typeof createCheckinSchema>;

import { describe, expect, it } from 'vitest';
import {
  createCheckinSchema,
  createPhysicalNoteSchema,
  PHYSICAL_NOTE_LIMITS,
  updatePhysicalNoteSchema,
} from '@sharpit/server/lib/validators/physical-note';

const text = (length: number) => 'x'.repeat(length);

describe('physical note text limits', () => {
  it('accepts every field at its limit', () => {
    const parsed = createPhysicalNoteSchema.safeParse({
      category: 'PAIN',
      title: text(PHYSICAL_NOTE_LIMITS.title),
      bodyPart: text(PHYSICAL_NOTE_LIMITS.bodyPart),
      description: text(PHYSICAL_NOTE_LIMITS.description),
    });
    expect(parsed.success).toBe(true);
  });

  it.each(['title', 'bodyPart', 'description'] as const)('refuses a %s past its limit', (field) => {
    const note = {
      category: 'PAIN',
      title: 'Genou',
      [field]: text(PHYSICAL_NOTE_LIMITS[field] + 1),
    };
    expect(createPhysicalNoteSchema.safeParse(note).success).toBe(false);
    expect(updatePhysicalNoteSchema.safeParse({ [field]: note[field] }).success).toBe(false);
  });

  it('refuses a check-in comment past its limit', () => {
    const comment = text(PHYSICAL_NOTE_LIMITS.checkinComment + 1);
    expect(createCheckinSchema.safeParse({ comment }).success).toBe(false);
  });
});

describe('createCheckinSchema — said moment and session (ADR-214)', () => {
  it('takes when the pain was felt and the session it is tied to', () => {
    const parsed = createCheckinSchema.parse({
      severity: 3,
      moment: 'WAKING',
      activityId: 'act_1',
    });
    expect(parsed).toMatchObject({ moment: 'WAKING', activityId: 'act_1' });
  });

  it('takes a pain of the warm-up and what became of it (ADR-267)', () => {
    const said = { severity: 2, moment: 'WARM_UP', course: 'GONE' };
    expect(createCheckinSchema.parse(said)).toMatchObject(said);
    expect(createCheckinSchema.safeParse({ ...said, course: 'LATER' }).success).toBe(false);
  });

  it('refuses a moment it does not know', () => {
    expect(createCheckinSchema.safeParse({ severity: 3, moment: 'LUNCH' }).success).toBe(false);
  });
});

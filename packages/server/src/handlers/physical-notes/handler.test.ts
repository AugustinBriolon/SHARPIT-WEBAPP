import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const queries = vi.hoisted(() => ({
  createPhysicalNote: vi.fn(),
  getPhysicalNotes: vi.fn(),
  getPhysicalNoteById: vi.fn(),
  updatePhysicalNote: vi.fn(),
  recordPhysicalStatusChange: vi.fn(),
  deletePhysicalNote: vi.fn(),
}));
vi.mock('@sharpit/server/lib/queries', () => queries);
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn(async () => 'athlete-1'),
}));
vi.mock('@sharpit/server/lib/observation/manual-observation-sync', () => ({
  syncPhysicalConditionObservation: vi.fn(),
  removePhysicalConditionObservations: vi.fn(),
}));
vi.mock('@sharpit/server/lib/physical-health/sync-condition', () => ({
  syncConditionFromNote: vi.fn(),
}));

import { PATCH } from './[id]/handler';
import { POST } from './handler';

const request = (method: string, body: unknown) =>
  new NextRequest('http://localhost/api/physical-notes', { method, body: JSON.stringify(body) });
const patch = (body: unknown) =>
  PATCH(request('PATCH', body), { params: Promise.resolve({ id: 'zone-1' }) });
/** A zone written before anything was checked. */
const existing = {
  id: 'zone-1',
  title: 'zzz',
  bodyPart: 'Machin',
  description: null,
  status: 'ACTIVE',
  programmeId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  queries.createPhysicalNote.mockResolvedValue(existing);
  queries.getPhysicalNoteById.mockResolvedValue(existing);
  queries.updatePhysicalNote.mockResolvedValue(existing);
});

describe('declaring a pain', () => {
  it('keeps a real one', async () => {
    const body = { category: 'PAIN', title: 'Genou droit douloureux', bodyPart: 'Genou' };
    expect((await POST(request('POST', body))).status).toBe(201);
  });

  it('refuses what is not one, says why, and stores nothing', async () => {
    const answer = await POST(request('POST', { category: 'PAIN', title: 'pizza' }));
    expect(answer.status).toBe(422);
    expect(await answer.json()).toMatchObject({ field: 'title' });
    expect(queries.createPhysicalNote).not.toHaveBeenCalled();
  });
});

describe('changing a pain', () => {
  it('leaves an older zone editable: only the words that change are judged', async () => {
    expect((await patch({ title: 'zzz', severity: 3 })).status).toBe(200);
    expect((await patch({ title: 'pizza' })).status).toBe(422);
  });

  it('dates a programme when it starts, not when it is sent again, and clears it when it stops', async () => {
    await patch({ programmeId: 'sciatica' });
    expect(queries.updatePhysicalNote.mock.calls[0][2]).toMatchObject({
      programmeId: 'sciatica',
      programmeStartedAt: expect.any(Date),
    });
    queries.getPhysicalNoteById.mockResolvedValue({ ...existing, programmeId: 'sciatica' });
    await patch({ programmeId: 'sciatica' });
    expect(queries.updatePhysicalNote.mock.calls[1][2]).not.toHaveProperty('programmeStartedAt');
    await patch({ programmeId: null });
    expect(queries.updatePhysicalNote.mock.calls[2][2]).toMatchObject({ programmeStartedAt: null });
    expect((await patch({ programmeId: 'unknown' })).status).toBe(400);
  });

  it('keeps the phase the athlete says they are ready for, and forgets it with the programme', async () => {
    await patch({ programmePhase: 'rebuild' });
    expect(queries.updatePhysicalNote.mock.calls[0][2]).toMatchObject({
      programmePhase: 'rebuild',
    });
    await patch({ programmeId: 'sciatica' });
    expect(queries.updatePhysicalNote.mock.calls[1][2]).toMatchObject({ programmePhase: null });
    expect((await patch({ programmePhase: 'sprint' })).status).toBe(400);
  });
});

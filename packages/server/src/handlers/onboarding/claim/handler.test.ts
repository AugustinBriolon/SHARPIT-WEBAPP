import { beforeEach, describe, expect, it, vi } from 'vitest';

const clerk = vi.hoisted(() => ({ auth: vi.fn() }));
const guests = vi.hoisted(() => ({ claimGuestAthlete: vi.fn() }));

vi.mock('@clerk/nextjs/server', () => clerk);
vi.mock('@sharpit/server/lib/auth/guest-athlete', () => guests);

const { POST } = await import('./handler');

const TOKEN = `sg_${'a'.repeat(43)}`;
const post = (body: unknown) =>
  POST(
    new Request('https://api.test/api/v1/onboarding/claim', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );

describe('POST /api/v1/onboarding/claim', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clerk.auth.mockResolvedValue({ userId: 'user_1' });
  });

  it('hands the guest to the signed-in Clerk user', async () => {
    guests.claimGuestAthlete.mockResolvedValue('claimed');
    const res = await post({ guestToken: TOKEN });
    expect(res.status).toBe(200);
    expect(guests.claimGuestAthlete).toHaveBeenCalledWith(TOKEN, 'user_1');
  });

  it('needs a Clerk session: a guest cannot claim itself', async () => {
    clerk.auth.mockResolvedValue({ userId: null });
    expect((await post({ guestToken: TOKEN })).status).toBe(401);
    expect(guests.claimGuestAthlete).not.toHaveBeenCalled();
  });

  it('refuses anything that is not a guest token', async () => {
    expect((await post({ guestToken: 'user_2' })).status).toBe(400);
    expect((await post({})).status).toBe(400);
    expect(guests.claimGuestAthlete).not.toHaveBeenCalled();
  });

  it('says when the account already exists or the guest is gone', async () => {
    guests.claimGuestAthlete.mockResolvedValue('account_exists');
    expect((await post({ guestToken: TOKEN })).status).toBe(409);
    guests.claimGuestAthlete.mockResolvedValue('unknown_guest');
    expect((await post({ guestToken: TOKEN })).status).toBe(404);
  });
});

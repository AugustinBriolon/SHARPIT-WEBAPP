import { isGuestAthlete } from '@sharpit/server/lib/auth/guest-athlete';

/**
 * Whether a provider account another athlete may already hold can be linked to `athleteId`.
 * One provider user feeds one athlete. An unclaimed guest (ADR-190) lets go — its row is
 * released, never revoked at the provider, since the new link uses the same grant; a real
 * account keeps its link and the connect is refused.
 */
export async function claimProviderAccount(
  owner: { athleteId: string } | null,
  athleteId: string,
  release: (ownerAthleteId: string) => Promise<unknown>,
): Promise<boolean> {
  if (!owner || owner.athleteId === athleteId) {
    return true;
  }
  if (!(await isGuestAthlete(owner.athleteId))) {
    return false;
  }
  await release(owner.athleteId);
  return true;
}

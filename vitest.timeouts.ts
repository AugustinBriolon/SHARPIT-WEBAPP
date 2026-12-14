/**
 * Test and hook ceilings, stretched for the pre-push run (ADR-192).
 *
 * Pre-push runs every package's suite at once, on the developer's Mac, next to simulators and
 * other sessions. Under that load a test that pays a cold import of a large module graph passes
 * alone and times out there, on a different file each time. The hook sets SHARPIT_PRE_PUSH=1,
 * and the ceilings grow fourfold for that run only. GitHub's CI and local runs keep their own
 * ceilings, so a test that is really slow is still caught there.
 */
const PRE_PUSH_FACTOR = 4;

export function testTimeouts(ceilings: { testTimeout: number; hookTimeout: number }) {
  if (process.env.SHARPIT_PRE_PUSH !== '1') {
    return ceilings;
  }
  return {
    testTimeout: ceilings.testTimeout * PRE_PUSH_FACTOR,
    hookTimeout: ceilings.hookTimeout * PRE_PUSH_FACTOR,
  };
}

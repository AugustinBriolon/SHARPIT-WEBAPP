/**
 * Test and hook ceilings, stretched for the pre-push run (ADR-192).
 *
 * Pre-push runs every package's suite at once, on the developer's Mac, next to simulators and
 * other sessions. Under that load a test that pays a cold import of a large module graph passes
 * alone and times out there, on a different file each time. The hook sets SHARPIT_PRE_PUSH=1,
 * and the ceilings grow fourfold for that run only. GitHub's CI and local runs keep their own
 * ceilings, so a test that is really slow is still caught there.
 *
 * Plain ESM so Vite's native config loader can import it from every vitest.config.mts.
 */
const PRE_PUSH_FACTOR = 4;

/** One ceiling, in milliseconds, as this run allows it. For a timeout written on a test or hook. */
export function prePushRoom(ms) {
  return process.env.SHARPIT_PRE_PUSH === '1' ? ms * PRE_PUSH_FACTOR : ms;
}

/** A Vitest config's two ceilings, as this run allows them. */
export function testTimeouts(ceilings) {
  return {
    testTimeout: prePushRoom(ceilings.testTimeout),
    hookTimeout: prePushRoom(ceilings.hookTimeout),
  };
}

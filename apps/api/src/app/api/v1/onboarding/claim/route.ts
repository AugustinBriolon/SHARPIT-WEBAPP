/** Native only (ADR-190): the signed-up Clerk user takes its guest athlete's profile. */
import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import { POST as postHandler } from '@sharpit/server/handlers/onboarding/claim/handler';
export const POST = inAppLocale(postHandler);

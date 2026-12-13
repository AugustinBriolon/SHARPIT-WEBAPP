/** Native only (ADR-190): opens a guest athlete for the first run — no Bearer, limited by address. */
import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import { POST as postHandler } from '@sharpit/server/handlers/onboarding/guest/handler';
export const POST = inAppLocale(postHandler);

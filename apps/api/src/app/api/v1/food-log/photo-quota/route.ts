/** Native-only: how many meal photos are left (ADR-216). */
import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import { GET as getHandler } from '@sharpit/server/handlers/food-log/photo-quota/handler';
export const GET = inAppLocale(getHandler);

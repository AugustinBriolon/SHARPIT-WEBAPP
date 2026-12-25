import { GET as getHandler } from '@sharpit/server/handlers/training-plans/reach/handler';
import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';

export const GET = inAppLocale(getHandler);

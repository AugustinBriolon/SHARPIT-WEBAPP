import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import { PUT as putHandler } from '@sharpit/server/handlers/v1/evenings/settings/handler';
export const PUT = inAppLocale(putHandler);

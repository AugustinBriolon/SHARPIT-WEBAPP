import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import { DELETE as deleteHandler } from '@sharpit/server/handlers/v1/connected-assistants/[id]/handler';
export const DELETE = inAppLocale(deleteHandler);

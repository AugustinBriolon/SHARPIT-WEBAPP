import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import {
  DELETE as deleteHandler,
  GET as getHandler,
} from '@sharpit/server/handlers/v1/coach-turn/handler';
export const GET = inAppLocale(getHandler);
export const DELETE = inAppLocale(deleteHandler);

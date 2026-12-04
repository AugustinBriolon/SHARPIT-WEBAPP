import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import {
  POST as postHandler,
  DELETE as deleteHandler,
} from '@sharpit/server/handlers/v1/push/live-activity-token/handler';
export const POST = inAppLocale(postHandler);
export const DELETE = inAppLocale(deleteHandler);

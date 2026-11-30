import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import {
  DELETE as deleteHandler,
  PATCH as patchHandler,
} from '@sharpit/server/handlers/v1/coach/check-ins/[id]/handler';
export const PATCH = inAppLocale(patchHandler);
export const DELETE = inAppLocale(deleteHandler);

import { inAppLocale } from '@sharpit/server/lib/locale/locale-context';
import {
  GET as getHandler,
  POST as postHandler,
} from '@sharpit/server/handlers/v1/post-session-check-in/handler';
export const GET = inAppLocale(getHandler);
export const POST = inAppLocale(postHandler);

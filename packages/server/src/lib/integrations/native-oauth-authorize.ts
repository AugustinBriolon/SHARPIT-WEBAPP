import 'server-only';

import type { NativeOAuthProvider } from '@sharpit/app/lib/integrations/oauth-native-handoff';
import { isProviderConnectable } from '@sharpit/app/lib/integrations/provider-catalog';
import {
  buildGarminAuthorizeUrl,
  getGarminRedirectUri,
  isGarminConfigured,
} from '@sharpit/server/lib/integrations/garmin/garmin-oauth';
import {
  buildAuthorizeUrl as buildGoogleAuthorizeUrl,
  getGoogleRedirectUri,
  isGoogleConfigured,
} from '@sharpit/server/lib/integrations/google/google';
import {
  buildAuthorizeUrl as buildStravaAuthorizeUrl,
  getStravaRedirectUri,
  isStravaConfigured,
} from '@sharpit/server/lib/integrations/strava/strava';
import {
  buildWithingsAuthorizeUrl,
  getWithingsRedirectUri,
  isWithingsConfigured,
} from '@sharpit/server/lib/integrations/withings/withings';

/** A provider's sign-in page for a connect: the `redirect_uri` its state must carry, then the URL. */
export interface NativeOAuthAuthorize {
  redirectUri: string;
  url: (state: string) => string;
}

/**
 * Where a connect started without a browser session sends the athlete (a guest, ADR-190): the
 * same sign-in page `/api/<provider>/connect` redirects to. Null when the provider is off.
 */
export function nativeOAuthAuthorize(
  provider: NativeOAuthProvider,
  origin: string,
): NativeOAuthAuthorize | null {
  switch (provider) {
    case 'strava':
      return isStravaConfigured() && isProviderConnectable('strava')
        ? {
            redirectUri: getStravaRedirectUri(origin),
            url: (state) => buildStravaAuthorizeUrl(state, origin),
          }
        : null;
    case 'garmin': {
      const redirectUri = getGarminRedirectUri(origin);
      return isGarminConfigured()
        ? { redirectUri, url: (state) => buildGarminAuthorizeUrl(state, redirectUri) }
        : null;
    }
    case 'google': {
      const redirectUri = getGoogleRedirectUri();
      return isGoogleConfigured()
        ? { redirectUri, url: (state) => buildGoogleAuthorizeUrl(state, redirectUri) }
        : null;
    }
    case 'withings':
      return isWithingsConfigured()
        ? {
            redirectUri: getWithingsRedirectUri(origin),
            url: (state) => buildWithingsAuthorizeUrl(state, origin),
          }
        : null;
  }
}

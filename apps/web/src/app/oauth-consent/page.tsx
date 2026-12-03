import type { Metadata } from 'next';
import { OAuthConsent } from '@clerk/nextjs';
import { authAppearance } from '@sharpit/app/lib/theme/clerk-appearance';
import { AuthShell } from '@sharpit/ui/components/auth/auth-shell';
import { AssistantConsentMarker } from '@/components/privacy/assistant-consent-marker';

// Clerk reads the OAuth request (client_id, scope, redirect_uri) from the URL; a stricter
// policy would strip the origin Clerk checks on submit (ADR-167).
export const metadata: Metadata = { referrer: 'strict-origin-when-cross-origin' };

/**
 * Where an athlete allows an assistant (Claude…) to read their data through the MCP
 * connector. Signed-out visitors are sent to sign-in by the proxy and come back here. Opening it
 * marks a new consent, which lets an assistant revoked in SharpIt back in.
 */
export default function OAuthConsentPage() {
  return (
    <AuthShell>
      <OAuthConsent appearance={authAppearance} />
      <AssistantConsentMarker />
    </AuthShell>
  );
}

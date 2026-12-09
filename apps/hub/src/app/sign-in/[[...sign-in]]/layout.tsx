import type { Metadata } from 'next';
import { AppClerkProvider } from '@sharpit/ui/providers/clerk-provider';

/** A form, not content: never indexed, whoever links to it. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Clerk's browser SDK (≈220 KB) loads here only: the sign-in is the one apex page that runs
 * Clerk in the browser. The handoff steps read the session on the server (proxy.ts) and every
 * public page stays free of it.
 */
export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return <AppClerkProvider>{children}</AppClerkProvider>;
}

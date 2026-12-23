/**
 * Registering with email and password has been possible since this day. Older accounts come from the
 * Flutter app, which did not ask to confirm the address. They must not be locked out.
 */
const REQUIRED_SINCE = Date.parse('2026-12-23T00:00:00Z');

interface Account {
  emailVerified: boolean;
  metadata: { creationTime?: string };
  providerData: { providerId: string }[];
}

/** Whether the user still has to open the link in the confirmation email before using the app. */
export function needsEmailVerification({ emailVerified, metadata, providerData }: Account): boolean {
  if (emailVerified || !providerData.every((provider) => provider.providerId === 'password')) return false;
  return !!metadata.creationTime && Date.parse(metadata.creationTime) >= REQUIRED_SINCE;
}

import { t } from '../i18n/core';

/** The server did not confirm a write in time. Firestore reports nothing itself then, it keeps waiting for a connection. */
export class NoResponseError extends Error {}

export type ServerProblem = 'offline' | 'denied' | 'overloaded' | 'unexpected';

/** What went wrong when reading from or writing to Firestore. */
export function serverProblem(error: unknown): ServerProblem {
  if (error instanceof NoResponseError) return 'offline';
  // "firestore/unavailable" on Android, "unavailable" in the browser.
  switch (String((error as { code?: unknown } | null)?.code).replace(/^firestore\//, '')) {
    case 'unavailable':
    case 'deadline-exceeded':
      return 'offline';
    case 'permission-denied':
    case 'unauthenticated':
      return 'denied';
    case 'resource-exhausted':
      return 'overloaded';
    default:
      return 'unexpected';
  }
}

/** Says what went wrong and what to do about it. An error that nobody expected is included, so that it can be reported. */
export function serverErrorText(error: unknown): string {
  const problem = serverProblem(error);
  if (problem !== 'unexpected') return t(`error.${problem}`);
  return t('error.unexpected', { error: error instanceof Error ? error.message : String(error) });
}

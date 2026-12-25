import type { FlingLink } from '../lib/links';

/** Nothing is installed in the browser. */
export async function linkFromInstallation(): Promise<FlingLink | undefined> {
  return undefined;
}

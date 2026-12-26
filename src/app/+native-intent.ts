import { receiveShare } from '../core/incomingShare';
import { rememberLink } from '../core/pendingLink';
import { linkHosts } from '../core/webOrigin';
import { linkFromUrl, screenPath } from '../lib/links';

/**
 * Called by Expo Router with every address the Android app is opened with. Links and shared texts are only remembered
 * here, `LinkOpener` opens them once someone is signed in. `null` leaves the app where it is.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    const stay = initial ? '/' : null;
    if (receiveShare(path)) return stay;
    const link = linkFromUrl(path, linkHosts);
    if (!link) return path;
    // Whoever has no account can open this one too, so it does not have to wait.
    if (link.type === 'joinList') return screenPath(link);
    rememberLink(link);
    return stay;
  } catch (error) {
    // An error here would keep the app from starting.
    console.warn('Could not read the link', error);
    return '/';
  }
}

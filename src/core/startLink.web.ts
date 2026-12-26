import { linkFromUrl, needsAccount, screenPath } from '../lib/links';
import { rememberLink } from './pendingLink';

/**
 * Remembers the link the page was opened with, before the router sees it: whoever is not signed in is sent to the
 * sign-in screen, and the router would forget where they wanted to go. Lists open under their own address right away,
 * so that it survives a reload.
 */
const link = linkFromUrl(window.location.pathname, []);
if (link && needsAccount(link)) {
  rememberLink(link);
  window.history.replaceState(null, '', '/');
} else if (link?.type === 'list') {
  rememberLink(link);
} else if (link) {
  // Whoever has no account can open this one too, so it does not have to wait.
  window.history.replaceState(null, '', screenPath(link));
}

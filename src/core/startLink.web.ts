import { linkFromUrl } from '../lib/links';
import { rememberLink } from './pendingLink';

/**
 * Remembers the link the page was opened with, before the router sees it: whoever is not signed in is sent to the
 * sign-in screen, and the router would forget where they wanted to go.
 */
const link = linkFromUrl(window.location.pathname, []);
if (link) {
  rememberLink(link);
  window.history.replaceState(null, '', '/');
}

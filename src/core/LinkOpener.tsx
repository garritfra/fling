import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { screenPath } from '../lib/links';
import { setIncomingText, useIncomingText } from './incomingText';
import { linkFromInstallation } from './installReferrer';
import { forgetLink, rememberLink, restoreLink, usePendingLink } from './pendingLink';
import { useSession } from './session';

/** Opens what the app was started with (a link or a shared text) as soon as someone is signed in. Renders nothing. */
export function LinkOpener() {
  const { status } = useSession();
  const ready = status === 'ready';
  const pathname = usePathname();
  const link = usePendingLink();
  const text = useIncomingText();

  useEffect(() => {
    restoreLink()
      .then(linkFromInstallation)
      .then((installed) => installed && rememberLink(installed))
      .catch((error) => console.warn('Could not restore the link', error));
  }, []);

  useEffect(() => {
    if (!link || !(ready || (status === 'guest' && link.type === 'list'))) return;
    // The address of a list opens on its own if someone was already signed in.
    if (pathname !== screenPath(link)) router.push(screenPath(link));
    forgetLink();
  }, [ready, status, link, pathname]);

  useEffect(() => {
    if (!ready || !text) return;
    router.push({ pathname: '/recipe-new', params: { import: text } });
    setIncomingText(null);
  }, [ready, text]);

  return null;
}

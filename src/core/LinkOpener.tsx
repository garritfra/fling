import { router } from 'expo-router';
import { useEffect } from 'react';
import { screenPath } from '../lib/links';
import { setIncomingText, useIncomingText } from './incomingText';
import { linkFromInstallation } from './installReferrer';
import { forgetLink, rememberLink, restoreLink, usePendingLink } from './pendingLink';
import { useSession } from './session';

/** Opens what the app was started with (a link or a shared text) as soon as someone is signed in. Renders nothing. */
export function LinkOpener() {
  const ready = useSession().status === 'ready';
  const link = usePendingLink();
  const text = useIncomingText();

  useEffect(() => {
    restoreLink()
      .then(linkFromInstallation)
      .then((installed) => installed && rememberLink(installed))
      .catch((error) => console.warn('Could not restore the link', error));
  }, []);

  useEffect(() => {
    if (!ready || !link) return;
    router.push(screenPath(link));
    forgetLink();
  }, [ready, link]);

  useEffect(() => {
    if (!ready || !text) return;
    router.push({ pathname: '/recipe-new', params: { import: text } });
    setIncomingText(null);
  }, [ready, text]);

  return null;
}

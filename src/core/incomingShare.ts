import { clearSharedPayloads, getSharedPayloads } from 'expo-sharing';
import { setIncomingText } from './incomingText';

/** The address `expo-sharing` opens the app with when another app shares something with it. */
const SHARE_URL = 'fling://expo-sharing';

/** Takes over the text or link that another app shared with Pudding. Returns false if `url` is something else. */
export function receiveShare(url: string): boolean {
  if (!url.startsWith(SHARE_URL)) return false;
  const text = getSharedPayloads()
    .filter(({ shareType }) => shareType === 'text' || shareType === 'url')
    .map(({ value }) => value.trim())
    .find(Boolean);
  clearSharedPayloads();
  if (text) setIncomingText(text);
  return true;
}

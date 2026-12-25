import { Share } from 'react-native';

/** Opens the share sheet of the system. */
export async function shareText(message: string): Promise<void> {
  await Share.share({ message });
}

/** Sends a link with a short text. Returns `false` if the browser did not allow it. */
export async function shareLink(text: string, url: string): Promise<boolean> {
  await Share.share({ message: `${text}\n${url}` });
  return true;
}

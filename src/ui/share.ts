import { Share } from 'react-native';

/** Opens the share sheet of the system. */
export async function shareText(message: string): Promise<void> {
  await Share.share({ message });
}

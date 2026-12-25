import AsyncStorage from '@react-native-async-storage/async-storage';
import { getInstallReferrerAsync } from 'expo-application';
import { Platform } from 'react-native';
import { linkFromReferrer, type FlingLink } from '../lib/links';

const READ_KEY = 'fling:referrerRead';

/** The link that led to Google Play and so to this installation. Only on the first start. */
export async function linkFromInstallation(): Promise<FlingLink | undefined> {
  if (Platform.OS !== 'android' || (await AsyncStorage.getItem(READ_KEY))) return undefined;
  const link = linkFromReferrer(await getInstallReferrerAsync());
  await AsyncStorage.setItem(READ_KEY, 'true');
  return link;
}

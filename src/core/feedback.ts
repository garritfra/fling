import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Linking, Platform } from 'react-native';
import { feedbackUrl, type FeedbackInfo } from '../lib/feedback';

function deviceInfo(): Pick<FeedbackInfo, 'device' | 'system'> {
  if (Platform.OS === 'android') {
    const { Manufacturer, Model, Release } = Platform.constants;
    return { device: `${Manufacturer} ${Model}`, system: `Android ${Release}` };
  }
  if (Platform.OS === 'ios') {
    return { device: Platform.isPad ? 'iPad' : 'iPhone', system: `iOS ${Platform.Version}` };
  }
  if (Platform.OS === 'web') return { device: 'Browser', system: navigator.userAgent };
  return { device: Platform.OS, system: String(Platform.Version ?? '') };
}

/** Opens a new GitHub issue in the browser, prefilled with details about the app and device. */
export function openFeedback(): Promise<void> {
  return Linking.openURL(
    feedbackUrl({
      version: Constants.expoConfig?.version ?? '?',
      variant: String(Constants.expoConfig?.extra?.variant ?? '?'),
      ...(Updates.updateId && !Updates.isEmbeddedLaunch ? { updateId: Updates.updateId } : {}),
      ...(Updates.createdAt && !Updates.isEmbeddedLaunch ? { updateCreatedAt: Updates.createdAt } : {}),
      ...deviceInfo(),
    }),
  );
}

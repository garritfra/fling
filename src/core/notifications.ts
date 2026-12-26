import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AndroidImportance,
  clearLastNotificationResponse,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
  useLastNotificationResponse,
} from 'expo-notifications';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { useI18n } from '../i18n';
import { registerDevice } from './devices';
import { useSession } from './session';

/**
 * Push notifications about additions to the shopping list. The Cloud Functions in functions/ send
 * them to every device registered under users/{uid}/devices/{token}.
 *
 * They are only shown while the app is in the background.
 */

/** Same ID as in functions/src/index.ts. */
const CHANNEL_ID = 'shopping';
const ASKED_KEY = 'fling:notifications:asked';

export const hasNotifications = true;

/** Whether notifications are allowed; `undefined` while unknown. Follows changes in the system settings. */
export function useNotificationPermission() {
  const [allowed, setAllowed] = useState<boolean>();

  useEffect(() => {
    const check = () => {
      getPermissionsAsync()
        .then(({ granted }) => setAllowed(granted))
        .catch((error) => console.warn('Could not read the notification permission', error));
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => subscription.remove();
  }, []);

  /** Asks for permission, or opens the system settings if the system does not ask (again). */
  const change = useCallback(async () => {
    const current = await getPermissionsAsync();
    if (current.granted || !current.canAskAgain) return Linking.openSettings();
    setAllowed((await requestPermissionsAsync()).granted);
  }, []);

  return { allowed, change };
}

/** Registers this device and opens the right household when a notification is tapped. Renders nothing. */
export function NotificationSetup() {
  const { status, user, households, setActiveHousehold } = useSession();
  const { t, language } = useI18n();
  const { allowed } = useNotificationPermission();
  const response = useLastNotificationResponse();
  const uid = status === 'ready' ? user?.uid : undefined;
  const isShared = households.some((h) => h.memberUids.length > 1);

  const channelName = t('notifications.channel');
  useEffect(() => {
    if (!uid || !isShared) return;
    const prepare = async () => {
      // Android only asks for permission once there is a channel.
      if (Platform.OS === 'android') {
        await setNotificationChannelAsync(CHANNEL_ID, {
          name: channelName,
          importance: AndroidImportance.DEFAULT,
        });
      }
      // Ask once, and only when there is someone whose changes could be reported.
      if (await AsyncStorage.getItem(ASKED_KEY)) return;
      await AsyncStorage.setItem(ASKED_KEY, 'true');
      await requestPermissionsAsync();
    };
    prepare().catch((error) => console.warn('Could not set up notifications', error));
  }, [uid, isShared, channelName]);

  useEffect(() => {
    if (!uid || !allowed) return;
    registerDevice(uid, language).catch((error) => console.warn('Could not register for notifications', error));
  }, [uid, allowed, language]);

  useEffect(() => {
    if (!uid || !response) return;
    const householdId = response.notification.request.content.data?.householdId;
    clearLastNotificationResponse();
    if (typeof householdId !== 'string' || !households.some((h) => h.id === householdId)) return;
    setActiveHousehold(householdId);
    // The shopping list, even if another list was open. `at` tells apart two notifications.
    router.navigate({ pathname: '/', params: { at: String(Date.now()) } });
  }, [uid, response, households, setActiveHousehold]);

  return null;
}

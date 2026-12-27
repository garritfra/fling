import { collection, deleteDoc, doc, getDocsFromServer, serverTimestamp, setDoc } from '@react-native-firebase/firestore';
import { commitInBatches, db, fireAndForget } from './firebase';
import { getDevicePushTokenAsync, unregisterForNotificationsAsync } from './pushToken';

/** Devices that receive push notifications, under users/{uid}/devices/{token}. */

const SIGN_OUT_TIMEOUT_MS = 3_000;

const devicesOf = (uid: string) => collection(db, 'users', uid, 'devices');

/** The registration of this device, to remove it when signing out. */
let registered: { uid: string; token: string } | undefined;

export async function registerDevice(uid: string, language: string): Promise<void> {
  const { data: token } = await getDevicePushTokenAsync();
  registered = { uid, token };
  // Reminders come at the same time of day everywhere, see functions/src/reminders.ts.
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  fireAndForget(setDoc(doc(devicesOf(uid), token), { language, timeZone, updatedAt: serverTimestamp() }));
}

/**
 * Before signing out, while the user may still write. Offline, only the token becomes invalid later
 * on, so do not wait forever.
 */
export async function unregisterDevice(): Promise<void> {
  if (!registered) return;
  const { uid, token } = registered;
  registered = undefined;
  await Promise.race([
    Promise.allSettled([deleteDoc(doc(devicesOf(uid), token)), unregisterForNotificationsAsync()]),
    new Promise((resolve) => setTimeout(resolve, SIGN_OUT_TIMEOUT_MS)),
  ]);
}

/** When deleting the account. */
export async function deleteDevices(uid: string): Promise<void> {
  registered = undefined;
  const devices = await getDocsFromServer(devicesOf(uid));
  await commitInBatches(devices.docs.map((d) => (batch) => void batch.delete(d.ref)));
}

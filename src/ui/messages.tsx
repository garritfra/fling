import { Platform, ToastAndroid } from 'react-native';

export { Alert } from 'react-native';

/** Says briefly what happened, if it cannot be seen on the screen. */
export function showToast(message: string, long = false): void {
  if (Platform.OS === 'android') ToastAndroid.show(message, long ? ToastAndroid.LONG : ToastAndroid.SHORT);
}

/** Only the browser has to draw dialogs and toasts itself, see messages.web.tsx. */
export function MessageHost() {
  return null;
}

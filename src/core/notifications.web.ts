/** Push notifications only exist in the Android app so far. The settings leave them out in the browser. */
export const hasNotifications = false;

export function useNotificationPermission() {
  return { allowed: false, change: async () => {} };
}

export async function askForReminders(): Promise<void> {}

export function NotificationSetup() {
  return null;
}

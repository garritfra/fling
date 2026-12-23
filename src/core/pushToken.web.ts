/** There are no push notifications in the browser (see notifications.web.ts), so no device is ever registered. */
export async function getDevicePushTokenAsync(): Promise<never> {
  throw new Error('No push notifications in the browser');
}

export async function unregisterForNotificationsAsync(): Promise<void> {}

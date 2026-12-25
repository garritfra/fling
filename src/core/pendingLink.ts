import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { linkFromUrl, screenPath, type FlingLink } from '../lib/links';

/**
 * The link the app was opened with. It has to wait until someone is signed in, which can take a while: installing the
 * app, creating an account, confirming the email address. That is why the device remembers it.
 */

const KEY = 'fling:pendingLink';
/** After that, nobody expects it to open anymore. */
const VALID_MS = 24 * 3600_000;

let current: FlingLink | null = null;
const listeners = new Set<() => void>();

function set(link: FlingLink | null): void {
  current = link;
  listeners.forEach((listener) => listener());
}

const warn = (error: unknown) => console.warn('Could not remember the link', error);

export function rememberLink(link: FlingLink): void {
  set(link);
  AsyncStorage.setItem(KEY, JSON.stringify({ path: screenPath(link), at: Date.now() })).catch(warn);
}

/** The link has been opened. */
export function forgetLink(): void {
  if (current) set(null);
  AsyncStorage.removeItem(KEY).catch(warn);
}

/** Looks for a link from before the app was restarted. One that was opened just now is more recent. */
export async function restoreLink(): Promise<void> {
  const stored = await AsyncStorage.getItem(KEY).catch(() => null);
  if (!stored || current) return;
  try {
    const { path, at } = JSON.parse(stored) as { path: string; at: number };
    const link = linkFromUrl(path, []);
    if (link && Date.now() - at < VALID_MS) set(link);
    else forgetLink();
  } catch {
    forgetLink();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePendingLink(): FlingLink | null {
  return useSyncExternalStore(subscribe, () => current);
}

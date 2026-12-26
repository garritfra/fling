import { useSyncExternalStore } from 'react';

/** A text that another app shared with Pudding, until the import opens with it. Only kept in memory. */
let current: string | null = null;
const listeners = new Set<() => void>();

export function setIncomingText(text: string | null): void {
  current = text;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useIncomingText(): string | null {
  return useSyncExternalStore(subscribe, () => current);
}

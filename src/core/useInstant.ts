import { useState } from 'react';

/**
 * Shows a change right away instead of waiting for the write to come back from Firestore. As soon as
 * the stored value changes, it has the last word again.
 */
export function useInstant<T>(stored: T): [T, (value: T) => void] {
  const [change, setChange] = useState<{ value: T; base: T } | null>(null);
  const waiting = change !== null && Object.is(change.base, stored);
  // Derived state: update while rendering instead of in an effect.
  if (change && !waiting) setChange(null);
  return [waiting ? change.value : stored, (value) => setChange({ value, base: stored })];
}

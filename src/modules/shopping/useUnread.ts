import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import type { ShoppingItem, WithId } from '../../../schema';
import { useDeviceValue } from '../../core/deviceStorage';
import { markSeen, unreadEntries } from '../../lib/unread';

/** Always the same object, so that the list does not render again while there is nothing new. */
const none: Set<string> = new Set();

/** Whether the screen is visible: its tab is selected and the app is in the foreground. */
function useVisible(): boolean {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state !== 'background'));
    return () => subscription.remove();
  }, []);
  return focused && foreground;
}

/**
 * The items others have added since the last visit. They stay marked until the user leaves the list.
 * `confirmed`: the entries come from the server. The cache may not know the new ones yet.
 */
export function useUnread(
  storageKey: string,
  items: WithId<ShoppingItem>[],
  confirmed: boolean,
  shownIds: Set<string>,
  personId: string,
): Set<string> {
  const visible = useVisible();
  const [stored, setStored] = useDeviceValue(storageKey);
  /** What had been seen when this visit began. */
  const [visit, setVisit] = useState<{ key: string; seen: string[] | null } | null>(null);

  // Derived state: update while rendering instead of in an effect.
  if (visit && (!visible || visit.key !== storageKey)) setVisit(null);
  else if (!visit && visible && stored !== undefined) setVisit({ key: storageKey, seen: stored && JSON.parse(stored) });

  useEffect(() => {
    if (!visit || visit.key !== storageKey || !confirmed || stored === undefined) return;
    const next = JSON.stringify(markSeen(items, stored && JSON.parse(stored), shownIds));
    if (next !== stored) setStored(next);
  }, [visit, storageKey, confirmed, stored, items, shownIds, setStored]);

  return useMemo(() => {
    const unread = unreadEntries(items, visit?.seen ?? null, personId);
    return unread.length > 0 ? new Set(unread.map((item) => item.ingredientId)) : none;
  }, [items, visit, personId]);
}

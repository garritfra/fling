export interface Entry {
  id: string;
  createdBy: string;
  checkedAt?: unknown;
  restored?: boolean;
}

/**
 * Entries others have added since the list was last looked at. `seen` holds entry IDs and not a time:
 * entries added offline arrive late, with the time at which they were added.
 * `null` means that this device has not shown the list yet, so nothing stands out.
 */
export function unreadEntries<T extends Entry>(items: T[], seen: string[] | null, personId: string): T[] {
  if (!seen) return [];
  const known = new Set(seen);
  return items.filter((item) => !known.has(item.id) && !item.checkedAt && !item.restored && item.createdBy !== personId);
}

/**
 * The entries to remember as seen. Entries that the selected list hides (`shownIds`) stay unread, and
 * deleted ones are forgotten.
 */
export function markSeen(items: Entry[], seen: string[] | null, shownIds: Set<string>): string[] {
  const known = seen && new Set(seen);
  return items.filter((item) => !known || known.has(item.id) || shownIds.has(item.id)).map((item) => item.id).sort();
}

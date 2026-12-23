/**
 * Additions to a shopping list usually come in bursts. They are collected per household and reported
 * together once nothing was added for a while. Times are in milliseconds.
 */
export interface Burst {
  itemIds: string[];
  startedAt: number;
  /** When to notify, unless more is added before. */
  dueAt: number;
}

export const QUIET_MS = 2 * 60_000;
export const MAX_WAIT_MS = 10 * 60_000;

/** Every addition postpones the notification, but never beyond the maximum. */
export function addToBurst(burst: Burst | undefined, itemId: string, now: number): Burst {
  const startedAt = burst?.startedAt ?? now;
  return {
    itemIds: [...new Set([...(burst?.itemIds ?? []), itemId])],
    startedAt,
    dueAt: Math.min(now + QUIET_MS, startedAt + MAX_WAIT_MS),
  };
}

import type { Checklist, ChecklistItem, WithId } from '../../../schema';

/** In the order in which they were created. */
export function sortLists<T extends WithId<Checklist>>(lists: T[]): T[] {
  return [...lists].sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis() || a.id.localeCompare(b.id));
}

/** On one line, as it is shown. Empty if there is nothing to add. */
export function entryText(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

/** The entries of a list, the latest first: a new one appears right below the input. */
export function splitEntries(
  items: WithId<ChecklistItem>[],
  checklistId: string,
): { open: WithId<ChecklistItem>[]; done: WithId<ChecklistItem>[] } {
  const own = items.filter((item) => item.checklistId === checklistId);
  const latestFirst = (time: (item: ChecklistItem) => number) => (a: WithId<ChecklistItem>, b: WithId<ChecklistItem>) =>
    time(b) - time(a) || a.id.localeCompare(b.id);
  return {
    open: own.filter((item) => !item.checkedAt).sort(latestFirst((item) => item.createdAt.toMillis())),
    done: own.filter((item) => item.checkedAt).sort(latestFirst((item) => item.checkedAt?.toMillis() ?? 0)),
  };
}

/** How many entries are open, by list. */
export function openCounts(items: ChecklistItem[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.checkedAt) counts.set(item.checklistId, (counts.get(item.checklistId) ?? 0) + 1);
  }
  return counts;
}

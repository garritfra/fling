import type { Checklist, ChecklistItem, WithId } from '../../../schema';

/** In the order in which they were created. */
export function sortLists<T extends WithId<Checklist>>(lists: T[]): T[] {
  return [...lists].sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis() || a.id.localeCompare(b.id));
}

/** On one line, as it is shown. Empty if there is nothing to add. */
export function entryText(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

/**
 * The entries of a list. Open ones with a due date come first, the earliest at the top. Of the others, the latest is
 * first: without due dates, a new one appears right below the input.
 */
export function splitEntries(
  items: WithId<ChecklistItem>[],
  checklistId: string,
): { open: WithId<ChecklistItem>[]; done: WithId<ChecklistItem>[] } {
  const own = items.filter((item) => item.checklistId === checklistId);
  const latestFirst = (time: (item: ChecklistItem) => number) => (a: WithId<ChecklistItem>, b: WithId<ChecklistItem>) =>
    time(b) - time(a) || a.id.localeCompare(b.id);
  const latestCreated = latestFirst((item) => item.createdAt.toMillis());
  // Compares as text. "~" comes after all digits.
  const due = (item: ChecklistItem) => item.dueOn ?? '~';
  return {
    open: own
      .filter((item) => !item.checkedAt)
      .sort((a, b) => (due(a) === due(b) ? latestCreated(a, b) : due(a) < due(b) ? -1 : 1)),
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

/** Due today or overdue, and not done yet. */
export function isDue(item: ChecklistItem, today: string): boolean {
  return !item.checkedAt && item.dueOn !== undefined && item.dueOn <= today;
}

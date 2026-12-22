import type { Label, List, WithId } from '../../schema';
import { currentLanguage } from '../i18n/core';

/** The built-in list: always contains all labels and cannot be deleted. Its name is translated (`list.all`). */
export const ALL_LIST_ID = 'all';

function byCreation(a: WithId<Label>, b: WithId<Label>): number {
  return a.createdAt.toMillis() - b.createdAt.toMillis() || a.name.localeCompare(b.name, currentLanguage());
}

/**
 * The labels of a list in walking order, limited to those that still exist.
 * "All" contains every label: whatever is missing from the stored order is appended.
 */
export function listLabelIds(listId: string, list: Pick<List, 'labelIds'> | undefined, labels: WithId<Label>[]): string[] {
  const existing = new Set(labels.map((label) => label.id));
  const stored = [...new Set(list?.labelIds ?? [])].filter((id) => existing.has(id));
  if (listId !== ALL_LIST_ID) return stored;
  const rest = labels.filter((label) => !stored.includes(label.id)).sort(byCreation);
  return [...stored, ...rest.map((label) => label.id)];
}

/** All labels in the order of the list "All", for views that are not tied to a specific list. */
export function labelsInDefaultOrder(labels: WithId<Label>[], lists: WithId<List>[]): WithId<Label>[] {
  const byId = new Map(labels.map((label) => [label.id, label]));
  const all = lists.find((list) => list.id === ALL_LIST_ID);
  return listLabelIds(ALL_LIST_ID, all, labels).flatMap((id) => byId.get(id) ?? []);
}

/** User-created lists in order of creation, without the built-in one. */
export function customLists(lists: WithId<List>[]): WithId<List>[] {
  return lists
    .filter((list) => list.id !== ALL_LIST_ID)
    .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis() || a.name.localeCompare(b.name, currentLanguage()));
}

export type Placement = { type: 'label'; labelId: string } | { type: 'unlabeled' } | { type: 'hidden' };

/**
 * Where an item appears in a list: under the first label of the list that it carries.
 * Without a label it appears at the end of every list. If it only has labels that are not in the
 * list, the list hides it. Labels that no longer exist do not count.
 */
export function placement(ingredientLabelIds: string[], orderedLabelIds: string[], existingLabelIds: Set<string>): Placement {
  const own = ingredientLabelIds.filter((id) => existingLabelIds.has(id));
  if (own.length === 0) return { type: 'unlabeled' };
  const labelId = orderedLabelIds.find((id) => own.includes(id));
  return labelId ? { type: 'label', labelId } : { type: 'hidden' };
}

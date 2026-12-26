import type { Ingredient, Label, List, WithId } from '../../schema';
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

/** User-created lists without the built-in one: in the chosen order, lists that were never sorted last, by creation. */
export function customLists(lists: WithId<List>[]): WithId<List>[] {
  const position = (list: List) => list.position ?? Number.MAX_SAFE_INTEGER;
  return lists
    .filter((list) => list.id !== ALL_LIST_ID)
    .sort(
      (a, b) =>
        position(a) - position(b) ||
        a.createdAt.toMillis() - b.createdAt.toMillis() ||
        a.name.localeCompare(b.name, currentLanguage()),
    );
}

/** Moves an id by one place. At the end of the list, nothing changes. */
export function movedId(ids: string[], id: string, by: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const result = [...ids];
  [result[from], result[to]] = [result[to], result[from]];
  return result;
}

/**
 * Undoing a removal: puts `removed` back into the current order, each after the id it used to follow.
 * What has changed in the meantime is kept.
 */
export function reinsertedIds(current: string[], before: string[], removed: string[]): string[] {
  const result = [...current];
  before.forEach((id, index) => {
    if (!removed.includes(id) || result.includes(id)) return;
    const previous = before.slice(0, index).reverse().find((other) => result.includes(other));
    result.splice(previous === undefined ? 0 : result.indexOf(previous) + 1, 0, id);
  });
  return result;
}

/** Merging labels: `target` takes the first place that any of them has. */
export function replacedLabelIds(labelIds: string[], sources: string[], target: string): string[] {
  return [...new Set(labelIds.map((id) => (sources.includes(id) ? target : id)))];
}

/** Whether the item is sorted under "Other". A label always wins over that. */
export function isOther(ingredient: Pick<Ingredient, 'labelIds' | 'fitsNoLabel'>, labels: WithId<Label>[]): boolean {
  return !!ingredient.fitsNoLabel && !labels.some((label) => ingredient.labelIds.includes(label.id));
}

export type Placement = { type: 'label'; labelId: string } | { type: 'other' } | { type: 'unlabeled' } | { type: 'hidden' };

/**
 * Where an item appears in a list: under the first label of the list that it carries.
 * Without a label it appears at the end of every list: under "Other" if somebody decided that none fits,
 * otherwise it still has to be sorted. If it only has labels that are not in the
 * list, the list hides it. Labels that no longer exist do not count.
 */
export function placement(
  ingredient: Pick<Ingredient, 'labelIds' | 'fitsNoLabel'> | undefined,
  orderedLabelIds: string[],
  existingLabelIds: Set<string>,
): Placement {
  const own = (ingredient?.labelIds ?? []).filter((id) => existingLabelIds.has(id));
  if (own.length === 0) return { type: ingredient?.fitsNoLabel ? 'other' : 'unlabeled' };
  const labelId = orderedLabelIds.find((id) => own.includes(id));
  return labelId ? { type: 'label', labelId } : { type: 'hidden' };
}

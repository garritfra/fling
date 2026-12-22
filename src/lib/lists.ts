import type { Label, List, WithId } from '../../schema';

/** Die eingebaute Liste: enthält immer alle Labels und kann nicht gelöscht werden. */
export const ALL_LIST_ID = 'all';
export const ALL_LIST_NAME = 'Alle';

function byCreation(a: WithId<Label>, b: WithId<Label>): number {
  return a.createdAt.toMillis() - b.createdAt.toMillis() || a.name.localeCompare(b.name, 'de');
}

/**
 * Die Labels einer Liste in Laufreihenfolge – nur solche, die es noch gibt.
 * "Alle" führt jedes Label: Was in der gespeicherten Reihenfolge fehlt, hängt hinten an.
 */
export function listLabelIds(listId: string, list: Pick<List, 'labelIds'> | undefined, labels: WithId<Label>[]): string[] {
  const existing = new Set(labels.map((label) => label.id));
  const stored = [...new Set(list?.labelIds ?? [])].filter((id) => existing.has(id));
  if (listId !== ALL_LIST_ID) return stored;
  const rest = labels.filter((label) => !stored.includes(label.id)).sort(byCreation);
  return [...stored, ...rest.map((label) => label.id)];
}

/** Alle Labels in der Reihenfolge der Liste "Alle" – für Anzeigen ohne Bezug zu einer bestimmten Liste. */
export function labelsInDefaultOrder(labels: WithId<Label>[], lists: WithId<List>[]): WithId<Label>[] {
  const byId = new Map(labels.map((label) => [label.id, label]));
  const all = lists.find((list) => list.id === ALL_LIST_ID);
  return listLabelIds(ALL_LIST_ID, all, labels).flatMap((id) => byId.get(id) ?? []);
}

/** Selbst angelegte Listen in Anlage-Reihenfolge, ohne die eingebaute. */
export function customLists(lists: WithId<List>[]): WithId<List>[] {
  return lists
    .filter((list) => list.id !== ALL_LIST_ID)
    .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis() || a.name.localeCompare(b.name, 'de'));
}

export type Placement = { type: 'label'; labelId: string } | { type: 'unlabeled' } | { type: 'hidden' };

/**
 * Wo ein Artikel in einer Liste steht: unter dem ersten Label der Liste, das er trägt.
 * Ohne Label steht er in jeder Liste am Ende. Trägt er nur Labels, die die Liste nicht führt,
 * zeigt sie ihn nicht. Labels, die es nicht mehr gibt, zählen nicht.
 */
export function placement(ingredientLabelIds: string[], orderedLabelIds: string[], existingLabelIds: Set<string>): Placement {
  const own = ingredientLabelIds.filter((id) => existingLabelIds.has(id));
  if (own.length === 0) return { type: 'unlabeled' };
  const labelId = orderedLabelIds.find((id) => own.includes(id));
  return labelId ? { type: 'label', labelId } : { type: 'hidden' };
}

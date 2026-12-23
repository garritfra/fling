/** Selected ids in the order in which they were selected. */
export type Selected = readonly string[];

export function toggled(selected: Selected, id: string): Selected {
  return selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id];
}

/** Drops what no longer exists, e.g. because someone else deleted it. Returns the same array if nothing changed. */
export function pruned(selected: Selected, existing: ReadonlySet<string>): Selected {
  return selected.every((id) => existing.has(id)) ? selected : selected.filter((id) => existing.has(id));
}

/** Selected, but not shown because of a search or filter. */
export function hiddenCount(selected: Selected, visible: readonly string[]): number {
  const shown = new Set(visible);
  return selected.filter((id) => !shown.has(id)).length;
}

export function allSelected(selected: Selected, visible: readonly string[]): boolean {
  const chosen = new Set(selected);
  return visible.length > 0 && visible.every((id) => chosen.has(id));
}

/** "Select all" only means what is visible. If all of it is selected already, it is deselected. */
export function toggledAll(selected: Selected, visible: readonly string[]): Selected {
  if (allSelected(selected, visible)) {
    const shown = new Set(visible);
    return selected.filter((id) => !shown.has(id));
  }
  return [...new Set([...selected, ...visible])];
}

/** Whether all, some or none of the entries have something, e.g. a label. */
export type Share = 'all' | 'some' | 'none';

export function shareOf<T>(entries: readonly T[], has: (entry: T) => boolean): Share {
  const count = entries.filter(has).length;
  return count === 0 ? 'none' : count === entries.length ? 'all' : 'some';
}

/** Names for a confirmation: the first few, then how many more there are. */
export function firstNames(names: readonly string[], max = 5): { shown: string[]; more: number } {
  // "and 1 more" takes as much space as the name itself.
  if (names.length <= max + 1) return { shown: [...names], more: 0 };
  return { shown: names.slice(0, max), more: names.length - max };
}

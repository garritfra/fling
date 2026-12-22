import { describe, expect, it } from 'vitest';
import type { Label, List, WithId } from '../../schema';
import { languages, translators } from '../../src/i18n/core';
import { ALL_LIST_ID, customLists, labelsInDefaultOrder, listLabelIds, placement } from '../../src/lib/lists';
import { legacyCategoryLabelIds, seedLabels, seedList } from '../../src/lib/seed';

const ts = (ms: number) => ({ toMillis: () => ms });
const label = (id: string, name: string, createdAt = 0): WithId<Label> => ({ id, name, createdAt: ts(createdAt) });
const list = (id: string, name: string, labelIds: string[], createdAt = 0): WithId<List> => ({
  id,
  name,
  labelIds,
  createdAt: ts(createdAt),
});

const labels = [label('a', 'Fruit', 1), label('b', 'Chilled', 2), label('c', 'Toiletries', 3)];

describe('Labels of a list', () => {
  it('returns the stored order without deleted labels', () => {
    expect(listLabelIds('drugstore', list('drugstore', 'Drugstore', ['c', 'gone', 'a', 'c']), labels)).toEqual(['c', 'a']);
    expect(listLabelIds('drugstore', undefined, labels)).toEqual([]);
  });

  it('has every label in “All”: missing ones are appended in order of creation', () => {
    expect(listLabelIds(ALL_LIST_ID, undefined, labels)).toEqual(['a', 'b', 'c']);
    expect(listLabelIds(ALL_LIST_ID, list(ALL_LIST_ID, 'All', ['c']), labels)).toEqual(['c', 'a', 'b']);
  });

  it('orders labels that are not tied to a list like “All”', () => {
    const lists = [list(ALL_LIST_ID, 'All', ['b']), list('drugstore', 'Drugstore', ['c'])];
    expect(labelsInDefaultOrder(labels, lists).map((l) => l.name)).toEqual(['Chilled', 'Fruit', 'Toiletries']);
    expect(labelsInDefaultOrder(labels, []).map((l) => l.name)).toEqual(['Fruit', 'Chilled', 'Toiletries']);
  });

  it('separates custom lists from the built-in one', () => {
    const all = [list('x', 'Drugstore', [], 5), list(ALL_LIST_ID, 'All', []), list('y', 'Supermarket', [], 1)];
    expect(customLists(all).map((l) => l.name)).toEqual(['Supermarket', 'Drugstore']);
  });
});

describe('Placement of an item in a list', () => {
  const existing = new Set(['a', 'b', 'c']);

  it('is under the first label of the list that it carries', () => {
    expect(placement(['c', 'b'], ['a', 'b', 'c'], existing)).toEqual({ type: 'label', labelId: 'b' });
  });

  it('is at the end of every list without a label', () => {
    expect(placement([], ['a'], existing)).toEqual({ type: 'unlabeled' });
    expect(placement(['gone'], ['a'], existing)).toEqual({ type: 'unlabeled' });
  });

  it('is missing from lists that have none of its labels', () => {
    expect(placement(['c'], ['a', 'b'], existing)).toEqual({ type: 'hidden' });
  });
});

describe('Starter content', () => {
  it('creates “Supermarket” with all starter labels in order', () => {
    expect(seedList.labelIds).toEqual(seedLabels.map((l) => l.id));
    expect(new Set(seedList.labelIds).size).toBe(seedLabels.length);
  });

  it('calls no label “Pantry” (German “Vorrat”), which is the name of the switch on the item', () => {
    for (const language of languages) {
      const names = seedLabels.map((l) => translators[language](l.nameKey));
      expect(new Set(names).size).toBe(seedLabels.length);
      expect(names).not.toContain('Pantry');
      expect(names).not.toContain('Vorrat');
      expect(names).not.toContain(translators[language]('items.pantry'));
    }
  });

  it('turns the former category, stored in German, into the first label', () => {
    expect(legacyCategoryLabelIds('Kühlregal')).toEqual(['kuehlregal']);
    expect(legacyCategoryLabelIds('Vorrat')).toEqual(['trockenwaren']);
    expect(legacyCategoryLabelIds('Sonstiges')).toEqual([]);
    expect(legacyCategoryLabelIds(undefined)).toEqual([]);
  });
});

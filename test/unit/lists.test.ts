import { describe, expect, it } from 'vitest';
import type { Label, List, WithId } from '../../schema';
import { languages, translators } from '../../src/i18n/core';
import { ALL_LIST_ID, customLists, isOther, labelsInDefaultOrder, listLabelIds, movedId, placement, reinsertedIds, replacedLabelIds } from '../../src/lib/lists';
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
    expect(placement({ labelIds: ['c', 'b'] }, ['a', 'b', 'c'], existing)).toEqual({ type: 'label', labelId: 'b' });
  });

  it('is at the end of every list without a label', () => {
    expect(placement({ labelIds: [] }, ['a'], existing)).toEqual({ type: 'unlabeled' });
    expect(placement({ labelIds: ['gone'] }, ['a'], existing)).toEqual({ type: 'unlabeled' });
  });

  it('is under “Other” in every list if somebody decided that no label fits', () => {
    expect(placement({ labelIds: [], fitsNoLabel: true }, ['a'], existing)).toEqual({ type: 'other' });
    expect(placement({ labelIds: ['gone'], fitsNoLabel: true }, ['a'], existing)).toEqual({ type: 'other' });
    expect(isOther({ labelIds: ['gone'], fitsNoLabel: true }, labels)).toBe(true);
    expect(isOther({ labelIds: [] }, labels)).toBe(false);
  });

  it('goes by its label if it also has one, e.g. given by somebody else at the same time', () => {
    expect(placement({ labelIds: ['a'], fitsNoLabel: true }, ['a'], existing)).toEqual({ type: 'label', labelId: 'a' });
    expect(placement({ labelIds: ['c'], fitsNoLabel: true }, ['a'], existing)).toEqual({ type: 'hidden' });
    expect(isOther({ labelIds: ['a'], fitsNoLabel: true }, labels)).toBe(false);
  });

  it('is missing from lists that have none of its labels', () => {
    expect(placement({ labelIds: ['c'] }, ['a', 'b'], existing)).toEqual({ type: 'hidden' });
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

describe('Order of lists and labels', () => {
  it('puts lists in the chosen order, new ones last', () => {
    const all = [list('new', 'New', [], 1), { ...list('a', 'A', [], 2), position: 1 }, { ...list('b', 'B', [], 3), position: 0 }];
    expect(customLists(all).map((l) => l.id)).toEqual(['b', 'a', 'new']);
  });

  it('moves by one place and stops at the ends', () => {
    expect(movedId(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(movedId(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
    expect(movedId(['a', 'b'], 'b', 1)).toEqual(['a', 'b']);
  });

  it('puts removed labels back in their place and keeps later changes', () => {
    expect(reinsertedIds(['a', 'd'], ['a', 'b', 'c', 'd'], ['b', 'c'])).toEqual(['a', 'b', 'c', 'd']);
    expect(reinsertedIds(['d', 'a', 'new'], ['a', 'b', 'd'], ['b'])).toEqual(['d', 'a', 'b', 'new']);
    expect(reinsertedIds(['b'], ['a', 'b'], ['a'])).toEqual(['a', 'b']);
  });

  it('replaces merged labels in the first place that any of them has', () => {
    expect(replacedLabelIds(['x', 'a', 'b', 't'], ['a', 'b'], 't')).toEqual(['x', 't']);
  });
});

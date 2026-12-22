import { describe, expect, it } from 'vitest';
import type { Label, List, WithId } from '../../schema';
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

const labels = [label('a', 'Obst', 1), label('b', 'Kühlregal', 2), label('c', 'Drogerie', 3)];

describe('Labels einer Liste', () => {
  it('liefert die gespeicherte Reihenfolge ohne gelöschte Labels', () => {
    expect(listLabelIds('dm', list('dm', 'dm', ['c', 'weg', 'a', 'c']), labels)).toEqual(['c', 'a']);
    expect(listLabelIds('dm', undefined, labels)).toEqual([]);
  });

  it('führt in „Alle“ jedes Label: Fehlende hängen in Anlage-Reihenfolge hinten an', () => {
    expect(listLabelIds(ALL_LIST_ID, undefined, labels)).toEqual(['a', 'b', 'c']);
    expect(listLabelIds(ALL_LIST_ID, list(ALL_LIST_ID, 'Alle', ['c']), labels)).toEqual(['c', 'a', 'b']);
  });

  it('ordnet Labels ohne Listenbezug wie „Alle“', () => {
    const lists = [list(ALL_LIST_ID, 'Alle', ['b']), list('dm', 'dm', ['c'])];
    expect(labelsInDefaultOrder(labels, lists).map((l) => l.name)).toEqual(['Kühlregal', 'Obst', 'Drogerie']);
    expect(labelsInDefaultOrder(labels, []).map((l) => l.name)).toEqual(['Obst', 'Kühlregal', 'Drogerie']);
  });

  it('trennt eigene Listen von der eingebauten', () => {
    const all = [list('x', 'dm', [], 5), list(ALL_LIST_ID, 'Alle', []), list('y', 'Supermarkt', [], 1)];
    expect(customLists(all).map((l) => l.name)).toEqual(['Supermarkt', 'dm']);
  });
});

describe('Platz eines Artikels in einer Liste', () => {
  const existing = new Set(['a', 'b', 'c']);

  it('steht unter dem ersten Label der Liste, das er trägt', () => {
    expect(placement(['c', 'b'], ['a', 'b', 'c'], existing)).toEqual({ type: 'label', labelId: 'b' });
  });

  it('steht ohne Label in jeder Liste am Ende', () => {
    expect(placement([], ['a'], existing)).toEqual({ type: 'unlabeled' });
    expect(placement(['weg'], ['a'], existing)).toEqual({ type: 'unlabeled' });
  });

  it('fehlt in Listen, die keines seiner Labels führen', () => {
    expect(placement(['c'], ['a', 'b'], existing)).toEqual({ type: 'hidden' });
  });
});

describe('Startinhalt', () => {
  it('legt „Supermarkt“ mit allen Start-Labels in Reihenfolge an', () => {
    expect(seedList.labelIds).toEqual(seedLabels.map((l) => l.id));
    expect(new Set(seedList.labelIds).size).toBe(seedLabels.length);
  });

  it('nennt kein Label „Vorrat“ – so heißt der Schalter am Artikel', () => {
    expect(seedLabels.map((l) => l.name as string)).not.toContain('Vorrat');
  });

  it('macht aus der früheren Kategorie das erste Label', () => {
    expect(legacyCategoryLabelIds('Kühlregal')).toEqual(['kuehlregal']);
    expect(legacyCategoryLabelIds('Vorrat')).toEqual(['trockenwaren']);
    expect(legacyCategoryLabelIds('Sonstiges')).toEqual([]);
    expect(legacyCategoryLabelIds(undefined)).toEqual([]);
  });
});

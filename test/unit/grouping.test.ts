import { describe, expect, it } from 'vitest';
import type { Ingredient, Label, ShoppingItem, WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { buildListView, formatTotals } from '../../src/modules/shopping/grouping';

const ts = (ms: number) => ({ toMillis: () => ms });

const item = (id: string, ingredientId: string, extra: Partial<ShoppingItem> = {}): WithId<ShoppingItem> => ({
  id,
  ingredientId,
  source: { type: 'manual' },
  createdAt: ts(Number(id.replace(/\D/g, '')) || 0),
  createdBy: 'p1',
  ...extra,
});

const label = (id: string, name: string): WithId<Label> => ({ id, name, createdAt: ts(0) });
const labels = [label('veg', 'Obst & Gemüse'), label('cool', 'Kühlregal'), label('drug', 'Drogerie'), label('home', 'Haushalt'), label('diy', 'Baumarkt')];

const catalog: WithId<Ingredient>[] = [
  { id: 'parsley', ...newIngredient('Petersilie', ['veg']) },
  { id: 'apple', ...newIngredient('Apfel', ['veg']) },
  { id: 'milk', ...newIngredient('Milch', ['cool']) },
  { id: 'detergent', ...newIngredient('Waschmittel', ['home', 'drug']) },
  { id: 'screws', ...newIngredient('Schrauben', ['diy']) },
  { id: 'thing', ...newIngredient('Dingsbums') },
];

const everything = [item('i1', 'screws'), item('i2', 'detergent'), item('i3', 'milk'), item('i4', 'parsley'), item('i5', 'apple'), item('i6', 'thing')];
const names = (groups: { name: string }[]) => groups.map((g) => g.name);

describe('buildListView', () => {
  const supermarket = ['veg', 'cool', 'drug'];
  const drugstore = ['drug', 'home'];

  it('fasst pro Artikel und Dimension zusammen', () => {
    const view = buildListView(
      [
        item('i1', 'parsley', { amount: 200, unit: 'g' }),
        item('i2', 'parsley', { amount: 1, unit: 'bund' }),
        item('i3', 'milk', { amount: 1000, unit: 'ml' }),
        item('i4', 'milk', { amount: 500, unit: 'ml' }),
      ],
      catalog,
      labels,
      supermarket,
    );
    expect(view.sections.map((s) => [s.title, s.groups.map((g) => [g.name, formatTotals(g.totals)])])).toEqual([
      ['Obst & Gemüse', [['Petersilie', '200 g + 1 Bund']]],
      ['Kühlregal', [['Milch', '1,5 l']]],
    ]);
  });

  it('zeigt die Labels in der Laufreihenfolge der Liste, darin alphabetisch', () => {
    const view = buildListView(everything, catalog, labels, supermarket);
    expect(view.sections.map((s) => [s.title, names(s.groups)])).toEqual([
      ['Obst & Gemüse', ['Apfel', 'Petersilie']],
      ['Kühlregal', ['Milch']],
      ['Drogerie', ['Waschmittel']],
    ]);
  });

  it('stellt Artikel ohne Label ans Ende jeder Liste und zählt, was nur in anderen Listen steht', () => {
    const view = buildListView(everything, catalog, labels, supermarket);
    expect(names(view.unlabeled)).toEqual(['Dingsbums']);
    expect(view.hiddenCount).toBe(1); // Schrauben
  });

  it('zeigt denselben Artikel in jeder Liste, die eines seiner Labels führt – einmal, unter dem ersten', () => {
    const view = buildListView(everything, catalog, labels, drugstore);
    expect(view.sections.map((s) => [s.title, names(s.groups)])).toEqual([['Drogerie', ['Waschmittel']]]);
    expect(view.hiddenCount).toBe(4);

    const reversed = buildListView(everything, catalog, labels, ['home', 'drug']);
    expect(reversed.sections.map((s) => s.title)).toEqual(['Haushalt']);
  });

  it('ignoriert gelöschte Labels: Ein Artikel nur mit solchen gilt als ohne Label', () => {
    const withoutDiy = labels.filter((l) => l.id !== 'diy');
    const view = buildListView(everything, catalog, withoutDiy, supermarket);
    expect(names(view.unlabeled)).toEqual(['Dingsbums', 'Schrauben']);
    expect(view.hiddenCount).toBe(0);
  });

  it('trennt abgehakte von offenen Einträgen desselben Artikels', () => {
    const view = buildListView(
      [item('i1', 'milk', { amount: 1000, unit: 'ml', checkedAt: ts(5) }), item('i2', 'milk', { amount: 500, unit: 'ml' })],
      catalog,
      labels,
      supermarket,
    );
    expect(view.sections[0].groups[0].items.map((i) => i.id)).toEqual(['i2']);
    expect(view.done[0].items.map((i) => i.id)).toEqual(['i1']);
  });

  it('zeigt unter „Erledigt“ nur, was zur Liste gehört', () => {
    const checked = everything.map((i) => ({ ...i, checkedAt: ts(9) }));
    const view = buildListView(checked, catalog, labels, drugstore);
    expect(names(view.done)).toEqual(['Dingsbums', 'Waschmittel']);
    expect(view.hiddenCount).toBe(0);
  });

  it('behält Einträge, deren Artikel fehlt, als ohne Label', () => {
    const view = buildListView([item('i1', 'gone')], catalog, labels, supermarket);
    expect(names(view.unlabeled)).toEqual(['…']);
  });

  it('zeigt keine Summe für Einträge ohne Menge', () => {
    const view = buildListView([item('i1', 'milk')], catalog, labels, supermarket);
    expect(formatTotals(view.sections[0].groups[0].totals)).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import type { Ingredient, Label, ShoppingItem, WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { parseIngredientLine } from '../../src/lib/parseIngredientLine';
import { buildListView, formatTotals, groupsAsText } from '../../src/modules/shopping/grouping';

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
const labels = [label('veg', 'Fruit & vegetables'), label('cool', 'Chilled'), label('drug', 'Toiletries'), label('home', 'Household'), label('diy', 'DIY store')];

const catalog: WithId<Ingredient>[] = [
  { id: 'parsley', ...newIngredient('Parsley', ['veg']) },
  { id: 'apple', ...newIngredient('Apple', ['veg']) },
  { id: 'milk', ...newIngredient('Milk', ['cool']) },
  { id: 'detergent', ...newIngredient('Detergent', ['home', 'drug']) },
  { id: 'screws', ...newIngredient('Screws', ['diy']) },
  { id: 'thing', ...newIngredient('Contraption') },
];

const everything = [item('i1', 'screws'), item('i2', 'detergent'), item('i3', 'milk'), item('i4', 'parsley'), item('i5', 'apple'), item('i6', 'thing')];
const names = (groups: { name: string }[]) => groups.map((g) => g.name);

describe('buildListView', () => {
  const supermarket = ['veg', 'cool', 'drug'];
  const drugstore = ['drug', 'home'];

  it('combines per item and dimension', () => {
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
      ['Fruit & vegetables', [['Parsley', '200 g + 1 bunch']]],
      ['Chilled', [['Milk', '1.5 l']]],
    ]);
    expect(view.sections.map((s) => s.groups.map((g) => formatTotals(g.totals, 'de')))).toEqual([['200 g + 1 Bund'], ['1,5 l']]);
  });

  it('shows the labels in the walking order of the list, alphabetically within each', () => {
    const view = buildListView(everything, catalog, labels, supermarket);
    expect(view.sections.map((s) => [s.title, names(s.groups)])).toEqual([
      ['Fruit & vegetables', ['Apple', 'Parsley']],
      ['Chilled', ['Milk']],
      ['Toiletries', ['Detergent']],
    ]);
  });

  it('puts items without a label at the end of every list and counts what only appears in other lists', () => {
    const view = buildListView(everything, catalog, labels, supermarket);
    expect(names(view.unlabeled)).toEqual(['Contraption']);
    expect(view.hiddenCount).toBe(1); // Screws
  });

  it('shows the same item in every list that has one of its labels, once, under the first one', () => {
    const view = buildListView(everything, catalog, labels, drugstore);
    expect(view.sections.map((s) => [s.title, names(s.groups)])).toEqual([['Toiletries', ['Detergent']]]);
    expect(view.hiddenCount).toBe(4);

    const reversed = buildListView(everything, catalog, labels, ['home', 'drug']);
    expect(reversed.sections.map((s) => s.title)).toEqual(['Household']);
  });

  it('ignores deleted labels: an item with only those counts as having no label', () => {
    const withoutDiy = labels.filter((l) => l.id !== 'diy');
    const view = buildListView(everything, catalog, withoutDiy, supermarket);
    expect(names(view.unlabeled)).toEqual(['Contraption', 'Screws']);
    expect(view.hiddenCount).toBe(0);
  });

  it('separates checked and open entries of the same item', () => {
    const view = buildListView(
      [item('i1', 'milk', { amount: 1000, unit: 'ml', checkedAt: ts(5) }), item('i2', 'milk', { amount: 500, unit: 'ml' })],
      catalog,
      labels,
      supermarket,
    );
    expect(view.sections[0].groups[0].items.map((i) => i.id)).toEqual(['i2']);
    expect(view.done[0].items.map((i) => i.id)).toEqual(['i1']);
  });

  it('shows only what belongs to the list under “Done”', () => {
    const checked = everything.map((i) => ({ ...i, checkedAt: ts(9) }));
    const view = buildListView(checked, catalog, labels, drugstore);
    expect(names(view.done)).toEqual(['Contraption', 'Detergent']);
    expect(view.hiddenCount).toBe(0);
  });

  it('keeps entries whose item is missing as having no label', () => {
    const view = buildListView([item('i1', 'gone')], catalog, labels, supermarket);
    expect(names(view.unlabeled)).toEqual(['…']);
  });

  it('collects the notes of all entries of an item, each one once', () => {
    const notes = ['ripe', undefined, 'not the expensive one', 'ripe'];
    const view = buildListView(notes.map((note, i) => item(`i${i}`, 'apple', { note })), catalog, labels, supermarket);
    expect(view.sections[0].groups[0].notes).toEqual(['ripe', 'not the expensive one']);
  });

  it('shows no total for entries without an amount', () => {
    const view = buildListView([item('i1', 'milk')], catalog, labels, supermarket);
    expect(formatTotals(view.sections[0].groups[0].totals)).toBe('');
    expect(formatTotals(view.sections[0].groups[0].totals, 'de')).toBe('');
  });
});

describe('groupsAsText', () => {
  it('writes one line per item, with the amount if there is one', () => {
    const groups = [
      { name: 'Milk', totals: [{ amount: 2, unit: 'l' as const }], notes: ['lactose-free', 'fresh (not UHT)'] },
      { name: 'Apple', totals: [], notes: [] },
    ].map((group) => ({ ...group, ingredientId: group.name, items: [], labelIds: [] }));
    expect(groupsAsText(groups, 'en')).toBe('2 l Milk (lactose-free, fresh not UHT)\nApple');
    expect(parseIngredientLine('2 l Milk (lactose-free, fresh not UHT)')).toMatchObject({ name: 'Milk', note: 'lactose-free, fresh not UHT' });
  });
});

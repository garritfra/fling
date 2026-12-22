import { describe, expect, it } from 'vitest';
import { Recipe, type Ingredient, type RecipeDraft, type WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import {
  addLine,
  buildRecipe,
  emptyRecipe,
  initialLines,
  lineFromText,
  newIngredients,
  stepsFromText,
  stepsToText,
  targetForName,
  updateLine,
} from '../../src/modules/recipes/editor';

const catalog: WithId<Ingredient>[] = [
  { id: 'flour', ...newIngredient('Mehl', 'Gewürze & Backen') },
  { id: 'garlic', ...newIngredient('Knoblauch', 'Obst & Gemüse'), aliases: ['knoblauchzehe'] },
];

const draft: RecipeDraft['recipe'] = {
  '@type': 'Recipe',
  name: 'Kuchen',
  recipeYield: '12 Stücke',
  isBasedOn: 'https://example.com/kuchen',
  recipeIngredient: ['300 g Mehl', '200 g Butter', '100 g Butter', '2 Knoblauchzehe(n)', '100 ml Wasser'],
  recipeInstructions: [
    { '@type': 'HowToStep', text: 'Rühren.' },
    { '@type': 'HowToStep', text: 'Backen.' },
  ],
  ext: {
    servings: 12,
    ingredients: [
      { raw: '300 g Mehl', ingredientId: 'flour', amount: 300, unit: 'g' },
      { raw: '200 g Butter', ingredientId: null, suggestedName: 'Butter', amount: 200, unit: 'g' },
      { raw: '100 g Butter', ingredientId: null, suggestedName: 'Butter', amount: 100, unit: 'g' },
      // Verweist auf eine Zutat, die es nicht mehr gibt (zusammengeführt) – wird neu abgeglichen.
      { raw: '2 Knoblauchzehe(n)', ingredientId: 'gone', amount: 2, unit: 'stk', stepIndices: [0] },
      { raw: '100 ml Wasser', ingredientId: null, suggestedName: 'Wasser', amount: 100, unit: 'ml' },
    ],
  },
};

describe('Rezept-Formular', () => {
  const lines = initialLines(draft, catalog);

  it('ordnet alles ohne Zutun zu: Katalog-Treffer oder neue Zutat mit geratener Kategorie', () => {
    expect(lines.map((l) => l.target)).toEqual([
      { type: 'existing', ingredientId: 'flour' },
      { type: 'new', name: 'Butter', category: 'Kühlregal', pantryStaple: false },
      { type: 'new', name: 'Butter', category: 'Kühlregal', pantryStaple: false },
      { type: 'existing', ingredientId: 'garlic' },
      { type: 'new', name: 'Wasser', category: 'Getränke', pantryStaple: true },
    ]);
  });

  it('legt neue Zutaten je Name einmal an', () => {
    expect(newIngredients(lines)).toEqual([
      { name: 'Butter', category: 'Kühlregal', pantryStaple: false },
      { name: 'Wasser', category: 'Getränke', pantryStaple: true },
    ]);
  });

  it('überträgt Vorrat und Kategorie einer neuen Zutat auf alle Zeilen mit demselben Namen', () => {
    const butter = { type: 'new', name: 'Butter', category: 'Vorrat', pantryStaple: true } as const;
    const next = updateLine(lines, 1, { ...lines[1], target: butter });
    expect(next[2].target).toEqual(butter);
    expect(addLine(next, lineFromText('1 EL Butter', catalog))[5].target).toEqual(butter);
  });

  it('liest getippte Zeilen wie die Einkaufsliste', () => {
    expect(lineFromText(' 1,5 kg  Mehl ', catalog)).toEqual({
      raw: '1,5 kg Mehl',
      amount: 1500,
      unit: 'g',
      target: { type: 'existing', ingredientId: 'flour' },
    });
    expect(lineFromText('2 Zehen Knoblauch', catalog).target).toEqual({ type: 'existing', ingredientId: 'garlic' });
    expect(lineFromText('etwas Zimt', catalog)).toEqual({
      raw: 'etwas Zimt',
      target: { type: 'new', name: 'Zimt', category: 'Gewürze & Backen', pantryStaple: false },
    });
  });

  it('behält beim Umbenennen die Einstellungen, solange der Name gleich bleibt', () => {
    const previous = { type: 'new', name: 'Zimt', category: 'Vorrat', pantryStaple: true } as const;
    expect(targetForName(' zimt ', catalog, previous)).toEqual({ ...previous, name: 'zimt' });
    expect(targetForName('Zimt', catalog, previous, 'Sonstiges')).toEqual({ ...previous, category: 'Sonstiges' });
    expect(targetForName('Nelken', catalog, previous)).toEqual({
      type: 'new',
      name: 'Nelken',
      category: 'Gewürze & Backen',
      pantryStaple: false,
    });
    expect(targetForName('mehl', catalog, previous)).toEqual({ type: 'existing', ingredientId: 'flour' });
  });

  it('teilt die Zubereitung an Absätzen', () => {
    expect(stepsFromText(' Rühren.\n\n\nBacken. \n')).toEqual(['Rühren.', 'Backen.']);
    expect(stepsFromText(stepsToText(draft.recipeInstructions))).toEqual(['Rühren.', 'Backen.']);
  });

  const ids = new Map([
    ['butter', 'new-butter'],
    ['wasser', 'new-water'],
  ]);

  it('baut das Rezept', () => {
    const recipe = buildRecipe(draft, { name: ' Omas Kuchen ', servings: 10, lines, steps: ['Rühren.', 'Backen.'] }, ids);
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: 'Omas Kuchen',
      recipeYield: '12 Stücke',
      isBasedOn: 'https://example.com/kuchen',
      recipeIngredient: draft.recipeIngredient,
      recipeInstructions: draft.recipeInstructions,
      ext: {
        servings: 10,
        ingredients: [
          { raw: '300 g Mehl', ingredientId: 'flour', amount: 300, unit: 'g' },
          { raw: '200 g Butter', ingredientId: 'new-butter', amount: 200, unit: 'g' },
          { raw: '100 g Butter', ingredientId: 'new-butter', amount: 100, unit: 'g' },
          { raw: '2 Knoblauchzehe(n)', ingredientId: 'garlic', amount: 2, unit: 'stk', stepIndices: [0] },
          { raw: '100 ml Wasser', ingredientId: 'new-water', amount: 100, unit: 'ml' },
        ],
      },
    });
  });

  it('verwirft Verweise auf Schritte, wenn sich die Schritte ändern', () => {
    const recipe = buildRecipe(draft, { name: 'Kuchen', servings: 12, lines, steps: ['Alles rühren.', 'Backen.'] }, ids);
    expect(recipe.ext.ingredients[3].stepIndices).toBeUndefined();
  });

  it('baut ein von Hand geschriebenes Rezept und lässt beim erneuten Bearbeiten alles, wie es ist', () => {
    const typed = ['200 g Mehl', '2 Eier', '1 Prise Salz'].reduce(
      (all, text) => addLine(all, lineFromText(text, catalog)),
      initialLines(emptyRecipe, catalog),
    );
    const created = new Map([
      ['eier', 'egg'],
      ['salz', 'salt'],
    ]);
    const recipe = buildRecipe(emptyRecipe, { name: 'Pfannkuchen', servings: 2, lines: typed, steps: ['Rühren.'] }, created);
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe.recipeIngredient).toEqual(['200 g Mehl', '2 Eier', '1 Prise Salz']);
    expect(recipe.ext.ingredients.map((i) => i.ingredientId)).toEqual(['flour', 'egg', 'salt']);

    const saved = [
      ...catalog,
      { id: 'egg', ...newIngredient('Eier', 'Kühlregal') },
      { id: 'salt', ...newIngredient('Salz', 'Gewürze & Backen', true) },
    ];
    const again = buildRecipe(recipe, { name: recipe.name, servings: 2, lines: initialLines(recipe, saved), steps: ['Rühren.'] }, new Map());
    expect(again).toEqual(recipe);
  });
});

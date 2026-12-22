import { describe, expect, it } from 'vitest';
import { Recipe, type Ingredient, type RecipeDraft, type WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import {
  aliasesToLearn,
  buildRecipe,
  emptyRecipe,
  initialLines,
  lineFromText,
  newIngredients,
  stepsFromText,
  stepsToText,
  targetForName,
  type EditorLine,
} from '../../src/modules/recipes/editor';

const catalog: WithId<Ingredient>[] = [
  { id: 'flour', ...newIngredient('Mehl', ['backen']) },
  { id: 'garlic', ...newIngredient('Knoblauch'), aliases: ['knoblauchzehe'] },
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

  it('ordnet alles ohne Zutun zu: Katalog-Treffer oder neuer Artikel – ohne Kategorie und Vorrat', () => {
    expect(lines.map((l) => l.target)).toStrictEqual([
      { type: 'existing', ingredientId: 'flour' },
      { type: 'new', name: 'Butter' },
      { type: 'new', name: 'Butter' },
      { type: 'existing', ingredientId: 'garlic' },
      { type: 'new', name: 'Wasser' },
    ]);
  });

  it('legt neue Artikel je Name einmal an', () => {
    expect(newIngredients(lines)).toEqual(['Butter', 'Wasser']);
    expect(newIngredients([...lines, lineFromText('1 EL  butter', catalog)])).toEqual(['Butter', 'Wasser']);
  });

  it('liest getippte Zeilen wie die Einkaufsliste', () => {
    expect(lineFromText(' 1,5 kg  Mehl ', catalog)).toEqual({
      raw: '1,5 kg Mehl',
      amount: 1500,
      unit: 'g',
      target: { type: 'existing', ingredientId: 'flour' },
    });
    expect(lineFromText('2 Zehen Knoblauch', catalog).target).toEqual({ type: 'existing', ingredientId: 'garlic' });
    expect(lineFromText('etwas Zimt', catalog)).toStrictEqual({
      raw: 'etwas Zimt',
      target: { type: 'new', name: 'Zimt' },
    });
  });

  it('macht aus einem Artikelnamen einen Katalog-Treffer oder einen neuen Artikel', () => {
    expect(targetForName('  frischer  Zimt ', catalog)).toStrictEqual({ type: 'new', name: 'frischer Zimt' });
    expect(targetForName('mehl', catalog)).toEqual({ type: 'existing', ingredientId: 'flour' });
    expect(targetForName('Knoblauchzehen', catalog)).toEqual({ type: 'existing', ingredientId: 'garlic' });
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
    const typed = [
      ...initialLines(emptyRecipe, catalog),
      ...['200 g Mehl', '2 Eier', '1 Prise Salz'].map((text) => lineFromText(text, catalog)),
    ];
    expect(newIngredients(typed)).toEqual(['Eier', 'Salz']);
    expect(aliasesToLearn(typed, catalog)).toEqual([]);
    const created = new Map([
      ['eier', 'egg'],
      ['salz', 'salt'],
    ]);
    const recipe = buildRecipe(emptyRecipe, { name: 'Pfannkuchen', servings: 2, lines: typed, steps: ['Rühren.'] }, created);
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe.recipeIngredient).toEqual(['200 g Mehl', '2 Eier', '1 Prise Salz']);
    expect(recipe.ext.ingredients.map((i) => i.ingredientId)).toEqual(['flour', 'egg', 'salt']);

    const saved = [...catalog, { id: 'egg', ...newIngredient('Eier') }, { id: 'salt', ...newIngredient('Salz') }];
    const reopened = initialLines(recipe, saved);
    expect(newIngredients(reopened)).toEqual([]);
    expect(aliasesToLearn(reopened, saved)).toEqual([]);
    const again = buildRecipe(recipe, { name: recipe.name, servings: 2, lines: reopened, steps: ['Rühren.'] }, new Map());
    expect(again).toEqual(recipe);
  });
});

describe('Zuordnungen merken', () => {
  const plain: WithId<Ingredient>[] = [
    { id: 'flour', ...newIngredient('Mehl') },
    { id: 'spelt', ...newIngredient('Dinkelmehl') },
    { id: 'garlic', ...newIngredient('Knoblauch') },
    { id: 'oil', ...newIngredient('Olivenöl') },
    { id: 'onion', ...newIngredient('Zwiebel') },
  ];
  /** Eine Zeile, die der Nutzer von Hand einem vorhandenen Artikel zugeordnet hat. */
  const assigned = (text: string, ingredientId: string): EditorLine => ({
    ...lineFromText(text, plain),
    target: { type: 'existing', ingredientId },
  });

  it('lernt den Namen aus der Zeile als Alias, wenn der Text von sich aus zu keinem Artikel führt', () => {
    expect(lineFromText('2 Knoblauchzehen', plain).target).toEqual({ type: 'new', name: 'Knoblauchzehen' });
    expect(aliasesToLearn([assigned('2 Knoblauchzehen', 'garlic')], plain)).toEqual([
      { ingredientId: 'garlic', alias: 'knoblauchzehen' },
    ]);
    // Normalisiert, ohne Menge, Füll- und Zählwörter.
    expect(aliasesToLearn([assigned('1 Schuss  Natives Öl (gutes)', 'oil')], plain)).toEqual([
      { ingredientId: 'oil', alias: 'natives öl' },
    ]);
  });

  it('trifft danach automatisch – auch beim erneuten Bearbeiten bleibt alles, wie es ist', () => {
    const lines = [assigned('2 Knoblauchzehen', 'garlic')];
    const recipe = buildRecipe(emptyRecipe, { name: 'Aioli', servings: 2, lines, steps: [] }, new Map());
    const learned = plain.map((i) =>
      i.id === 'garlic' ? { ...i, aliases: aliasesToLearn(lines, plain).map(({ alias }) => alias) } : i,
    );

    expect(lineFromText('3 Knoblauchzehen', learned).target).toEqual({ type: 'existing', ingredientId: 'garlic' });

    const reopened = initialLines(recipe, learned);
    expect(newIngredients(reopened)).toEqual([]);
    expect(aliasesToLearn(reopened, learned)).toEqual([]);
    expect(buildRecipe(recipe, { name: 'Aioli', servings: 2, lines: reopened, steps: [] }, new Map())).toEqual(recipe);
  });

  it('lernt nichts, wenn der Text schon automatisch trifft', () => {
    expect(
      aliasesToLearn(
        [
          lineFromText('300 g Mehl', plain),
          lineFromText('2 Zehen Knoblauch', plain),
          // Trifft über Singular/Plural bzw. über einen vorhandenen Alias.
          assigned('2 Zwiebeln', 'onion'),
          assigned('2 Knoblauchzehe(n)', 'garlic'),
        ],
        plain.map((i) => (i.id === 'garlic' ? { ...i, aliases: ['knoblauchzehe'] } : i)),
      ),
    ).toEqual([]);
  });

  it('lernt nichts, wenn der Text zu einem anderen Artikel führt', () => {
    expect(aliasesToLearn([assigned('200 g Mehl', 'spelt')], plain)).toEqual([]);
    expect(aliasesToLearn([assigned('2 Zehen Knoblauch', 'oil')], plain)).toEqual([]);
  });

  it('lernt je Name einmal und nichts Widersprüchliches', () => {
    expect(aliasesToLearn([assigned('2 Knoblauchzehen', 'garlic'), assigned('1 Knoblauchzehen', 'garlic')], plain)).toEqual([
      { ingredientId: 'garlic', alias: 'knoblauchzehen' },
    ]);
    // Derselbe Name bei zwei Artikeln: kein Alias, sonst wäre der nächste Treffer Zufall.
    expect(aliasesToLearn([assigned('1 EL Öl', 'oil'), assigned('1 TL Öl', 'garlic')], plain)).toEqual([]);
    // Der Name wird beim selben Speichern ein eigener Artikel.
    expect(aliasesToLearn([lineFromText('1 EL Öl', plain), assigned('1 TL Öl', 'oil')], plain)).toEqual([]);
  });

  it('lernt nichts für neue Artikel und für Artikel, die es nicht mehr gibt', () => {
    expect(aliasesToLearn([lineFromText('1 Prise Zimt', plain), assigned('2 Knoblauchzehen', 'gone')], plain)).toEqual([]);
  });
});

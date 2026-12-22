import { describe, expect, it } from 'vitest';
import { Recipe, type Ingredient, type RecipeDraft, type WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import {
  aliasesToLearn,
  buildRecipe,
  editedLine,
  emptyLine,
  emptyRecipe,
  initialFields,
  initialLines,
  lineFromText,
  newIngredients,
  similarIngredients,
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
    const recipe = buildRecipe(draft, { ...initialFields(draft), name: ' Omas Kuchen ', servings: 10, lines }, ids);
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
    const recipe = buildRecipe(draft, { ...initialFields(draft), lines, steps: ['Alles rühren.', 'Backen.'] }, ids);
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
    const recipe = buildRecipe(
      emptyRecipe,
      { ...initialFields(emptyRecipe), name: 'Pfannkuchen', lines: typed, steps: ['Rühren.'] },
      created,
    );
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe.recipeIngredient).toEqual(['200 g Mehl', '2 Eier', '1 Prise Salz']);
    expect(recipe.ext.ingredients.map((i) => i.ingredientId)).toEqual(['flour', 'egg', 'salt']);

    const saved = [...catalog, { id: 'egg', ...newIngredient('Eier') }, { id: 'salt', ...newIngredient('Salz') }];
    const reopened = initialLines(recipe, saved);
    expect(newIngredients(reopened)).toEqual([]);
    expect(aliasesToLearn(reopened, saved)).toEqual([]);
    const again = buildRecipe(recipe, { ...initialFields(recipe), lines: reopened }, new Map());
    expect(again).toEqual(recipe);
  });
});

describe('Zeit, Quelle und Notiz', () => {
  it('startet mit den Angaben des Rezepts', () => {
    expect(initialFields({ ...draft, totalTime: 'PT1H15M', description: 'Saftig.' })).toEqual({
      name: 'Kuchen',
      servings: 12,
      totalMinutes: 75,
      source: 'https://example.com/kuchen',
      note: 'Saftig.',
      steps: ['Rühren.', 'Backen.'],
    });
    expect(initialFields(emptyRecipe)).toStrictEqual({ name: '', servings: 2, source: '', note: '', steps: [] });
  });

  it('speichert sie und lässt leere Angaben weg', () => {
    const fields = { ...initialFields(emptyRecipe), name: 'Brot', lines: [] };
    const recipe = buildRecipe(
      emptyRecipe,
      { ...fields, totalMinutes: 90, source: ' Brotbackbuch, S. 84 ', note: ' Weniger Salz. ' },
      new Map(),
    );
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe).toMatchObject({ totalTime: 'PT1H30M', isBasedOn: 'Brotbackbuch, S. 84', description: 'Weniger Salz.' });

    const cleared = buildRecipe(recipe, { ...fields, source: ' ', note: '' }, new Map());
    expect(cleared).not.toHaveProperty('totalTime');
    expect(cleared).not.toHaveProperty('isBasedOn');
    expect(cleared).not.toHaveProperty('description');
  });
});

describe('Zeile im Formular ändern', () => {
  const plain: WithId<Ingredient>[] = [
    { id: 'flour', ...newIngredient('Mehl') },
    { id: 'wheat', ...newIngredient('Weizenmehl') },
    { id: 'garlic', ...newIngredient('Knoblauch') },
  ];
  const byHand: EditorLine = {
    ...lineFromText('2 Knoblauchzehen', plain),
    target: { type: 'existing', ingredientId: 'garlic' },
  };

  it('lässt eine unveränderte Zeile, wie sie ist – samt Mengen aus dem Import', () => {
    const imported: EditorLine = { raw: '1 Tasse Mehl', amount: 125, unit: 'g', target: { type: 'existing', ingredientId: 'flour' } };
    expect(editedLine(imported, ' 1 Tasse  Mehl ', plain)).toBe(imported);
  });

  it('leitet Menge und Artikel aus dem neuen Text ab', () => {
    const line = { ...lineFromText('200 g Mehl', plain), stepIndices: [1] };
    expect(editedLine(line, '250 g Mehl', plain)).toEqual({ ...line, raw: '250 g Mehl', amount: 250 });
    expect(editedLine(line, '250 g Weizenmehl', plain).target).toEqual({ type: 'existing', ingredientId: 'wheat' });
    expect(editedLine(line, '1 Prise Zimt', plain).target).toEqual({ type: 'new', name: 'Zimt' });
    expect(editedLine(emptyLine, '200 g Mehl', plain)).toEqual(lineFromText('200 g Mehl', plain));
  });

  it('behält eine Zuordnung von Hand, solange sich nur die Menge ändert', () => {
    expect(editedLine(byHand, '3 Knoblauchzehen', plain)).toEqual({
      raw: '3 Knoblauchzehen',
      amount: 3,
      unit: 'stk',
      target: { type: 'existing', ingredientId: 'garlic' },
    });
    // Ein anderer Name in der Zeile: Es zählt wieder der Text.
    expect(editedLine(byHand, '3 Schalotten', plain).target).toEqual({ type: 'new', name: 'Schalotten' });
    expect(editedLine(byHand, '200 g Mehl', plain).target).toEqual({ type: 'existing', ingredientId: 'flour' });
  });

  it('behält auch einen von Hand geänderten Namen für einen neuen Artikel', () => {
    const renamed: EditorLine = { ...lineFromText('1 Bund glatte Petersilie', plain), target: { type: 'new', name: 'Petersilie' } };
    expect(editedLine(renamed, '2 Bund glatte Petersilie', plain).target).toEqual({ type: 'new', name: 'Petersilie' });
  });

  it('leitet neu ab, wenn es den zugeordneten Artikel nicht mehr gibt', () => {
    const withoutGarlic = plain.filter((i) => i.id !== 'garlic');
    expect(editedLine(byHand, '2 Knoblauchzehen', withoutGarlic).target).toEqual({ type: 'new', name: 'Knoblauchzehen' });
    expect(editedLine(byHand, '3 Knoblauchzehen', withoutGarlic).target).toEqual({ type: 'new', name: 'Knoblauchzehen' });
  });
});

describe('Ähnliche Artikel vorschlagen', () => {
  const names = (query: string, ...articles: string[]) =>
    similarIngredients(
      query,
      articles.map((name) => ({ id: name, ...newIngredient(name) })),
    ).map((i) => i.name);

  it('findet Sorten und Bestandteile', () => {
    expect(names('Mehl', 'Weizenmehl', 'Milch')).toEqual(['Weizenmehl']);
    expect(names('Knoblauchzehen', 'Knoblauch', 'Zwiebel')).toEqual(['Knoblauch']);
    expect(names('frische Petersilie', 'Petersilie')).toEqual(['Petersilie']);
    expect(names('Öl', 'Olivenöl')).toEqual(['Olivenöl']);
    expect(names('Ei', 'Eier')).toEqual(['Eier']);
  });

  it('schlägt keine zufälligen Teilstrings vor', () => {
    expect(names('Ei', 'Reis', 'Weizenmehl', 'Eis')).toEqual([]);
    expect(names('Salz', 'Salzstangen', 'Pilze')).toEqual(['Salzstangen']);
    expect(names('', 'Mehl')).toEqual([]);
    expect(names('x', 'Wachs')).toEqual([]);
  });

  it('nennt das Nächstliegende zuerst und beachtet Aliase', () => {
    expect(names('Mehl', 'Dinkelvollkornmehl', 'Weizenmehl', 'Mehl Type 405')).toEqual([
      'Mehl Type 405',
      'Weizenmehl',
      'Dinkelvollkornmehl',
    ]);
    const catalogWithAlias = [{ id: 'tomato', ...newIngredient('Paradeiser'), aliases: ['tomaten'] }];
    expect(similarIngredients('Tomatenmark', catalogWithAlias).map((i) => i.id)).toEqual(['tomato']);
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
    const recipe = buildRecipe(emptyRecipe, { ...initialFields(emptyRecipe), name: 'Aioli', lines }, new Map());
    const learned = plain.map((i) =>
      i.id === 'garlic' ? { ...i, aliases: aliasesToLearn(lines, plain).map(({ alias }) => alias) } : i,
    );

    expect(lineFromText('3 Knoblauchzehen', learned).target).toEqual({ type: 'existing', ingredientId: 'garlic' });

    const reopened = initialLines(recipe, learned);
    expect(newIngredients(reopened)).toEqual([]);
    expect(aliasesToLearn(reopened, learned)).toEqual([]);
    expect(buildRecipe(recipe, { ...initialFields(recipe), lines: reopened }, new Map())).toEqual(recipe);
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

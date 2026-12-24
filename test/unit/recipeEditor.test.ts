import { describe, expect, it } from 'vitest';
import { Recipe, type Ingredient, type RecipeDraft, type WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import {
  aliasesToLearn,
  buildRecipe,
  editedLine,
  emptyRecipe,
  initialFields,
  initialLines,
  isObvious,
  lineFromText,
  newIngredients,
  recognizedText,
  similarIngredients,
  splitLines,
  targetForName,
  type EditorLine,
} from '../../src/modules/recipes/editor';

const catalog: WithId<Ingredient>[] = [
  { id: 'flour', ...newIngredient('Flour', ['baking']) },
  { id: 'garlic', ...newIngredient('Garlic'), aliases: ['garlic clove'] },
];

const draft: RecipeDraft['recipe'] = {
  '@type': 'Recipe',
  name: 'Cake',
  recipeYield: '12 pieces',
  isBasedOn: 'https://example.com/cake',
  recipeIngredient: ['300 g flour', '200 g butter', '100 g butter', '2 garlic clove(s)', '100 ml water'],
  recipeInstructions: [
    { '@type': 'HowToStep', text: 'Mix.' },
    { '@type': 'HowToStep', text: 'Bake.' },
  ],
  ext: {
    servings: 12,
    ingredients: [
      { raw: '300 g flour', ingredientId: 'flour', amount: 300, unit: 'g' },
      { raw: '200 g butter', ingredientId: null, suggestedName: 'butter', amount: 200, unit: 'g' },
      { raw: '100 g butter', ingredientId: null, suggestedName: 'butter', amount: 100, unit: 'g' },
      // Refers to an ingredient that no longer exists (merged) and is matched again.
      { raw: '2 garlic clove(s)', ingredientId: 'gone', amount: 2, unit: 'stk', stepIndices: [0] },
      { raw: '100 ml water', ingredientId: null, suggestedName: 'water', amount: 100, unit: 'ml' },
    ],
  },
};

describe('Recipe form', () => {
  const lines = initialLines(draft, catalog);

  it('assigns everything on its own: catalog match or new item, without category and pantry setting', () => {
    expect(lines.map((l) => l.target)).toStrictEqual([
      { type: 'existing', ingredientId: 'flour' },
      { type: 'new', name: 'butter' },
      { type: 'new', name: 'butter' },
      { type: 'existing', ingredientId: 'garlic' },
      { type: 'new', name: 'water' },
    ]);
  });

  it('creates new items once per name', () => {
    expect(newIngredients(lines)).toEqual(['butter', 'water']);
    expect(newIngredients([...lines, lineFromText('1 tbsp  butter', catalog)])).toEqual(['butter', 'water']);
  });

  it('reads typed lines like the shopping list', () => {
    expect(lineFromText(' 1.5 kg  flour ', catalog)).toEqual({
      raw: '1.5 kg flour',
      amount: 1500,
      unit: 'g',
      target: { type: 'existing', ingredientId: 'flour' },
    });
    expect(lineFromText('2 cloves of garlic', catalog).target).toEqual({ type: 'existing', ingredientId: 'garlic' });
    expect(lineFromText('some cinnamon', catalog)).toStrictEqual({
      raw: 'some cinnamon',
      target: { type: 'new', name: 'cinnamon' },
    });
  });

  it('reads typed German lines', () => {
    const german: WithId<Ingredient>[] = [
      { id: 'flour', ...newIngredient('Mehl') },
      { id: 'garlic', ...newIngredient('Knoblauch') },
    ];
    expect(lineFromText(' 1,5 kg  Mehl ', german)).toEqual({
      raw: '1,5 kg Mehl',
      amount: 1500,
      unit: 'g',
      target: { type: 'existing', ingredientId: 'flour' },
    });
    expect(lineFromText('2 Zehen Knoblauch', german).target).toEqual({ type: 'existing', ingredientId: 'garlic' });
    expect(lineFromText('etwas Zimt', german)).toStrictEqual({ raw: 'etwas Zimt', target: { type: 'new', name: 'Zimt' } });
  });

  it('turns an item name into a catalog match or a new item', () => {
    expect(targetForName('  fresh  cinnamon ', catalog)).toStrictEqual({ type: 'new', name: 'fresh cinnamon' });
    expect(targetForName('flour', catalog)).toEqual({ type: 'existing', ingredientId: 'flour' });
    expect(targetForName('garlic cloves', catalog)).toEqual({ type: 'existing', ingredientId: 'garlic' });
  });

  it('splits pasted text at paragraphs', () => {
    expect(splitLines(' Mix.\n\n\nBake. \n')).toEqual(['Mix.', 'Bake.']);
    expect(splitLines('200 g flour\n2 eggs')).toEqual(['200 g flour', '2 eggs']);
    expect(splitLines(' \n ')).toEqual([]);
  });

  const ids = new Map([
    ['butter', 'new-butter'],
    ['water', 'new-water'],
  ]);

  it('builds the recipe', () => {
    const recipe = buildRecipe(draft, { ...initialFields(draft), name: " Grandma's cake ", servings: 10, lines }, ids);
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: "Grandma's cake",
      recipeYield: '12 pieces',
      isBasedOn: 'https://example.com/cake',
      recipeIngredient: draft.recipeIngredient,
      recipeInstructions: draft.recipeInstructions,
      ext: {
        servings: 10,
        ingredients: [
          { raw: '300 g flour', ingredientId: 'flour', amount: 300, unit: 'g' },
          { raw: '200 g butter', ingredientId: 'new-butter', amount: 200, unit: 'g' },
          { raw: '100 g butter', ingredientId: 'new-butter', amount: 100, unit: 'g' },
          { raw: '2 garlic clove(s)', ingredientId: 'garlic', amount: 2, unit: 'stk', stepIndices: [0] },
          { raw: '100 ml water', ingredientId: 'new-water', amount: 100, unit: 'ml' },
        ],
      },
    });
  });

  it('discards references to steps if the steps change', () => {
    const recipe = buildRecipe(draft, { ...initialFields(draft), lines, steps: ['Mix everything.', 'Bake.'] }, ids);
    expect(recipe.ext.ingredients[3].stepIndices).toBeUndefined();
  });

  it('builds a recipe written by hand and leaves everything as it is when editing again', () => {
    const typed = [
      ...initialLines(emptyRecipe, catalog),
      ...['200 g flour', '2 eggs', '1 pinch of salt'].map((text) => lineFromText(text, catalog)),
    ];
    expect(newIngredients(typed)).toEqual(['eggs', 'salt']);
    expect(aliasesToLearn(typed, catalog)).toEqual([]);
    const created = new Map([
      ['eggs', 'egg'],
      ['salt', 'salt'],
    ]);
    const recipe = buildRecipe(
      emptyRecipe,
      { ...initialFields(emptyRecipe), name: 'Pancakes', lines: typed, steps: ['Mix.'] },
      created,
    );
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe.recipeIngredient).toEqual(['200 g flour', '2 eggs', '1 pinch of salt']);
    expect(recipe.ext.ingredients.map((i) => i.ingredientId)).toEqual(['flour', 'egg', 'salt']);

    const saved = [...catalog, { id: 'egg', ...newIngredient('Eggs') }, { id: 'salt', ...newIngredient('Salt') }];
    const reopened = initialLines(recipe, saved);
    expect(newIngredients(reopened)).toEqual([]);
    expect(aliasesToLearn(reopened, saved)).toEqual([]);
    const again = buildRecipe(recipe, { ...initialFields(recipe), lines: reopened }, new Map());
    expect(again).toEqual(recipe);
  });
});

describe('Time, source and note', () => {
  it('starts with the details of the recipe', () => {
    expect(initialFields({ ...draft, totalTime: 'PT1H15M', description: 'Moist.' })).toEqual({
      name: 'Cake',
      servings: 12,
      totalMinutes: 75,
      source: 'https://example.com/cake',
      note: 'Moist.',
      steps: ['Mix.', 'Bake.'],
    });
    expect(initialFields(emptyRecipe)).toStrictEqual({ name: '', servings: 2, source: '', note: '', steps: [] });
  });

  it('saves them and leaves out empty ones', () => {
    const fields = { ...initialFields(emptyRecipe), name: 'Bread', lines: [] };
    const recipe = buildRecipe(
      emptyRecipe,
      { ...fields, totalMinutes: 90, source: ' The Bread Book, p. 84 ', note: ' Less salt. ' },
      new Map(),
    );
    expect(Recipe.omit({ createdAt: true }).safeParse(recipe).success).toBe(true);
    expect(recipe).toMatchObject({ totalTime: 'PT1H30M', isBasedOn: 'The Bread Book, p. 84', description: 'Less salt.' });

    const cleared = buildRecipe(recipe, { ...fields, source: ' ', note: '' }, new Map());
    expect(cleared).not.toHaveProperty('totalTime');
    expect(cleared).not.toHaveProperty('isBasedOn');
    expect(cleared).not.toHaveProperty('description');
  });
});

describe('Changing a line in the form', () => {
  const plain: WithId<Ingredient>[] = [
    { id: 'flour', ...newIngredient('Flour') },
    { id: 'wheat', ...newIngredient('Wheat flour') },
    { id: 'garlic', ...newIngredient('Garlic') },
  ];
  const byHand: EditorLine = {
    ...lineFromText('2 garlic cloves', plain),
    target: { type: 'existing', ingredientId: 'garlic' },
  };

  it('leaves an unchanged line as it is, including amounts from the import', () => {
    const imported: EditorLine = { raw: '1 cup flour', amount: 125, unit: 'g', target: { type: 'existing', ingredientId: 'flour' } };
    expect(editedLine(imported, ' 1 cup  flour ', plain)).toBe(imported);
  });

  it('derives amount and item from the new text', () => {
    const line = { ...lineFromText('200 g flour', plain), stepIndices: [1] };
    expect(editedLine(line, '250 g flour', plain)).toEqual({ ...line, raw: '250 g flour', amount: 250 });
    expect(editedLine(line, '250 g wheat flour', plain).target).toEqual({ type: 'existing', ingredientId: 'wheat' });
    expect(editedLine(line, '1 pinch of cinnamon', plain).target).toEqual({ type: 'new', name: 'cinnamon' });
    expect(editedLine(lineFromText('', plain), '200 g flour', plain)).toEqual(lineFromText('200 g flour', plain));
  });

  it('keeps a manual assignment as long as only the amount changes', () => {
    expect(editedLine(byHand, '3 garlic cloves', plain)).toEqual({
      raw: '3 garlic cloves',
      amount: 3,
      unit: 'stk',
      target: { type: 'existing', ingredientId: 'garlic' },
    });
    // A different name in the line: the text counts again.
    expect(editedLine(byHand, '3 shallots', plain).target).toEqual({ type: 'new', name: 'shallots' });
    expect(editedLine(byHand, '200 g flour', plain).target).toEqual({ type: 'existing', ingredientId: 'flour' });
  });

  it('also keeps a manually changed name for a new item', () => {
    const renamed: EditorLine = { ...lineFromText('1 bunch flat-leaf parsley', plain), target: { type: 'new', name: 'Parsley' } };
    expect(editedLine(renamed, '2 bunch flat-leaf parsley', plain).target).toEqual({ type: 'new', name: 'Parsley' });
  });

  it('derives again if the assigned item no longer exists', () => {
    const withoutGarlic = plain.filter((i) => i.id !== 'garlic');
    expect(editedLine(byHand, '2 garlic cloves', withoutGarlic).target).toEqual({ type: 'new', name: 'garlic cloves' });
    expect(editedLine(byHand, '3 garlic cloves', withoutGarlic).target).toEqual({ type: 'new', name: 'garlic cloves' });
  });
});

describe('What the form says about a line', () => {
  const plain: WithId<Ingredient>[] = [
    { id: 'onion', ...newIngredient('Onion') },
    { id: 'tomato', ...newIngredient('Tomatoes') },
    { id: 'broth', ...newIngredient('Vegetable broth'), aliases: ['vegetable stock'] },
  ];
  const obvious = (line: EditorLine, itemName: string, language: 'en' | 'de' = 'en') => isObvious(line, itemName, language);

  it('shows amount and item', () => {
    expect(recognizedText(lineFromText('1.5 kg tomatoes', plain), 'Tomatoes', 'en')).toBe('1.5 kg · Tomatoes');
    expect(recognizedText(lineFromText('some cinnamon', plain), 'cinnamon', 'en')).toBe('cinnamon');
  });

  it('says nothing if that only repeats the line', () => {
    expect(obvious(lineFromText('500 g potatoes', plain), 'potatoes')).toBe(true);
    expect(obvious(lineFromText('500g potatoes', plain), 'potatoes')).toBe(true);
    expect(obvious(lineFromText('1 onion, finely chopped', plain), 'Onion')).toBe(true);
    expect(obvious(lineFromText('2 onions', plain), 'Onion')).toBe(true);
    expect(obvious(lineFromText('1 tomato', plain), 'Tomatoes')).toBe(true);
    expect(obvious(lineFromText('some cinnamon', plain), 'cinnamon')).toBe(true);
    expect(obvious(lineFromText('1,5 kg Mehl', plain), 'Mehl', 'de')).toBe(true);
  });

  it('speaks up if the item has another name than the line', () => {
    expect(obvious(lineFromText('750 ml vegetable stock', plain), 'Vegetable broth')).toBe(false);
    expect(obvious(lineFromText('3 tbsp tomato paste', plain), 'Tomatoes')).toBe(false);
    expect(obvious(lineFromText('200 g wheat flour', plain), 'Flour')).toBe(false);
  });

  it('speaks up if the amount was read differently or not at all', () => {
    const line = lineFromText('200 g onion', plain);
    expect(obvious({ ...line, amount: 125 }, 'Onion')).toBe(false);
    expect(obvious({ ...line, amount: undefined, unit: undefined }, 'Onion')).toBe(false);
    // From an import: the page said "1 cup", the recipe calculates in grams.
    const imported: EditorLine = { raw: '1 cup flour', amount: 125, unit: 'g', target: { type: 'new', name: 'flour' } };
    expect(obvious(imported, 'flour')).toBe(false);
  });
});

describe('Suggesting similar items', () => {
  const names = (query: string, ...articles: string[]) =>
    similarIngredients(
      query,
      articles.map((name) => ({ id: name, ...newIngredient(name) })),
    ).map((i) => i.name);

  it('finds varieties and components', () => {
    expect(names('flour', 'Wheat flour', 'Milk')).toEqual(['Wheat flour']);
    expect(names('garlic cloves', 'Garlic', 'Onion')).toEqual(['Garlic']);
    expect(names('fresh parsley', 'Parsley')).toEqual(['Parsley']);
    expect(names('oil', 'Olive oil')).toEqual(['Olive oil']);
    expect(names('egg', 'Eggs')).toEqual(['Eggs']);
    expect(names('berries', 'Strawberries')).toEqual(['Strawberries']);
  });

  it('finds German varieties and components', () => {
    expect(names('Mehl', 'Weizenmehl', 'Milch')).toEqual(['Weizenmehl']);
    expect(names('Knoblauchzehen', 'Knoblauch', 'Zwiebel')).toEqual(['Knoblauch']);
    expect(names('frische Petersilie', 'Petersilie')).toEqual(['Petersilie']);
    expect(names('Öl', 'Olivenöl')).toEqual(['Olivenöl']);
    expect(names('Ei', 'Eier')).toEqual(['Eier']);
  });

  it('does not suggest arbitrary substrings', () => {
    expect(names('ice', 'Spices', 'Licorice sticks')).toEqual([]);
    expect(names('salt', 'Salted pretzels', 'Mushrooms')).toEqual(['Salted pretzels']);
    expect(names('', 'Flour')).toEqual([]);
    expect(names('x', 'Wax')).toEqual([]);
  });

  it('does not suggest arbitrary substrings in German, nor "Eis" (ice cream) for "Ei" (egg)', () => {
    expect(names('Ei', 'Reis', 'Weizenmehl', 'Eis')).toEqual([]);
    expect(names('Salz', 'Salzstangen', 'Pilze')).toEqual(['Salzstangen']);
  });

  it('lists the closest match first and respects aliases', () => {
    expect(names('berries', 'Strawberries', 'Blueberries', 'Frozen mixed berries')).toEqual([
      'Frozen mixed berries',
      'Blueberries',
      'Strawberries',
    ]);
    const catalogWithAlias = [{ id: 'corn', ...newIngredient('Maize'), aliases: ['corn'] }];
    expect(similarIngredients('Cornstarch', catalogWithAlias).map((i) => i.id)).toEqual(['corn']);
  });

  it('lists the closest German match first and respects aliases', () => {
    expect(names('Mehl', 'Dinkelvollkornmehl', 'Weizenmehl', 'Mehl Type 405')).toEqual([
      'Mehl Type 405',
      'Weizenmehl',
      'Dinkelvollkornmehl',
    ]);
    const catalogWithAlias = [{ id: 'tomato', ...newIngredient('Paradeiser'), aliases: ['tomaten'] }];
    expect(similarIngredients('Tomatenmark', catalogWithAlias).map((i) => i.id)).toEqual(['tomato']);
  });
});

describe('Remembering assignments', () => {
  const plain: WithId<Ingredient>[] = [
    { id: 'flour', ...newIngredient('Flour') },
    { id: 'spelt', ...newIngredient('Spelt flour') },
    { id: 'garlic', ...newIngredient('Garlic') },
    { id: 'oil', ...newIngredient('Olive oil') },
    { id: 'onion', ...newIngredient('Onion') },
  ];
  /** A line that the user manually assigned to an existing item. */
  const assigned = (text: string, ingredientId: string): EditorLine => ({
    ...lineFromText(text, plain),
    target: { type: 'existing', ingredientId },
  });

  it('learns the name from the line as an alias if the text alone does not lead to any item', () => {
    expect(lineFromText('2 garlic cloves', plain).target).toEqual({ type: 'new', name: 'garlic cloves' });
    expect(aliasesToLearn([assigned('2 garlic cloves', 'garlic')], plain)).toEqual([
      { ingredientId: 'garlic', alias: 'garlic cloves' },
    ]);
    // Normalized, without amount, filler and count words.
    expect(aliasesToLearn([assigned('1 splash of  Virgin oil (good)', 'oil')], plain)).toEqual([
      { ingredientId: 'oil', alias: 'virgin oil' },
    ]);
  });

  it('learns German names, including umlauts', () => {
    const german: WithId<Ingredient>[] = [
      { id: 'garlic', ...newIngredient('Knoblauch') },
      { id: 'oil', ...newIngredient('Olivenöl') },
    ];
    const assignedGerman = (text: string, ingredientId: string): EditorLine => ({
      ...lineFromText(text, german),
      target: { type: 'existing', ingredientId },
    });
    expect(
      aliasesToLearn([assignedGerman('2 Knoblauchzehen', 'garlic'), assignedGerman('1 Schuss  Natives Öl (gutes)', 'oil')], german),
    ).toEqual([
      { ingredientId: 'garlic', alias: 'knoblauchzehen' },
      { ingredientId: 'oil', alias: 'natives öl' },
    ]);
  });

  it('matches automatically afterwards, and editing again leaves everything as it is', () => {
    const lines = [assigned('2 garlic cloves', 'garlic')];
    const recipe = buildRecipe(emptyRecipe, { ...initialFields(emptyRecipe), name: 'Aioli', lines }, new Map());
    const learned = plain.map((i) =>
      i.id === 'garlic' ? { ...i, aliases: aliasesToLearn(lines, plain).map(({ alias }) => alias) } : i,
    );

    expect(lineFromText('3 garlic cloves', learned).target).toEqual({ type: 'existing', ingredientId: 'garlic' });

    const reopened = initialLines(recipe, learned);
    expect(newIngredients(reopened)).toEqual([]);
    expect(aliasesToLearn(reopened, learned)).toEqual([]);
    expect(buildRecipe(recipe, { ...initialFields(recipe), lines: reopened }, new Map())).toEqual(recipe);
  });

  it('learns nothing if the text already matches automatically', () => {
    expect(
      aliasesToLearn(
        [
          lineFromText('300 g flour', plain),
          lineFromText('2 cloves of garlic', plain),
          // Matches by singular/plural or by an existing alias.
          assigned('2 onions', 'onion'),
          assigned('2 garlic clove(s)', 'garlic'),
        ],
        plain.map((i) => (i.id === 'garlic' ? { ...i, aliases: ['garlic clove'] } : i)),
      ),
    ).toEqual([]);
  });

  it('learns nothing if the text leads to a different item', () => {
    expect(aliasesToLearn([assigned('200 g flour', 'spelt')], plain)).toEqual([]);
    expect(aliasesToLearn([assigned('2 cloves of garlic', 'oil')], plain)).toEqual([]);
  });

  it('learns once per name and nothing contradictory', () => {
    expect(aliasesToLearn([assigned('2 garlic cloves', 'garlic'), assigned('1 garlic cloves', 'garlic')], plain)).toEqual([
      { ingredientId: 'garlic', alias: 'garlic cloves' },
    ]);
    // The same name for two items: no alias, otherwise the next match would be random.
    expect(aliasesToLearn([assigned('1 tbsp oil', 'oil'), assigned('1 tsp oil', 'garlic')], plain)).toEqual([]);
    // The name becomes an item of its own in the same save.
    expect(aliasesToLearn([lineFromText('1 tbsp oil', plain), assigned('1 tsp oil', 'oil')], plain)).toEqual([]);
  });

  it('learns nothing for new items and for items that no longer exist', () => {
    expect(aliasesToLearn([lineFromText('1 pinch of cinnamon', plain), assigned('2 garlic cloves', 'gone')], plain)).toEqual([]);
  });
});

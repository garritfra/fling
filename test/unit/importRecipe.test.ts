import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecipeDraft, type Ingredient, type WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import {
  ImportError,
  fetchRecipe,
  buildDraftRecipe,
  cleanText,
  normalizeUrl,
  parseServings,
  recipeFromHtml,
  sourceHost,
} from '../../src/modules/recipes/importRecipe';

const page = (...jsonLd: unknown[]) =>
  `<html><head>${jsonLd
    .map((block) => `<script type="application/ld+json">${JSON.stringify(block)}</script>`)
    .join('')}</head><body></body></html>`;

const ing = (id: string, name: string, aliases: string[] = []): WithId<Ingredient> => ({
  id,
  ...newIngredient(name),
  aliases,
});

describe('Reading JSON-LD', () => {
  it('reads a simple recipe', () => {
    const recipe = recipeFromHtml(
      page({
        '@context': 'https://schema.org',
        '@type': 'Recipe',
        name: 'Lentil soup',
        description: 'Quick &amp; good',
        image: 'https://example.com/soup.jpg',
        recipeYield: '4 servings',
        recipeIngredient: ['250 g lentils', '1 onion'],
        recipeInstructions: [
          { '@type': 'HowToStep', text: 'Dice the onion.' },
          { '@type': 'HowToStep', text: 'Cook the lentils.' },
        ],
      }),
      'https://example.com/lentil-soup',
    );
    expect(recipe).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: 'Lentil soup',
      description: 'Quick & good',
      image: 'https://example.com/soup.jpg',
      recipeYield: '4 servings',
      recipeIngredient: ['250 g lentils', '1 onion'],
      recipeInstructions: [
        { '@type': 'HowToStep', text: 'Dice the onion.' },
        { '@type': 'HowToStep', text: 'Cook the lentils.' },
      ],
      isBasedOn: 'https://example.com/lentil-soup',
    });
  });

  it('finds the recipe in @graph and resolves references to image and author (Chefkoch)', () => {
    const recipe = recipeFromHtml(
      page(
        { '@type': 'WebSite', name: 'Something' },
        {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'ImageObject', '@id': '#image', url: 'https://img.example.com/pie.jpg' },
            { '@type': 'Person', '@id': '#author', name: 'jane' },
            {
              '@type': 'Recipe',
              name: 'Apple pie by jane',
              author: { '@id': '#author' },
              image: { '@id': '#image' },
              recipeYield: ['12', '12 pieces'],
              recipeIngredient: ['300 g flour'],
              recipeInstructions: [
                {
                  '@type': 'HowToSection',
                  name: 'Preparation',
                  itemListElement: [
                    { '@type': 'HowToStep', text: 'Knead\nthe dough. ' },
                    { '@type': 'HowToStep', text: 'Bake.' },
                  ],
                },
              ],
            },
          ],
        },
      ),
    );
    expect(recipe.name).toBe('Apple pie');
    expect(recipe.image).toBe('https://img.example.com/pie.jpg');
    expect(recipe.recipeYield).toBe('12 pieces');
    expect(recipe.recipeInstructions.map((s) => s.text)).toEqual(['Knead the dough.', 'Bake.']);
  });

  it('removes the author from the name in English and German', () => {
    const nameOf = (name: string, author: unknown) =>
      recipeFromHtml(page({ '@type': 'Recipe', name, author, recipeIngredient: ['300 g flour'] })).name;
    expect(nameOf('Apple pie by jane', { '@type': 'Person', name: 'jane' })).toBe('Apple pie');
    expect(nameOf('Apfelkuchen von heresbach', { '@type': 'Person', name: 'heresbach' })).toBe('Apfelkuchen');
    expect(nameOf('Apple pie by jane', 'jane')).toBe('Apple pie');
    expect(nameOf('Apple pie by jane', { '@type': 'Person', name: 'john' })).toBe('Apple pie by jane');
  });

  it('splits instructions given as continuous text into steps', () => {
    const recipe = recipeFromHtml(
      page({
        '@type': ['Recipe', 'NewsArticle'],
        name: 'Pancakes',
        image: [{ '@type': 'ImageObject', url: '//cdn.example.com/a.jpg' }],
        recipeIngredient: ['2 eggs'],
        recipeInstructions: '<p>1. Mix the batter.</p><p>2. Fry.</p>',
      }),
    );
    expect(recipe.recipeInstructions.map((s) => s.text)).toEqual(['Mix the batter.', 'Fry.']);
    expect(recipe.image).toBe('https://cdn.example.com/a.jpg');
    expect(recipe.isBasedOn).toBeUndefined();
  });

  it('reads the total time, or else preparation plus cooking time', () => {
    const withTimes = (times: Record<string, unknown>) =>
      recipeFromHtml(page({ '@type': 'Recipe', name: 'Soup', recipeIngredient: ['1 onion'], ...times })).totalTime;
    expect(withTimes({ totalTime: 'P0DT1H15M', prepTime: 'PT20M', cookTime: 'PT30M' })).toBe('PT1H15M');
    expect(withTimes({ prepTime: 'PT20M', cookTime: 'PT45M' })).toBe('PT1H5M');
    expect(withTimes({ cookTime: 'PT30M' })).toBe('PT30M');
    expect(withTimes({ totalTime: 'PT0M' })).toBeUndefined();
    expect(withTimes({ totalTime: 45 })).toBeUndefined();
    expect(withTimes({})).toBeUndefined();
  });

  it('reports pages without a recipe clearly', () => {
    expect(() => recipeFromHtml(page({ '@type': 'Article', name: 'No recipe' }))).toThrow(ImportError);
    expect(() => recipeFromHtml('<html><script type="application/ld+json">{broken</script></html>')).toThrow(ImportError);
    expect(() => recipeFromHtml(page({ '@type': 'Recipe', name: 'Empty' }))).toThrow(ImportError);
  });
});

describe('Loading a page', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tells apart whether the page or the connection failed', async () => {
    const url = 'https://example.com/soup';
    vi.stubGlobal('fetch', async () => new Response('', { status: 403 }));
    await expect(fetchRecipe(url)).rejects.toMatchObject({ pageLoaded: true });
    vi.stubGlobal('fetch', async () => new Response('<html></html>'));
    await expect(fetchRecipe(url)).rejects.toMatchObject({ pageLoaded: true });
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Network request failed')));
    await expect(fetchRecipe(url)).rejects.toMatchObject({ pageLoaded: false, message: expect.stringContaining('connection') });
  });

  it('says when the page takes too long', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) =>
      new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('Aborted')))),
    );
    const result = expect(fetchRecipe('https://example.com/soup')).rejects.toMatchObject({
      pageLoaded: false,
      message: expect.stringContaining('too long'),
    });
    await vi.runAllTimersAsync();
    await result;
    vi.useRealTimers();
  });
});

describe('Helper functions', () => {
  it('cleans up HTML', () => {
    expect(cleanText('Mix&nbsp;first,<br/>then <b>bake</b> &#8211; done')).toBe('Mix first,\nthen bake – done');
  });

  it('decodes umlauts', () => {
    expect(cleanText('Erst&nbsp;r&uuml;hren,<br/>dann <b>backen</b> &#8211; fertig')).toBe('Erst rühren,\ndann backen – fertig');
  });

  it('reads the base servings from recipeYield', () => {
    expect(parseServings('4 servings')).toBe(4);
    expect(parseServings('Makes 12 pieces')).toBe(12);
    expect(parseServings('4 Portionen')).toBe(4);
    expect(parseServings('Ergibt 12 Stück')).toBe(12);
    expect(parseServings('4-6')).toBe(4);
    expect(parseServings('one springform pan')).toBeUndefined();
    expect(parseServings(undefined)).toBeUndefined();
  });

  it('normalizes entered addresses', () => {
    expect(normalizeUrl(' chefkoch.de/rezepte/1 ')).toBe('https://chefkoch.de/rezepte/1');
    expect(normalizeUrl('http://example.com/a')).toBe('https://example.com/a');
    expect(normalizeUrl('not a link')).toBeUndefined();
    expect(normalizeUrl('localhost')).toBeUndefined();
    expect(sourceHost('https://www.chefkoch.de/rezepte/1')).toBe('chefkoch.de');
  });
});

describe('Draft from a recipe', () => {
  const recipe = recipeFromHtml(
    page({
      '@type': 'Recipe',
      name: 'Soup',
      recipeYield: '6 servings',
      recipeIngredient: ['2 garlic clove(s)', '1.5 kg tomatoes', 'some lemon juice', '1 can of coconut milk'],
      recipeInstructions: ['Cook everything.'],
    }),
  );

  it('splits the lines and maps them to the catalog', () => {
    const catalog = [ing('garlic', 'Garlic', ['garlic clove']), ing('tomato', 'Tomato')];
    expect(buildDraftRecipe(recipe, catalog).ext).toEqual({
      servings: 6,
      ingredients: [
        { raw: '2 garlic clove(s)', ingredientId: 'garlic', amount: 2, unit: 'stk' },
        { raw: '1.5 kg tomatoes', ingredientId: 'tomato', amount: 1500, unit: 'g' },
        { raw: 'some lemon juice', ingredientId: null, suggestedName: 'lemon juice' },
        { raw: '1 can of coconut milk', ingredientId: null, suggestedName: 'coconut milk', amount: 1, unit: 'dose' },
      ],
    });
  });

  it('splits German lines, too', () => {
    const catalog = [ing('garlic', 'Knoblauch', ['knoblauchzehe']), ing('tomato', 'Tomate')];
    const recipeIngredient = ['2 Knoblauchzehe(n)', '1,5 kg Tomaten', 'etwas Zitronensaft', '1 Dose Kokosmilch'];
    expect(buildDraftRecipe({ ...recipe, recipeYield: '6 Portionen', recipeIngredient }, catalog).ext).toEqual({
      servings: 6,
      ingredients: [
        { raw: '2 Knoblauchzehe(n)', ingredientId: 'garlic', amount: 2, unit: 'stk' },
        { raw: '1,5 kg Tomaten', ingredientId: 'tomato', amount: 1500, unit: 'g' },
        { raw: 'etwas Zitronensaft', ingredientId: null, suggestedName: 'Zitronensaft' },
        { raw: '1 Dose Kokosmilch', ingredientId: null, suggestedName: 'Kokosmilch', amount: 1, unit: 'dose' },
      ],
    });
  });

  it('satisfies the schema for drafts', () => {
    expect(RecipeDraft.shape.recipe.safeParse(buildDraftRecipe(recipe, [])).success).toBe(true);
  });

  it('assumes 4 servings if none are given', () => {
    expect(buildDraftRecipe({ ...recipe, recipeYield: undefined }, []).ext.servings).toBe(4);
  });
});

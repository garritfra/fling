import { describe, expect, it } from 'vitest';
import { RecipeDraft, type Ingredient, type WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import {
  ImportError,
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

describe('JSON-LD auslesen', () => {
  it('liest ein einfaches Rezept', () => {
    const recipe = recipeFromHtml(
      page({
        '@context': 'https://schema.org',
        '@type': 'Recipe',
        name: 'Linsensuppe',
        description: 'Schnell &amp; gut',
        image: 'https://example.com/suppe.jpg',
        recipeYield: '4 Portionen',
        recipeIngredient: ['250 g Linsen', '1 Zwiebel'],
        recipeInstructions: [
          { '@type': 'HowToStep', text: 'Zwiebel würfeln.' },
          { '@type': 'HowToStep', text: 'Linsen kochen.' },
        ],
      }),
      'https://example.com/linsensuppe',
    );
    expect(recipe).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: 'Linsensuppe',
      description: 'Schnell & gut',
      image: 'https://example.com/suppe.jpg',
      recipeYield: '4 Portionen',
      recipeIngredient: ['250 g Linsen', '1 Zwiebel'],
      recipeInstructions: [
        { '@type': 'HowToStep', text: 'Zwiebel würfeln.' },
        { '@type': 'HowToStep', text: 'Linsen kochen.' },
      ],
      isBasedOn: 'https://example.com/linsensuppe',
    });
  });

  it('findet das Rezept in @graph und löst Verweise auf Bild und Autor auf (Chefkoch)', () => {
    const recipe = recipeFromHtml(
      page(
        { '@type': 'WebSite', name: 'Irgendwas' },
        {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'ImageObject', '@id': '#bild', url: 'https://img.example.com/kuchen.jpg' },
            { '@type': 'Person', '@id': '#autor', name: 'heresbach' },
            {
              '@type': 'Recipe',
              name: 'Apfelkuchen von heresbach',
              author: { '@id': '#autor' },
              image: { '@id': '#bild' },
              recipeYield: ['12', '12 Stücke'],
              recipeIngredient: ['300 g Mehl'],
              recipeInstructions: [
                {
                  '@type': 'HowToSection',
                  name: 'Zubereitung',
                  itemListElement: [
                    { '@type': 'HowToStep', text: 'Teig\nkneten. ' },
                    { '@type': 'HowToStep', text: 'Backen.' },
                  ],
                },
              ],
            },
          ],
        },
      ),
    );
    expect(recipe.name).toBe('Apfelkuchen');
    expect(recipe.image).toBe('https://img.example.com/kuchen.jpg');
    expect(recipe.recipeYield).toBe('12 Stücke');
    expect(recipe.recipeInstructions.map((s) => s.text)).toEqual(['Teig kneten.', 'Backen.']);
  });

  it('zerlegt Anleitungen als Fließtext in Schritte', () => {
    const recipe = recipeFromHtml(
      page({
        '@type': ['Recipe', 'NewsArticle'],
        name: 'Pfannkuchen',
        image: [{ '@type': 'ImageObject', url: '//cdn.example.com/a.jpg' }],
        recipeIngredient: ['2 Eier'],
        recipeInstructions: '<p>1. Teig rühren.</p><p>2. Ausbacken.</p>',
      }),
    );
    expect(recipe.recipeInstructions.map((s) => s.text)).toEqual(['Teig rühren.', 'Ausbacken.']);
    expect(recipe.image).toBe('https://cdn.example.com/a.jpg');
    expect(recipe.isBasedOn).toBeUndefined();
  });

  it('liest die Gesamtzeit, ersatzweise Arbeits- plus Kochzeit', () => {
    const withTimes = (times: Record<string, unknown>) =>
      recipeFromHtml(page({ '@type': 'Recipe', name: 'Suppe', recipeIngredient: ['1 Zwiebel'], ...times })).totalTime;
    expect(withTimes({ totalTime: 'P0DT1H15M', prepTime: 'PT20M', cookTime: 'PT30M' })).toBe('PT1H15M');
    expect(withTimes({ prepTime: 'PT20M', cookTime: 'PT45M' })).toBe('PT1H5M');
    expect(withTimes({ cookTime: 'PT30M' })).toBe('PT30M');
    expect(withTimes({ totalTime: 'PT0M' })).toBeUndefined();
    expect(withTimes({ totalTime: 45 })).toBeUndefined();
    expect(withTimes({})).toBeUndefined();
  });

  it('meldet Seiten ohne Rezept verständlich', () => {
    expect(() => recipeFromHtml(page({ '@type': 'Article', name: 'Kein Rezept' }))).toThrow(ImportError);
    expect(() => recipeFromHtml('<html><script type="application/ld+json">{kaputt</script></html>')).toThrow(ImportError);
    expect(() => recipeFromHtml(page({ '@type': 'Recipe', name: 'Leer' }))).toThrow(ImportError);
  });
});

describe('Hilfsfunktionen', () => {
  it('bereinigt HTML', () => {
    expect(cleanText('Erst&nbsp;r&uuml;hren,<br/>dann <b>backen</b> &#8211; fertig')).toBe('Erst rühren,\ndann backen – fertig');
  });

  it('liest Basis-Portionen aus recipeYield', () => {
    expect(parseServings('4 Portionen')).toBe(4);
    expect(parseServings('Ergibt 12 Stück')).toBe(12);
    expect(parseServings('4-6')).toBe(4);
    expect(parseServings('eine Springform')).toBeUndefined();
    expect(parseServings(undefined)).toBeUndefined();
  });

  it('normalisiert eingegebene Adressen', () => {
    expect(normalizeUrl(' chefkoch.de/rezepte/1 ')).toBe('https://chefkoch.de/rezepte/1');
    expect(normalizeUrl('http://example.com/a')).toBe('https://example.com/a');
    expect(normalizeUrl('kein link')).toBeUndefined();
    expect(normalizeUrl('localhost')).toBeUndefined();
    expect(sourceHost('https://www.chefkoch.de/rezepte/1')).toBe('chefkoch.de');
  });
});

describe('Entwurf aus Rezept', () => {
  const recipe = recipeFromHtml(
    page({
      '@type': 'Recipe',
      name: 'Suppe',
      recipeYield: '6 Portionen',
      recipeIngredient: ['2 Knoblauchzehe(n)', '1,5 kg Tomaten', 'etwas Zitronensaft', '1 Dose Kokosmilch'],
      recipeInstructions: ['Alles kochen.'],
    }),
  );

  it('zerlegt die Zeilen und bildet sie auf den Katalog ab', () => {
    const catalog = [ing('garlic', 'Knoblauch', ['knoblauchzehe']), ing('tomato', 'Tomate')];
    expect(buildDraftRecipe(recipe, catalog).ext).toEqual({
      servings: 6,
      ingredients: [
        { raw: '2 Knoblauchzehe(n)', ingredientId: 'garlic', amount: 2, unit: 'stk' },
        { raw: '1,5 kg Tomaten', ingredientId: 'tomato', amount: 1500, unit: 'g' },
        { raw: 'etwas Zitronensaft', ingredientId: null, suggestedName: 'Zitronensaft' },
        { raw: '1 Dose Kokosmilch', ingredientId: null, suggestedName: 'Kokosmilch', amount: 1, unit: 'dose' },
      ],
    });
  });

  it('erfüllt das Schema für Entwürfe', () => {
    expect(RecipeDraft.shape.recipe.safeParse(buildDraftRecipe(recipe, [])).success).toBe(true);
  });

  it('nimmt 4 Portionen an, wenn die Angabe fehlt', () => {
    expect(buildDraftRecipe({ ...recipe, recipeYield: undefined }, []).ext.servings).toBe(4);
  });
});

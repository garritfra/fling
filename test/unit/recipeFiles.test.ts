import { gzipSync, strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Recipe } from '../../schema';
import { importableText, planFor, planImport, recipesFromFile, recipesFromText, toJson, toZip } from '../../src/modules/recipes/recipeFiles';
import { toRecipeMd } from '../../src/modules/recipes/recipeMd';

// The example of the RecipeMD project.
const guacamole = `# Guacamole

Some people call it guac.

*sauce, vegan*

**4 Servings, 200g**

---

- *1* avocado
- *.5 teaspoon* salt
- *1 1/2 pinches* red pepper flakes
- lemon juice

---

Remove flesh from avocado and roughly mash with fork. Season to taste with salt pepper and lemon juice.
`;

const labels = { servings: '4 servings', time: 'Time', source: 'Source' };
const curry = {
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Red lentil curry',
  description: 'Mild.',
  totalTime: 'PT35M',
  recipeIngredient: ['200 g red lentils', '2 cans of tomatoes', '1,5 l water', 'salt'],
  recipeInstructions: [
    { '@type': 'HowToStep', text: 'Fry.' },
    { '@type': 'HowToStep', text: 'Simmer.' },
  ],
  isBasedOn: 'https://example.com/curry',
  ext: { servings: 4, ingredients: [] },
  createdAt: { toMillis: () => 0 },
} as unknown as Recipe;

describe('RecipeMD', () => {
  it('reads the example of the specification', () => {
    const [{ recipe, leftOut }] = recipesFromText(guacamole);
    expect(recipe).toMatchObject({ name: 'Guacamole', description: 'Some people call it guac.', recipeYield: '4 Servings, 200g' });
    expect(recipe.recipeIngredient).toEqual(['1 avocado', '0.5 teaspoon salt', '1 1/2 pinches red pepper flakes', 'lemon juice']);
    expect(recipe.recipeInstructions).toHaveLength(1);
    expect(leftOut).toEqual({ tags: ['sauce', 'vegan'], headings: [] });
  });

  it('reports headings of groups and sections', () => {
    const [{ recipe, leftOut }] = recipesFromText('# Pizza\n\n---\n\n## Dough\n- *500 g* flour\n\n## Sauce\n- [passata](p.md)\n\n---\n\n### Dough\n1. Knead.\n2. Rest.');
    expect(recipe.recipeIngredient).toEqual(['500 g flour', 'passata']);
    expect(recipe.recipeInstructions.map((s) => s.text)).toEqual(['Knead.', 'Rest.']);
    expect(leftOut.headings).toEqual(['Dough', 'Sauce', 'Dough']);
  });

  it('keeps everything Pudding stores when a recipe is exported and imported again', () => {
    const md = toRecipeMd(curry, labels);
    expect(md).toContain('- *200 g* red lentils');
    const { name, description, totalTime, recipeIngredient, recipeInstructions, isBasedOn } = curry;
    expect(recipesFromText(md)[0].recipe).toMatchObject({ name, description, totalTime, recipeIngredient, recipeInstructions, isBasedOn });
  });

  it('does not take other text for a recipe', () => {
    expect(recipesFromText('Milk, eggs, bread')).toEqual([]);
    expect(recipesFromText('{"a": 1}')).toEqual([]);
  });
});

describe('Files', () => {
  it('reads its own export', () => {
    const { recipes, unreadable } = recipesFromFile('Recipes.zip', toZip([curry, curry]));
    expect(unreadable).toEqual([]);
    expect(recipes).toHaveLength(2);
    expect(recipes[0].recipe).toMatchObject({ name: 'Red lentil curry', isBasedOn: 'https://example.com/curry' });
    expect(toJson(curry)).not.toContain('"ext"');
  });

  it('reads Paprika archives and names files it cannot read', () => {
    const paprika = { name: 'Chili', ingredients: '1 onion\n400 g beans', directions: 'Fry.\n\nSimmer.', servings: '4', total_time: '1 hr 15 min', source_url: 'https://example.com/chili', categories: ['Dinner'] };
    const zip = zipSync({ 'Chili.paprikarecipe': gzipSync(strToU8(JSON.stringify(paprika))), 'broken.json': strToU8('{') });
    const { recipes, unreadable } = recipesFromFile('My.paprikarecipes', zip);
    expect(recipes[0].recipe).toMatchObject({ name: 'Chili', totalTime: 'PT1H15M', recipeIngredient: ['1 onion', '400 g beans'], isBasedOn: 'https://example.com/chili' });
    expect(recipes[0].leftOut.tags).toEqual(['Dinner']);
    expect(unreadable).toEqual(['broken.json']);
  });

  it('does not depend on the file name, which Android does not always tell', () => {
    const paprika = gzipSync(strToU8(JSON.stringify({ name: 'Chili', ingredients: '1 onion' })));
    expect(recipesFromFile(undefined, paprika).recipes[0].recipe.name).toBe('Chili');
    expect(recipesFromFile(undefined, strToU8(`\uFEFF${guacamole}`)).recipes[0].recipe.name).toBe('Guacamole');
  });

  it('finds nothing in a damaged archive', () => {
    expect(recipesFromFile('Recipes.zip', toZip([curry]).slice(0, 60)).recipes).toEqual([]);
  });

  it('creates an item once for several recipes', () => {
    let id = 0;
    const recipes = recipesFromText(JSON.stringify([
      { '@type': 'Recipe', name: 'A', recipeIngredient: ['1 onion'] },
      { '@type': 'Recipe', name: 'B', recipeIngredient: ['2 onions', 'salt'] },
    ])).map((r) => r.recipe);
    const plan = planImport(recipes, [], () => `new${id++}`);
    expect(plan.items.map((i) => i.name)).toEqual(['Onion', 'Salt']);
    expect(plan.recipes[1].ext.ingredients[0].ingredientId).toBe(plan.recipes[0].ext.ingredients[0].ingredientId);
    // Only what the chosen recipes need.
    expect(planFor(plan, (index) => index === 0).items.map((i) => i.name)).toEqual(['Onion']);
    expect(planFor(plan, (index) => index === 1).items.map((i) => i.name)).toEqual(['Onion', 'Salt']);
  });
});

describe('importableText', () => {
  it('takes the link out of a message', () => {
    expect(importableText('Look at this! https://example.org/soup?a=1\nSent from my phone')).toBe('https://example.org/soup?a=1');
  });

  it('keeps a recipe, even if it has a link in it', () => {
    const text = `${guacamole}\nhttps://example.org/guacamole`;
    expect(importableText(text)).toBe(text);
  });

  it('keeps text without a link', () => {
    expect(importableText('Soup')).toBe('Soup');
  });
});

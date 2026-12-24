import { describe, expect, it } from 'vitest';
import type { Ingredient, Recipe, WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { ingredientsByStep } from '../../src/modules/recipes/stepIngredients';

type StepRecipe = Pick<Recipe, 'recipeInstructions' | 'ext'>;

const recipe = (lines: string[], steps: string[], stepIndices?: (number[] | undefined)[]): StepRecipe => ({
  recipeInstructions: steps.map((text) => ({ '@type': 'HowToStep', text })),
  ext: {
    servings: 4,
    ingredients: lines.map((raw, i) => ({
      raw,
      ingredientId: `i${i}`,
      ...(stepIndices?.[i] ? { stepIndices: stepIndices[i] } : {}),
    })),
  },
});

describe('Ingredients per step', () => {
  it('determines the links by matching names in the step text', () => {
    const r = recipe(
      ['700 g butternut squash', '2 garlic clove(s)', '1 medium-sized onion(s)', '3 egg(s)', '400 ml vegetable broth', 'Salt and pepper'],
      [
        'Dice the squash, chop the onions and garlic.',
        'Deglaze with the broth and pour into a glass.',
        'Stir in the eggs, season with pepper.',
      ],
    );
    expect(ingredientsByStep(r, [])).toEqual([[0, 1, 2], [4], [3, 5]]);
  });

  it('matches German names, including plurals with an umlaut', () => {
    const r = recipe(
      ['700 g Hokkaidokürbis', '2 Knoblauchzehe(n)', '1 m.-große Zwiebel(n)', '3 Ei(er)', '400 ml Gemüsebrühe', 'Salz und Pfeffer'],
      [
        'Kürbis würfeln, Zwiebeln und Knoblauch hacken.',
        'Mit der Brühe ablöschen und in ein Glas füllen.',
        'Die Eier unterrühren, mit Pfeffer abschmecken.',
      ],
    );
    expect(ingredientsByStep(r, [])).toEqual([[0, 1, 2], [4], [3, 5]]);
    expect(ingredientsByStep(recipe(['1 Apfel'], ['Äpfel schälen.', 'Backen.']), [])).toEqual([[0], []]);
  });

  it('uses names and aliases from the catalog', () => {
    const catalog: WithId<Ingredient>[] = [{ id: 'i0', ...newIngredient('Bell pepper'), aliases: ['capsicum'] }];
    const r = recipe(['2 pointed peppers'], ['Cut the capsicum into strips.', 'Serve.']);
    expect(ingredientsByStep(r, catalog)).toEqual([[0], []]);
    expect(ingredientsByStep(r, [])).toEqual([[], []]);
  });

  it('prefers the ingredient that matches the text more closely', () => {
    const r = recipe(
      ['3 tbsp tomato paste', '800 g canned tomatoes'],
      ['Stir in the tomato paste.', 'Add the canned tomatoes.', 'Add the canned tomatoes and the tomato paste.', 'Stir the tomatoes.'],
    );
    expect(ingredientsByStep(r, [])).toEqual([[0], [1], [0, 1], [0, 1]]);
  });

  it('keeps an ingredient that is also mentioned on its own', () => {
    const r = recipe(['1 onion', '2 spring onions'], ['Chop the spring onions.', 'Fry the spring onions and the onion.', 'Add the onion, spring onions and salt.']);
    expect(ingredientsByStep(r, [])).toEqual([[1], [0, 1], [0, 1]]);
  });

  it('uses the links from the recipe if there are any', () => {
    const r = recipe(['300 g flour', '2 eggs'], ['Mix the flour and eggs.', 'Bake.'], [[1], undefined]);
    expect(ingredientsByStep(r, [])).toEqual([[], [0]]);
  });
});

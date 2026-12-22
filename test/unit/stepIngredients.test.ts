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

describe('Zutaten pro Schritt', () => {
  it('ermittelt die Verknüpfung per Namensabgleich im Schritttext', () => {
    const r = recipe(
      ['700 g Hokkaidokürbis', '2 Knoblauchzehe(n)', '1 m.-große Zwiebel(n)', '3 Ei(er)', '400 ml Gemüsebrühe', 'Salz und Pfeffer'],
      [
        'Kürbis würfeln, Zwiebeln und Knoblauch hacken.',
        'Mit der Brühe ablöschen und in ein Glas füllen.',
        'Die Eier unterrühren, mit Pfeffer abschmecken.',
      ],
    );
    expect(ingredientsByStep(r, [])).toEqual([[0, 1, 2], [4], [3, 5]]);
  });

  it('nutzt Namen und Aliase aus dem Katalog', () => {
    const catalog: WithId<Ingredient>[] = [{ id: 'i0', ...newIngredient('Paprika', 'Obst & Gemüse'), aliases: ['peperoni'] }];
    const r = recipe(['2 Spitzpaprika'], ['Peperoni in Streifen schneiden.', 'Servieren.']);
    expect(ingredientsByStep(r, catalog)).toEqual([[0], []]);
    expect(ingredientsByStep(r, [])).toEqual([[], []]);
  });

  it('übernimmt die Verknüpfung aus dem Rezept, wenn sie vorhanden ist', () => {
    const r = recipe(['300 g Mehl', '2 Eier'], ['Mehl und Eier verrühren.', 'Backen.'], [[1], undefined]);
    expect(ingredientsByStep(r, [])).toEqual([[], [0]]);
  });
});

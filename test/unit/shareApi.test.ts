import { expect, it, vi } from 'vitest';
import type { Recipe, WithId } from '../../schema';
import { shareRecipe } from '../../src/modules/recipes/shareApi';

const written: string[] = [];

/** Like react-native-firebase: `doc()` calls the method of its parent, which a document does not have. */
vi.mock('@react-native-firebase/firestore', () => {
  type Parent = { path: string; doc?: (path: string) => Parent };
  const at = (parent: Parent, path: string) => [parent.path, path].filter(Boolean).join('/');
  return {
    Timestamp: { now: () => ({ toMillis: () => 0 }) },
    collection: (parent: Parent, ...segments: string[]) => {
      const path = at(parent, segments.join('/'));
      return { path, doc: (id: string) => ({ path: `${path}/${id}` }) };
    },
    doc: (parent: Parent, ...segments: string[]) => parent.doc!(segments.join('/')),
  };
});
vi.mock('../../src/core/firebase', () => {
  const write = ({ path }: { path: string }) => void written.push(path);
  return {
    db: { path: '', doc: (path: string) => ({ path }) },
    commitInBatches: async (writes: ((batch: object) => void)[]) => writes.forEach((run) => run({ set: write, update: write })),
  };
});
vi.mock('../../src/core/linkToken', () => ({ newLinkToken: () => 'token' }));
vi.mock('../../src/core/webOrigin', () => ({ webOrigin: '' }));

it('writes the page, its owner and the link in the Android app', async () => {
  const recipe: WithId<Recipe> = {
    id: 'r1',
    '@type': 'Recipe',
    name: 'Soup',
    recipeIngredient: [],
    recipeInstructions: [],
    ext: { servings: 4, ingredients: [] },
    createdAt: { toMillis: () => 0 } as Recipe['createdAt'],
  };
  await shareRecipe('h1', recipe, 'p1');
  expect(written).toEqual(['sharedRecipes/token/private/owner', 'sharedRecipes/token', 'households/h1/recipes/r1']);
});

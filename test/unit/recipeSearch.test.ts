import { describe, expect, it } from 'vitest';
import type { RecipeDraft } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { matchesSearch } from '../../src/modules/recipes/search';

const catalog = new Map([
  ['lentils', newIngredient('Rote Linsen')],
  ['onion', newIngredient('Zwiebel')],
]);

const recipe = (name: string, lines: [raw: string, ingredientId: string | null][]): Pick<RecipeDraft['recipe'], 'name' | 'ext'> => ({
  name,
  ext: { servings: 4, ingredients: lines.map(([raw, ingredientId]) => ({ raw, ingredientId })) },
});

const soup = recipe('Omas Suppe', [
  ['250 g Linsen', 'lentils'],
  ['1 m.-große Zwiebel(n)', 'onion'],
  ['2 EL Dal-Mischung', 'lentils'],
]);
const cake = recipe('Apfelkuchen', [['300 g Mehl', 'gone']]);

describe('Suche in der Rezeptliste', () => {
  const found = (search: string) => [soup, cake].filter((r) => matchesSearch(r, search, catalog)).map((r) => r.name);

  it('findet über den Rezeptnamen', () => {
    expect(found('kuchen')).toEqual(['Apfelkuchen']);
    expect(found('  OMAS   suppe ')).toEqual(['Omas Suppe']);
  });

  it('findet über die Zutatenzeilen', () => {
    expect(found('linsen')).toEqual(['Omas Suppe']);
    expect(found('Mehl')).toEqual(['Apfelkuchen']);
  });

  it('findet über die Namen der verknüpften Artikel', () => {
    expect(found('rote linsen')).toEqual(['Omas Suppe']);
    expect(found('zwiebel')).toEqual(['Omas Suppe']);
  });

  it('trifft alles ohne Suchtext und nichts ohne Treffer', () => {
    expect(found('')).toEqual(['Omas Suppe', 'Apfelkuchen']);
    expect(found('   ')).toEqual(['Omas Suppe', 'Apfelkuchen']);
    expect(found('quark')).toEqual([]);
  });

  it('sucht in Entwürfen nur in Name und Zeilen', () => {
    const draft = recipe('Dal', [
      ['250 g Linsen', null],
      ['1 Zwiebel', 'onion'],
    ]);
    expect(matchesSearch(draft, 'dal')).toBe(true);
    expect(matchesSearch(draft, 'linsen')).toBe(true);
    expect(matchesSearch(soup, 'rote linsen')).toBe(false);
    expect(matchesSearch(draft, 'rote')).toBe(false);
  });
});

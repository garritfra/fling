import { describe, expect, it } from 'vitest';
import { categories } from '../../src/lib/categories';
import { guessCategory, isLikelyPantryStaple } from '../../src/lib/ingredientDefaults';

describe('Vorbelegung neuer Zutaten', () => {
  it.each([
    ['Mehl', 'Gewürze & Backen'],
    ['Vanillinzucker', 'Gewürze & Backen'],
    ['Paprikapulver', 'Gewürze & Backen'],
    ['Paprikaschote', 'Obst & Gemüse'],
    ['Frühlingszwiebeln', 'Obst & Gemüse'],
    ['Hokkaidokürbis', 'Obst & Gemüse'],
    ['Steinpilze', 'Obst & Gemüse'],
    ['Wassermelone', 'Obst & Gemüse'],
    ['Milch', 'Kühlregal'],
    ['Ei', 'Kühlregal'],
    ['Frischkäse', 'Kühlregal'],
    ['Kokosmilch', 'Vorrat'],
    ['Tomatenmark', 'Vorrat'],
    ['Gemüsebrühe', 'Vorrat'],
    ['Rote Linsen', 'Vorrat'],
    ['Olivenöl', 'Vorrat'],
    ['Hackfleisch', 'Fleisch & Fisch'],
    ['Orangensaft', 'Getränke'],
    ['Wasser', 'Getränke'],
    ['TK-Erbsen', 'Tiefkühl'],
    ['Zahnpasta', 'Drogerie'],
    ['Backpapier', 'Haushalt'],
    ['Dingsbums', 'Sonstiges'],
  ])('%s -> %s', (name, category) => {
    expect(guessCategory(name)).toBe(category);
    expect(categories).toContain(category);
  });

  it('verwechselt kurze Wörter nicht', () => {
    expect(guessCategory('Reis')).toBe('Vorrat');
    expect(guessCategory('Eis')).toBe('Sonstiges');
  });

  it('kennt, was jeder immer da hat', () => {
    expect(isLikelyPantryStaple('Wasser')).toBe(true);
    expect(isLikelyPantryStaple(' salz ')).toBe(true);
    expect(isLikelyPantryStaple('Salz und Pfeffer')).toBe(true);
    expect(isLikelyPantryStaple('Mineralwasser')).toBe(false);
    expect(isLikelyPantryStaple('Mehl')).toBe(false);
  });
});

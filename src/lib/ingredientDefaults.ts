import { normalizeName } from './catalog';
import type { categories } from './categories';

/**
 * Vorbelegung für neue Zutaten, damit niemand beim Anlegen eine Kategorie wählen muss.
 * Das ist nur ein Tipp: Die Kategorie lässt sich jederzeit im Katalog ändern.
 */
type Category = (typeof categories)[number];

/**
 * Reihenfolge ist wichtig, der erste Treffer gewinnt ("Kokosmilch" vor "Milch", "Paprikapulver" vor "Paprika").
 * Ein Stichwort trifft, wenn ein Wort des Namens damit anfängt oder aufhört. `=wort` verlangt Gleichheit.
 */
const rules: [Category, string[]][] = [
  ['Drogerie', ['zahnpasta', 'zahnbürste', 'shampoo', 'seife', 'duschgel', 'deo', 'taschentücher', 'toilettenpapier', 'klopapier', 'rasier', 'watte', 'tampon', 'windel']],
  ['Haushalt', ['spülmittel', 'waschmittel', 'müllbeutel', 'backpapier', 'folie', 'küchenrolle', 'schwamm', 'tabs', 'batterie', 'kerze', 'reiniger']],
  ['Tiefkühl', ['=tk', 'tiefkühl', 'tiefgekühlt', 'gefroren']],
  ['Obst & Gemüse', ['weintraube', 'wassermelone', 'butternut']],
  ['Vorrat', ['kokosmilch', 'tomatenmark', 'erdnussbutter', 'apfelmus', 'brühe', 'fond', 'sojasauce', 'sojasoße', 'essig', 'senf', 'zitronensaft', 'limettensaft']],
  ['Gewürze & Backen', ['salz', 'pfeffer', 'pulver', 'gewürz', 'kümmel', 'zimt', 'muskat', 'curry', 'kurkuma', 'oregano', 'chiliflocken', 'lorbeer', 'nelke', 'vanill', 'mehl', 'zucker', 'hefe', 'natron', 'stärke', 'kakao', 'gelatine', 'kuvertüre', 'streusel']],
  ['Fleisch & Fisch', ['fleisch', 'hack', 'hähnchen', 'hühnchen', 'huhn', 'pute', 'rind', 'schwein', 'speck', 'bacon', 'schinken', 'wurst', 'würstchen', 'salami', 'filet', 'steak', 'schnitzel', 'lachs', 'fisch', 'garnele']],
  ['Kühlregal', ['milch', 'butter', 'margarine', 'ghee', 'sahne', 'schmand', 'quark', 'joghurt', 'jogurt', 'käse', 'parmesan', 'mozzarella', 'feta', 'gouda', 'mascarpone', 'ricotta', 'crème', 'creme', '=ei', '=eier', 'eigelb', 'eiweiß', 'tofu', 'hummus', 'blätterteig', 'pizzateig']],
  ['Getränke', ['wasser', 'saft', 'wein', 'bier', 'cola', 'limo', 'kaffee', '=tee', 'sprudel', 'sekt']],
  ['Brot & Backwaren', ['brot', 'brötchen', 'toast', 'baguette', 'semmel', 'tortilla', 'wrap', 'croissant', 'brezel']],
  ['Süßes & Snacks', ['schokolade', 'keks', 'chips', 'bonbon', 'gummibär', 'praline', 'riegel']],
  ['Vorrat', ['nudel', 'spaghetti', 'penne', 'pasta', 'lasagne', 'reis', 'linse', 'bohne', 'kichererbse', 'couscous', 'bulgur', 'quinoa', 'flocken', 'müsli', 'öl', 'ketchup', 'mayo', 'honig', 'sirup', 'marmelade', 'nuss', 'nüsse', 'mandel', 'kerne', 'sesam', 'rosine', 'olive', 'kaper', 'mais', 'passata', 'pesto', 'sauce', 'soße']],
  ['Obst & Gemüse', ['zwiebel', 'knoblauch', 'tomate', 'kartoffel', 'karotte', 'möhre', 'paprika', 'gurke', 'zucchini', 'aubergine', 'kürbis', 'spinat', 'salat', 'brokkoli', 'blumenkohl', 'kohl', 'lauch', 'porree', 'sellerie', 'ingwer', 'pilz', 'champignon', 'apfel', 'äpfel', 'birne', 'banane', 'zitrone', 'limette', 'orange', 'mandarine', 'beere', 'traube', 'kirsche', 'pfirsich', 'ananas', 'melone', 'mango', 'kiwi', 'avocado', 'chili', 'erbse', 'petersilie', 'basilikum', 'schnittlauch', 'koriander', 'dill', 'minze', 'rosmarin', 'thymian', 'kräuter', 'schalotte', 'rucola', 'fenchel', 'bete', 'radieschen', 'rettich', 'spargel', 'mangold', 'sprossen', 'schote']],
];

function matches(word: string, keyword: string): boolean {
  if (keyword.startsWith('=')) return word === keyword.slice(1);
  return word.startsWith(keyword) || word.endsWith(keyword) || word.replace(/(en|n|e|s)$/, '').endsWith(keyword);
}

export function guessCategory(name: string): Category {
  const words = normalizeName(name).split(/[^\p{L}]+/u).filter(Boolean);
  for (const [category, keywords] of rules) {
    if (keywords.some((keyword) => words.some((word) => matches(word, keyword)))) return category;
  }
  return 'Sonstiges';
}

const staples = new Set(['wasser', 'leitungswasser', 'salz', 'pfeffer', 'salz und pfeffer', 'pfeffer und salz']);

/** Was praktisch jeder immer da hat. Alles andere markiert der Haushalt selbst als Vorrat. */
export function isLikelyPantryStaple(name: string): boolean {
  return staples.has(normalizeName(name));
}

/**
 * Startinhalt eines Haushalts: ein Satz Labels und die Liste "Supermarkt" in üblicher
 * Laufreihenfolge. Alles davon ist danach frei änderbar. Die IDs sind fest, damit zwei Geräte,
 * die gleichzeitig starten, dieselben Dokumente schreiben statt Dubletten anzulegen.
 */
export const seedLabels = [
  { id: 'obst-gemuese', name: 'Obst & Gemüse' },
  { id: 'brot-backwaren', name: 'Brot & Backwaren' },
  { id: 'kuehlregal', name: 'Kühlregal' },
  { id: 'fleisch-fisch', name: 'Fleisch & Fisch' },
  { id: 'tiefkuehl', name: 'Tiefkühl' },
  // Nicht "Vorrat": So heißt der Schalter für das, was man immer da hat.
  { id: 'trockenwaren', name: 'Nudeln, Reis & Konserven' },
  { id: 'gewuerze-backen', name: 'Gewürze & Backen' },
  { id: 'suesses-snacks', name: 'Süßes & Snacks' },
  { id: 'getraenke', name: 'Getränke' },
  { id: 'drogerie', name: 'Drogerie' },
  { id: 'haushalt', name: 'Haushalt' },
] as const;

export const seedList = {
  id: 'supermarkt',
  name: 'Supermarkt',
  labelIds: seedLabels.map((label) => label.id) as string[],
};

/** Bis zur Umstellung auf Labels hatte jeder Artikel genau eine dieser Kategorien als Text. */
const legacyCategories: Record<string, string> = {
  ...Object.fromEntries(seedLabels.map((label) => [label.name, label.id])),
  Vorrat: 'trockenwaren',
};

/** Label für eine frühere Kategorie. "Sonstiges" und Unbekanntes werden zu "kein Label". */
export function legacyCategoryLabelIds(category: unknown): string[] {
  const labelId = typeof category === 'string' ? legacyCategories[category] : undefined;
  return labelId ? [labelId] : [];
}

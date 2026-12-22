/**
 * Datenmodell der Haushalts-App – einzige Quelle der Wahrheit.
 *
 * Alle Dokumente liegen unter `households/{householdId}/` (Ausnahme: `invites/{code}`).
 * Firestore-Timestamps werden strukturell geprüft, damit das Schema
 * unabhängig vom Firebase-SDK bleibt (App, Tests, später n8n).
 */
import { z } from 'zod';

/** Alles, was wie ein Firestore-Timestamp aussieht. */
export interface TimestampLike {
  toMillis(): number;
}
export const timestamp = z.custom<TimestampLike>(
  (v) => typeof v === 'object' && v !== null && typeof (v as TimestampLike).toMillis === 'function',
  { message: 'Timestamp erwartet' },
);

// ---------------------------------------------------------------------------
// Einheiten
// ---------------------------------------------------------------------------

export const units = ['g', 'kg', 'ml', 'l', 'stk', 'bund', 'dose', 'packung', 'el', 'tl', 'prise'] as const;
export const Unit = z.enum(units);
export type Unit = z.infer<typeof Unit>;

// ---------------------------------------------------------------------------
// Kern: Haushalt, Personen, Einladungen
// ---------------------------------------------------------------------------

export const Household = z.object({
  name: z.string(),
  /** Zugriff, Grundlage der Security Rules. */
  memberUids: z.array(z.string()),
  /** z. B. ['shopping'] */
  activeModules: z.array(z.string()),
  /** Start-Labels und -Liste sind angelegt, bestehende Artikel auf Labels umgestellt. */
  labelsSeeded: z.boolean().optional(),
  /** Einladungscode, mit dem zuletzt jemand beigetreten ist (von den Rules beim Beitritt verlangt). */
  inviteCode: z.string().optional(),
  /** Soft Delete, wenn das letzte Mitglied verlässt. */
  deletedAt: timestamp.optional(),
  createdAt: timestamp,
});
export type Household = z.infer<typeof Household>;

export const Person = z.object({
  displayName: z.string(),
  /** Verknüpfter Account; fehlt bei Gästen ohne App. */
  uid: z.string().optional(),
});
export type Person = z.infer<typeof Person>;

export const Invite = z.object({
  householdId: z.string(),
  /** uid */
  createdBy: z.string(),
  expiresAt: timestamp,
  usedAt: timestamp.optional(),
});
export type Invite = z.infer<typeof Invite>;

// ---------------------------------------------------------------------------
// Katalog (geteilt von allen Modulen): Artikel, Labels, Listen
//
// In der Oberfläche heißen die Einträge "Artikel" – im Katalog steht alles Kaufbare, nicht nur
// Lebensmittel. Im Code und in Firestore bleibt es bei `Ingredient` / `ingredients`.
// ---------------------------------------------------------------------------

/** Frei anlegbar, umbenennbar, löschbar. Labels haben kein verstecktes Verhalten. */
export const Label = z.object({
  name: z.string(),
  createdAt: timestamp,
});
export type Label = z.infer<typeof Label>;

/**
 * Eine Liste ist eine Sicht auf den gemeinsamen Einkaufsbedarf: eine geordnete Auswahl von Labels.
 * `lists/all` ist eingebaut und enthält immer alle Labels; `labelIds` bestimmt dort nur die Reihenfolge.
 */
export const List = z.object({
  name: z.string(),
  /** Labels dieser Liste in Laufreihenfolge. */
  labelIds: z.array(z.string()),
  createdAt: timestamp,
});
export type List = z.infer<typeof List>;

export const Ingredient = z.object({
  name: z.string(),
  /** klein, getrimmt, für Abgleich */
  nameNormalized: z.string(),
  /** normalisiert */
  aliases: z.array(z.string()),
  /** Beliebig viele; leer heißt "Ohne Label". */
  labelIds: z.array(z.string()).default([]),
  defaultUnit: Unit.optional(),
  /** Vorrat: Haben wir immer da. Im Prüfschritt vor der Einkaufsliste abgewählt. */
  pantryStaple: z.boolean(),
});
export type Ingredient = z.infer<typeof Ingredient>;

// ---------------------------------------------------------------------------
// Modul: Einkaufsliste
// ---------------------------------------------------------------------------

export const ShoppingSource = z.discriminatedUnion('type', [
  z.object({ type: z.literal('manual') }),
  /** Direkt aus einem Rezept übernommen, ohne Wochenplan. */
  z.object({ type: z.literal('recipe'), recipeId: z.string() }),
  z.object({ type: z.literal('mealPlan'), mealPlanEntryId: z.string(), recipeId: z.string() }),
]);
export type ShoppingSource = z.infer<typeof ShoppingSource>;

export const ShoppingItem = z.object({
  ingredientId: z.string(),
  /** In Basiseinheit (g, ml); optional ("Brot" ohne Menge ist gültig). */
  amount: z.number().positive().optional(),
  unit: Unit.optional(),
  source: ShoppingSource,
  checkedAt: timestamp.nullable().optional(),
  /** personId */
  checkedBy: z.string().optional(),
  createdAt: timestamp,
  /** personId */
  createdBy: z.string(),
});
export type ShoppingItem = z.infer<typeof ShoppingItem>;

/** Dokument plus seine Firestore-ID. */
export type WithId<T> = T & { id: string };

// ---------------------------------------------------------------------------
// Modul: Rezepte
//
// Vertrag: Jede Quelle (URL-Import, später n8n) liefert ein schema.org/Recipe als JSON-LD.
// Alles, was die App zusätzlich braucht, liegt unter dem eigenen Schlüssel `ext`.
// ---------------------------------------------------------------------------

export const HowToStep = z.object({
  '@type': z.literal('HowToStep'),
  text: z.string(),
});
export type HowToStep = z.infer<typeof HowToStep>;

export const SchemaOrgRecipe = z.object({
  '@context': z.string().optional(),
  '@type': z.literal('Recipe'),
  name: z.string(),
  description: z.string().optional(),
  /** URL */
  image: z.string().optional(),
  recipeYield: z.string().optional(),
  /** Gesamtzeit als ISO-8601-Dauer ("PT45M") */
  totalTime: z.string().optional(),
  /** Zutatenzeilen im Wortlaut ("2 Zehen Knoblauch"). Immer dieselben wie `ext.ingredients[].raw`. */
  recipeIngredient: z.array(z.string()),
  recipeInstructions: z.array(HowToStep),
  /** Quelle: die Adresse der Rezeptseite oder freier Text ("Kochbuch S. 84") */
  isBasedOn: z.string().optional(),
});
export type SchemaOrgRecipe = z.infer<typeof SchemaOrgRecipe>;

export const RecipeIngredientEntry = z.object({
  /** Zeile aus recipeIngredient */
  raw: z.string(),
  /** null nur im Entwurf, wenn noch nicht zugeordnet */
  ingredientId: z.string().nullable(),
  /** Vorschlag für neuen Katalog-Eintrag */
  suggestedName: z.string().optional(),
  /** Pro Basis-Portionen, in Basiseinheit (g, ml). */
  amount: z.number().positive().optional(),
  unit: Unit.optional(),
  /** Optional: in welchen Schritten gebraucht (Index in recipeInstructions). */
  stepIndices: z.array(z.number().int().nonnegative()).optional(),
});
export type RecipeIngredientEntry = z.infer<typeof RecipeIngredientEntry>;

export const RecipeExtension = z.object({
  /** Basis-Portionen, normalisiert aus recipeYield */
  servings: z.number().positive(),
  ingredients: z.array(RecipeIngredientEntry),
});
export type RecipeExtension = z.infer<typeof RecipeExtension>;

/** Gespeichertes Rezept: Alle Zutaten sind dem Katalog zugeordnet. */
export const Recipe = SchemaOrgRecipe.extend({
  ext: RecipeExtension.extend({
    ingredients: z.array(RecipeIngredientEntry.extend({ ingredientId: z.string() })),
  }),
  createdAt: timestamp,
});
export type Recipe = z.infer<typeof Recipe>;

export const RecipeDraftSource = z.discriminatedUnion('type', [
  z.object({ type: z.literal('url'), url: z.string() }),
  z.object({ type: z.literal('n8n'), input: z.enum(['image', 'text', 'url', 'search']) }),
]);
export type RecipeDraftSource = z.infer<typeof RecipeDraftSource>;

/** Alles, was von außen kommt, ist zuerst ein Entwurf und wird vor dem Speichern geprüft. */
export const RecipeDraft = z.object({
  recipe: SchemaOrgRecipe.extend({ ext: RecipeExtension }),
  source: RecipeDraftSource,
  status: z.enum(['pending', 'accepted', 'discarded']),
  createdAt: timestamp,
});
export type RecipeDraft = z.infer<typeof RecipeDraft>;

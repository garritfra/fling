/**
 * Data model of the household app, the single source of truth.
 *
 * All documents live under `households/{householdId}/` (exceptions: `invites/{code}`, `sharedRecipes/{id}`,
 * `listLinks/{token}`, `feedback/{id}`).
 * Firestore timestamps are checked structurally so that the schema stays independent of the
 * Firebase SDK (app, tests, later n8n).
 */
import { z } from 'zod';

/** Anything that looks like a Firestore timestamp. */
export interface TimestampLike {
  toMillis(): number;
}
export const timestamp = z.custom<TimestampLike>(
  (v) => typeof v === 'object' && v !== null && typeof (v as TimestampLike).toMillis === 'function',
  { message: 'Expected a timestamp' },
);

/**
 * For documents the app writes back as a whole (editing a recipe, "Undo"). The web app is usually newer than the
 * installed ones, so a document can have fields this version does not know. They are kept instead of being lost
 * on the next save. The type stays the same, because no code may rely on them.
 */
function stored<S extends z.ZodRawShape>(schema: z.ZodObject<S>): z.ZodObject<S> {
  return schema.loose() as unknown as z.ZodObject<S>;
}

// ---------------------------------------------------------------------------
// Units. The identifiers are stored in Firestore, their labels are translated in `src/i18n`.
// ---------------------------------------------------------------------------

export const units = ['g', 'kg', 'ml', 'l', 'stk', 'bund', 'dose', 'packung', 'el', 'tl', 'prise'] as const;
export const Unit = z.enum(units);
export type Unit = z.infer<typeof Unit>;

// ---------------------------------------------------------------------------
// Core: household, people, invitations
// ---------------------------------------------------------------------------

export const Household = z.object({
  name: z.string(),
  /** Access, the basis of the security rules. */
  memberUids: z.array(z.string()),
  /** Who may remove members and appoint admins. Read it with `adminsOf`, it can be missing or outdated. */
  adminUids: z.array(z.string()).optional(),
  /** e.g. ['shopping'] */
  activeModules: z.array(z.string()),
  /** Starter labels and list are created, existing items are migrated to labels. */
  labelsSeeded: z.boolean().optional(),
  /** Invitation code last used to join (required by the rules when joining). */
  inviteCode: z.string().optional(),
  /** Soft delete when the last member leaves. */
  deletedAt: timestamp.optional(),
  createdAt: timestamp,
});
export type Household = z.infer<typeof Household>;

export const Person = z.object({
  displayName: z.string(),
  /** Linked account; missing for guests without the app. */
  uid: z.string().optional(),
  /** Soft delete of a guest: their entries keep their name. */
  removedAt: timestamp.optional(),
});
export type Person = z.infer<typeof Person>;

/** The ID is either a short code to type in or the long token of a link. */
export const Invite = z.object({
  householdId: z.string(),
  /** uid */
  createdBy: z.string(),
  expiresAt: timestamp,
  usedAt: timestamp.optional(),
  /** Link and code of the same invitation refer to each other: using one uses up both. */
  pair: z.string().optional(),
  /** Only for links: what the invitation says before someone joins. */
  householdName: z.string().optional(),
  inviterName: z.string().optional(),
});
export type Invite = z.infer<typeof Invite>;

// ---------------------------------------------------------------------------
// Feedback to the developers. The app only writes it, see `firestore.rules`.
// ---------------------------------------------------------------------------

export const Feedback = z.object({
  /**
   * `message` from the settings, `crash` from the crash screen, `import` for a page no recipe could be read from,
   * `report` from the public page of a shared recipe (only written by the Cloud Functions).
   */
  type: z.enum(['message', 'crash', 'import', 'report']),
  /** What the user wrote. */
  text: z.string().optional(),
  /** The page, for `import` and `report`. */
  url: z.string().optional(),
  /** What went wrong, for `crash` and `import`. */
  error: z.string().optional(),
  /** Both only if the user allows a reply, otherwise feedback is anonymous. */
  uid: z.string().optional(),
  email: z.string().optional(),
  /** e.g. "Fling 1.3.0 (production), embedded build" */
  app: z.string(),
  /** e.g. "Google Pixel 7, Android 17" */
  device: z.string().optional(),
  createdAt: timestamp,
});
export type Feedback = z.infer<typeof Feedback>;

// ---------------------------------------------------------------------------
// Catalog (shared by all modules): items, labels, lists
//
// The UI calls the entries "items": the catalog contains everything you can buy, not only food.
// In the code and in Firestore they are `Ingredient` / `ingredients`.
// ---------------------------------------------------------------------------

/** Can be created, renamed and deleted freely. Labels have no hidden behavior. */
export const Label = stored(
  z.object({
    name: z.string(),
    createdAt: timestamp,
  }),
);
export type Label = z.infer<typeof Label>;

/**
 * A view of everything the household needs: an ordered selection of labels. The UI calls it a "shop"; the lists
 * the user creates there are `Checklist`s.
 * `lists/all` is built in and always contains all labels; there, `labelIds` only sets the order.
 */
export const List = stored(
  z.object({
    name: z.string(),
    /** Labels of this list in walking order. */
    labelIds: z.array(z.string()),
    /** Place among the household's own lists. Missing until they are sorted by hand for the first time. */
    position: z.number().optional(),
    createdAt: timestamp,
  }),
);
export type List = z.infer<typeof List>;

export const Ingredient = stored(
  z.object({
    name: z.string(),
    /** lowercase, trimmed, for matching */
    nameNormalized: z.string(),
    /** normalized */
    aliases: z.array(z.string()),
    /** Any number; empty means "No label". */
    labelIds: z.array(z.string()).default([]),
    defaultUnit: Unit.optional(),
    /** Pantry: always at home. Deselected in the review step before the shopping list. */
    pantryStaple: z.boolean(),
  }),
);
export type Ingredient = z.infer<typeof Ingredient>;

// ---------------------------------------------------------------------------
// Module: shopping list
// ---------------------------------------------------------------------------

export const ShoppingSource = z.discriminatedUnion('type', [
  stored(z.object({ type: z.literal('manual') })),
  /** Added directly from a recipe, without a meal plan. */
  stored(z.object({ type: z.literal('recipe'), recipeId: z.string() })),
  stored(z.object({ type: z.literal('mealPlan'), mealPlanEntryId: z.string(), recipeId: z.string() })),
]);
export type ShoppingSource = z.infer<typeof ShoppingSource>;

export const ShoppingItem = stored(
  z.object({
    ingredientId: z.string(),
    /** In the base unit (g, ml); optional ("bread" without an amount is valid). */
    amount: z.number().positive().optional(),
    unit: Unit.optional(),
    source: ShoppingSource,
    checkedAt: timestamp.nullable().optional(),
    /** personId */
    checkedBy: z.string().optional(),
    createdAt: timestamp,
    /** personId */
    createdBy: z.string(),
    /** Brought back with "Undo", so it is not new to the others. */
    restored: z.boolean().optional(),
  }),
);
export type ShoppingItem = z.infer<typeof ShoppingItem>;

// ---------------------------------------------------------------------------
// Module: checklists
//
// Lists that are not for shopping, e.g. to-dos or packing lists. Entries are plain text and have nothing to do with
// the catalog. In the UI, they are simply "lists".
// ---------------------------------------------------------------------------

/** A device or account that got to a shared list with its link. It keeps its name after leaving, for the entries. */
export const ListGuest = stored(
  z.object({
    /** Who it is in the entries: the uid they first joined with. Without an account, several devices can be one guest. */
    id: z.string(),
    name: z.string(),
    /** Without one, the guest only gave a name. */
    account: z.boolean(),
    /** The token they came with, to recognize them when they open the same link again. */
    link: z.string(),
    /** Only while a guest without an account signs in: lets their account take over the place (`from`, `key`). */
    handover: z.string().optional(),
    from: z.string().optional(),
    key: z.string().optional(),
  }),
);
export type ListGuest = z.infer<typeof ListGuest>;

/** Everything about sharing a list with people outside of the household. Guests can read it. */
export const ListShare = stored(
  z.object({
    /** For the guests: where the list and its entries are. */
    householdId: z.string(),
    /** personId */
    sharedBy: z.string(),
    /** `listLinks/{link}`. Whoever opens it can join. Missing while it is turned off. */
    link: z.string().optional(),
    /** Names of the household's members by personId. Guests cannot read `people`. */
    members: z.record(z.string(), z.string()),
    /** By uid, also those who have left. */
    guests: z.record(z.string(), ListGuest),
    /** Who has access, the basis of the security rules. */
    guestUids: z.array(z.string()),
  }),
);
export type ListShare = z.infer<typeof ListShare>;

export const Checklist = stored(
  z.object({
    name: z.string(),
    /** Stays after sharing has ended, because entries of guests keep their names. */
    share: ListShare.optional(),
    createdAt: timestamp,
  }),
);
export type Checklist = z.infer<typeof Checklist>;

export const ChecklistItem = stored(
  z.object({
    checklistId: z.string(),
    /** As typed: neither amounts nor items are recognized. */
    text: z.string(),
    checkedAt: timestamp.nullable().optional(),
    /** personId, or the id of a `ListGuest` */
    checkedBy: z.string().optional(),
    createdAt: timestamp,
    /** personId, or the id of a `ListGuest` */
    createdBy: z.string(),
    /** Brought back with "Undo", so it is not new to the others. */
    restored: z.boolean().optional(),
  }),
);
export type ChecklistItem = z.infer<typeof ChecklistItem>;

/**
 * `listLinks/{token}`: what the link of a list says before someone joins. Anyone who has it can read it, as long as
 * the list names this link.
 */
export const ListLink = z.object({
  householdId: z.string(),
  checklistId: z.string(),
  listName: z.string(),
  inviterName: z.string(),
  /** Those without an account, to choose oneself on another device. Kept up to date by a Cloud Function. */
  guests: z.array(z.object({ id: z.string(), name: z.string() })).default([]),
});
export type ListLink = z.infer<typeof ListLink>;

// ---------------------------------------------------------------------------
// Module: meal plan
//
// Only what someone decided is stored. How often a dish comes back, its season and whether it was
// cooked are computed from the dates of the entries.
// ---------------------------------------------------------------------------

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** One thing on one day: a recipe, a free line or the leftovers of another entry. */
export const MealPlanEntry = stored(
  z.object({
    /** 'YYYY-MM-DD'. Once the day has passed, a recipe on it counts as cooked. */
    date: dateKey,
    recipeId: z.string().optional(),
    /** Free text without a recipe ("Order pizza"). Never creates shopping list entries. */
    title: z.string().optional(),
    /** Leftovers of this entry, which is cooked for both days. */
    leftoverOf: z.string().optional(),
    /** Fling chose the dish. A suggestion may be replaced when the day changes, a dish someone chose stays. */
    suggested: z.boolean().optional(),
    /** Its ingredients went through the review step to the shopping list. */
    shoppedAt: timestamp.optional(),
    /** The servings it was shopped for. Without it, the people of its days count. */
    servings: z.number().positive().optional(),
    createdAt: timestamp,
    /** personId */
    createdBy: z.string(),
  }),
);
export type MealPlanEntry = z.infer<typeof MealPlanEntry>;

/** What is different about a day. The ID is the date ('YYYY-MM-DD'); most days have no document. */
export const MealPlanDay = stored(
  z.object({
    /** How many eat, if not the whole household. */
    people: z.number().int().positive().optional(),
    /** Only dishes that are ready quickly, or leftovers. */
    littleTime: z.boolean().optional(),
    /** Away or eating out: no dish is suggested. */
    noMeal: z.boolean().optional(),
  }),
);
export type MealPlanDay = z.infer<typeof MealPlanDay>;

/** What the household said about a recipe in the plan. The ID is the recipe's; most recipes have no document. */
export const MealPlanRecipe = stored(
  z.object({
    /** Reheats well: it can be cooked for two days. Set by using "Also for the next day". */
    keeps: z.boolean().optional(),
    /** Months (1-12) in which it is not suggested. Without it, the months it was cooked in decide. */
    restMonths: z.array(z.number().int().min(1).max(12)).optional(),
    /** Days between two suggestions. Without it, the usual gap between two cookings decides. */
    everyDays: z.number().int().positive().optional(),
    /** Never suggested, but it can still be planned by hand. */
    never: z.boolean().optional(),
  }),
);
export type MealPlanRecipe = z.infer<typeof MealPlanRecipe>;

/** A document plus its Firestore ID. */
export type WithId<T> = T & { id: string };

// ---------------------------------------------------------------------------
// Module: recipes
//
// Contract: every source (URL import, later n8n) delivers a schema.org/Recipe as JSON-LD.
// Everything else the app needs lives under its own key `ext`.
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
  /** Total time as an ISO 8601 duration ("PT45M") */
  totalTime: z.string().optional(),
  /** Ingredient lines verbatim ("2 cloves of garlic"). Always the same as `ext.ingredients[].raw`. */
  recipeIngredient: z.array(z.string()),
  recipeInstructions: z.array(HowToStep),
  /** Source: the address of the recipe page or free text ("Cookbook p. 84") */
  isBasedOn: z.string().optional(),
});
export type SchemaOrgRecipe = z.infer<typeof SchemaOrgRecipe>;

export const RecipeIngredientEntry = z.object({
  /** Line from recipeIngredient */
  raw: z.string(),
  /** null only in a draft, while not assigned yet */
  ingredientId: z.string().nullable(),
  /** Suggestion for a new catalog entry */
  suggestedName: z.string().optional(),
  /** For the base servings, in the base unit (g, ml). */
  amount: z.number().positive().optional(),
  unit: Unit.optional(),
  /** Optional: the steps it is needed in (index in recipeInstructions). */
  stepIndices: z.array(z.number().int().nonnegative()).optional(),
});
export type RecipeIngredientEntry = z.infer<typeof RecipeIngredientEntry>;

export const RecipeExtension = z.object({
  /** Base servings, normalized from recipeYield */
  servings: z.number().positive(),
  ingredients: z.array(RecipeIngredientEntry),
});
export type RecipeExtension = z.infer<typeof RecipeExtension>;

/** The public link of a recipe. As long as the recipe has it, `sharedRecipes/{id}` can be read by anyone. */
export const RecipeShare = stored(
  z.object({
    id: z.string(),
    /** When the page was last updated. */
    sharedAt: timestamp,
    /** personId */
    sharedBy: z.string(),
  }),
);
export type RecipeShare = z.infer<typeof RecipeShare>;

/** Saved recipe: all ingredients are assigned to the catalog. */
export const Recipe = stored(
  SchemaOrgRecipe.extend({
    recipeInstructions: z.array(stored(HowToStep)),
    ext: stored(
      RecipeExtension.extend({
        ingredients: z.array(stored(RecipeIngredientEntry.extend({ ingredientId: z.string() }))),
      }),
    ),
    share: RecipeShare.optional(),
    /** Saved from a shared link. Only counted, see `stats` in the specification. */
    fromLink: z.boolean().optional(),
    createdAt: timestamp,
  }),
);
export type Recipe = z.infer<typeof Recipe>;

/**
 * What the public page of a recipe shows, as it was when it was shared. Anyone with the link can read
 * it, so it must not say anything about the household. Who it belongs to is in `SharedRecipeOwner`.
 */
export const SharedRecipe = z.object({
  name: z.string(),
  description: z.string().optional(),
  /** As in `SchemaOrgRecipe` */
  totalTime: z.string().optional(),
  servings: z.number().positive(),
  /** Lines as written */
  ingredients: z.array(z.string()),
  /** Empty for recipes from another website: `source` leads to them. */
  steps: z.array(z.string()),
  source: z.string().optional(),
  /** Language of the units, that of the app when the recipe was shared. */
  language: z.enum(['en', 'de']),
});
export type SharedRecipe = z.infer<typeof SharedRecipe>;

/** `sharedRecipes/{id}/private/owner`: only for members of the household. */
export const SharedRecipeOwner = z.object({
  householdId: z.string(),
  recipeId: z.string(),
});
export type SharedRecipeOwner = z.infer<typeof SharedRecipeOwner>;

export const RecipeDraftSource = z.discriminatedUnion('type', [
  z.object({ type: z.literal('url'), url: z.string() }),
  /** Pasted text or a chosen file. */
  z.object({ type: z.literal('file'), name: z.string().optional() }),
  z.object({ type: z.literal('n8n'), input: z.enum(['image', 'text', 'url', 'search']) }),
]);
export type RecipeDraftSource = z.infer<typeof RecipeDraftSource>;

/** Everything that comes from outside starts as a draft and is reviewed before it is saved. */
export const RecipeDraft = z.object({
  recipe: SchemaOrgRecipe.extend({ ext: RecipeExtension }),
  source: RecipeDraftSource,
  /** What the source contains but Fling has no field for (tags, headings of groups). Shown in the review. */
  leftOut: z.object({ tags: z.array(z.string()), headings: z.array(z.string()) }).optional(),
  status: z.enum(['pending', 'accepted', 'discarded']),
  createdAt: timestamp,
});
export type RecipeDraft = z.infer<typeof RecipeDraft>;

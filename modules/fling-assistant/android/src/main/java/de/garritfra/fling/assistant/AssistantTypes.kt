package de.garritfra.fling.assistant

import androidx.appfunctions.AppFunctionSerializable

@AppFunctionSerializable(isDescribedByKDoc = true)
data class ShoppingEntry(
  /** ID of the item, as used by checkOffShoppingItems. */
  val id: String,
  /** Name of the item, for example "Milk". */
  val name: String,
  /** Amount with its unit, for example "2 l". Missing if no amount was given. */
  val amount: String?,
  /** What to look out for when buying it, for example "lactose-free". Missing if there is no note. */
  val note: String?,
  /** Labels the household sorts the item under, for example "Dairy". */
  val labels: List<String>,
)

@AppFunctionSerializable(isDescribedByKDoc = true)
data class ShoppingEntries(
  /** Name of the household the shopping list belongs to. */
  val household: String,
  /** The items. */
  val items: List<ShoppingEntry>,
)

@AppFunctionSerializable(isDescribedByKDoc = true)
data class RecipeSummary(
  /** ID of the recipe, as used by getRecipe and addRecipeToShoppingList. */
  val id: String,
  /** Name of the recipe. */
  val name: String,
  /** Number of servings the recipe is written for. */
  val servings: Double,
  /** Total time in minutes. Missing if unknown. */
  val totalMinutes: Int?,
)

@AppFunctionSerializable(isDescribedByKDoc = true)
data class RecipeSearchResult(
  /** Matching recipes in alphabetical order, at most 30. */
  val recipes: List<RecipeSummary>,
  /** Number of all matching recipes, including those left out of the result. */
  val total: Int,
)

@AppFunctionSerializable(isDescribedByKDoc = true)
data class RecipeDetails(
  /** ID of the recipe. */
  val id: String,
  /** Name of the recipe. */
  val name: String,
  /** Number of servings the ingredient amounts are for. */
  val servings: Double,
  /** Total time in minutes. Missing if unknown. */
  val totalMinutes: Int?,
  /** Description or note. Missing if there is none. */
  val description: String?,
  /** Ingredient lines with amounts, for example "200 g flour". */
  val ingredients: List<String>,
  /** Preparation steps in order. */
  val steps: List<String>,
)

@AppFunctionSerializable(isDescribedByKDoc = true)
data class RecipeShoppingResult(
  /** Name of the recipe. */
  val recipe: String,
  /** Number of servings the added amounts are for. */
  val servings: Double,
  /** Ingredients that were added to the shopping list. */
  val added: List<ShoppingEntry>,
  /** Names of ingredients that were not added because the household always has them at home. */
  val skippedPantryItems: List<String>,
)

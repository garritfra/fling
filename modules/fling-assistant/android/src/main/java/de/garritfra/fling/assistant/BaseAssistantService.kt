package de.garritfra.fling.assistant

import androidx.annotation.RequiresApi
import androidx.appfunctions.AppFunctionDeclaration
import androidx.appfunctions.AppFunctionService
import androidx.appfunctions.AppFunctionServiceEntryPoint
import org.json.JSONArray
import org.json.JSONObject

/**
 * What assistants such as Gemini can do in Pudding (Android 16 and later). The comments on the
 * functions are part of the interface: assistants read them to choose a function.
 *
 * Nothing is decided here. The logic is in `src/assistant/actions.ts`, shared with the app.
 */
@RequiresApi(36)
@AppFunctionServiceEntryPoint(
  serviceName = "FlingAssistantService",
  appFunctionXmlFileName = "fling_assistant_service",
)
abstract class BaseAssistantService : AppFunctionService() {
  /**
   * Adds one or more items to the household's shopping list. Items that are already on the list are
   * added again and their amounts are summed up.
   *
   * @param items The items, one per entry, each with an optional amount in front of the name and an
   *   optional note in parentheses after it, for example "Milk", "2 l milk", "3 eggs" or
   *   "2 avocados (ripe)". At least one is required.
   * @return The added items.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun addShoppingItems(items: List<String>): ShoppingEntries =
    run("addShoppingItems", "items" to JSONArray(items)).toShoppingEntries()

  /**
   * Gets the open items on the household's shopping list. Items that are checked off are not included.
   *
   * @return The open items in alphabetical order.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun getShoppingList(): ShoppingEntries = run("getShoppingList").toShoppingEntries()

  /**
   * Checks off items on the household's shopping list, for example because they were bought.
   *
   * @param itemIds IDs of open items, from getShoppingList. At least one is required.
   * @return The items that were checked off.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun checkOffShoppingItems(itemIds: List<String>): ShoppingEntries =
    run("checkOffShoppingItems", "itemIds" to JSONArray(itemIds)).toShoppingEntries()

  /**
   * Searches the household's saved recipes by name or ingredient.
   *
   * @param query Part of a recipe name or an ingredient, for example "lentils". All recipes match if
   *   it is missing.
   * @return The matching recipes.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun searchRecipes(query: String? = null): RecipeSearchResult {
    val result = run("searchRecipes", "query" to query)
    return RecipeSearchResult(
      recipes = result.getJSONArray("recipes").objects().map {
        RecipeSummary(it.getString("id"), it.getString("name"), it.getDouble("servings"), it.intOrNull("totalMinutes"))
      },
      total = result.getInt("total"),
    )
  }

  /**
   * Gets a saved recipe with its ingredients and preparation steps.
   *
   * @param recipeId ID of the recipe, from searchRecipes.
   * @return The recipe.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun getRecipe(recipeId: String): RecipeDetails {
    val recipe = run("getRecipe", "recipeId" to recipeId)
    return RecipeDetails(
      id = recipe.getString("id"),
      name = recipe.getString("name"),
      servings = recipe.getDouble("servings"),
      totalMinutes = recipe.intOrNull("totalMinutes"),
      description = recipe.stringOrNull("description"),
      ingredients = recipe.getJSONArray("ingredients").strings(),
      steps = recipe.getJSONArray("steps").strings(),
    )
  }

  /**
   * Adds the ingredients of a saved recipe to the household's shopping list. Pantry items, which the
   * household always has at home, are left out.
   *
   * @param recipeId ID of the recipe, from searchRecipes.
   * @param servings Number of servings to buy for. The servings of the recipe apply if it is missing.
   * @return The added ingredients and the pantry items that were left out.
   */
  @AppFunctionDeclaration(isDescribedByKDoc = true)
  suspend fun addRecipeToShoppingList(recipeId: String, servings: Int? = null): RecipeShoppingResult {
    val result = run("addRecipeToShoppingList", "recipeId" to recipeId, "servings" to servings)
    return RecipeShoppingResult(
      recipe = result.getString("recipe"),
      servings = result.getDouble("servings"),
      added = result.getJSONArray("added").toEntries(),
      skippedPantryItems = result.getJSONArray("skippedPantryItems").strings(),
    )
  }

  private suspend fun run(action: String, vararg params: Pair<String, Any?>): JSONObject =
    // JSONObject leaves out keys whose value is null.
    AssistantTasks.run(this, action, JSONObject().apply { params.forEach { (key, value) -> put(key, value) } })
}

private fun JSONObject.toShoppingEntries() =
  ShoppingEntries(household = getString("household"), items = getJSONArray("items").toEntries())

private fun JSONArray.toEntries(): List<ShoppingEntry> = objects().map {
  ShoppingEntry(
    id = it.getString("id"),
    name = it.getString("name"),
    amount = it.stringOrNull("amount"),
    note = it.stringOrNull("note"),
    labels = it.getJSONArray("labels").strings(),
  )
}

private fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

private fun JSONArray.strings(): List<String> = List(length()) { getString(it) }

private fun JSONObject.stringOrNull(key: String): String? = if (isNull(key)) null else getString(key)

private fun JSONObject.intOrNull(key: String): Int? = if (isNull(key)) null else getInt(key)

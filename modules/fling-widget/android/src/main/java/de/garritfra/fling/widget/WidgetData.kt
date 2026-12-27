package de.garritfra.fling.widget

import org.json.JSONArray
import org.json.JSONObject

/** What the widget shows. Created by `src/widget/data.ts`, which describes the fields. */
internal data class WidgetData(
  val householdId: String,
  val lists: List<WidgetList>,
  val switchList: String,
  val add: String,
  /** Contains `{name}`. */
  val added: String,
) {
  /** The shopping list if the widget has not been set to a list, or if it does not exist (in this household). */
  fun list(id: String?): WidgetList = lists.find { it.id == id } ?: lists.first()

  companion object {
    fun parse(json: JSONObject): WidgetData {
      val texts = json.getJSONObject("texts")
      return WidgetData(
        householdId = json.getString("householdId"),
        lists = json.getJSONArray("lists").objects().map(WidgetList::parse),
        switchList = texts.getString("switchList"),
        add = texts.getString("add"),
        added = texts.getString("added"),
      )
    }
  }
}

internal data class WidgetList(
  val id: String,
  val name: String,
  val addTitle: String,
  val addHint: String,
  val path: String,
  val entries: List<WidgetEntry>,
  val note: String?,
) {
  companion object {
    fun parse(json: JSONObject) = WidgetList(
      id = json.getString("id"),
      name = json.getString("name"),
      addTitle = json.getString("addTitle"),
      addHint = json.getString("addHint"),
      path = json.getString("path"),
      entries = json.getJSONArray("entries").objects().map {
        WidgetEntry(it.getString("id"), it.getString("text"), it.stringOrNull("amount"))
      },
      note = json.stringOrNull("note"),
    )
  }
}

internal data class WidgetEntry(val id: String, val text: String, val amount: String?)

internal fun JSONArray.objects(): List<JSONObject> = List(length()) { getJSONObject(it) }

internal fun JSONObject.stringOrNull(key: String): String? = if (isNull(key)) null else getString(key)

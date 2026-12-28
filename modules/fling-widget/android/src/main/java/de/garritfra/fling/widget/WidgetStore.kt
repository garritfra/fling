package de.garritfra.fling.widget

import android.content.Context
import androidx.core.content.edit
import org.json.JSONArray
import org.json.JSONObject
import java.security.SecureRandom

/** Something done in the widget that the app does not know about yet. */
internal data class Change(
  val householdId: String,
  val listId: String,
  /** Of the entry that was checked off, or the one that the new entry gets. */
  val id: String,
  /** Only for a new entry. */
  val text: String? = null,
  /** The app is working on it, so it can no longer be undone. */
  val sending: Boolean = false,
)

/** What the widget remembers on this device: what it shows, what was done in it, and which list each widget is set to. */
internal class WidgetStore(context: Context) {
  private val prefs = context.applicationContext.getSharedPreferences("fling_widget", Context.MODE_PRIVATE)

  /** `null` if nobody is signed in or the app has not been opened yet. */
  val data: WidgetData?
    get() = prefs.getString(DATA, null)?.let { WidgetData.parse(JSONObject(it)) }

  val changes: List<Change>
    get() = JSONArray(prefs.getString(CHANGES, "[]")).objects().map {
      Change(
        householdId = it.getString("householdId"),
        listId = it.getString("listId"),
        id = it.getString("id"),
        text = it.stringOrNull("text"),
        sending = it.getBoolean("sending"),
      )
    }

  /** JSON of `WidgetData`. An empty object deletes everything about the user. */
  fun save(json: String) = synchronized(lock) {
    val empty = JSONObject(json).length() == 0
    prefs.edit(commit = true) {
      if (empty) remove(DATA).remove(CHANGES) else putString(DATA, json)
    }
  }

  /** Checks an entry off, or takes that back as long as the app has not been told. */
  fun check(listId: String, id: String, checked: Boolean) = change { changes ->
    val householdId = data?.householdId ?: return@change changes
    val (same, others) = changes.partition { it.text == null && it.listId == listId && it.id == id }
    when {
      same.any { it.sending } -> changes
      checked -> others + Change(householdId, listId, id)
      else -> others
    }
  }

  fun add(listId: String, text: String) = change { changes ->
    val householdId = data?.householdId ?: return@change changes
    changes + Change(householdId, listId, newId(), text)
  }

  fun startSending(): List<Change> {
    change { changes -> changes.map { it.copy(sending = true) } }
    return changes
  }

  fun finishSending(sent: List<Change>, success: Boolean) = change { changes ->
    if (success) changes - sent.toSet() else changes.map { it.copy(sending = false) }
  }

  /** Shows entries as open again that could not be checked off. New entries stay, nobody should have to type them again. */
  fun giveUpChecks() = change { changes -> changes.filter { it.text != null } }

  fun listId(widgetId: Int): String? = prefs.getString(LIST + widgetId, null)

  fun setListId(widgetId: Int, listId: String) = prefs.edit { putString(LIST + widgetId, listId) }

  fun forgetWidgets(widgetIds: IntArray) = prefs.edit { widgetIds.forEach { remove(LIST + it) } }

  private fun change(update: (List<Change>) -> List<Change>) = synchronized(lock) {
    val json = JSONArray(
      update(changes).map {
        // JSONObject leaves out keys whose value is null.
        JSONObject()
          .put("householdId", it.householdId)
          .put("listId", it.listId)
          .put("id", it.id)
          .put("text", it.text)
          .put("sending", it.sending)
      },
    )
    prefs.edit(commit = true) { putString(CHANGES, json.toString()) }
  }

  /** Like the IDs that Firestore creates. */
  private fun newId(): String {
    val random = SecureRandom()
    return String(CharArray(20) { ID_CHARS[random.nextInt(ID_CHARS.length)] })
  }

  private companion object {
    const val DATA = "data"
    const val CHANGES = "changes"
    const val LIST = "list:"
    const val ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

    /** Taps, the app and the worker write from different threads. */
    val lock = Any()
  }
}

package de.garritfra.fling.widget

import android.app.Activity
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.text.SpannableString
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import androidx.core.widget.RemoteViewsCompat

/** Draws the widget from what is stored. */
internal class WidgetViews(private val context: Context, store: WidgetStore) {
  private val data = store.data
  private val changes = store.changes
  private val listIds = store::listId

  /** The launcher applies this to what it already shows. So both states have to set everything they differ in. */
  fun create(widgetId: Int): RemoteViews {
    val views = RemoteViews(context.packageName, R.layout.fling_widget)
    val signedIn = data != null
    views.setTextViewCompoundDrawablesRelative(R.id.fling_widget_title, 0, 0, if (signedIn) R.drawable.fling_widget_arrow else 0, 0)
    views.setViewVisibility(R.id.fling_widget_add, if (signedIn) View.VISIBLE else View.GONE)
    if (data == null) {
      val openApp = activity(widgetId, appIntent(context, "/"))
      views.setTextViewText(R.id.fling_widget_title, "Pudding")
      views.setContentDescription(R.id.fling_widget_header, "Pudding")
      views.setOnClickPendingIntent(R.id.fling_widget_header, openApp)
      views.setTextViewText(R.id.fling_widget_empty, context.getString(R.string.fling_widget_open_app))
      views.setViewVisibility(R.id.fling_widget_empty, View.VISIBLE)
      views.setViewVisibility(R.id.fling_widget_list, View.GONE)
      views.setOnClickPendingIntent(android.R.id.background, openApp)
      return views
    }

    val list = data.list(listIds(widgetId))
    views.setTextViewText(R.id.fling_widget_title, list.name)
    views.setContentDescription(R.id.fling_widget_header, "${list.name}, ${data.switchList}")
    views.setOnClickPendingIntent(R.id.fling_widget_header, activity(widgetId, sheet<PickListActivity>(widgetId)))
    views.setContentDescription(R.id.fling_widget_add, data.add)
    views.setOnClickPendingIntent(R.id.fling_widget_add, activity(widgetId, sheet<AddActivity>(widgetId)))
    views.setOnClickPendingIntent(android.R.id.background, activity(widgetId, appIntent(context, list.path)))

    views.setTextViewText(R.id.fling_widget_empty, list.note.orEmpty())
    views.setEmptyView(R.id.fling_widget_list, R.id.fling_widget_empty)
    // The rows only fill in what was tapped, hence mutable.
    val tapped = Intent(context, RowActivity::class.java).setData(Uri.parse("widget:$widgetId"))
    views.setPendingIntentTemplate(R.id.fling_widget_list, activity(widgetId, tapped, mutable = true))
    RemoteViewsCompat.setRemoteAdapter(context, views, widgetId, R.id.fling_widget_list, rows(list))
    return views
  }

  private fun rows(list: WidgetList): RemoteViewsCompat.RemoteCollectionItems {
    val own = changes.filter { it.listId == list.id && it.householdId == data?.householdId }
    val checks = own.filter { it.text == null }.associateBy { it.id }
    val known = list.entries.mapTo(HashSet()) { it.id }
    val rows = RemoteViewsCompat.RemoteCollectionItems.Builder().setHasStableIds(true).setViewTypeCount(2)
    // The latest first, as in the app.
    own.filter { it.text != null && it.id !in known }.asReversed().forEach { rows.addItem(it.id.stableId(), addedRow(it.text.orEmpty())) }
    list.entries.forEach { rows.addItem(it.id.stableId(), row(list, it, checks[it.id])) }
    if (list.entries.isNotEmpty() && list.note != null) rows.addItem(-1, noteRow(list.note))
    return rows.build()
  }

  private fun row(list: WidgetList, entry: WidgetEntry, check: Change?): RemoteViews {
    val checked = check != null
    return textRow(entry.text, entry.amount, checked).apply {
      setContentDescription(R.id.fling_widget_check, entry.text)
      setBoolean(R.id.fling_widget_check, "setEnabled", check?.sending != true)
      val tap = Intent().putExtra(RowActivity.LIST_ID, list.id).putExtra(RowActivity.ENTRY_ID, entry.id)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        // A real checkbox reacts to the tap itself, even if the app has to start first.
        setCompoundButtonChecked(R.id.fling_widget_check, checked)
        setOnCheckedChangeResponse(R.id.fling_widget_check, RemoteViews.RemoteResponse.fromFillInIntent(tap))
      } else {
        setImageViewResource(R.id.fling_widget_check, if (checked) R.drawable.fling_widget_checked else R.drawable.fling_widget_unchecked)
        setOnClickFillInIntent(R.id.fling_widget_check, Intent(tap).putExtra(RowActivity.CHECKED, !checked))
      }
      setOnClickFillInIntent(R.id.fling_widget_open, Intent().putExtra(RowActivity.PATH, list.path))
    }
  }

  /** Until the app knows a new entry, it can not be checked off. */
  private fun addedRow(text: String) = textRow(text, null, muted = false).apply {
    setBoolean(R.id.fling_widget_check, "setEnabled", false)
  }

  private fun noteRow(text: String) = RemoteViews(context.packageName, R.layout.fling_widget_note).apply {
    setTextViewText(R.id.fling_widget_note, text)
  }

  private fun textRow(text: String, amount: String?, muted: Boolean) = RemoteViews(context.packageName, R.layout.fling_widget_row).apply {
    val shown = if (muted) SpannableString(text).apply { setSpan(StrikethroughSpan(), 0, length, 0) } else text
    setTextViewText(R.id.fling_widget_text, shown)
    setThemedTextColor(R.id.fling_widget_text, if (muted) R.color.fling_widget_muted else R.color.fling_widget_text)
    setTextViewText(R.id.fling_widget_amount, amount.orEmpty())
    setViewVisibility(R.id.fling_widget_amount, if (amount == null) View.GONE else View.VISIBLE)
  }

  /** On Android 12 and later, the color changes along with the theme of the system. */
  private fun RemoteViews.setThemedTextColor(viewId: Int, color: Int) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      setColor(viewId, "setTextColor", color)
    } else {
      setTextColor(viewId, ContextCompat.getColor(context, color))
    }
  }

  private inline fun <reified T : Activity> sheet(widgetId: Int) =
    Intent(context, T::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

  private fun activity(widgetId: Int, intent: Intent, mutable: Boolean = false): PendingIntent {
    val mutability = when {
      !mutable -> PendingIntent.FLAG_IMMUTABLE
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> PendingIntent.FLAG_MUTABLE
      else -> 0
    }
    return PendingIntent.getActivity(context, widgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT or mutability)
  }

  private fun String.stableId() = fold(1125899906842597L) { hash, char -> 31 * hash + char.code }
}

/** Opens an address in the app, like a link. */
internal fun appIntent(context: Context, path: String): Intent =
  Intent(Intent.ACTION_VIEW, Uri.parse("fling://${path.removePrefix("/")}"))
    .setPackage(context.packageName)
    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

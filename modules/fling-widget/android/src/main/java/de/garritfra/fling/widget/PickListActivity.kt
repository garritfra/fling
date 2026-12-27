package de.garritfra.fling.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.widget.ArrayAdapter
import android.widget.ListView
import android.widget.TextView

/** Sets a widget to a list. Opened from its title, or from the settings of the widget in the launcher. */
class PickListActivity : SheetActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    // Whoever closes this while adding a widget gets the shopping list.
    setResult(Activity.RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
    // A good moment to fetch what others have changed.
    SyncWorker.sync(this)
  }

  override fun show(data: WidgetData) {
    setContentView(R.layout.fling_widget_pick_sheet)
    findViewById<TextView>(R.id.fling_widget_sheet_title).text = data.switchList
    val current = data.list(store.listId(widgetId))
    findViewById<ListView>(R.id.fling_widget_lists).apply {
      adapter = ArrayAdapter(this@PickListActivity, R.layout.fling_widget_pick_row, data.lists.map { it.name })
      setItemChecked(data.lists.indexOf(current), true)
      setOnItemClickListener { _, _, position, _ ->
        store.setListId(widgetId, data.lists[position].id)
        ListWidget.update(this@PickListActivity)
        finish()
      }
    }
  }
}

package de.garritfra.fling.widget

import android.app.Activity
import android.os.Bundle
import android.widget.RemoteViews

/**
 * Receives the taps on the rows and shows nothing. All rows share one intent, and only an activity can do both: check
 * off an entry and open the app.
 */
class RowActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val path = intent.getStringExtra(PATH)
    val listId = intent.getStringExtra(LIST_ID)
    val entryId = intent.getStringExtra(ENTRY_ID)
    if (path != null) {
      startActivity(appIntent(this, path))
    } else if (listId != null && entryId != null) {
      // From Android 12 on, the checkbox itself says what it was set to.
      val checked = intent.getBooleanExtra(RemoteViews.EXTRA_CHECKED, intent.getBooleanExtra(CHECKED, true))
      WidgetStore(this).check(listId, entryId, checked)
      ListWidget.update(this)
      SyncWorker.sync(this)
    }
    finish()
  }

  internal companion object {
    const val PATH = "path"
    const val LIST_ID = "listId"
    const val ENTRY_ID = "entryId"
    const val CHECKED = "checked"
  }
}

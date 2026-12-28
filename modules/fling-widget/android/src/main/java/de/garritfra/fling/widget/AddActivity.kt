package de.garritfra.fling.widget

import android.view.KeyEvent
import android.widget.Button
import android.widget.EditText
import android.widget.TextView

/** Adds entries to the list of a widget. Stays open for the next one, like the input in the app. */
class AddActivity : SheetActivity() {
  override fun show(data: WidgetData) {
    setContentView(R.layout.fling_widget_add_sheet)
    val list = data.list(store.listId(widgetId))
    findViewById<TextView>(R.id.fling_widget_sheet_title).text = list.addTitle
    val input = findViewById<EditText>(R.id.fling_widget_input).apply { hint = list.addHint }
    val added = findViewById<TextView>(R.id.fling_widget_added)

    fun submit() {
      val text = input.text.trim().toString()
      if (text.isEmpty()) return finish()
      store.add(list.id, text)
      ListWidget.update(this)
      SyncWorker.sync(this)
      input.text.clear()
      added.text = data.added.replace("{name}", text)
    }
    findViewById<Button>(R.id.fling_widget_submit).apply {
      text = data.add
      setOnClickListener { submit() }
    }
    input.setOnEditorActionListener { _, _, event ->
      // A physical keyboard reports Enter again when it is released.
      if (event?.action != KeyEvent.ACTION_UP) submit()
      true
    }
    input.requestFocus()
  }
}

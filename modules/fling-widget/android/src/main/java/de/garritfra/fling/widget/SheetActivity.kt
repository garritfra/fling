package de.garritfra.fling.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup

/** A sheet at the bottom of the home screen. It appears right away, because it does not need JavaScript. */
abstract class SheetActivity : Activity() {
  internal lateinit var store: WidgetStore
  protected var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    store = WidgetStore(this)
    widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId)
    val data = store.data
    if (data == null) finish() else show(data)
    window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    window.setGravity(Gravity.BOTTOM)
  }

  internal abstract fun show(data: WidgetData)
}

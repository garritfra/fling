package de.garritfra.fling.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context

/** A list on the home screen: check off entries, add some and switch to another list without opening the app. */
class ListWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
    update(context, manager, widgetIds)
    SyncWorker.refreshRegularly(context)
  }

  override fun onDeleted(context: Context, widgetIds: IntArray) = WidgetStore(context).forgetWidgets(widgetIds)

  /** The last widget is gone. */
  override fun onDisabled(context: Context) = SyncWorker.stopRefreshing(context)

  internal companion object {
    fun update(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      update(context, manager, manager.getAppWidgetIds(ComponentName(context, ListWidget::class.java)))
    }

    private fun update(context: Context, manager: AppWidgetManager, widgetIds: IntArray) {
      if (widgetIds.isEmpty()) return
      val views = WidgetViews(context, WidgetStore(context))
      widgetIds.forEach { manager.updateAppWidget(it, views.create(it)) }
    }
  }
}

package de.garritfra.fling.widget

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** While the app is running, `src/widget/WidgetSync.tsx` reports here what the widget shows. */
class WidgetModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FlingWidget")

    Function("show") { data: String ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      WidgetStore(context).save(data)
      ListWidget.update(context)
    }
  }
}

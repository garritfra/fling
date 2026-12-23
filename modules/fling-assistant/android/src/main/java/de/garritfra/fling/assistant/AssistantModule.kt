package de.garritfra.fling.assistant

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The way back from JavaScript: `src/assistant/register.ts` reports the result of a task here. */
class AssistantModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FlingAssistant")

    Function("complete") { requestId: String, response: String ->
      AssistantTasks.complete(requestId, response)
    }
  }
}

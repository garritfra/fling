package de.garritfra.fling.assistant

import android.content.Context
import androidx.appfunctions.AppFunctionAppUnknownException
import androidx.appfunctions.AppFunctionElementNotFoundException
import androidx.appfunctions.AppFunctionInvalidArgumentException
import androidx.appfunctions.AppFunctionPermissionRequiredException
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import kotlin.coroutines.resume

/**
 * Runs an action from `src/assistant/actions.ts` as a headless JS task and waits for its result.
 * This also works while the app is closed: React Native is then started without a UI. The widget uses it as well.
 */
object AssistantTasks {
  /** Same key as in `src/assistant/register.ts`. */
  private const val TASK_KEY = "FlingAssistant"
  private const val TIMEOUT_MS = 25_000L

  private val pending = ConcurrentHashMap<String, CompletableDeferred<String>>()

  fun complete(requestId: String, response: String) {
    pending[requestId]?.complete(response)
  }

  suspend fun run(context: Context, action: String, params: JSONObject = JSONObject()): JSONObject {
    val requestId = UUID.randomUUID().toString()
    val result = CompletableDeferred<String>()
    pending[requestId] = result
    val response = try {
      withTimeoutOrNull(TIMEOUT_MS) {
        withContext(Dispatchers.Main) {
          val data = Arguments.createMap().apply {
            putString("requestId", requestId)
            putString("action", action)
            putString("params", params.toString())
          }
          val reactContext = reactContext(context.applicationContext as ReactApplication)
          HeadlessJsTaskContext.getInstance(reactContext)
            .startTask(HeadlessJsTaskConfig(TASK_KEY, data, TIMEOUT_MS, true))
        }
        result.await()
      }
    } finally {
      pending.remove(requestId)
    }
    if (response == null) {
      throw AppFunctionAppUnknownException("Pudding did not answer in time. A requested change may still be made.")
    }

    val json = JSONObject(response)
    val error = json.optJSONObject("error") ?: return json.getJSONObject("result")
    val message = error.getString("message")
    throw when (error.getString("code")) {
      "invalid" -> AppFunctionInvalidArgumentException(message)
      "notFound" -> AppFunctionElementNotFoundException(message)
      "notReady" -> AppFunctionPermissionRequiredException(message)
      else -> AppFunctionAppUnknownException(message)
    }
  }

  /** The running React Native instance, or a new one. Must be called on the main thread. */
  private suspend fun reactContext(application: ReactApplication): ReactContext {
    val host = checkNotNull(application.reactHost) { "React Native is not available" }
    host.currentReactContext?.let { return it }
    return suspendCancellableCoroutine { continuation ->
      val listener = object : ReactInstanceEventListener {
        override fun onReactContextInitialized(context: ReactContext) {
          host.removeReactInstanceEventListener(this)
          if (continuation.isActive) continuation.resume(context)
        }
      }
      host.addReactInstanceEventListener(listener)
      continuation.invokeOnCancellation { host.removeReactInstanceEventListener(listener) }
      host.start()
    }
  }
}

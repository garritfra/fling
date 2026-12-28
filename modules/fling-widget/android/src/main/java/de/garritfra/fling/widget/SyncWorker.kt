package de.garritfra.fling.widget

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import de.garritfra.fling.assistant.AssistantTasks
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Hands over what was done in the widget to `src/widget/actions.ts` and gets back what it shows from now on. This works
 * while the app is closed and offline. As a worker it also survives if Android stops the app in between.
 */
internal class SyncWorker(context: Context, parameters: WorkerParameters) : CoroutineWorker(context, parameters) {
  private val store = WidgetStore(context)

  override suspend fun doWork(): Result {
    // A new entry does not wait. Together with it goes everything before, because an item that was checked off just
    // now may be the one that is needed again.
    val changes = store.changes
    if (changes.isNotEmpty() && changes.all { it.text == null }) delay(UNDO_MS)
    // The next tap replaces this worker. It must not interrupt what has begun.
    return withContext(NonCancellable) { sending.withLock { sync() } }
  }

  private suspend fun sync(): Result {
    val changes = store.startSending()
    if (changes.isNotEmpty()) ListWidget.update(applicationContext)
    return try {
      val households = changes.groupBy { it.householdId }.ifEmpty { mapOf(null to emptyList()) }
      val results = households.map { (householdId, own) -> AssistantTasks.run(applicationContext, "syncWidget", parameters(householdId, own)) }
      store.finishSending(changes, success = true)
      store.save(results.last().toString())
      Result.success()
    } catch (error: Exception) {
      Log.w("FlingWidget", "Could not sync the widget", error)
      store.finishSending(changes, success = false)
      if (runAttemptCount < MAX_RETRIES) return Result.retry()
      store.giveUpChecks()
      Result.failure()
    } finally {
      ListWidget.update(applicationContext)
    }
  }

  private fun parameters(householdId: String?, changes: List<Change>): JSONObject {
    val (added, checked) = changes.partition { it.text != null }
    fun json(changes: List<Change>) =
      JSONArray(changes.map { JSONObject().put("listId", it.listId).put("id", it.id).put("text", it.text) })
    return JSONObject().put("householdId", householdId).put("checked", json(checked)).put("added", json(added))
  }

  companion object {
    /** How long an entry stays where it is after checking it off, and a second tap takes that back. */
    private const val UNDO_MS = 5_000L
    private const val MAX_RETRIES = 5
    private const val REFRESH_MINUTES = 30L
    private const val SYNC = "fling-widget-sync"
    private const val REFRESH = "fling-widget-refresh"

    private val sending = Mutex()

    /** After every tap. The time to undo starts again, so that nothing moves while someone is checking off several entries. */
    fun sync(context: Context) {
      WorkManager.getInstance(context)
        .enqueueUniqueWork(SYNC, ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<SyncWorker>().build())
    }

    /** For what others change. While the phone is not used, Android runs this less often. */
    fun refreshRegularly(context: Context) {
      val request = PeriodicWorkRequestBuilder<SyncWorker>(REFRESH_MINUTES, TimeUnit.MINUTES)
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .build()
      WorkManager.getInstance(context).enqueueUniquePeriodicWork(REFRESH, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    fun stopRefreshing(context: Context) {
      WorkManager.getInstance(context).cancelUniqueWork(REFRESH)
    }
  }
}

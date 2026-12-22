package dev.phoneagent.portal.service

import android.app.Notification
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Intent
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log
import dev.phoneagent.portal.PortalApp
import dev.phoneagent.portal.core.NotificationEvent
import dev.phoneagent.portal.core.NotificationMessage
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import dev.phoneagent.portal.core.notificationRemoved
import org.json.JSONArray
import org.json.JSONObject

class PortalNotificationService : NotificationListenerService() {
    companion object {
        @Volatile var instance: PortalNotificationService? = null
            private set
    }

    private val app get() = application as PortalApp
    private val active = mutableMapOf<String, StatusBarNotification>()
    private val recent = ArrayDeque<NotificationEvent>(50)

    @Synchronized
    override fun onListenerConnected() {
        active.clear()
        activeNotifications.associateByTo(active) { it.key }
        instance = this
        Log.i("PortalNotif", "Listener connected")
        app.statusChanged()
    }

    @Synchronized
    override fun onListenerDisconnected() {
        if (instance === this) instance = null
        active.clear()
        Log.i("PortalNotif", "Listener disconnected")
        app.statusChanged()
    }

    override fun onDestroy() {
        if (instance === this) onListenerDisconnected()
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        val event = sbn.toEvent()
        synchronized(this) {
            active[sbn.key] = sbn
            if (recent.size == 50) recent.removeFirst()
            recent.addLast(event)
        }
        app.server?.broadcast(event.posted().toString())
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification) {
        synchronized(this) { active.remove(sbn.key) }
        val event = notificationRemoved(sbn.key, sbn.packageName, System.currentTimeMillis())
        app.server?.broadcast(event.toString())
    }

    fun list(): JSONObject {
        val (current, history) = synchronized(this) {
            if (instance !== this) throw RpcFailure(RpcError.NOTIF_UNAVAILABLE)
            active.values.toList() to recent.toList()
        }
        return JSONObject()
            .put("active", JSONArray(current.map { it.toEvent().json() }))
            .put("recent", JSONArray(history.map { it.json() }))
    }

    fun reply(key: String, text: String) {
        val sbn = synchronized(this) {
            if (instance !== this) throw RpcFailure(RpcError.NOTIF_UNAVAILABLE)
            active[key] ?: throw RpcFailure(RpcError.NOTIFICATION_NOT_FOUND)
        }
        val (action, input) = sbn.notification.replyTarget() ?: throw RpcFailure(RpcError.NO_INLINE_REPLY)
        val intent = Intent()
        val results = Bundle().apply { putCharSequence(input.resultKey, text) }
        RemoteInput.addResultsToIntent(arrayOf(input), intent, results)
        try {
            action.actionIntent.send(this, 0, intent)
        } catch (e: PendingIntent.CanceledException) {
            throw RpcFailure(RpcError.NOTIFICATION_NOT_FOUND).apply { initCause(e) }
        }
    }
}

private fun Notification.replyTarget(): Pair<Notification.Action, RemoteInput>? =
    actions?.firstNotNullOfOrNull { action ->
        action.remoteInputs?.firstOrNull { it.allowFreeFormInput }?.let { action to it }
    }

@Suppress("DEPRECATION") // EXTRA_MESSAGES is a Parcelable array on API 30+.
private fun StatusBarNotification.toEvent(): NotificationEvent {
    val extras = notification.extras
    fun field(key: String) = extras.getCharSequence(key)?.toString().orEmpty()
    val messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES)?.let {
        Notification.MessagingStyle.Message.getMessagesFromBundleArray(it).map { message ->
            NotificationMessage(
                message.senderPerson?.name?.toString().orEmpty(),
                message.text?.toString().orEmpty(), message.timestamp
            )
        }
    }.orEmpty()
    return NotificationEvent(
        key, packageName, postTime, field(Notification.EXTRA_TITLE), field(Notification.EXTRA_TEXT),
        field(Notification.EXTRA_BIG_TEXT), field(Notification.EXTRA_SUB_TEXT),
        field(Notification.EXTRA_CONVERSATION_TITLE), messages, isOngoing, notification.replyTarget() != null
    )
}

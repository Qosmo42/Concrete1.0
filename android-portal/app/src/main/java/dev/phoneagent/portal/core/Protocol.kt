package dev.phoneagent.portal.core

import org.json.JSONArray
import org.json.JSONObject

enum class RpcError(val code: Int) {
    INVALID_REQUEST(-32600), METHOD_NOT_FOUND(-32601), INVALID_PARAMS(-32602), INTERNAL_ERROR(-32603),
    A11Y_UNAVAILABLE(-32001), NOTIF_UNAVAILABLE(-32002), NODE_NOT_FOUND(-32003),
    ACTION_FAILED(-32004), SCREENSHOT_COOLDOWN(-32010), SCREENSHOT_SECURE_WINDOW(-32011),
    NOTIFICATION_NOT_FOUND(-32012), NO_INLINE_REPLY(-32013)
}

class RpcFailure(
    val error: RpcError, val data: JSONObject? = null, val requestId: String? = null
) : RuntimeException(error.name)

data class Request(val id: String, val method: String, val params: JSONObject)

object Protocol {
    private val envelopeKeys = setOf("jsonrpc", "id", "method", "params")

    fun parse(frame: String): Request {
        val message = RequestReader(frame).read()
        if (message.opt("jsonrpc") != "2.0" ||
            message.keys().asSequence().any { it !in envelopeKeys }
        ) throw RpcFailure(RpcError.INVALID_REQUEST)
        val id = message.opt("id") as? String ?: throw RpcFailure(RpcError.INVALID_REQUEST)
        val method = message.opt("method") as? String ?: throw RpcFailure(RpcError.INVALID_REQUEST)
        val params = if (message.has("params")) {
            message.optJSONObject("params") ?: throw RpcFailure(RpcError.INVALID_PARAMS, requestId = id)
        } else JSONObject()
        return Request(id, method, params)
    }

    private fun envelope() = JSONObject().put("jsonrpc", "2.0")

    fun success(id: String, result: Any): JSONObject = envelope().put("id", id).put("result", result)

    fun error(id: String?, failure: RpcFailure): JSONObject {
        val body = JSONObject().put("code", failure.error.code).put("message", failure.error.name)
        failure.data?.let { body.put("data", it) }
        return envelope().put("id", id ?: JSONObject.NULL).put("error", body)
    }

    fun event(method: String, params: JSONObject): JSONObject =
        envelope().put("method", method).put("params", params)
}

data class Screen(val width: Int, val height: Int, val rotation: Int) {
    fun size() = JSONObject().put("width", width).put("height", height)
    fun json(): JSONObject = size().put("rotation", rotation)
}

data class UiNode(
    val id: Int, val role: String, val text: String, val desc: String, val hint: String,
    val resourceId: String, val bounds: List<Int>, val clickable: Boolean, val editable: Boolean,
    val scrollable: Boolean, val checkable: Boolean, val checked: Boolean, val focused: Boolean,
    val selected: Boolean, val enabled: Boolean
) {
    fun json(): JSONObject = JSONObject()
        .put("id", id).put("role", role).put("text", text).put("desc", desc).put("hint", hint)
        .put("resource_id", resourceId).put("bounds", JSONArray(bounds))
        .put("clickable", clickable).put("editable", editable).put("scrollable", scrollable)
        .put("checkable", checkable).put("checked", checked).put("focused", focused)
        .put("selected", selected).put("enabled", enabled)
}

data class ScreenshotData(val width: Int, val height: Int, val base64: String) {
    fun json(): JSONObject = JSONObject().put("width", width).put("height", height)
        .put("mime", "image/jpeg").put("base64", base64)
}

data class Observation(
    val snapshotId: String, val timestampMs: Long, val packageName: String, val activityName: String,
    val keyboardVisible: Boolean, val hasActiveRoot: Boolean, val treeHash: String, val nodes: List<UiNode>
) {
    fun json(screen: Screen, image: ScreenshotData?, screenshotError: RpcError? = null): JSONObject =
        JSONObject().put("snapshot_id", snapshotId).put("timestamp_ms", timestampMs)
            .put("package_name", packageName).put("activity_name", activityName)
            .put("keyboard_visible", keyboardVisible).put("has_active_root", hasActiveRoot)
            .put("tree_hash", treeHash).put("screen", screen.size())
            .put("nodes", JSONArray(nodes.map { it.json() }))
            .put("screenshot", image?.json() ?: JSONObject.NULL)
            .apply { screenshotError?.let { put("screenshot_error", it.name) } }
}

data class SettleResult(val settled: Boolean, val elapsedMs: Long, val eventCount: Int) {
    fun json(): JSONObject = JSONObject().put("settled", settled)
        .put("elapsed_ms", elapsedMs).put("event_count", eventCount)
}

data class NotificationMessage(val sender: String, val text: String, val timeMs: Long) {
    fun json(): JSONObject = JSONObject().put("sender", sender).put("text", text).put("time_ms", timeMs)
}

data class NotificationEvent(
    val key: String, val packageName: String, val postTimeMs: Long, val title: String, val text: String,
    val bigText: String, val subText: String, val conversationTitle: String,
    val messages: List<NotificationMessage>, val isOngoing: Boolean, val hasInlineReply: Boolean
) {
    fun json(): JSONObject = JSONObject().put("key", key).put("package_name", packageName)
        .put("post_time_ms", postTimeMs).put("title", title).put("text", text)
        .put("big_text", bigText).put("sub_text", subText).put("conversation_title", conversationTitle)
        .put("messages", JSONArray(messages.map { it.json() }))
        .put("is_ongoing", isOngoing).put("has_inline_reply", hasInlineReply)

    fun posted() = Protocol.event("event.notification_posted", json())
}

fun notificationRemoved(key: String, packageName: String, timestampMs: Long) =
    Protocol.event("event.notification_removed", JSONObject().put("key", key)
        .put("package_name", packageName).put("timestamp_ms", timestampMs))

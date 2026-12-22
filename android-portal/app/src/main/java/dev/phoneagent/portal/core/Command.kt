package dev.phoneagent.portal.core

import org.json.JSONObject

sealed interface Command {
    data object Ping : Command
    data class Observe(val includeScreenshot: Boolean, val maxImageDim: Int, val jpegQuality: Int) : Command
    data class WaitIdle(val quietMs: Long, val timeoutMs: Long) : Command
    data class TapNode(val snapshotId: String, val nodeId: Int) : Command
    data class Tap(val x: Int, val y: Int, val durationMs: Long) : Command
    data class LongPress(val x: Int, val y: Int, val durationMs: Long) : Command
    data class Swipe(
        val startX: Int, val startY: Int, val endX: Int, val endY: Int, val durationMs: Long
    ) : Command
    data class InputText(
        val text: String, val snapshotId: String?, val nodeId: Int?, val clear: Boolean, val submit: Boolean
    ) : Command
    data class Global(val action: String) : Command
    data class Launch(val packageName: String, val deepLink: String?) : Command
    data object Apps : Command
    data object Notifications : Command
    data class Reply(val key: String, val text: String) : Command
}

private fun invalid(): Nothing = throw RpcFailure(RpcError.INVALID_PARAMS)

// Never use org.json's coercing getInt/getString at the wire boundary.
private class Params(private val values: JSONObject) {
    val remaining = values.keys().asSequence().toMutableSet()

    private fun read(key: String, default: Any? = null): Any {
        if (!remaining.remove(key)) return default ?: invalid()
        return values.get(key)
    }

    fun string(key: String) = read(key) as? String ?: invalid()
    fun identifier(key: String) = string(key).takeIf { it.isNotBlank() } ?: invalid()
    fun boolean(key: String, default: Boolean) = read(key, default) as? Boolean ?: invalid()
    fun int(key: String, range: IntRange, default: Int? = null): Int =
        (read(key, default) as? Int)?.takeIf { it in range } ?: invalid()
}

fun Request.command(screen: Screen): Command = with(Params(params)) {
    val horizontal = 0 until screen.width
    val vertical = 0 until screen.height
    val positive = 1..Int.MAX_VALUE
    val result = when (method) {
        "system.ping" -> Command.Ping
        "ui.observe" -> Command.Observe(
            boolean("include_screenshot", true), int("max_image_dim", positive, 1080),
            int("jpeg_quality", 0..100, 82)
        )
        "ui.wait_idle" -> Command.WaitIdle(
            int("quiet_ms", 0..Int.MAX_VALUE, 250).toLong(),
            int("timeout_ms", 0..Int.MAX_VALUE, 4000).toLong()
        )
        "action.tap_node" -> Command.TapNode(identifier("snapshot_id"), int("node_id", positive))
        "action.tap" -> Command.Tap(
            int("x", horizontal), int("y", vertical), int("duration_ms", 1..60000, 55).toLong()
        )
        "action.long_press" -> Command.LongPress(
            int("x", horizontal), int("y", vertical), int("duration_ms", 1..60000, 650).toLong()
        )
        "action.swipe" -> Command.Swipe(
            int("start_x", horizontal), int("start_y", vertical),
            int("end_x", horizontal), int("end_y", vertical), int("duration_ms", 11..60000, 360).toLong()
        )
        "action.input_text" -> {
            val targeted = "snapshot_id" in remaining
            Command.InputText(
                string("text"), if (targeted) identifier("snapshot_id") else null,
                if (targeted) int("node_id", positive) else null,
                boolean("clear", false), boolean("submit", false)
            )
        }
        "action.global" -> Command.Global(
            string("action").takeIf { it in setOf("back", "home", "recents", "notifications") } ?: invalid()
        )
        "app.launch" -> Command.Launch(
            identifier("package_name"), if ("deep_link" in remaining) identifier("deep_link") else null
        )
        "app.list" -> Command.Apps
        "notif.list" -> Command.Notifications
        "notif.reply" -> Command.Reply(identifier("key"), string("text"))
        else -> throw RpcFailure(RpcError.METHOD_NOT_FOUND)
    }
    if (remaining.isNotEmpty()) invalid()
    result
}

package dev.phoneagent.portal.service

import android.accessibilityservice.AccessibilityService.GestureResultCallback
import android.accessibilityservice.GestureDescription
import android.accessibilityservice.GestureDescription.StrokeDescription
import android.graphics.Path
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

class GestureEngine(
    private val service: PortalAccessibilityService,
    private val width: Int,
    private val height: Int,
) {
    fun tap(x: Int, y: Int, durationMs: Long = 55): Boolean =
        dispatch(StrokeDescription(Path().apply { moveTo(x.toFloat(), y.toFloat()) }, 0, durationMs))

    fun longPress(x: Int, y: Int, durationMs: Long = 650): Boolean = tap(x, y, durationMs)

    fun swipe(startX: Int, startY: Int, endX: Int, endY: Int, durationMs: Long = 360): Boolean {
        val start = Point(startX.toFloat(), startY.toFloat())
        val end = Point(endX.toFloat(), endY.toFloat())
        val segments = planSwipe(start, end, durationMs, width, height)
        var previous: StrokeDescription? = null
        for ((index, segment) in segments.withIndex()) {
            val path = Path().apply {
                moveTo(segment.start.x, segment.start.y)
                quadTo(segment.control.x, segment.control.y, segment.end.x, segment.end.y)
            }
            val continues = index < segments.lastIndex
            val stroke = if (previous == null) {
                StrokeDescription(path, 0, segment.durationMs, continues)
            } else {
                previous.continueStroke(path, 0, segment.durationMs, continues)
            }
            if (!dispatch(stroke)) return false
            previous = stroke
        }
        return true
    }

    private fun dispatch(stroke: StrokeDescription, timeoutMs: Long = stroke.duration + 3_000L): Boolean {
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        val completed = CompletableFuture<Boolean>()
        val callback = object : GestureResultCallback() {
            override fun onCompleted(gestureDescription: GestureDescription) {
                completed.complete(true)
            }

            override fun onCancelled(gestureDescription: GestureDescription) {
                completed.complete(false)
            }
        }
        if (!service.dispatchGesture(gesture, callback, null)) return false
        return awaitGesture(completed, timeoutMs)
    }
}

internal fun awaitGesture(completed: CompletableFuture<Boolean>, timeoutMs: Long): Boolean = try {
    completed.get(timeoutMs, TimeUnit.MILLISECONDS)
} catch (_: TimeoutException) {
    false
} catch (e: InterruptedException) {
    Thread.currentThread().interrupt()
    throw RpcFailure(RpcError.ACTION_FAILED).apply { initCause(e) }
}

internal data class Point(val x: Float, val y: Float) {
    fun toward(other: Point, t: Float) = Point(x + (other.x - x) * t, y + (other.y - y) * t)
}

internal data class Segment(val start: Point, val control: Point, val end: Point, val durationMs: Long)

internal fun planSwipe(start: Point, end: Point, durationMs: Long, width: Int, height: Int): List<Segment> {
    val escape = start.toward(end, 0.05f)
    val segments = mutableListOf(Segment(start, start.toward(escape, 0.5f), escape, 10))
    val mid = escape.toward(end, 0.5f)
    val normal = Point(escape.y - end.y, end.x - escape.x)
    val towardCenter = (width / 2f - mid.x) * normal.x + (height / 2f - mid.y) * normal.y
    val bend = if (towardCenter >= 0) 0.05f else -0.05f
    val control = Point(
        (mid.x + normal.x * bend).coerceIn(0f, width - 1f),
        (mid.y + normal.y * bend).coerceIn(0f, height - 1f),
    )

    // Android samples a single stroke at constant speed. Subdivide one quadratic
    // at eased parameter values, continuing the same touch across dispatches.
    val remaining = durationMs - 10
    val count = (remaining / 24).toInt().coerceIn(1, 6)
    var t = 0f
    for (i in 1..count) {
        val u = 1f - i.toFloat() / count
        val next = 1f - u * u
        val handle = escape.toward(control, t).toward(control.toward(end, t), next)
        val point = if (i == count) end else escape.toward(control, next).toward(control.toward(end, next), next)
        val duration = remaining * i / count - remaining * (i - 1) / count
        segments.add(Segment(segments.last().end, handle, point, duration))
        t = next
    }
    return segments
}

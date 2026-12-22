package dev.phoneagent.portal.core

import android.view.accessibility.AccessibilityEvent.TYPE_VIEW_SCROLLED
import android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
import android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
import java.util.concurrent.TimeUnit
import java.util.concurrent.locks.Condition
import java.util.concurrent.locks.ReentrantLock
import kotlin.concurrent.withLock

class SettleTracker(
    private val clock: () -> Long = { System.nanoTime() / 1_000_000L },
    private val awaitSignal: (Condition, Long) -> Unit = { signal, ms ->
        signal.await(ms, TimeUnit.MILLISECONDS)
    },
) {
    private val lock = ReentrantLock()
    private val changed = lock.newCondition()
    private var lastEventMs = Long.MIN_VALUE
    private var events = 0

    fun onUiEvent(timestampMs: Long, eventType: Int) {
        when (eventType) {
            TYPE_WINDOW_STATE_CHANGED, TYPE_WINDOW_CONTENT_CHANGED, TYPE_VIEW_SCROLLED -> lock.withLock {
                lastEventMs = maxOf(lastEventMs, timestampMs)
                events++
                changed.signalAll()
            }
        }
    }

    fun waitIdle(quietMs: Long, timeoutMs: Long): SettleResult {
        lock.withLock {
            val start = clock()
            val deadline = start + timeoutMs
            val initialEvents = events
            while (true) {
                val quietAt = maxOf(start, lastEventMs) + quietMs
                val now = clock()
                val remaining = minOf(quietAt, deadline) - now
                if (remaining <= 0) {
                    return SettleResult(quietAt <= deadline, now - start, events - initialEvents)
                }
                awaitSignal(changed, remaining)
            }
        }
    }
}

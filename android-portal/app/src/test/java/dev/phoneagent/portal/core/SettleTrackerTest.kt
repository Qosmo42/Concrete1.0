package dev.phoneagent.portal.core

import android.view.accessibility.AccessibilityEvent.TYPE_VIEW_CLICKED
import android.view.accessibility.AccessibilityEvent.TYPE_VIEW_SCROLLED
import android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED
import android.view.accessibility.AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
import org.junit.Assert.assertEquals
import org.junit.Test

class SettleTrackerTest {
    private var now = 0L
    private val events = ArrayDeque<Pair<Long, Int>>()
    private val waits = mutableListOf<Long>()
    private val tracker = SettleTracker(clock = { now }, awaitSignal = { _, ms -> advance(ms) })

    // Deliver the next scheduled UI event or advance to the condition deadline.
    private fun advance(ms: Long) {
        waits += ms
        if (events.isNotEmpty() && events.first().first <= now + ms) {
            val (at, type) = events.removeFirst()
            now = at
            tracker.onUiEvent(now, type)
        } else {
            now += ms
        }
    }

    @Test
    fun noEventsWaitsOneQuietWindow() {
        assertEquals(SettleResult(true, 250, 0), tracker.waitIdle(250, 4000))
        assertEquals(listOf(250L), waits)
    }

    @Test
    fun burstResetsQuietWindowAndOnlyCountsEventsDuringThisCall() {
        tracker.onUiEvent(now, TYPE_VIEW_SCROLLED)
        events += 40L to TYPE_WINDOW_STATE_CHANGED
        events += 90L to TYPE_WINDOW_CONTENT_CHANGED
        events += 150L to TYPE_VIEW_SCROLLED
        assertEquals(SettleResult(true, 250, 3), tracker.waitIdle(100, 500))
        assertEquals(listOf(100L, 100L, 100L, 100L), waits)
        assertEquals(SettleResult(true, 100, 0), tracker.waitIdle(100, 500))
    }

    @Test
    fun continuousChatterStopsAtDeadline() {
        for (at in 40L..280L step 40) events += at to TYPE_WINDOW_CONTENT_CHANGED
        assertEquals(SettleResult(false, 250, 6), tracker.waitIdle(100, 250))
        assertEquals(10L, waits.last())
    }

    @Test
    fun unrelatedEventAndEarlyWakeupDoNotResetQuietWindow() {
        events += 40L to TYPE_VIEW_CLICKED
        assertEquals(SettleResult(true, 100, 0), tracker.waitIdle(100, 100))
        assertEquals(listOf(100L, 60L), waits)
    }
}

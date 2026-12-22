package dev.phoneagent.portal.service

import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CompletableFuture
import kotlin.math.hypot

class GestureEngineTest {
    @Test
    fun droppedGestureCallbackReturnsFalseAtDeadline() {
        assertFalse(awaitGesture(CompletableFuture(), 0))
        assertTrue(awaitGesture(CompletableFuture.completedFuture(true), 0))
    }

    @Test
    fun interruptedGestureFailsAndRestoresInterruptFlag() {
        Thread.currentThread().interrupt()
        try {
            val failure = assertThrows(RpcFailure::class.java) { awaitGesture(CompletableFuture(), 1) }
            assertEquals(RpcError.ACTION_FAILED, failure.error)
            assertTrue(Thread.currentThread().isInterrupted)
        } finally {
            Thread.interrupted()
        }
    }

    @Test
    fun swipeEscapesImmediatelyThenDeceleratesAlongOneContinuousArc() {
        val start = Point(100f, 1000f)
        val end = Point(100f, 0f)
        val plan = planSwipe(start, end, 360, 1080, 2388)
        assertEquals(start, plan.first().start)
        assertEquals(10L, plan.first().durationMs)
        assertEquals(Point(100f, 950f), plan.first().end)
        assertEquals(end, plan.last().end)
        assertEquals(360L, plan.sumOf { it.durationMs })
        assertTrue(plan.zipWithNext().all { (a, b) -> a.end == b.start })
        assertTrue(plan.drop(1).any { it.end.x > start.x })
        val speeds = plan.drop(1).map {
            hypot(it.end.x - it.start.x, it.end.y - it.start.y) / it.durationMs
        }
        assertTrue(speeds.zipWithNext().all { (a, b) -> a > b })
    }

    @Test
    fun edgeSwipesBendInwardAndShortDurationsStayPositive() {
        val plan = planSwipe(Point(1079f, 0f), Point(1079f, 2387f), 11, 1080, 2388)
        assertEquals(listOf(10L, 1L), plan.map { it.durationMs })
        assertTrue(plan.last().control.x in 0f..1078f)
        assertEquals(Point(1079f, 2387f), plan.last().end)
    }
}

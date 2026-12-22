package dev.phoneagent.portal.service

import android.accessibilityservice.AccessibilityService
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import dev.phoneagent.portal.core.ScreenshotData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeoutException

class ScreenshotCaptureTest {
    @Test
    fun droppedScreenshotCallbackFailsAtDeadline() {
        val failure = assertThrows(RpcFailure::class.java) { awaitScreenshot(CompletableFuture(), 0) }
        assertEquals(RpcError.ACTION_FAILED, failure.error)
        assertTrue(failure.cause is TimeoutException)
    }

    @Test
    fun interruptedScreenshotFailsAndRestoresInterruptFlag() {
        Thread.currentThread().interrupt()
        try {
            val failure = assertThrows(RpcFailure::class.java) { awaitScreenshot(CompletableFuture(), 1) }
            assertEquals(RpcError.ACTION_FAILED, failure.error)
            assertTrue(Thread.currentThread().isInterrupted)
        } finally {
            Thread.interrupted()
        }
    }

    @Test
    fun callbackFailureIsDistinctFromWaitTimeout() {
        val problem = TimeoutException("encoder")
        val completed = CompletableFuture.completedFuture(Result.failure<ScreenshotData>(problem))
        assertSame(problem, assertThrows(TimeoutException::class.java) { awaitScreenshot(completed, 0) })
    }

    @Test
    fun screenshotPreservesAspectRatioWithoutUpscaling() {
        assertEquals(488 to 1080, scaledSize(1080, 2388, 1080))
        assertEquals(1080 to 488, scaledSize(2388, 1080, 1080))
        assertEquals(320 to 480, scaledSize(320, 480, 1080))
        assertEquals(1 to 1, scaledSize(1080, 2388, 1))
    }

    @Test
    fun onlyCooldownCarriesRetryTiming() {
        val cooldown = screenshotFailure(AccessibilityService.ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT)
        assertEquals(RpcError.SCREENSHOT_COOLDOWN, cooldown.error)
        assertEquals(650, checkNotNull(cooldown.data).getInt("retry_after_ms"))
        val secure = screenshotFailure(AccessibilityService.ERROR_TAKE_SCREENSHOT_SECURE_WINDOW)
        assertEquals(RpcError.SCREENSHOT_SECURE_WINDOW, secure.error)
        assertNull(secure.data)
    }
}

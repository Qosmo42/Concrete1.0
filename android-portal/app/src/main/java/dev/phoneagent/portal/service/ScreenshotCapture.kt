package dev.phoneagent.portal.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityService.ScreenshotResult
import android.accessibilityservice.AccessibilityService.TakeScreenshotCallback
import android.graphics.Bitmap
import android.util.Base64
import android.view.Display
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import dev.phoneagent.portal.core.ScreenshotData
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutorService
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import kotlin.math.roundToInt

class ScreenshotCapture(private val executor: ExecutorService) {
    fun capture(service: PortalAccessibilityService, maxImageDim: Int, jpegQuality: Int): ScreenshotData {
        val completed = CompletableFuture<Result<ScreenshotData>>()
        service.takeScreenshot(Display.DEFAULT_DISPLAY, executor, object : TakeScreenshotCallback {
            override fun onSuccess(screenshot: ScreenshotResult) {
                // Keep buffer ownership on the callback thread even if the requester disconnects.
                completed.complete(runCatching { encode(screenshot, maxImageDim, jpegQuality) })
            }

            override fun onFailure(errorCode: Int) {
                completed.complete(Result.failure(screenshotFailure(errorCode)))
            }
        })
        return awaitScreenshot(completed, 5_000L)
    }

    private fun encode(screenshot: ScreenshotResult, maxImageDim: Int, quality: Int): ScreenshotData {
        val source = screenshot.hardwareBuffer.use { buffer ->
            val hardware = Bitmap.wrapHardwareBuffer(buffer, screenshot.colorSpace)
                ?: throw RpcFailure(RpcError.ACTION_FAILED)
            try {
                hardware.copy(Bitmap.Config.ARGB_8888, false) ?: throw RpcFailure(RpcError.ACTION_FAILED)
            } finally {
                hardware.recycle()
            }
        }
        try {
            val (width, height) = scaledSize(source.width, source.height, maxImageDim)
            val scaled = Bitmap.createScaledBitmap(source, width, height, true)
            try {
                val bytes = ByteArrayOutputStream()
                if (!scaled.compress(Bitmap.CompressFormat.JPEG, quality, bytes)) {
                    throw RpcFailure(RpcError.ACTION_FAILED)
                }
                return ScreenshotData(width, height, Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP))
            } finally {
                if (scaled !== source) scaled.recycle()
            }
        } finally {
            source.recycle()
        }
    }
}

internal fun awaitScreenshot(completed: CompletableFuture<Result<ScreenshotData>>, timeoutMs: Long): ScreenshotData {
    val result = try {
        completed.get(timeoutMs, TimeUnit.MILLISECONDS)
    } catch (e: TimeoutException) {
        throw RpcFailure(RpcError.ACTION_FAILED).apply { initCause(e) }
    } catch (e: InterruptedException) {
        Thread.currentThread().interrupt()
        throw RpcFailure(RpcError.ACTION_FAILED).apply { initCause(e) }
    }
    return result.getOrThrow()
}

internal fun scaledSize(width: Int, height: Int, maxImageDim: Int): Pair<Int, Int> {
    val scale = minOf(1.0, maxImageDim.toDouble() / maxOf(width, height))
    return (width * scale).roundToInt().coerceAtLeast(1) to (height * scale).roundToInt().coerceAtLeast(1)
}

internal fun screenshotFailure(errorCode: Int): RpcFailure = when (errorCode) {
    AccessibilityService.ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT -> RpcFailure(
        RpcError.SCREENSHOT_COOLDOWN,
        JSONObject().put("retry_after_ms", 650),
    )
    AccessibilityService.ERROR_TAKE_SCREENSHOT_SECURE_WINDOW -> RpcFailure(RpcError.SCREENSHOT_SECURE_WINDOW)
    AccessibilityService.ERROR_TAKE_SCREENSHOT_NO_ACCESSIBILITY_ACCESS -> RpcFailure(RpcError.A11Y_UNAVAILABLE)
    else -> RpcFailure(RpcError.ACTION_FAILED)
}

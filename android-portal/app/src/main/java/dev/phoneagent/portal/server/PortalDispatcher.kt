package dev.phoneagent.portal.server

import android.accessibilityservice.AccessibilityService
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Point
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.net.Uri
import android.os.Build
import android.view.Display
import android.view.accessibility.AccessibilityNodeInfo
import dev.phoneagent.portal.BuildConfig
import dev.phoneagent.portal.core.Command
import dev.phoneagent.portal.core.Request
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import dev.phoneagent.portal.core.Screen
import dev.phoneagent.portal.core.command
import dev.phoneagent.portal.service.GestureEngine
import dev.phoneagent.portal.service.PortalAccessibilityService
import dev.phoneagent.portal.service.PortalNotificationService
import dev.phoneagent.portal.service.ScreenshotCapture
import dev.phoneagent.portal.service.TextInjector
import org.json.JSONArray
import org.json.JSONObject

private val a11y get() = PortalAccessibilityService.instance ?: throw RpcFailure(RpcError.A11Y_UNAVAILABLE)

class PortalDispatcher(private val context: Context, private val screenshots: ScreenshotCapture) {
    private val displays = context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
    private val notifications get() = PortalNotificationService.instance ?: throw RpcFailure(RpcError.NOTIF_UNAVAILABLE)

    @Suppress("DEPRECATION") // Coordinates must include system bars, even in multi-window mode.
    private fun screen(): Screen {
        val display = displays.getDisplay(Display.DEFAULT_DISPLAY)
        val size = Point()
        display.getRealSize(size)
        return Screen(size.x, size.y, display.rotation)
    }

    fun dispatch(request: Request): Any {
        val screen = screen()
        fun gestures() = GestureEngine(a11y, screen.width, screen.height)
        return when (val cmd = request.command(screen)) {
            Command.Ping -> ok().put("version", BuildConfig.VERSION_NAME)
                .put("a11y_connected", PortalAccessibilityService.instance != null)
                .put("notif_connected", PortalNotificationService.instance != null)
                .put("sdk_int", Build.VERSION.SDK_INT).put("screen", screen.json())
            is Command.Observe -> observe(cmd, screen)
            is Command.WaitIdle -> a11y.tracker.waitIdle(cmd.quietMs, cmd.timeoutMs).json()
            is Command.TapNode -> ok(tapNode(cmd, screen))
            is Command.Tap -> ok(gestures().tap(cmd.x, cmd.y, cmd.durationMs))
            is Command.LongPress -> ok(gestures().longPress(cmd.x, cmd.y, cmd.durationMs))
            is Command.Swipe -> ok(gestures().swipe(cmd.startX, cmd.startY, cmd.endX, cmd.endY, cmd.durationMs))
            is Command.InputText -> {
                val method = TextInjector(a11y).inputText(cmd.text, cmd.snapshotId, cmd.nodeId, cmd.clear, cmd.submit)
                ok().put("method", method)
            }
            is Command.Global -> ok(a11y.performGlobalAction(globalActions.getValue(cmd.action)))
            is Command.Launch -> {
                launch(cmd)
                ok()
            }
            Command.Apps -> listApps()
            Command.Notifications -> notifications.list()
            is Command.Reply -> {
                notifications.reply(cmd.key, cmd.text)
                ok()
            }
        }
    }

    private fun observe(cmd: Command.Observe, screen: Screen): JSONObject {
        val service = a11y
        val tree = service.observe(screen.width, screen.height)
        if (!cmd.includeScreenshot) return tree.json(screen, null)
        val image = try {
            screenshots.capture(service, cmd.maxImageDim, cmd.jpegQuality)
        } catch (failure: RpcFailure) {
            when (failure.error) {
                RpcError.SCREENSHOT_COOLDOWN, RpcError.SCREENSHOT_SECURE_WINDOW ->
                    return tree.json(screen, null, failure.error)
                else -> throw failure
            }
        }
        return tree.json(screen, image)
    }

    @Suppress("DEPRECATION")
    private fun tapNode(cmd: Command.TapNode, screen: Screen): Boolean {
        val service = a11y
        val node = service.obtainNode(cmd.snapshotId, cmd.nodeId) ?: throw RpcFailure(RpcError.NODE_NOT_FOUND)
        val bounds = Rect()
        try {
            if (!node.isEnabled || !node.isVisibleToUser) return false
            if (node.isClickable) return node.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            node.getBoundsInScreen(bounds)
        } finally {
            node.recycle()
        }
        if (!bounds.intersect(0, 0, screen.width, screen.height)) return false
        return GestureEngine(service, screen.width, screen.height).tap(bounds.centerX(), bounds.centerY())
    }

    @Suppress("DEPRECATION")
    private fun listApps(): JSONArray {
        val pm = context.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return JSONArray(pm.queryIntentActivities(intent, 0).distinctBy { it.activityInfo.packageName }.map {
            JSONObject().put("package_name", it.activityInfo.packageName).put("label", it.loadLabel(pm).toString())
        })
    }

    private fun ok(accepted: Boolean = true): JSONObject {
        if (!accepted) throw RpcFailure(RpcError.ACTION_FAILED)
        return JSONObject().put("ok", true)
    }

    private val globalActions = mapOf(
        "back" to AccessibilityService.GLOBAL_ACTION_BACK,
        "home" to AccessibilityService.GLOBAL_ACTION_HOME,
        "recents" to AccessibilityService.GLOBAL_ACTION_RECENTS,
        "notifications" to AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS
    )
}

// Resolve and launch on the same connected service, which holds the background launch exemption.
internal fun launch(cmd: Command.Launch) {
    val service = a11y
    val intent = if (cmd.deepLink == null) {
        service.packageManager.getLaunchIntentForPackage(cmd.packageName) ?: throw RpcFailure(RpcError.ACTION_FAILED)
    } else {
        Intent(Intent.ACTION_VIEW, Uri.parse(cmd.deepLink)).setPackage(cmd.packageName)
    }
    try {
        service.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: ActivityNotFoundException) {
        throw RpcFailure(RpcError.ACTION_FAILED).apply { initCause(e) }
    }
}

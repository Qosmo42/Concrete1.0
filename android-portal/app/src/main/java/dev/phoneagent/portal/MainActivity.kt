package dev.phoneagent.portal

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.ViewTreeObserver
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import dev.phoneagent.portal.server.PortalWsServer
import dev.phoneagent.portal.service.PortalAccessibilityService
import dev.phoneagent.portal.service.PortalForegroundService
import dev.phoneagent.portal.service.PortalNotificationService

class MainActivity : Activity() {
    private val app get() = application as PortalApp
    private lateinit var bridge: TextView
    private lateinit var accessibility: TextView
    private lateinit var notifications: TextView

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        startForegroundService(Intent(this, PortalForegroundService::class.java))
        val margin = (24 * resources.displayMetrics.density).toInt()
        val body = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(margin, margin, margin, margin)
        }
        fun label(text: String, size: Float = 17f) = TextView(this).apply {
            this.text = text
            textSize = size
            setTextColor(Color.rgb(29, 46, 68))
            setPadding(0, margin, 0, margin / 3)
            body.addView(this)
        }
        fun button(text: String, click: () -> Unit) {
            body.addView(Button(this).apply {
                this.text = text
                setOnClickListener { click() }
            }, MATCH_PARENT, WRAP_CONTENT)
        }
        label("PhoneAgent Portal", 26f).setTypeface(Typeface.DEFAULT_BOLD)
        bridge = label("")
        button("复制连接令牌") {
            val clipboard = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
            clipboard.setPrimaryClip(ClipData.newPlainText("Portal token", app.token))
            Toast.makeText(this, "已复制令牌，请仅用于可信电脑", Toast.LENGTH_SHORT).show()
        }
        accessibility = label("")
        button("打开无障碍设置") { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        notifications = label("")
        button("打开通知使用权设置") { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        label("连接仅监听本机。获得令牌的客户端可读取屏幕和通知、执行手势并输入文字。", 14f)
        val view = ScrollView(this).apply { addView(body) }
        setContentView(view)

        // adb am start -W completes on the first draw. Release it on the WS bind callback.
        view.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                val server = app.server ?: return false
                if (!server.listening && !server.failed) return false
                view.viewTreeObserver.removeOnPreDrawListener(this)
                return true
            }
        })
    }

    override fun onResume() {
        super.onResume()
        app.onStatusChanged = ::render
        render()
    }

    override fun onPause() {
        app.onStatusChanged = null
        super.onPause()
    }

    private fun render() {
        val server = app.server
        bridge.text = when {
            server?.listening == true -> "前台服务运行中 · 127.0.0.1:${PortalWsServer.PORT}"
            server?.failed == true -> "WebSocket 监听失败"
            else -> "前台服务未就绪"
        }
        fun status(connected: Boolean) = getString(if (connected) R.string.connected else R.string.disconnected)
        accessibility.text = getString(R.string.accessibility_status, status(PortalAccessibilityService.instance != null))
        notifications.text = getString(R.string.notification_status, status(PortalNotificationService.instance != null))
    }
}

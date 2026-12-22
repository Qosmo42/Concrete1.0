package dev.phoneagent.portal.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import dev.phoneagent.portal.MainActivity
import dev.phoneagent.portal.PortalApp
import dev.phoneagent.portal.server.PortalWsServer

class PortalForegroundService : Service() {
    private val app get() = application as PortalApp
    private lateinit var server: PortalWsServer

    override fun onCreate() {
        super.onCreate()
        val channel = NotificationChannel("portal", "本机连接", NotificationManager.IMPORTANCE_LOW)
        (getSystemService(NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE
        )
        val notification = Notification.Builder(this, channel.id)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setContentTitle("PhoneAgent Portal")
            .setContentText("本机 WebSocket 服务 · 127.0.0.1:${PortalWsServer.PORT}")
            .setContentIntent(open).setOngoing(true).build()
        startForeground(1, notification)
        server = PortalWsServer(app)
        app.server = server
        server.start()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_STICKY

    override fun onBind(intent: Intent?) = null

    override fun onDestroy() {
        app.server = null
        app.statusChanged()
        server.shutdown()
        super.onDestroy()
    }
}

package com.shxzhy.cast.rtc

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import com.shxzhy.cast.CastApp
import com.shxzhy.cast.MainActivity
import com.shxzhy.cast.R
import com.shxzhy.cast.data.CastStatus

internal const val CAST_NOTIFICATION_ID = 1001

internal fun buildCastNotification(context: Context): Notification {
    val state = CastController.uiState.value
    val openIntent = PendingIntent.getActivity(
        context,
        0,
        Intent(context, MainActivity::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val stopIntent = PendingIntent.getService(
        context,
        1,
        Intent(context, CastForegroundService::class.java).setAction(CastForegroundService.ACTION_STOP),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val title = when (state.status) {
        CastStatus.CASTING -> "正在投屏至 ${state.receiverName.ifBlank { "接收端" }}"
        CastStatus.WAITING_APPROVAL -> "等待接收端确认"
        else -> "慧云快投连接中"
    }
    val text = "${state.source.label} · ${state.transport.label}"

    return NotificationCompat.Builder(context, CastApp.CHANNEL_CAST)
        .setSmallIcon(R.drawable.ic_stat_cast)
        .setContentTitle(title)
        .setContentText(text)
        .setOngoing(true)
        .setContentIntent(openIntent)
        .addAction(0, "停止投屏", stopIntent)
        .build()
}

internal fun ensureCastNotificationChannel(context: Context) {
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val channel = NotificationChannel(
        CastApp.CHANNEL_CAST,
        context.getString(R.string.notification_channel_cast),
        NotificationManager.IMPORTANCE_LOW,
    ).apply {
        description = context.getString(R.string.notification_channel_cast_desc)
        setShowBadge(false)
    }
    manager.createNotificationChannel(channel)
}

package com.shxzhy.cast

import android.app.Application
import android.os.StrictMode
import androidx.camera.camera2.Camera2Config
import androidx.camera.core.CameraSelector
import androidx.camera.core.CameraXConfig
import com.shxzhy.cast.data.AppUpdater
import com.shxzhy.cast.rtc.ensureCastNotificationChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class CastApp :
    Application(),
    CameraXConfig.Provider {
    // 跳过 CameraX 镜头朝向校验，避免单摄/上报异常设备初始化重试约 10 秒
    override fun getCameraXConfig(): CameraXConfig = CameraXConfig.Builder.fromConfig(Camera2Config.defaultConfig())
        .setAvailableCamerasLimiter(
            CameraSelector.Builder()
                .addCameraFilter { cameraInfos -> cameraInfos.toMutableList() }
                .build(),
        )
        .build()

    override fun onCreate() {
        super.onCreate()
        ensureCastNotificationChannel(this)
        appScope.launch { AppUpdater.clearCachedUpdates(applicationContext) }
        if (BuildConfig.DEBUG) {
            StrictMode.setThreadPolicy(
                StrictMode.ThreadPolicy.Builder()
                    .detectDiskReads()
                    .detectDiskWrites()
                    .detectNetwork()
                    .penaltyLog()
                    .build(),
            )
            StrictMode.setVmPolicy(
                StrictMode.VmPolicy.Builder()
                    .detectActivityLeaks()
                    .detectLeakedClosableObjects()
                    .penaltyLog()
                    .build(),
            )
        }
    }

    companion object {
        const val CHANNEL_CAST = "cast_active_channel"
        val appScope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}

package com.shxzhy.cast.rtc

import android.app.Activity
import android.content.Context
import android.content.Intent
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.CastStatus
import com.shxzhy.cast.data.QualityPreset
import com.shxzhy.cast.data.TransportMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import org.webrtc.EglBase
import org.webrtc.VideoSink
import java.lang.ref.WeakReference

data class CastUiState(
    val status: CastStatus = CastStatus.IDLE,
    val transport: TransportMode = TransportMode.IDLE,
    val source: CastSource = CastSource.SCREEN,
    val micEnabled: Boolean = false,
    val systemAudioEnabled: Boolean = true,
    val receiverName: String = "",
    val pairCode: String = "",
    val elapsedSeconds: Int = 0,
    val errorMessage: String? = null,
    val hasScreenProjection: Boolean = false,
    val isFrontCamera: Boolean = false,
    val isFrontCameraMirrored: Boolean = false,
)

// 全局投屏状态与前台服务控制入口，供 Activity/Compose 与 Service 共享
object CastController {
    private val _uiState = MutableStateFlow(CastUiState())
    val uiState: StateFlow<CastUiState> = _uiState.asStateFlow()

    internal var serviceRef: CastForegroundService? = null
        set(value) {
            field = value
            val sink = pendingPreviewSink?.get()
            if (value != null && sink != null) {
                value.attachPreviewSink(sink)
            }
        }
    private var pendingPreviewSink: WeakReference<VideoSink>? = null

    val eglContext: EglBase.Context?
        get() = serviceRef?.eglContext

    fun attachPreviewSink(sink: VideoSink?) {
        pendingPreviewSink = sink?.let { WeakReference(it) }
        serviceRef?.attachPreviewSink(sink)
    }

    fun detachPreviewSink(sink: VideoSink, onDetached: () -> Unit) {
        if (pendingPreviewSink?.get() === sink) {
            pendingPreviewSink = null
        }
        val service = serviceRef
        if (service != null) {
            service.attachPreviewSink(null, onDetached)
        } else {
            onDetached()
        }
    }

    fun clearError() {
        _uiState.update { it.copy(errorMessage = null) }
    }

    fun startCast(
        context: Context,
        serverUrl: String,
        code: String,
        source: CastSource,
        micEnabled: Boolean,
        systemAudioEnabled: Boolean,
        quality: QualityPreset,
        compatibilityMode: Boolean,
        projectionCode: Int = Activity.RESULT_CANCELED,
        projectionData: Intent? = null,
    ) {
        val intent = Intent(context, CastForegroundService::class.java).apply {
            action = CastForegroundService.ACTION_START
            putExtra(CastForegroundService.EXTRA_SERVER_URL, serverUrl)
            putExtra(CastForegroundService.EXTRA_CODE, code)
            putExtra(CastForegroundService.EXTRA_SOURCE, source.name)
            putExtra(CastForegroundService.EXTRA_MIC_ENABLED, micEnabled)
            putExtra(CastForegroundService.EXTRA_SYSTEM_AUDIO_ENABLED, systemAudioEnabled)
            putExtra(CastForegroundService.EXTRA_QUALITY, quality.name)
            putExtra(CastForegroundService.EXTRA_COMPATIBILITY_MODE, compatibilityMode)
            putExtra(CastForegroundService.EXTRA_PROJECTION_CODE, projectionCode)
            if (projectionData != null) {
                putExtra(CastForegroundService.EXTRA_PROJECTION_DATA, projectionData)
            }
        }
        context.startForegroundService(intent)
    }

    fun switchToCamera() {
        serviceRef?.switchSource(CastSource.CAMERA)
    }

    fun switchToScreen(projectionResultCode: Int = Activity.RESULT_CANCELED, projectionData: Intent? = null) {
        serviceRef?.switchToScreen(projectionResultCode, projectionData)
    }

    fun controlCamera(flip: Boolean = false, toggleMirror: Boolean = false, zoomFactor: Float? = null) {
        serviceRef?.controlCamera(flip = flip, toggleMirror = toggleMirror, zoomFactor = zoomFactor)
    }

    fun toggleMic(enabled: Boolean) {
        serviceRef?.setAudioConfig(micEnabled = enabled, systemAudioEnabled = _uiState.value.systemAudioEnabled)
    }

    fun toggleSystemAudio(enabled: Boolean) {
        serviceRef?.setAudioConfig(micEnabled = _uiState.value.micEnabled, systemAudioEnabled = enabled)
    }

    fun stopCast(context: Context) {
        val intent = Intent(context, CastForegroundService::class.java).apply {
            action = CastForegroundService.ACTION_STOP
        }
        context.startService(intent)
    }

    internal fun updateState(transform: (CastUiState) -> CastUiState) {
        _uiState.update(transform)
    }
}

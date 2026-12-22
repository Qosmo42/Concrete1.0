package com.shxzhy.cast.rtc

import android.content.Context
import android.media.projection.MediaProjection
import android.os.Build
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.IceServerConfig
import com.shxzhy.cast.data.QualityPreset
import com.shxzhy.cast.data.SignalingEnvelope
import com.shxzhy.cast.data.TransportMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import org.webrtc.EglBase
import org.webrtc.VideoSink

data class CastEngineCallbacks(
    val sendSignal: (SignalingEnvelope) -> Unit,
    val onTransportChanged: (TransportMode) -> Unit,
    val onError: (String) -> Unit,
    val onCameraFacingChanged: (isFront: Boolean) -> Unit,
    val onCameraMirrorChanged: (mirrored: Boolean) -> Unit,
)

data class CastSessionParams(
    val sessionId: String,
    val source: CastSource,
    val micEnabled: Boolean,
    val systemAudio: Boolean,
    val quality: QualityPreset,
    val compatibilityMode: Boolean,
    val iceServers: List<IceServerConfig>,
)

// 投屏媒体协调器：所有状态迁移收敛到单线程 rtcDispatcher + stateMutex 串行执行
@OptIn(ExperimentalCoroutinesApi::class)
class CastMediaEngine(
    context: Context,
    private val scope: CoroutineScope,
    initialUseFrontCamera: Boolean,
    initialFrontCameraMirrored: Boolean,
    private val callbacks: CastEngineCallbacks,
) {
    private val rtcDispatcher = Dispatchers.IO.limitedParallelism(1)
    private val stateMutex = Mutex()
    private val eglBase: EglBase = EglBase.create()
    private val captureController = MediaCaptureController(
        context = context,
        eglBase = eglBase,
        initialUseFrontCamera = initialUseFrontCamera,
        initialFrontCameraMirrored = initialFrontCameraMirrored,
        callbacks = MediaCaptureCallbacks(
            onCameraFacingChanged = callbacks.onCameraFacingChanged,
            onCameraMirrorChanged = callbacks.onCameraMirrorChanged,
            onDisplayChanged = { width, height, rotation ->
                onDisplayChanged(width, height, rotation)
            },
        ),
    )
    private val transport = RtcTransport(
        appContext = context.applicationContext,
        scope = scope,
        rtcDispatcher = rtcDispatcher,
        eglBase = eglBase,
        audioBufferDispatcher = captureController.audioBufferDispatcher,
        callbacks = RtcTransportCallbacks(
            sendSignal = callbacks.sendSignal,
            onTransportChanged = callbacks.onTransportChanged,
            onError = callbacks.onError,
        ),
    )

    private var sessionId: String = ""
    private var currentSource: CastSource = CastSource.SCREEN
    private var micEnabled: Boolean = false
    private var systemAudioEnabled: Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    private var currentQuality: QualityPreset = QualityPreset.FHD30

    val eglContext: EglBase.Context
        get() = eglBase.eglBaseContext

    fun attachPreviewSink(sink: VideoSink?, onDetached: (() -> Unit)? = null) {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                captureController.attachPreviewSink(sink)
                if (onDetached != null) {
                    withContext(Dispatchers.Main) { onDetached() }
                }
            }
        }
    }

    suspend fun attachMediaProjection(projection: MediaProjection, densityDpi: Int) {
        withEngineState {
            captureController.attachMediaProjection(projection, densityDpi)
        }
    }

    fun hasMediaProjection(): Boolean = captureController.hasMediaProjection()

    fun startSession(params: CastSessionParams) {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                startSessionLocked(params)
            }
        }
    }

    fun switchToSoftwareVideo() {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                transport.fallbackToSoftwareVideo()
            }
        }
    }

    fun handleAnswer(sessionId: String, sdpElement: JsonElement) {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                transport.handleAnswer(sessionId, sdpElement)
            }
        }
    }

    fun handleCandidate(sessionId: String, candidateElement: JsonElement) {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                transport.handleCandidate(sessionId, candidateElement)
            }
        }
    }

    fun onNetworkRestored() {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                transport.onNetworkRestored()
            }
        }
    }

    fun onScreenContentResized(width: Int, height: Int) {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                captureController.resizeScreenFromProjection(width, height)
            }
        }
    }

    private fun onDisplayChanged(width: Int, height: Int, rotation: Int) {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                captureController.resizeScreenFromDisplay(width, height, rotation)
            }
        }
    }

    suspend fun switchSource(nextSource: CastSource) {
        withEngineState {
            if (sessionId.isEmpty() || nextSource == currentSource) return@withEngineState
            currentSource = nextSource
            captureController.updateConfig(nextSource, micEnabled, systemAudioEnabled)

            val pcFactory = transport.ensureFactory()
            val wantAudio = syncAudioCaptureLocked()
            transport.detachVideoTrack()
            captureController.disposeVideoTrack()
            val nextTrack = captureController.createVideoTrack(pcFactory, nextSource, currentQuality)
                ?: return@withEngineState
            transport.replaceVideoTrack(nextTrack, nextSource, currentQuality)
            transport.setAudioEnabled(wantAudio, voiceProcessing = micEnabled)
        }
    }

    fun controlCamera(flip: Boolean = false, toggleMirror: Boolean = false, zoomFactor: Float? = null) {
        scope.launch(rtcDispatcher) {
            stateMutex.withLock {
                captureController.controlCamera(flip = flip, toggleMirror = toggleMirror, zoomFactor = zoomFactor)
            }
        }
    }

    suspend fun setAudioConfig(micEnabled: Boolean, systemAudioEnabled: Boolean) {
        withEngineState {
            if (sessionId.isEmpty()) return@withEngineState
            this.micEnabled = micEnabled
            this.systemAudioEnabled = systemAudioEnabled
            captureController.updateConfig(currentSource, micEnabled, systemAudioEnabled)

            val wantAudio = syncAudioCaptureLocked()
            transport.setAudioEnabled(wantAudio, voiceProcessing = micEnabled)
        }
    }

    suspend fun stopAllAsync() {
        withEngineState {
            stopAllLocked()
        }
    }

    suspend fun releaseAsync() {
        withEngineState {
            stopAllLocked()
            transport.release()
            eglBase.release()
        }
    }

    private suspend fun <T> withEngineState(block: suspend () -> T): T =
        withContext(rtcDispatcher) { stateMutex.withLock { block() } }

    private fun startSessionLocked(params: CastSessionParams) {
        stopTransportLocked()
        sessionId = params.sessionId
        currentSource = params.source
        micEnabled = params.micEnabled
        systemAudioEnabled = params.systemAudio
        currentQuality = params.quality
        captureController.updateConfig(params.source, params.micEnabled, params.systemAudio)
        callbacks.onTransportChanged(TransportMode.CONNECTING)

        val pcFactory = transport.ensureFactory()
        val videoTrack = captureController.createVideoTrack(pcFactory, params.source, params.quality)
        if (videoTrack == null && params.source == CastSource.SCREEN) {
            callbacks.onError("缺少屏幕共享权限")
        }
        val wantAudio = syncAudioCaptureLocked()
        transport.startSession(
            config = RtcSessionConfig(
                sessionId = params.sessionId,
                source = params.source,
                quality = params.quality,
                compatibilityMode = params.compatibilityMode,
                iceServers = params.iceServers,
            ),
            videoTrack = videoTrack,
            wantAudio = wantAudio,
            voiceProcessing = params.micEnabled,
        )
    }

    private fun stopAllLocked() {
        try {
            stopTransportLocked()
        } finally {
            captureController.releaseProjection()
            callbacks.onTransportChanged(TransportMode.IDLE)
        }
    }

    private fun syncAudioCaptureLocked(): Boolean {
        val wantAudio = captureController.syncSystemAudioCapture()
        transport.setMicMuted(!micEnabled)
        return wantAudio
    }

    private fun stopTransportLocked() {
        sessionId = ""
        captureController.disposeVideoTrack()
        transport.stopTransport()
    }
}

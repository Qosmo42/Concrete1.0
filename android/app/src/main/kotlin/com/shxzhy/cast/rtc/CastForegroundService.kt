package com.shxzhy.cast.rtc

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.shxzhy.cast.CastApp
import com.shxzhy.cast.data.CastPreferences
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.CastStatus
import com.shxzhy.cast.data.ChallengeSolver
import com.shxzhy.cast.data.QualityPreset
import com.shxzhy.cast.data.SignalingClient
import com.shxzhy.cast.data.SignalingEnvelope
import com.shxzhy.cast.data.TransportMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.webrtc.EglBase
import org.webrtc.VideoSink
import java.util.concurrent.atomic.AtomicBoolean

class CastForegroundService : Service() {
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val stopping = AtomicBoolean(false)

    private lateinit var prefs: CastPreferences
    private var mediaEngine: CastMediaEngine? = null
    private var signalingClient: SignalingClient? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private var elapsedJob: Job? = null
    private var connectJob: Job? = null
    private var stopJob: Job? = null
    private var startGeneration: Long = 0L
    private var activeSessionId: String = ""
    private var activeQuality: QualityPreset = QualityPreset.FHD30
    private var activeSystemAudio: Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    private var activeCompatibilityMode: Boolean = false

    val eglContext: EglBase.Context?
        get() = mediaEngine?.eglContext

    override fun onCreate() {
        super.onCreate()
        prefs = CastPreferences(this)
        mediaEngine = CastMediaEngine(
            context = this,
            scope = serviceScope,
            initialUseFrontCamera = prefs.useFrontCamera,
            initialFrontCameraMirrored = prefs.frontCameraMirrored,
            callbacks = CastEngineCallbacks(
                sendSignal = { envelope -> signalingClient?.send(envelope) },
                onTransportChanged = { mode ->
                    CastController.updateState { it.copy(transport = mode) }
                    updateNotification()
                },
                onError = { msg ->
                    serviceScope.launch {
                        CastController.updateState { it.copy(errorMessage = msg) }
                        stopSessionAndSelf(sendStop = true)
                    }
                },
                onCameraFacingChanged = { isFront ->
                    prefs.useFrontCamera = isFront
                    CastController.updateState { it.copy(isFrontCamera = isFront) }
                },
                onCameraMirrorChanged = { mirrored ->
                    if (prefs.useFrontCamera) {
                        prefs.frontCameraMirrored = mirrored
                    }
                    CastController.updateState { it.copy(isFrontCameraMirrored = mirrored) }
                },
            ),
        )
        CastController.serviceRef = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSessionAndSelf()
            }

            ACTION_START -> {
                handleStartCommand(intent)
            }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        unregisterNetworkCallback()
        connectJob?.cancel()
        connectJob = null
        elapsedJob?.cancel()
        elapsedJob = null
        activeSessionId = ""
        signalingClient?.close(sendStop = false)
        signalingClient = null
        val engine = mediaEngine
        mediaEngine = null
        if (engine != null) {
            CastApp.appScope.launch { engine.releaseAsync() }
        }
        if (CastController.serviceRef === this) {
            CastController.serviceRef = null
        }
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    fun attachPreviewSink(sink: VideoSink?, onDetached: (() -> Unit)? = null) {
        val engine = mediaEngine
        if (engine != null) {
            engine.attachPreviewSink(sink, onDetached)
        } else {
            onDetached?.invoke()
        }
    }

    fun switchSource(nextSource: CastSource) {
        serviceScope.launch {
            val state = CastController.uiState.value
            promoteForeground(nextSource, state.micEnabled, state.systemAudioEnabled)
            mediaEngine?.switchSource(nextSource)
            CastController.updateState { it.copy(source = nextSource) }
            notifyMeta()
            updateNotification()
        }
    }

    fun switchToScreen(resultCode: Int, data: Intent?) {
        serviceScope.launch {
            val state = CastController.uiState.value
            val keepCameraType = state.source == CastSource.CAMERA
            // Android 14+ 要求先以 mediaProjection 前台类型运行，才能调用 getMediaProjection
            promoteForeground(
                CastSource.SCREEN,
                state.micEnabled,
                state.systemAudioEnabled,
                keepCameraType = keepCameraType,
            )
            if (mediaEngine?.hasMediaProjection() != true && resultCode == Activity.RESULT_OK && data != null) {
                obtainAndAttachProjection(resultCode, data)
            }
            if (mediaEngine?.hasMediaProjection() != true) {
                promoteForeground(state.source, state.micEnabled, state.systemAudioEnabled)
                CastController.updateState { it.copy(errorMessage = "未获取屏幕共享权限") }
                return@launch
            }
            mediaEngine?.switchSource(CastSource.SCREEN)
            promoteForeground(CastSource.SCREEN, state.micEnabled, state.systemAudioEnabled)
            CastController.updateState {
                it.copy(
                    source = CastSource.SCREEN,
                    hasScreenProjection = mediaEngine?.hasMediaProjection() == true,
                )
            }
            notifyMeta()
            updateNotification()
        }
    }

    fun controlCamera(flip: Boolean = false, toggleMirror: Boolean = false, zoomFactor: Float? = null) {
        mediaEngine?.controlCamera(flip = flip, toggleMirror = toggleMirror, zoomFactor = zoomFactor)
    }

    fun setAudioConfig(micEnabled: Boolean, systemAudioEnabled: Boolean) {
        serviceScope.launch {
            val currentSource = CastController.uiState.value.source
            activeSystemAudio = systemAudioEnabled
            prefs.micEnabled = micEnabled
            prefs.systemAudioEnabled = systemAudioEnabled
            promoteForeground(currentSource, micEnabled, systemAudioEnabled)
            mediaEngine?.setAudioConfig(micEnabled = micEnabled, systemAudioEnabled = systemAudioEnabled)
            CastController.updateState {
                it.copy(micEnabled = micEnabled, systemAudioEnabled = systemAudioEnabled)
            }
            notifyMeta()
        }
    }

    private data class StartParams(
        val serverUrl: String,
        val code: String,
        val source: CastSource,
        val micEnabled: Boolean,
        val systemAudioEnabled: Boolean,
        val quality: QualityPreset,
        val compatibilityMode: Boolean,
        val projectionCode: Int,
        val projectionData: Intent?,
    )

    private fun parseStartParams(intent: Intent): StartParams {
        val projectionData = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(EXTRA_PROJECTION_DATA, Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(EXTRA_PROJECTION_DATA)
        }
        return StartParams(
            serverUrl = intent.getStringExtra(EXTRA_SERVER_URL).orEmpty(),
            code = intent.getStringExtra(EXTRA_CODE).orEmpty(),
            source = CastSource.entries.firstOrNull {
                it.name == intent.getStringExtra(EXTRA_SOURCE)
            } ?: CastSource.SCREEN,
            micEnabled = intent.getBooleanExtra(EXTRA_MIC_ENABLED, false),
            systemAudioEnabled = intent.getBooleanExtra(
                EXTRA_SYSTEM_AUDIO_ENABLED,
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q,
            ),
            quality = QualityPreset.entries.firstOrNull {
                it.name == intent.getStringExtra(EXTRA_QUALITY)
            } ?: QualityPreset.FHD30,
            compatibilityMode = intent.getBooleanExtra(EXTRA_COMPATIBILITY_MODE, false),
            projectionCode = intent.getIntExtra(EXTRA_PROJECTION_CODE, Activity.RESULT_CANCELED),
            projectionData = projectionData,
        )
    }

    private fun handleStartCommand(intent: Intent) {
        startGeneration += 1
        val gen = startGeneration
        stopping.set(false)
        val params = parseStartParams(intent)
        activeQuality = params.quality
        activeSystemAudio = params.systemAudioEnabled
        activeCompatibilityMode = params.compatibilityMode
        promoteForeground(params.source, params.micEnabled, params.systemAudioEnabled)
        registerNetworkCallback()

        connectJob?.cancel()
        connectJob = serviceScope.launch {
            stopJob?.join()
            if (startGeneration != gen) return@launch
            if (!prepareScreenProjectionIfNeeded(params)) return@launch

            CastController.updateState {
                it.copy(
                    status = CastStatus.PREPARING,
                    transport = TransportMode.CONNECTING,
                    source = params.source,
                    micEnabled = params.micEnabled,
                    systemAudioEnabled = params.systemAudioEnabled,
                    receiverName = "",
                    pairCode = "",
                    elapsedSeconds = 0,
                    errorMessage = null,
                    hasScreenProjection = mediaEngine?.hasMediaProjection() == true,
                )
            }

            connectAndJoin(params)
        }
    }

    private suspend fun prepareScreenProjectionIfNeeded(params: StartParams): Boolean {
        if (params.source != CastSource.SCREEN) return true
        if (params.projectionCode != Activity.RESULT_OK || params.projectionData == null) {
            CastController.updateState { it.copy(errorMessage = "未获取屏幕共享权限") }
            stopSessionAndSelf()
            return false
        }
        if (!obtainAndAttachProjection(params.projectionCode, params.projectionData)) {
            CastController.updateState { it.copy(errorMessage = "启动屏幕录制服务失败") }
            stopSessionAndSelf()
            return false
        }
        return true
    }

    private suspend fun connectAndJoin(params: StartParams) {
        val challengePayload = try {
            ChallengeSolver.fetchAndSolve(params.serverUrl)
        } catch (e: Exception) {
            CastController.updateState { it.copy(errorMessage = e.message ?: "连接服务器失败") }
            stopSessionAndSelf()
            return
        }

        val effectiveSysAudio = isSystemAudioEffective(params.source, params.systemAudioEnabled)
        val effectiveMic = params.micEnabled && hasRecordAudioPermission()
        signalingClient?.close()
        val client = SignalingClient(
            scope = serviceScope,
            onOpen = {
                signalingClient?.send(
                    SignalingEnvelope(
                        type = "cast:join",
                        code = params.code,
                        clientType = "android",
                        source = params.source.wireValue,
                        hasAudio = effectiveMic || effectiveSysAudio,
                        audioMode = wireAudioMode(effectiveMic, effectiveSysAudio),
                        challengePayload = challengePayload,
                    ),
                )
            },
            onMessage = { msg ->
                serviceScope.launch { handleSignalingMessage(msg) }
            },
            onClosed = { errMsg ->
                serviceScope.launch {
                    if (errMsg != null && CastController.uiState.value.status != CastStatus.IDLE) {
                        CastController.updateState { it.copy(errorMessage = errMsg) }
                    }
                    stopSessionAndSelf()
                }
            },
        )
        signalingClient = client
        client.connect(params.serverUrl)
    }

    private fun handleSignalingMessage(msg: SignalingEnvelope) {
        when (msg.type) {
            "cast:waiting_approval" -> handleWaitingApproval(msg)
            "cast:accepted" -> handleCastAccepted(msg)
            "signal:answer", "signal:candidate" -> handleRtcSignal(msg)
            "cast:request_software_video" -> handleSoftwareVideoRequest(msg)
            "cast:rejected" -> finishWithError(msg.message ?: "接收端拒绝了投屏请求")
            "cast:ended" -> handleCastEnded(msg)
            "cast:error" -> finishWithError(msg.message ?: "投屏失败")
        }
    }

    private fun handleWaitingApproval(msg: SignalingEnvelope) {
        CastController.updateState {
            it.copy(
                status = CastStatus.WAITING_APPROVAL,
                receiverName = msg.receiverName.orEmpty(),
                pairCode = msg.pairCode.orEmpty(),
            )
        }
        updateNotification()
    }

    private fun handleSoftwareVideoRequest(msg: SignalingEnvelope) {
        val sid = msg.sessionId
        if (sid != null && sid != activeSessionId) return
        mediaEngine?.switchToSoftwareVideo()
    }

    private fun handleRtcSignal(msg: SignalingEnvelope) {
        val sid = msg.sessionId ?: return
        if (msg.type == "signal:answer") {
            msg.sdp?.let { mediaEngine?.handleAnswer(sid, it) }
        } else {
            msg.candidate?.let { mediaEngine?.handleCandidate(sid, it) }
        }
    }

    private fun handleCastEnded(msg: SignalingEnvelope) {
        if (msg.reason != "sender_stopped") {
            CastController.updateState { it.copy(errorMessage = msg.message ?: "投屏已结束") }
        }
        stopSessionAndSelf(sendStop = false)
    }

    private fun handleCastAccepted(msg: SignalingEnvelope) {
        val sid = msg.sessionId ?: return
        activeSessionId = sid
        val state = CastController.uiState.value
        CastController.updateState {
            it.copy(
                status = CastStatus.CASTING,
                receiverName = msg.receiverName ?: "接收端",
                errorMessage = null,
            )
        }
        startElapsedTimer()
        updateNotification()
        mediaEngine?.startSession(
            CastSessionParams(
                sessionId = sid,
                source = state.source,
                micEnabled = state.micEnabled,
                systemAudio = activeSystemAudio,
                quality = activeQuality,
                compatibilityMode = activeCompatibilityMode,
                iceServers = msg.iceServers.orEmpty(),
            ),
        )
    }

    private fun finishWithError(message: String) {
        CastController.updateState { it.copy(errorMessage = message) }
        stopSessionAndSelf(sendStop = false)
    }

    private suspend fun obtainAndAttachProjection(resultCode: Int, data: Intent): Boolean {
        val manager = getSystemService(MediaProjectionManager::class.java) ?: return false
        val projection = runCatching { manager.getMediaProjection(resultCode, data) }.getOrNull() ?: return false
        projection.registerCallback(
            object : MediaProjection.Callback() {
                override fun onStop() {
                    if (stopping.get()) return
                    serviceScope.launch {
                        if (CastController.uiState.value.source == CastSource.SCREEN) {
                            stopSessionAndSelf(sendStop = true)
                        } else {
                            CastController.updateState { it.copy(hasScreenProjection = false) }
                        }
                    }
                }

                override fun onCapturedContentResize(width: Int, height: Int) {
                    if (stopping.get() || width <= 0 || height <= 0) return
                    mediaEngine?.onScreenContentResized(width, height)
                }
            },
            null,
        )
        val density = resources.displayMetrics.densityDpi
        mediaEngine?.attachMediaProjection(projection, density)
        return true
    }

    private fun notifyMeta() {
        if (activeSessionId.isEmpty()) return
        val state = CastController.uiState.value
        val effectiveSysAudio = isSystemAudioEffective(state.source, state.systemAudioEnabled)
        val effectiveMic = state.micEnabled && hasRecordAudioPermission()
        signalingClient?.send(
            SignalingEnvelope(
                type = "cast:meta",
                sessionId = activeSessionId,
                source = state.source.wireValue,
                hasAudio = effectiveMic || effectiveSysAudio,
                audioMode = wireAudioMode(effectiveMic, effectiveSysAudio),
            ),
        )
    }

    private fun startElapsedTimer() {
        elapsedJob?.cancel()
        elapsedJob = serviceScope.launch {
            while (isActive) {
                delay(TICK_INTERVAL_MS)
                CastController.updateState { it.copy(elapsedSeconds = it.elapsedSeconds + 1) }
            }
        }
    }

    private fun registerNetworkCallback() {
        if (networkCallback != null) return
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                mediaEngine?.onNetworkRestored()
            }
        }
        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build()
        runCatching {
            cm.registerNetworkCallback(request, callback)
            networkCallback = callback
        }
    }

    private fun unregisterNetworkCallback() {
        val cb = networkCallback ?: return
        networkCallback = null
        val cm = getSystemService(ConnectivityManager::class.java) ?: return
        runCatching { cm.unregisterNetworkCallback(cb) }
    }

    private fun stopSessionAndSelf(sendStop: Boolean = true) {
        if (!stopping.compareAndSet(false, true)) return
        val gen = startGeneration
        unregisterNetworkCallback()
        connectJob?.cancel()
        connectJob = null
        elapsedJob?.cancel()
        elapsedJob = null
        activeSessionId = ""
        signalingClient?.close(sendStop = sendStop)
        signalingClient = null
        CastController.updateState {
            it.copy(
                status = CastStatus.IDLE,
                transport = TransportMode.IDLE,
                receiverName = "",
                pairCode = "",
                elapsedSeconds = 0,
                hasScreenProjection = false,
                isFrontCamera = prefs.useFrontCamera,
                isFrontCameraMirrored = prefs.useFrontCamera && prefs.frontCameraMirrored,
            )
        }
        val engine = mediaEngine
        stopJob = serviceScope.launch {
            runCatching { engine?.stopAllAsync() }
            if (startGeneration == gen) {
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
            }
        }
    }

    private fun hasRecordAudioPermission(): Boolean =
        ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    private fun isSystemAudioEffective(source: CastSource, systemAudioEnabled: Boolean): Boolean =
        source == CastSource.SCREEN &&
            systemAudioEnabled &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            hasRecordAudioPermission()

    private fun promoteForeground(
        source: CastSource,
        micEnabled: Boolean,
        systemAudioEnabled: Boolean,
        keepCameraType: Boolean = false,
    ) {
        val notification = buildCastNotification(this)
        val effectiveAudio = (micEnabled && hasRecordAudioPermission()) ||
            isSystemAudioEffective(source, systemAudioEnabled)
        var fgType = 0
        if (source == CastSource.SCREEN || mediaEngine?.hasMediaProjection() == true) {
            fgType = fgType or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        }
        if ((source == CastSource.CAMERA || keepCameraType) &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
        ) {
            fgType = fgType or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        }
        if (effectiveAudio && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            fgType = fgType or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        if (fgType == 0) {
            fgType = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        }
        ServiceCompat.startForeground(this, CAST_NOTIFICATION_ID, notification, fgType)
    }

    private fun updateNotification() {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        manager.notify(CAST_NOTIFICATION_ID, buildCastNotification(this))
    }

    companion object {
        const val ACTION_START = "com.shxzhy.cast.action.START"
        const val ACTION_STOP = "com.shxzhy.cast.action.STOP"

        const val EXTRA_SERVER_URL = "server_url"
        const val EXTRA_CODE = "code"
        const val EXTRA_SOURCE = "source"
        const val EXTRA_MIC_ENABLED = "mic_enabled"
        const val EXTRA_SYSTEM_AUDIO_ENABLED = "system_audio_enabled"
        const val EXTRA_QUALITY = "quality"
        const val EXTRA_COMPATIBILITY_MODE = "compatibility_mode"
        const val EXTRA_PROJECTION_CODE = "projection_code"
        const val EXTRA_PROJECTION_DATA = "projection_data"

        private fun wireAudioMode(mic: Boolean, sys: Boolean): String = when {
            mic -> "mic"
            sys -> "system"
            else -> "off"
        }

        private const val TICK_INTERVAL_MS = 1000L
    }
}

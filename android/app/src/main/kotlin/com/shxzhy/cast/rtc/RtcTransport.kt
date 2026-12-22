package com.shxzhy.cast.rtc

import android.content.Context
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.IceCandidatePayload
import com.shxzhy.cast.data.IceServerConfig
import com.shxzhy.cast.data.QualityPreset
import com.shxzhy.cast.data.SdpPayload
import com.shxzhy.cast.data.SignalingEnvelope
import com.shxzhy.cast.data.TransportMode
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStreamTrack
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpSender
import org.webrtc.RtpTransceiver
import org.webrtc.SessionDescription
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule

internal data class RtcTransportCallbacks(
    val sendSignal: (SignalingEnvelope) -> Unit,
    val onTransportChanged: (TransportMode) -> Unit,
    val onError: (String) -> Unit,
)

internal data class RtcSessionConfig(
    val sessionId: String,
    val source: CastSource,
    val quality: QualityPreset,
    val compatibilityMode: Boolean,
    val iceServers: List<IceServerConfig>,
)

// 单连接 WebRTC 传输状态机：支持 STUN/TURN 并发选路、ICE 重启恢复与本地音频模块管理
internal class RtcTransport(
    private val appContext: Context,
    private val scope: CoroutineScope,
    private val rtcDispatcher: CoroutineDispatcher,
    private val eglBase: EglBase,
    private val audioBufferDispatcher: AudioBufferCallbackDispatcher,
    private val callbacks: RtcTransportCallbacks,
) {
    private val json = Json { ignoreUnknownKeys = true }

    private var factory: PeerConnectionFactory? = null
    private var audioModule: JavaAudioDeviceModule? = null
    private var peerConnection: PeerConnection? = null
    private var videoSender: RtpSender? = null
    private var audioSender: RtpSender? = null
    private var audioSource: AudioSource? = null
    private var audioTrack: AudioTrack? = null
    private var audioVoiceProcessing: Boolean? = null

    private var sessionId: String = ""
    private var currentSource: CastSource = CastSource.SCREEN
    private var currentQuality: QualityPreset = QualityPreset.FHD30
    private var iceRestartAttempts: Int = 0
    private var softwareVideoFallbackUsed = false

    private var connected = false
    private var remoteDescriptionSet = false
    private val pendingCandidates = mutableListOf<IceCandidate>()
    private var connectTimeoutJob: Job? = null
    private var disconnectJob: Job? = null
    private var retryJob: Job? = null

    fun ensureFactory(): PeerConnectionFactory {
        factory?.let { return it }
        val (created, adm) = createRtcFactory(
            appContext = appContext,
            eglContext = eglBase.eglBaseContext,
            audioBufferDispatcher = audioBufferDispatcher,
        )
        audioModule = adm
        factory = created
        return created
    }

    fun startSession(config: RtcSessionConfig, videoTrack: VideoTrack?, wantAudio: Boolean, voiceProcessing: Boolean) {
        resetSession()
        sessionId = config.sessionId
        currentSource = config.source
        currentQuality = config.quality

        val pcFactory = ensureFactory()
        val pc = createPeerConnection(pcFactory, config.iceServers, config.sessionId)
        if (pc == null) {
            callbacks.onError("初始化 WebRTC 连接失败")
            return
        }
        peerConnection = pc

        if (videoTrack != null) {
            val sender = pc.addTrack(videoTrack, listOf("cast-stream"))
            videoSender = sender
            if (sender != null) {
                applyVideoSenderParameters(sender, currentQuality, currentSource)
            }
        }
        if (wantAudio) {
            val aTrack = createAudioTrack(pcFactory, voiceProcessing)
            val sender = pc.addTrack(aTrack, listOf("cast-stream"))
            audioSender = sender
            if (sender != null) {
                applyAudioSenderParameters(sender, currentQuality)
            }
        } else {
            // 预先保留单条 sendonly 音频通道，投屏中途开关麦克风或系统音直接 setTrack，不触发重协商与闪烁
            val transceiver = pc.addTransceiver(
                MediaStreamTrack.MediaType.MEDIA_TYPE_AUDIO,
                RtpTransceiver.RtpTransceiverInit(
                    RtpTransceiver.RtpTransceiverDirection.SEND_ONLY,
                    listOf("cast-stream"),
                ),
            )
            audioSender = transceiver?.sender
        }

        if (config.compatibilityMode && preferVp8Codec(pc)) {
            softwareVideoFallbackUsed = true
        }
        armConnectTimeout(config.sessionId)
        createAndSendOffer(config.sessionId)
    }

    // 接收端无法解码当前视频流时，切换到 VP8 并重新协商 SDP
    fun fallbackToSoftwareVideo() {
        val pc = peerConnection ?: return
        if (sessionId.isEmpty() || softwareVideoFallbackUsed) return
        if (!preferVp8Codec(pc)) return
        softwareVideoFallbackUsed = true
        createAndSendOffer(sessionId)
    }

    private fun preferVp8Codec(pc: PeerConnection): Boolean {
        val transceiver = pc.transceivers.firstOrNull {
            it.mediaType == MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO
        } ?: return false
        val codecs = ensureFactory()
            .getRtpSenderCapabilities(MediaStreamTrack.MediaType.MEDIA_TYPE_VIDEO)
            .codecs
        val vp8 = codecs.filter { codec ->
            codec.mimeType.orEmpty().equals("video/VP8", ignoreCase = true) ||
                codec.name.orEmpty().equals("VP8", ignoreCase = true)
        }
        val vp8Payload = vp8.firstOrNull()?.preferredPayloadType
        val rtx = codecs.filter { codec ->
            vp8Payload != null &&
                (
                    codec.mimeType.orEmpty().equals("video/rtx", ignoreCase = true) ||
                        codec.name.orEmpty().equals("rtx", ignoreCase = true)
                    ) &&
                codec.parameters?.get("apt") == vp8Payload.toString()
        }
        val preferred = vp8 + rtx
        if (preferred.isEmpty()) return false
        val result = runCatching { transceiver.setCodecPreferences(preferred) }.getOrNull()
        return result != null && result.isSuccess
    }

    fun handleAnswer(sessionId: String, sdpElement: JsonElement) {
        val pc = peerConnection ?: return
        if (this.sessionId != sessionId) return
        val payload = runCatching { json.decodeFromJsonElement<SdpPayload>(sdpElement) }.getOrNull() ?: return
        val tunedSdp = injectAudioOpusSdp(
            injectVideoBitrateSdp(payload.sdp, currentQuality.maxBitrateBps),
            currentQuality.maxAudioBitrateBps,
        )
        val desc = SessionDescription(SessionDescription.Type.ANSWER, tunedSdp)

        pc.setRemoteDescription(
            object : SimpleSdpObserver() {
                override fun onSetSuccess() {
                    scope.launch(rtcDispatcher) {
                        if (this@RtcTransport.sessionId != sessionId) return@launch
                        remoteDescriptionSet = true
                        val queued = pendingCandidates.toList()
                        pendingCandidates.clear()
                        for (candidate in queued) {
                            pc.addIceCandidate(candidate)
                        }
                        videoSender?.let { applyVideoSenderParameters(it, currentQuality, currentSource) }
                        audioSender?.let { applyAudioSenderParameters(it, currentQuality) }
                    }
                }

                override fun onSetFailure(error: String?) {
                    scope.launch(rtcDispatcher) {
                        if (this@RtcTransport.sessionId == sessionId) {
                            scheduleRecovery("媒体协商失败，请重试")
                        }
                    }
                }
            },
            desc,
        )
    }

    fun handleCandidate(sessionId: String, candidateElement: JsonElement) {
        val pc = peerConnection ?: return
        if (this.sessionId != sessionId) return
        val payload = runCatching { json.decodeFromJsonElement<IceCandidatePayload>(candidateElement) }.getOrNull()
            ?: return
        val ice = IceCandidate(payload.sdpMid.orEmpty(), payload.sdpMLineIndex, payload.candidate)
        if (!remoteDescriptionSet) {
            pendingCandidates.add(ice)
        } else {
            pc.addIceCandidate(ice)
        }
    }

    fun onNetworkRestored() {
        if (sessionId.isEmpty()) return
        val pc = peerConnection ?: return
        val state = pc.iceConnectionState()
        if (state == PeerConnection.IceConnectionState.DISCONNECTED ||
            state == PeerConnection.IceConnectionState.FAILED
        ) {
            scheduleRecovery("网络连接恢复重试失败", immediate = true)
        }
    }

    fun detachVideoTrack() {
        videoSender?.setTrack(null, false)
    }

    fun replaceVideoTrack(track: VideoTrack?, source: CastSource, quality: QualityPreset) {
        currentSource = source
        currentQuality = quality
        val sender = videoSender
        if (sender != null) {
            sender.setTrack(track, false)
            applyVideoSenderParameters(sender, currentQuality, currentSource)
            return
        }
        val created = track?.let { peerConnection?.addTrack(it, listOf("cast-stream")) }
        videoSender = created
        if (created != null) {
            applyVideoSenderParameters(created, currentQuality, currentSource)
            createAndSendOffer(sessionId)
        }
    }

    fun setAudioEnabled(wantAudio: Boolean, voiceProcessing: Boolean) {
        val pc = peerConnection ?: return
        val pcFactory = ensureFactory()
        if (!wantAudio) {
            audioSender?.setTrack(null, false)
            disposeAudio()
            return
        }
        val needRecreate = audioTrack == null || audioVoiceProcessing != voiceProcessing
        val track = if (needRecreate) {
            audioSender?.setTrack(null, false)
            createAudioTrack(pcFactory, voiceProcessing)
        } else {
            audioTrack ?: createAudioTrack(pcFactory, voiceProcessing)
        }
        val sender = audioSender
        if (sender != null) {
            if (sender.track() != track) {
                sender.setTrack(track, false)
            }
            applyAudioSenderParameters(sender, currentQuality)
        } else {
            val created = pc.addTrack(track, listOf("cast-stream"))
            audioSender = created
            if (created != null) {
                applyAudioSenderParameters(created, currentQuality)
            }
            createAndSendOffer(sessionId)
        }
    }

    fun setMicMuted(muted: Boolean) {
        audioModule?.setMicrophoneMute(muted)
    }

    fun stopTransport() {
        resetSession()
    }

    fun release() {
        factory?.dispose()
        factory = null
        audioModule?.release()
        audioModule = null
    }

    private fun resetSession() {
        sessionId = ""
        softwareVideoFallbackUsed = false
        connected = false
        iceRestartAttempts = 0
        remoteDescriptionSet = false
        pendingCandidates.clear()
        cancelTimers()
        closePeerConnection()
    }

    private fun closePeerConnection() {
        audioSender?.setTrack(null, false)
        disposeAudio()
        videoSender = null
        audioSender = null
        peerConnection?.close()
        peerConnection?.dispose()
        peerConnection = null
    }

    private fun createPeerConnection(
        pcFactory: PeerConnectionFactory,
        iceServers: List<IceServerConfig>,
        sessionId: String,
    ): PeerConnection? {
        val webrtcIce = iceServers.mapNotNull { server ->
            if (server.urls.isEmpty()) {
                null
            } else {
                PeerConnection.IceServer.builder(server.urls).apply {
                    if (!server.username.isNullOrEmpty()) setUsername(server.username)
                    if (!server.credential.isNullOrEmpty()) setPassword(server.credential)
                }.createIceServer()
            }
        }
        val rtcConfig = PeerConnection.RTCConfiguration(webrtcIce).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
        }
        return pcFactory.createPeerConnection(
            rtcConfig,
            object : SimplePeerConnectionObserver() {
                override fun onIceCandidate(candidate: IceCandidate) {
                    scope.launch(rtcDispatcher) {
                        if (this@RtcTransport.sessionId != sessionId) return@launch
                        val payload = IceCandidatePayload(
                            candidate = candidate.sdp,
                            sdpMid = candidate.sdpMid,
                            sdpMLineIndex = candidate.sdpMLineIndex,
                        )
                        callbacks.sendSignal(
                            SignalingEnvelope(
                                type = "signal:candidate",
                                sessionId = sessionId,
                                candidate = json.encodeToJsonElement(payload),
                            ),
                        )
                    }
                }

                override fun onConnectionChange(newState: PeerConnection.PeerConnectionState) {
                    scope.launch(rtcDispatcher) {
                        handleConnectionState(sessionId, newState)
                    }
                }

                override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState) {
                    scope.launch(rtcDispatcher) {
                        handleIceConnectionState(sessionId, newState)
                    }
                }
            },
        )
    }

    private fun handleIceConnectionState(sessionId: String, newState: PeerConnection.IceConnectionState) {
        if (this.sessionId != sessionId) return
        when (newState) {
            PeerConnection.IceConnectionState.CONNECTED,
            PeerConnection.IceConnectionState.COMPLETED,
            -> markConnected()

            PeerConnection.IceConnectionState.FAILED -> scheduleRecovery("媒体连接中断，请重试")

            PeerConnection.IceConnectionState.DISCONNECTED -> scheduleDisconnectRecovery()

            else -> Unit
        }
    }

    private fun handleConnectionState(sessionId: String, state: PeerConnection.PeerConnectionState) {
        if (this.sessionId != sessionId) return
        when (state) {
            PeerConnection.PeerConnectionState.CONNECTED -> markConnected()
            PeerConnection.PeerConnectionState.FAILED -> scheduleRecovery("媒体连接中断，请重试")
            PeerConnection.PeerConnectionState.DISCONNECTED -> scheduleDisconnectRecovery()
            else -> Unit
        }
    }

    private fun markConnected() {
        connected = true
        iceRestartAttempts = 0
        cancelTimers()
        callbacks.onTransportChanged(TransportMode.CONNECTED)
    }

    private fun scheduleDisconnectRecovery() {
        if (!connected || disconnectJob != null) return
        val targetSession = sessionId
        disconnectJob = scope.launch(rtcDispatcher) {
            delay(DISCONNECT_GRACE_MS)
            disconnectJob = null
            if (sessionId == targetSession) {
                scheduleRecovery("网络连接中断，请重试")
            }
        }
    }

    private fun scheduleRecovery(errorMessage: String, immediate: Boolean = false) {
        if (sessionId.isEmpty() || retryJob != null) return
        if (iceRestartAttempts >= MAX_ICE_RESTART_ATTEMPTS) {
            cancelTimers()
            callbacks.onError(errorMessage)
            return
        }
        val targetSession = sessionId
        iceRestartAttempts += 1
        connected = false
        disconnectJob?.cancel()
        disconnectJob = null
        callbacks.onTransportChanged(TransportMode.CONNECTING)
        val delayMs = if (immediate) 0L else iceRestartAttempts * RETRY_BACKOFF_STEP_MS
        retryJob = scope.launch(rtcDispatcher) {
            if (delayMs > 0) delay(delayMs)
            retryJob = null
            if (sessionId != targetSession || peerConnection == null) return@launch
            armConnectTimeout(targetSession)
            createAndSendOffer(targetSession, iceRestart = true)
        }
    }

    private fun createAndSendOffer(sessionId: String, iceRestart: Boolean = false) {
        val pc = peerConnection ?: return
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "false"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
            if (iceRestart) {
                mandatory.add(MediaConstraints.KeyValuePair("IceRestart", "true"))
            }
        }
        pc.createOffer(
            object : SimpleSdpObserver() {
                override fun onCreateSuccess(desc: SessionDescription) {
                    scope.launch(rtcDispatcher) {
                        val activePc = peerConnection
                        if (activePc == null || this@RtcTransport.sessionId != sessionId) {
                            return@launch
                        }
                        activePc.setLocalDescription(
                            object : SimpleSdpObserver() {
                                override fun onSetSuccess() {
                                    scope.launch(rtcDispatcher) {
                                        if (this@RtcTransport.sessionId != sessionId) return@launch
                                        val payload = SdpPayload(type = "offer", sdp = desc.description)
                                        callbacks.sendSignal(
                                            SignalingEnvelope(
                                                type = "signal:offer",
                                                sessionId = sessionId,
                                                sdp = json.encodeToJsonElement(payload),
                                            ),
                                        )
                                    }
                                }

                                override fun onSetFailure(error: String?) {
                                    scope.launch(rtcDispatcher) {
                                        if (this@RtcTransport.sessionId == sessionId) {
                                            scheduleRecovery("设置本地媒体描述失败，请重试")
                                        }
                                    }
                                }
                            },
                            desc,
                        )
                    }
                }

                override fun onCreateFailure(error: String?) {
                    scope.launch(rtcDispatcher) {
                        if (this@RtcTransport.sessionId == sessionId) {
                            scheduleRecovery("发起媒体协商失败，请重试")
                        }
                    }
                }
            },
            constraints,
        )
    }

    private fun armConnectTimeout(sessionId: String) {
        connectTimeoutJob?.cancel()
        connectTimeoutJob = scope.launch(rtcDispatcher) {
            delay(CONNECT_TIMEOUT_MS)
            if (!connected && this@RtcTransport.sessionId == sessionId) {
                scheduleRecovery("媒体连接超时，请检查网络后重试")
            }
        }
    }

    private fun createAudioTrack(pcFactory: PeerConnectionFactory, voiceProcessing: Boolean): AudioTrack {
        disposeAudio()
        val aSource = pcFactory.createAudioSource(buildAudioConstraints(voiceProcessing))
        audioSource = aSource
        audioVoiceProcessing = voiceProcessing
        val track = pcFactory.createAudioTrack("cast-audio-${System.currentTimeMillis()}", aSource)
        track.setEnabled(true)
        audioTrack = track
        return track
    }

    // 纯系统内录关闭 WebRTC 软件语音滤波，保留高保真媒体音质；开启麦克风时启用回声消除与降噪
    private fun buildAudioConstraints(voiceProcessing: Boolean): MediaConstraints {
        val flag = voiceProcessing.toString()
        return MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", flag))
            mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", flag))
            mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", flag))
            mandatory.add(MediaConstraints.KeyValuePair("googHighpassFilter", flag))
            mandatory.add(MediaConstraints.KeyValuePair("googTypingNoiseDetection", flag))
            mandatory.add(MediaConstraints.KeyValuePair("googAudioMirroring", "false"))
        }
    }

    private fun disposeAudio() {
        audioTrack?.dispose()
        audioTrack = null
        audioSource?.dispose()
        audioSource = null
        audioVoiceProcessing = null
    }

    private fun cancelTimers() {
        connectTimeoutJob?.cancel()
        connectTimeoutJob = null
        disconnectJob?.cancel()
        disconnectJob = null
        retryJob?.cancel()
        retryJob = null
    }

    companion object {
        private const val DISCONNECT_GRACE_MS = 4000L
        private const val CONNECT_TIMEOUT_MS = 10_000L
        private const val MAX_ICE_RESTART_ATTEMPTS = 3
        private const val RETRY_BACKOFF_STEP_MS = 1000L
    }
}

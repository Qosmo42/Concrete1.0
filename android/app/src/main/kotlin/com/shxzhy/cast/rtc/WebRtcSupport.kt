package com.shxzhy.cast.rtc

import android.content.Context
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.EglBase
import org.webrtc.HardwareVideoEncoderFactory
import org.webrtc.IceCandidate
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SoftwareVideoEncoderFactory
import org.webrtc.VideoCodecInfo
import org.webrtc.VideoEncoder
import org.webrtc.VideoEncoderFactory
import org.webrtc.VideoEncoderFallback
import org.webrtc.audio.JavaAudioDeviceModule

internal open class SimpleSdpObserver : SdpObserver {
    override fun onCreateSuccess(desc: SessionDescription) = Unit
    override fun onSetSuccess() = Unit
    override fun onCreateFailure(error: String?) = Unit
    override fun onSetFailure(error: String?) = Unit
}

internal open class SimplePeerConnectionObserver : PeerConnection.Observer {
    override fun onSignalingChange(state: PeerConnection.SignalingState) = Unit
    override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState) = Unit
    override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
    override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) = Unit
    override fun onIceCandidate(candidate: IceCandidate) = Unit
    override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) = Unit
    override fun onAddStream(stream: MediaStream) = Unit
    override fun onRemoveStream(stream: MediaStream) = Unit
    override fun onDataChannel(channel: DataChannel) = Unit
    override fun onRenegotiationNeeded() = Unit
    override fun onAddTrack(receiver: RtpReceiver, streams: Array<out MediaStream>) = Unit
}

// H.264/H.265 优先硬件编码并回退软件，VP8/VP9 固定走软件编码作为兼容回退
private class HardwareFirstVideoEncoderFactory(eglContext: EglBase.Context) : VideoEncoderFactory {
    private val hardware = HardwareVideoEncoderFactory(eglContext, true, true)
    private val software = SoftwareVideoEncoderFactory()

    override fun createEncoder(info: VideoCodecInfo): VideoEncoder? {
        val hardwareEligible = info.name.startsWith("H264", ignoreCase = true) ||
            info.name.startsWith("H265", ignoreCase = true)
        val hw = if (hardwareEligible) hardware.createEncoder(info) else null
        val sw = software.createEncoder(info)
        return when {
            hw != null && sw != null -> VideoEncoderFallback(sw, hw)
            hw != null -> hw
            else -> sw
        }
    }

    override fun getSupportedCodecs(): Array<VideoCodecInfo> {
        val codecs = linkedSetOf<VideoCodecInfo>()
        codecs.addAll(hardware.supportedCodecs)
        codecs.addAll(software.supportedCodecs)
        return codecs.toTypedArray()
    }
}

internal fun createRtcFactory(
    appContext: Context,
    eglContext: EglBase.Context,
    audioBufferDispatcher: AudioBufferCallbackDispatcher,
): Pair<PeerConnectionFactory, JavaAudioDeviceModule> {
    PeerConnectionFactory.initialize(
        PeerConnectionFactory.InitializationOptions.builder(appContext)
            .createInitializationOptions(),
    )
    val adm = JavaAudioDeviceModule.builder(appContext)
        .setAudioBufferCallback(audioBufferDispatcher)
        .setUseHardwareAcousticEchoCanceler(true)
        .setUseHardwareNoiseSuppressor(true)
        .createAudioDeviceModule()
    val created = PeerConnectionFactory.builder()
        .setAudioDeviceModule(adm)
        .setVideoEncoderFactory(HardwareFirstVideoEncoderFactory(eglContext))
        .setVideoDecoderFactory(DefaultVideoDecoderFactory(eglContext))
        .createPeerConnectionFactory()
    return created to adm
}

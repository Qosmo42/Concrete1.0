package com.shxzhy.cast.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

enum class CastSource(val wireValue: String, val label: String) {
    SCREEN("screen", "投射屏幕"),
    CAMERA("camera", "摄像头"),
}

private const val UHD_WIDTH = 3840
private const val UHD_HEIGHT = 2160
private const val FHD_WIDTH = 1920
private const val FHD_HEIGHT = 1080
private const val HD_WIDTH = 1280
private const val HD_HEIGHT = 720
private const val FPS_30 = 30
private const val FPS_60 = 60
private const val BITRATE_UHD60 = 24_000_000
private const val BITRATE_UHD30 = 16_000_000
private const val BITRATE_FHD60 = 12_000_000
private const val BITRATE_FHD30 = 8_000_000
private const val BITRATE_HD30 = 4_000_000
private const val BITRATE_AUDIO_UHD = 320_000
private const val BITRATE_AUDIO_FHD = 192_000
private const val BITRATE_AUDIO_HD = 128_000

enum class QualityPreset(
    val label: String,
    val width: Int,
    val height: Int,
    val fps: Int,
    val maxBitrateBps: Int,
    val maxAudioBitrateBps: Int,
) {
    UHD60("4K · 60 FPS", UHD_WIDTH, UHD_HEIGHT, FPS_60, BITRATE_UHD60, BITRATE_AUDIO_UHD),
    UHD30("4K · 30 FPS", UHD_WIDTH, UHD_HEIGHT, FPS_30, BITRATE_UHD30, BITRATE_AUDIO_UHD),
    FHD60("1080p · 60 FPS", FHD_WIDTH, FHD_HEIGHT, FPS_60, BITRATE_FHD60, BITRATE_AUDIO_FHD),
    FHD30("1080p · 30 FPS", FHD_WIDTH, FHD_HEIGHT, FPS_30, BITRATE_FHD30, BITRATE_AUDIO_FHD),
    HD30("720p · 30 FPS", HD_WIDTH, HD_HEIGHT, FPS_30, BITRATE_HD30, BITRATE_AUDIO_HD),
}

enum class TransportMode(val label: String) {
    IDLE("未连接"),
    CONNECTING("正在连接"),
    CONNECTED("已连接"),
}

enum class CastStatus {
    IDLE,
    PREPARING,
    WAITING_APPROVAL,
    CASTING,
}

@Serializable
data class ApiResponse<T>(val code: Int, val message: String = "", val data: T? = null)

@Serializable
data class SystemInfo(@SerialName("challenge_enabled") val challengeEnabled: Boolean = true)

@Serializable
data class AltchaParametersDto(
    val algorithm: String,
    val nonce: String,
    val salt: String,
    val cost: Int,
    val keyLength: Int,
    val keyPrefix: String,
    val keySignature: String? = null,
    val memoryCost: Int? = null,
    val parallelism: Int? = null,
    val expiresAt: Long? = null,
)

@Serializable
data class AltchaChallengeDto(val parameters: AltchaParametersDto, val signature: String? = null)

@Serializable
data class AltchaSolutionDto(val counter: Long, val derivedKey: String, val time: Double? = null)

@Serializable
data class AltchaPayloadDto(val challenge: AltchaChallengeDto, val solution: AltchaSolutionDto)

@Serializable
data class IceServerConfig(
    val urls: List<String> = emptyList(),
    val username: String? = null,
    val credential: String? = null,
)

@Serializable
data class SdpPayload(val type: String, val sdp: String)

@Serializable
data class IceCandidatePayload(val candidate: String, val sdpMid: String? = null, val sdpMLineIndex: Int = 0)

@Serializable
data class SignalingEnvelope(
    val type: String,
    val code: String? = null,
    @SerialName("receiver_name") val receiverName: String? = null,
    @SerialName("ice_servers") val iceServers: List<IceServerConfig>? = null,
    @SerialName("session_id") val sessionId: String? = null,
    @SerialName("pair_code") val pairCode: String? = null,
    @SerialName("client_type") val clientType: String? = null,
    val source: String? = null,
    @SerialName("has_audio") val hasAudio: Boolean? = null,
    @SerialName("audio_mode") val audioMode: String? = null,
    @SerialName("challenge_payload") val challengePayload: String? = null,
    val sdp: JsonElement? = null,
    val candidate: JsonElement? = null,
    @SerialName("error_code") val errorCode: String? = null,
    val reason: String? = null,
    val message: String? = null,
)

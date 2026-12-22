package com.shxzhy.cast.rtc

import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.QualityPreset
import org.webrtc.RtpParameters
import org.webrtc.RtpSender

private const val MIN_VIDEO_BITRATE_BPS = 500_000
private const val MIN_MAX_BITRATE_KBPS = 1500
private const val START_BITRATE_CAP_KBPS = 4000
private const val MIN_BITRATE_CAP_KBPS = 1000
private const val MIN_AUDIO_BITRATE_BPS = 64_000
private const val MAX_AUDIO_BITRATE_BPS = 510_000
private const val FMTP_PREFIX = "a=fmtp:"
private const val KBPS_DIVISOR = 1000
private val VIDEO_CODEC_REGEX = Regex("""^a=rtpmap:(\d+)\s+(VP8|VP9|H264|H265|AV1)/""", RegexOption.IGNORE_CASE)
private val OPUS_CODEC_REGEX = Regex("""^a=rtpmap:(\d+)\s+opus/48000/2""", RegexOption.IGNORE_CASE)

internal fun videoDegradationPreference(source: CastSource): RtpParameters.DegradationPreference =
    if (source == CastSource.SCREEN) {
        RtpParameters.DegradationPreference.MAINTAIN_RESOLUTION
    } else {
        RtpParameters.DegradationPreference.BALANCED
    }

internal fun applyVideoSenderParameters(sender: RtpSender, quality: QualityPreset, source: CastSource) {
    runCatching {
        val params = sender.parameters
        val encoding = params.encodings.firstOrNull() ?: return
        encoding.minBitrateBps = MIN_VIDEO_BITRATE_BPS
        encoding.maxBitrateBps = quality.maxBitrateBps
        encoding.maxFramerate = quality.fps
        params.degradationPreference = videoDegradationPreference(source)
        sender.parameters = params
    }
}

internal fun applyAudioSenderParameters(sender: RtpSender, quality: QualityPreset) {
    runCatching {
        val params = sender.parameters
        val encoding = params.encodings.firstOrNull() ?: return
        encoding.maxBitrateBps = quality.maxAudioBitrateBps
        sender.parameters = params
    }
}

// 为远端 SDP 视频编码行注入码率提示，避免局域网下 WebRTC 卡在低起始码率
internal fun injectVideoBitrateSdp(sdp: String, maxBitrateBps: Int): String {
    val maxKbps = (maxBitrateBps / KBPS_DIVISOR).coerceAtLeast(MIN_MAX_BITRATE_KBPS)
    val startKbps = (maxKbps / 2).coerceAtMost(START_BITRATE_CAP_KBPS)
    val minKbps = (startKbps / 2).coerceAtMost(MIN_BITRATE_CAP_KBPS)
    val hint = "x-google-start-bitrate=$startKbps;x-google-min-bitrate=$minKbps;x-google-max-bitrate=$maxKbps"

    val separator = if (sdp.contains("\r\n")) "\r\n" else "\n"
    val lines = sdp.split(separator)
    val (videoPts, existingFmtp) = collectSectionPayloadTypes(lines, "m=video ", VIDEO_CODEC_REGEX)
    if (videoPts.isEmpty()) return sdp

    return rewriteVideoFmtpLines(lines, videoPts, existingFmtp, hint).joinToString(separator)
}

// 为远端 SDP 音频 Opus 行注入高码率立体声参数，避免 WebRTC 默认 32kbps 语音模式
internal fun injectAudioOpusSdp(sdp: String, maxAudioBitrateBps: Int): String {
    val targetBps = maxAudioBitrateBps.coerceIn(MIN_AUDIO_BITRATE_BPS, MAX_AUDIO_BITRATE_BPS)
    val updates = linkedMapOf(
        "stereo" to "1",
        "sprop-stereo" to "1",
        "maxaveragebitrate" to targetBps.toString(),
        "usedtx" to "0",
    )

    val separator = if (sdp.contains("\r\n")) "\r\n" else "\n"
    val lines = sdp.split(separator)
    val (opusPts, existingFmtp) = collectSectionPayloadTypes(lines, "m=audio ", OPUS_CODEC_REGEX)
    if (opusPts.isEmpty()) return sdp

    return rewriteAudioFmtpLines(lines, opusPts, existingFmtp, updates).joinToString(separator)
}

private fun collectSectionPayloadTypes(
    lines: List<String>,
    sectionPrefix: String,
    codecRegex: Regex,
): Pair<Set<String>, Set<String>> {
    val pts = linkedSetOf<String>()
    val existingFmtp = hashSetOf<String>()
    var inSection = false
    for (line in lines) {
        if (line.startsWith("m=")) {
            inSection = line.startsWith(sectionPrefix)
        } else if (inSection) {
            recordCodecLine(line, codecRegex, pts, existingFmtp)
        }
    }
    return pts to existingFmtp
}

private fun recordCodecLine(
    line: String,
    codecRegex: Regex,
    pts: MutableSet<String>,
    existingFmtp: MutableSet<String>,
) {
    if (line.startsWith(FMTP_PREFIX)) {
        val pt = line.removePrefix(FMTP_PREFIX).substringBefore(' ')
        if (pt.isNotEmpty()) existingFmtp.add(pt)
        return
    }
    val matchedPt = codecRegex.find(line)?.groupValues?.getOrNull(1)
    if (matchedPt != null) pts.add(matchedPt)
}

private fun rewriteVideoFmtpLines(
    lines: List<String>,
    videoPts: Set<String>,
    existingFmtp: Set<String>,
    hint: String,
): List<String> {
    val output = ArrayList<String>(lines.size + videoPts.size)
    var inVideo = false
    for (line in lines) {
        if (line.startsWith("m=")) {
            inVideo = line.startsWith("m=video ")
            output.add(line)
        } else if (!inVideo) {
            output.add(line)
        } else {
            appendVideoLine(output, line, videoPts, existingFmtp, hint)
        }
    }
    return output
}

private fun appendVideoLine(
    output: MutableList<String>,
    line: String,
    videoPts: Set<String>,
    existingFmtp: Set<String>,
    hint: String,
) {
    if (line.startsWith(FMTP_PREFIX)) {
        val pt = line.removePrefix(FMTP_PREFIX).substringBefore(' ')
        val shouldAppend = pt in videoPts && !line.contains("x-google-start-bitrate")
        output.add(if (shouldAppend) "$line;$hint" else line)
        return
    }
    output.add(line)
    val matchedPt = VIDEO_CODEC_REGEX.find(line)?.groupValues?.getOrNull(1)
    if (matchedPt != null && matchedPt !in existingFmtp) {
        output.add("$FMTP_PREFIX$matchedPt $hint")
    }
}

private fun rewriteAudioFmtpLines(
    lines: List<String>,
    opusPts: Set<String>,
    existingFmtp: Set<String>,
    updates: Map<String, String>,
): List<String> {
    val output = ArrayList<String>(lines.size + opusPts.size)
    var inAudio = false
    for (line in lines) {
        if (line.startsWith("m=")) {
            inAudio = line.startsWith("m=audio ")
            output.add(line)
        } else if (!inAudio) {
            output.add(line)
        } else {
            appendAudioLine(output, line, opusPts, existingFmtp, updates)
        }
    }
    return output
}

private fun appendAudioLine(
    output: MutableList<String>,
    line: String,
    opusPts: Set<String>,
    existingFmtp: Set<String>,
    updates: Map<String, String>,
) {
    if (line.startsWith(FMTP_PREFIX)) {
        val body = line.removePrefix(FMTP_PREFIX)
        val pt = body.substringBefore(' ')
        if (pt in opusPts) {
            val rest = body.substringAfter(' ', "")
            output.add("$FMTP_PREFIX$pt ${upsertFmtpParams(rest, updates)}")
            return
        }
    }
    output.add(line)
    val matchedPt = OPUS_CODEC_REGEX.find(line)?.groupValues?.getOrNull(1)
    if (matchedPt != null && matchedPt !in existingFmtp) {
        output.add("$FMTP_PREFIX$matchedPt ${upsertFmtpParams("", updates)}")
    }
}

private fun upsertFmtpParams(existing: String, updates: Map<String, String>): String {
    val seen = hashSetOf<String>()
    val merged = ArrayList<String>()
    for (raw in existing.split(';')) {
        val entry = raw.trim()
        if (entry.isNotEmpty()) {
            val key = entry.substringBefore('=').trim()
            val replacement = if (entry.contains('=')) updates[key] else null
            if (replacement != null) {
                seen.add(key)
                merged.add("$key=$replacement")
            } else {
                merged.add(entry)
            }
        }
    }
    for ((key, value) in updates) {
        if (key !in seen) merged.add("$key=$value")
    }
    return merged.joinToString(";")
}

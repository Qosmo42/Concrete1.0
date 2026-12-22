package com.shxzhy.cast.rtc

import android.annotation.SuppressLint
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.projection.MediaProjection
import android.os.Build
import androidx.annotation.RequiresApi
import org.webrtc.audio.JavaAudioDeviceModule
import java.nio.ByteBuffer
import java.nio.ByteOrder

// 将 WebRTC 音频录制回调转发到当前活跃的系统内录采集器
internal class AudioBufferCallbackDispatcher : JavaAudioDeviceModule.AudioBufferCallback {
    @Volatile
    var capturer: SystemAudioCapturer? = null

    override fun onBuffer(
        buffer: ByteBuffer,
        audioFormat: Int,
        channelCount: Int,
        sampleRate: Int,
        bytesRead: Int,
        captureTimeNs: Long,
    ): Long = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        capturer?.mixInto(buffer, audioFormat, channelCount, sampleRate, bytesRead, captureTimeNs)
            ?: captureTimeNs
    } else {
        captureTimeNs
    }
}

// 基于 MediaProjection 的 Android 10+ 系统音频内录采集器，实时混入 WebRTC 音频帧
@RequiresApi(Build.VERSION_CODES.Q)
internal class SystemAudioCapturer(private val projection: MediaProjection) {
    private val lock = Any()
    private var audioRecord: AudioRecord? = null
    private var mixBuffer = ByteArray(0)
    private var released = false
    private var initFailed = false

    fun mixInto(
        buffer: ByteBuffer,
        audioFormat: Int,
        channelCount: Int,
        sampleRate: Int,
        bytesRead: Int,
        captureTimeNs: Long,
    ): Long {
        if (audioFormat == AudioFormat.ENCODING_PCM_16BIT && bytesRead > 0) {
            synchronized(lock) {
                if (!released && !initFailed) {
                    val record = ensureAudioRecord(audioFormat, channelCount, sampleRate, bytesRead)
                    if (record != null) {
                        val totalRead = readNonBlocking(record, bytesRead)
                        if (totalRead >= Short.SIZE_BYTES) {
                            mixPcm16InPlace(buffer, totalRead)
                        }
                    }
                }
            }
        }
        return captureTimeNs
    }

    fun release() {
        synchronized(lock) {
            released = true
            audioRecord?.let { record ->
                runCatching { record.stop() }
                runCatching { record.release() }
            }
            audioRecord = null
            mixBuffer = ByteArray(0)
        }
    }

    @SuppressLint("MissingPermission")
    private fun ensureAudioRecord(
        audioFormat: Int,
        channelCount: Int,
        sampleRate: Int,
        frameBytes: Int,
    ): AudioRecord? {
        audioRecord?.let { return it }
        val channelMask = if (channelCount >= STEREO_CHANNELS) {
            AudioFormat.CHANNEL_IN_STEREO
        } else {
            AudioFormat.CHANNEL_IN_MONO
        }
        val minBuf = AudioRecord.getMinBufferSize(sampleRate, channelMask, audioFormat)
        val created = if (minBuf > 0) {
            createStartedRecord(audioFormat, sampleRate, channelMask, minBuf, frameBytes)
        } else {
            null
        }
        if (created == null) {
            initFailed = true
        } else {
            audioRecord = created
        }
        return created
    }

    @SuppressLint("MissingPermission")
    private fun createStartedRecord(
        audioFormat: Int,
        sampleRate: Int,
        channelMask: Int,
        minBuf: Int,
        frameBytes: Int,
    ): AudioRecord? {
        val bufferSize = maxOf(minBuf * BUFFER_MULTIPLIER, frameBytes * FRAME_BUFFER_MULTIPLIER)
        val captureConfig = AudioPlaybackCaptureConfiguration.Builder(projection)
            .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
            .addMatchingUsage(AudioAttributes.USAGE_GAME)
            .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
            .build()
        val format = AudioFormat.Builder()
            .setEncoding(audioFormat)
            .setSampleRate(sampleRate)
            .setChannelMask(channelMask)
            .build()
        val record = runCatching {
            AudioRecord.Builder()
                .setAudioPlaybackCaptureConfig(captureConfig)
                .setAudioFormat(format)
                .setBufferSizeInBytes(bufferSize)
                .build()
        }.getOrNull()
        val started = record != null &&
            record.state == AudioRecord.STATE_INITIALIZED &&
            runCatching { record.startRecording() }.isSuccess
        if (!started) {
            runCatching { record?.release() }
        }
        return if (started) record else null
    }

    private fun readNonBlocking(record: AudioRecord, targetBytes: Int): Int {
        if (mixBuffer.size < targetBytes) {
            mixBuffer = ByteArray(targetBytes)
        }
        var offset = 0
        while (offset < targetBytes) {
            val read = record.read(
                mixBuffer,
                offset,
                targetBytes - offset,
                AudioRecord.READ_NON_BLOCKING,
            )
            if (read <= 0) break
            offset += read
        }
        return offset
    }

    private fun mixPcm16InPlace(target: ByteBuffer, byteCount: Int) {
        val sampleCount = minOf(byteCount, target.capacity()) / Short.SIZE_BYTES
        val outShorts = target.duplicate().apply {
            clear()
            order(ByteOrder.LITTLE_ENDIAN)
        }.asShortBuffer()
        val sysShorts = ByteBuffer.wrap(mixBuffer, 0, sampleCount * Short.SIZE_BYTES)
            .order(ByteOrder.LITTLE_ENDIAN)
            .asShortBuffer()
        for (i in 0 until sampleCount) {
            val sum = (outShorts.get(i).toInt() + sysShorts.get(i).toInt())
                .coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt())
            outShorts.put(i, sum.toShort())
        }
    }

    companion object {
        private const val STEREO_CHANNELS = 2
        private const val BUFFER_MULTIPLIER = 2
        private const val FRAME_BUFFER_MULTIPLIER = 4
    }
}

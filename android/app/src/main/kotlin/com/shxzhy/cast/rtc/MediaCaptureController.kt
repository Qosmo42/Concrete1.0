package com.shxzhy.cast.rtc

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.media.projection.MediaProjection
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.Display
import androidx.core.content.ContextCompat
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.QualityPreset
import org.webrtc.EglBase
import org.webrtc.PeerConnectionFactory
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoCapturer
import org.webrtc.VideoSink
import org.webrtc.VideoSource
import org.webrtc.VideoTrack

internal data class MediaCaptureCallbacks(
    val onCameraFacingChanged: (isFront: Boolean) -> Unit,
    val onCameraMirrorChanged: (mirrored: Boolean) -> Unit,
    val onDisplayChanged: (width: Int, height: Int, rotation: Int) -> Unit,
)

// 管理屏幕/摄像头/系统音频采集与预览 Sink，复用同一 MediaProjection 与采集生命周期
internal class MediaCaptureController(
    private val context: Context,
    private val eglBase: EglBase,
    initialUseFrontCamera: Boolean,
    initialFrontCameraMirrored: Boolean,
    private val callbacks: MediaCaptureCallbacks,
) {
    val audioBufferDispatcher = AudioBufferCallbackDispatcher()

    var previewSink: VideoSink? = null
        private set

    private val appContext = context.applicationContext
    private val mainHandler = Handler(Looper.getMainLooper())
    private var screenCapturer: ReusableScreenCapturer? = null
    private var displayListener: DisplayManager.DisplayListener? = null
    private var lastDisplayRotation: Int = -1
    private var capturedContentSize: Pair<Int, Int>? = null

    @Volatile
    private var hasProjection: Boolean = false
    private var mediaProjection: MediaProjection? = null
    private var systemAudioCapturer: SystemAudioCapturer? = null
    private var cameraCapturer: CastCameraCapturer? = null
    private var activeCapturer: VideoCapturer? = null
    private var surfaceHelper: SurfaceTextureHelper? = null
    private var videoSource: VideoSource? = null
    private var videoTrack: VideoTrack? = null
    private var currentSource: CastSource = CastSource.SCREEN
    private var currentQuality: QualityPreset = QualityPreset.FHD30
    private var micEnabled: Boolean = false
    private var systemAudioEnabled: Boolean = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
    private var useFrontCamera: Boolean = initialUseFrontCamera
    private var frontCameraMirrored: Boolean = initialFrontCameraMirrored

    fun attachPreviewSink(sink: VideoSink?): VideoSink? {
        val previous = previewSink
        if (previous != null) {
            videoTrack?.removeSink(previous)
        }
        previewSink = sink
        if (sink != null) {
            videoTrack?.addSink(sink)
        }
        return previous
    }

    fun attachMediaProjection(projection: MediaProjection, densityDpi: Int) {
        audioBufferDispatcher.capturer = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            systemAudioCapturer?.release()
        }
        systemAudioCapturer = null
        unregisterDisplayListener()
        screenCapturer?.releaseProjection()
        capturedContentSize = null
        mediaProjection = projection
        screenCapturer = ReusableScreenCapturer(projection, densityDpi)
        hasProjection = true
        registerDisplayListener()
    }

    fun hasMediaProjection(): Boolean = hasProjection

    fun updateConfig(source: CastSource, mic: Boolean, systemAudio: Boolean) {
        currentSource = source
        micEnabled = mic
        systemAudioEnabled = systemAudio
    }

    fun syncSystemAudioCapture(): Boolean {
        val projection = mediaProjection
        val canCapture = systemAudioEnabled &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            currentSource == CastSource.SCREEN &&
            projection != null &&
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.RECORD_AUDIO,
            ) == PackageManager.PERMISSION_GRANTED
        if (canCapture) {
            if (systemAudioCapturer == null) {
                systemAudioCapturer = SystemAudioCapturer(projection)
            }
            audioBufferDispatcher.capturer = systemAudioCapturer
        } else {
            audioBufferDispatcher.capturer = null
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                systemAudioCapturer?.release()
            }
            systemAudioCapturer = null
        }
        return micEnabled || canCapture
    }

    fun createVideoTrack(pcFactory: PeerConnectionFactory, source: CastSource, quality: QualityPreset): VideoTrack? {
        currentQuality = quality
        val capturer: VideoCapturer = when (source) {
            CastSource.SCREEN -> screenCapturer ?: return null
            CastSource.CAMERA -> createCameraCapturer()
        }
        activeCapturer = capturer

        val helper = SurfaceTextureHelper.create("CastVideoThread", eglBase.eglBaseContext)
        surfaceHelper = helper
        val vSource = pcFactory.createVideoSource(capturer.isScreencast)
        videoSource = vSource
        capturer.initialize(helper, appContext, vSource.capturerObserver)
        val (captureW, captureH) = resolveInitialCaptureSize(source, quality)
        capturer.startCapture(captureW, captureH, quality.fps)

        val track = pcFactory.createVideoTrack("cast-video-${System.currentTimeMillis()}", vSource)
        track.setEnabled(true)
        previewSink?.let { track.addSink(it) }
        videoTrack = track
        return track
    }

    fun resizeScreenFromProjection(contentWidth: Int, contentHeight: Int) {
        if (contentWidth <= 0 || contentHeight <= 0) return
        capturedContentSize = contentWidth to contentHeight
        applyScreenResize(contentWidth, contentHeight)
    }

    fun resizeScreenFromDisplay(displayWidth: Int, displayHeight: Int, rotation: Int) {
        if (displayWidth <= 0 || displayHeight <= 0) return
        val rotationChanged = rotation != lastDisplayRotation
        if (!rotationChanged && capturedContentSize != null) return
        lastDisplayRotation = rotation
        if (rotationChanged) {
            capturedContentSize = null
        }
        applyScreenResize(displayWidth, displayHeight)
    }

    private fun applyScreenResize(contentWidth: Int, contentHeight: Int) {
        if (currentSource != CastSource.SCREEN) return
        val (targetW, targetH) = ReusableScreenCapturer.computeCaptureSize(
            sourceWidth = contentWidth,
            sourceHeight = contentHeight,
            preset = currentQuality,
        )
        screenCapturer?.changeCaptureFormat(targetW, targetH, currentQuality.fps)
    }

    fun controlCamera(flip: Boolean = false, toggleMirror: Boolean = false, zoomFactor: Float? = null) {
        if (currentSource != CastSource.CAMERA) return
        when {
            flip -> cameraCapturer?.flipCamera()
            toggleMirror -> cameraCapturer?.toggleFrontMirror()
            zoomFactor != null -> cameraCapturer?.scaleZoomBy(zoomFactor)
        }
    }

    fun disposeVideoTrack() {
        previewSink?.let { videoTrack?.removeSink(it) }
        runCatching { activeCapturer?.stopCapture() }
        if (activeCapturer === screenCapturer) {
            runCatching { screenCapturer?.dispose() }
        }
        activeCapturer = null
        stopCameraCapturer()
        videoTrack?.dispose()
        videoTrack = null
        videoSource?.dispose()
        videoSource = null
        surfaceHelper?.dispose()
        surfaceHelper = null
    }

    fun releaseProjection() {
        audioBufferDispatcher.capturer = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            runCatching { systemAudioCapturer?.release() }
        }
        systemAudioCapturer = null
        unregisterDisplayListener()
        capturedContentSize = null
        hasProjection = false
        val capturer = screenCapturer
        screenCapturer = null
        val projection = mediaProjection
        mediaProjection = null
        runCatching { capturer?.releaseProjection() }
        runCatching { projection?.stop() }
    }

    private fun resolveInitialCaptureSize(source: CastSource, quality: QualityPreset): Pair<Int, Int> {
        if (source != CastSource.SCREEN) return quality.width to quality.height
        val contentSize = capturedContentSize ?: ReusableScreenCapturer.readDefaultDisplayMetrics(appContext)?.let {
            lastDisplayRotation = it.third
            it.first to it.second
        }
        return if (contentSize != null) {
            ReusableScreenCapturer.computeCaptureSize(contentSize.first, contentSize.second, quality)
        } else {
            quality.width to quality.height
        }
    }

    private fun registerDisplayListener() {
        val dm = appContext.getSystemService(DisplayManager::class.java) ?: return
        lastDisplayRotation = ReusableScreenCapturer.readDefaultDisplayMetrics(appContext)?.third ?: -1
        val listener = object : DisplayManager.DisplayListener {
            override fun onDisplayAdded(displayId: Int) = Unit
            override fun onDisplayRemoved(displayId: Int) = Unit
            override fun onDisplayChanged(displayId: Int) {
                if (displayId != Display.DEFAULT_DISPLAY) return
                val (width, height, rotation) =
                    ReusableScreenCapturer.readDefaultDisplayMetrics(appContext) ?: return
                callbacks.onDisplayChanged(width, height, rotation)
            }
        }
        dm.registerDisplayListener(listener, mainHandler)
        displayListener = listener
    }

    private fun unregisterDisplayListener() {
        val listener = displayListener ?: return
        displayListener = null
        lastDisplayRotation = -1
        appContext.getSystemService(DisplayManager::class.java)?.unregisterDisplayListener(listener)
    }

    private fun createCameraCapturer(): CastCameraCapturer {
        stopCameraCapturer()
        val capturer = CastCameraCapturer(
            context = appContext,
            initialUseFront = useFrontCamera,
            initialFrontMirrored = frontCameraMirrored,
            onFacingChanged = { isFront ->
                useFrontCamera = isFront
                callbacks.onCameraFacingChanged(isFront)
            },
            onMirrorChanged = { mirrored ->
                if (useFrontCamera) {
                    frontCameraMirrored = mirrored
                }
                callbacks.onCameraMirrorChanged(mirrored)
            },
        )
        cameraCapturer = capturer
        return capturer
    }

    private fun stopCameraCapturer() {
        cameraCapturer?.let { cam ->
            runCatching { cam.stopCapture() }
            runCatching { cam.dispose() }
        }
        cameraCapturer = null
    }
}

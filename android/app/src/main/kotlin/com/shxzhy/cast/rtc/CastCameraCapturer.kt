package com.shxzhy.cast.rtc

import android.content.Context
import android.graphics.Matrix
import android.hardware.display.DisplayManager
import android.os.Handler
import android.os.Looper
import android.util.Size
import android.view.Display
import android.view.Surface
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.DynamicRange
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceRequest
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import org.webrtc.CapturerObserver
import org.webrtc.SurfaceTextureHelper
import org.webrtc.TextureBufferImpl
import org.webrtc.VideoCapturer
import org.webrtc.VideoFrame
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

// 基于 CameraX 的视频采集器，固定主摄前后切换并支持平滑缩放与前置镜面反转
class CastCameraCapturer(
    private val context: Context,
    initialUseFront: Boolean,
    initialFrontMirrored: Boolean,
    private val onFacingChanged: (isFront: Boolean) -> Unit,
    private val onMirrorChanged: (mirrored: Boolean) -> Unit,
) : VideoCapturer {

    private val mainHandler = Handler(Looper.getMainLooper())
    private val mainExecutor = ContextCompat.getMainExecutor(context)
    private val displayManager = context.getSystemService(DisplayManager::class.java)
    private var displayListener: DisplayManager.DisplayListener? = null
    private var lastDisplayRotation = Surface.ROTATION_0
    private var lifecycleOwner: ServiceLifecycleOwner? = null

    private var surfaceTextureHelper: SurfaceTextureHelper? = null
    private var capturerObserver: CapturerObserver? = null
    private var cameraProvider: ProcessCameraProvider? = null
    private var boundCamera: Camera? = null

    @Volatile
    private var useFront = initialUseFront

    @Volatile
    private var frontMirrored = initialFrontMirrored

    @Volatile
    private var sensorOrientation = DEFAULT_SENSOR_ORIENTATION

    @Volatile
    private var frameRotationDegrees = DEFAULT_SENSOR_ORIENTATION

    private var targetWidth = DEFAULT_WIDTH
    private var targetHeight = DEFAULT_HEIGHT
    private var currentZoom = 1f
    private var active = false
    private var disposed = false

    override fun initialize(
        surfaceTextureHelper: SurfaceTextureHelper,
        applicationContext: Context,
        capturerObserver: CapturerObserver,
    ) {
        this.surfaceTextureHelper = surfaceTextureHelper
        this.capturerObserver = capturerObserver
    }

    override fun startCapture(width: Int, height: Int, framerate: Int) {
        if (disposed) return
        targetWidth = width.coerceAtLeast(MIN_DIMENSION)
        targetHeight = height.coerceAtLeast(MIN_DIMENSION)
        active = true
        runOnMain { bindCameraOnMain() }
    }

    override fun stopCapture() {
        active = false
        stopHelperListening()
        runOnMainBlocking { unbindCameraOnMain(destroyLifecycle = false) }
    }

    override fun changeCaptureFormat(width: Int, height: Int, framerate: Int) {
        if (disposed || !active) return
        targetWidth = width.coerceAtLeast(MIN_DIMENSION)
        targetHeight = height.coerceAtLeast(MIN_DIMENSION)
        runOnMain { bindCameraOnMain() }
    }

    override fun dispose() {
        if (disposed) return
        disposed = true
        active = false
        stopHelperListening()
        runOnMainBlocking {
            unregisterDisplayListener()
            unbindCameraOnMain(destroyLifecycle = true)
        }
        surfaceTextureHelper = null
        capturerObserver = null
    }

    override fun isScreencast(): Boolean = false

    fun flipCamera() {
        if (disposed || !active) return
        useFront = !useFront
        onFacingChanged(useFront)
        onMirrorChanged(useFront && frontMirrored)
        runOnMain { bindCameraOnMain() }
    }

    fun toggleFrontMirror() {
        if (disposed || !active || !useFront) return
        frontMirrored = !frontMirrored
        onMirrorChanged(frontMirrored)
    }

    fun scaleZoomBy(factor: Float) {
        if (disposed || !active) return
        runOnMain {
            val cam = boundCamera ?: return@runOnMain
            val state = cam.cameraInfo.zoomState.value ?: return@runOnMain
            val next = (currentZoom * factor).coerceIn(state.minZoomRatio, state.maxZoomRatio)
            currentZoom = next
            cam.cameraControl.setZoomRatio(next)
        }
    }

    private fun bindCameraOnMain() {
        if (!active || disposed) return
        val future = ProcessCameraProvider.getInstance(context)
        future.addListener(
            {
                if (!active || disposed) return@addListener
                val provider = runCatching { future.get() }.getOrNull() ?: return@addListener
                cameraProvider = provider
                bindPreviewOnMain(provider)
            },
            mainExecutor,
        )
    }

    private fun bindPreviewOnMain(provider: ProcessCameraProvider) {
        val helper = surfaceTextureHelper ?: return
        val observer = capturerObserver ?: return
        if (!helper.handler.looper.thread.isAlive) return

        ensureDisplayListener()
        val rotation = currentDisplayRotation()
        lastDisplayRotation = rotation
        runCatching { provider.unbindAll() }

        val resolutionSelector = ResolutionSelector.Builder()
            .setResolutionStrategy(
                ResolutionStrategy(
                    Size(targetWidth, targetHeight),
                    ResolutionStrategy.FALLBACK_RULE_CLOSEST_LOWER_THEN_HIGHER,
                ),
            )
            .build()

        val preview = Preview.Builder()
            .setResolutionSelector(resolutionSelector)
            .setDynamicRange(DynamicRange.SDR)
            .setTargetRotation(rotation)
            .build()

        val selector = if (useFront) {
            CameraSelector.DEFAULT_FRONT_CAMERA
        } else {
            CameraSelector.DEFAULT_BACK_CAMERA
        }
        runCatching { provider.getCameraInfo(selector).sensorRotationDegrees }
            .getOrNull()
            ?.let {
                sensorOrientation = it
                frameRotationDegrees = it
            }

        preview.setSurfaceProvider(mainExecutor) { request ->
            attachSurfaceRequest(request, observer)
        }

        val owner = lifecycleOwner ?: ServiceLifecycleOwner().also { lifecycleOwner = it }
        owner.moveTo(Lifecycle.State.RESUMED)
        val camera = runCatching {
            provider.bindToLifecycle(owner, selector, preview)
        }.getOrNull() ?: return

        sensorOrientation = camera.cameraInfo.sensorRotationDegrees
        frameRotationDegrees = camera.cameraInfo.getSensorRotationDegrees(rotation)
        boundCamera = camera
        currentZoom = 1f
        camera.cameraControl.setZoomRatio(1f)
        onFacingChanged(useFront)
        onMirrorChanged(useFront && frontMirrored)
    }

    private fun currentDisplayRotation(): Int =
        displayManager?.getDisplay(Display.DEFAULT_DISPLAY)?.rotation ?: Surface.ROTATION_0

    private fun ensureDisplayListener() {
        if (displayListener != null) return
        val manager = displayManager ?: return
        val listener = object : DisplayManager.DisplayListener {
            override fun onDisplayAdded(displayId: Int) = Unit

            override fun onDisplayRemoved(displayId: Int) = Unit

            override fun onDisplayChanged(displayId: Int) {
                if (displayId != Display.DEFAULT_DISPLAY) return
                val rotation = currentDisplayRotation()
                if (rotation != lastDisplayRotation) {
                    lastDisplayRotation = rotation
                    bindCameraOnMain()
                }
            }
        }
        manager.registerDisplayListener(listener, mainHandler)
        displayListener = listener
    }

    private fun unregisterDisplayListener() {
        val listener = displayListener ?: return
        displayListener = null
        displayManager?.unregisterDisplayListener(listener)
    }

    private fun attachSurfaceRequest(request: SurfaceRequest, observer: CapturerObserver) {
        val helper = surfaceTextureHelper
        val alive = helper != null && helper.handler.looper.thread.isAlive
        if (!active || disposed || !alive) {
            request.willNotProvideSurface()
            return
        }
        val size = request.resolution
        runCatching { helper.stopListening() }
        helper.setTextureSize(size.width, size.height)
        helper.setFrameRotation(0)
        request.setTransformationInfoListener(mainExecutor) { info ->
            if (active && !disposed) {
                frameRotationDegrees = info.rotationDegrees
            }
        }
        val surface = Surface(helper.surfaceTexture)
        request.provideSurface(surface, mainExecutor) {
            surface.release()
        }
        observer.onCapturerStarted(true)
        helper.startListening { frame ->
            deliverNormalizedFrame(frame)
        }
    }

    // 直接在纹理矩阵中完成正立旋转与前置镜像，输出 rotation=0 帧，避免部分桌面浏览器处理 CVO 90°/270° 旋转元数据黑屏
    private fun deliverNormalizedFrame(frame: VideoFrame) {
        val observer = capturerObserver ?: return
        val buffer = frame.buffer as? TextureBufferImpl
        if (buffer == null) {
            observer.onFrameCaptured(frame)
            return
        }
        val normalizedRotation = ((frameRotationDegrees % FULL_CIRCLE_DEGREES) + FULL_CIRCLE_DEGREES) %
            FULL_CIRCLE_DEGREES
        val swapDimensions = normalizedRotation == RIGHT_ANGLE_DEGREES ||
            normalizedRotation == THREE_QUARTER_DEGREES
        val outWidth = if (swapDimensions) buffer.height else buffer.width
        val outHeight = if (swapDimensions) buffer.width else buffer.height
        val matrixDelta = normalizedRotation - sensorOrientation

        val matrix = Matrix().apply {
            preTranslate(MATRIX_CENTER, MATRIX_CENTER)
            if (useFront && !frontMirrored) {
                preScale(-1f, 1f)
            }
            if (matrixDelta != 0) {
                preRotate(matrixDelta.toFloat())
            }
            preTranslate(-MATRIX_CENTER, -MATRIX_CENTER)
        }
        val modifiedBuffer = buffer.applyTransformMatrix(matrix, outWidth, outHeight)
        val modifiedFrame = VideoFrame(modifiedBuffer, 0, frame.timestampNs)
        observer.onFrameCaptured(modifiedFrame)
        modifiedFrame.release()
    }

    private fun unbindCameraOnMain(destroyLifecycle: Boolean) {
        runCatching { cameraProvider?.unbindAll() }
        boundCamera = null
        lifecycleOwner?.moveTo(
            if (destroyLifecycle) Lifecycle.State.DESTROYED else Lifecycle.State.CREATED,
        )
        if (destroyLifecycle) {
            lifecycleOwner = null
        }
    }

    private fun stopHelperListening() {
        val helper = surfaceTextureHelper ?: return
        if (helper.handler.looper.thread.isAlive) {
            runCatching { helper.stopListening() }
        }
        capturerObserver?.onCapturerStopped()
    }

    private fun runOnMain(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }

    private fun runOnMainBlocking(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
            return
        }
        val latch = CountDownLatch(1)
        mainHandler.post {
            try {
                block()
            } finally {
                latch.countDown()
            }
        }
        runCatching { latch.await(UNBIND_TIMEOUT_MS, TimeUnit.MILLISECONDS) }
    }

    private class ServiceLifecycleOwner : LifecycleOwner {
        private val registry = LifecycleRegistry(this)

        init {
            registry.currentState = Lifecycle.State.CREATED
        }

        override val lifecycle: Lifecycle
            get() = registry

        fun moveTo(state: Lifecycle.State) {
            if (registry.currentState != Lifecycle.State.DESTROYED) {
                registry.currentState = state
            }
        }
    }

    companion object {
        private const val DEFAULT_WIDTH = 1920
        private const val DEFAULT_HEIGHT = 1080
        private const val MIN_DIMENSION = 320
        private const val DEFAULT_SENSOR_ORIENTATION = 90
        private const val RIGHT_ANGLE_DEGREES = 90
        private const val THREE_QUARTER_DEGREES = 270
        private const val FULL_CIRCLE_DEGREES = 360
        private const val MATRIX_CENTER = 0.5f
        private const val UNBIND_TIMEOUT_MS = 1500L
    }
}

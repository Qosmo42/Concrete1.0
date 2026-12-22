package com.shxzhy.cast.ui.cast.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import com.shxzhy.cast.rtc.CastController
import org.webrtc.RendererCommon
import org.webrtc.SurfaceViewRenderer

@Composable
fun CameraPreviewSurface(modifier: Modifier = Modifier) {
    var rendererRef by remember { mutableStateOf<SurfaceViewRenderer?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            val renderer = rendererRef
            rendererRef = null
            if (renderer != null) {
                CastController.detachPreviewSink(renderer) {
                    renderer.release()
                }
            }
        }
    }

    AndroidView(
        modifier = modifier,
        factory = { ctx ->
            SurfaceViewRenderer(ctx).also { renderer ->
                val egl = CastController.eglContext
                if (egl != null) {
                    renderer.init(egl, null)
                    renderer.setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FIT)
                    renderer.setEnableHardwareScaler(true)
                    renderer.setMirror(false)
                    CastController.attachPreviewSink(renderer)
                }
                rendererRef = renderer
            }
        },
    )
}

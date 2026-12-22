package com.shxzhy.cast.ui.cast

import com.shxzhy.cast.data.CastSource

data class CastActions(
    val onCastCodeChange: (String) -> Unit,
    val onPasteText: (String) -> Unit,
    val onSelectSource: (CastSource) -> Unit,
    val onToggleMic: () -> Unit,
    val onToggleSystemAudio: () -> Unit,
    val onOpenSettings: () -> Unit,
    val onRequestScanQr: () -> Unit,
    val onStartCast: () -> Unit,
    val onStopCast: () -> Unit,
    val onLiveSwitchSource: (CastSource) -> Unit,
    val onLiveToggleMic: () -> Unit,
    val onLiveToggleSystemAudio: () -> Unit,
    val onFlipCamera: () -> Unit,
    val onToggleCameraMirror: () -> Unit,
    val onZoomCameraBy: (Float) -> Unit,
    val onErrorShown: () -> Unit,
)

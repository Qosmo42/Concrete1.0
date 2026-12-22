package com.shxzhy.cast

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.shxzhy.cast.data.AndroidRelease
import com.shxzhy.cast.data.AppUpdater
import com.shxzhy.cast.data.CastPreferences
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.UpdateCheckResult
import com.shxzhy.cast.rtc.CastController
import com.shxzhy.cast.ui.cast.CastActions
import com.shxzhy.cast.ui.cast.CastScreen
import com.shxzhy.cast.ui.cast.CastViewModel
import com.shxzhy.cast.ui.scanner.QrScannerDialog
import com.shxzhy.cast.ui.theme.CastTheme
import com.shxzhy.cast.ui.update.UpdateDialog

class MainActivity : ComponentActivity() {
    private val viewModel: CastViewModel by viewModels()

    private enum class PendingAction {
        NONE,
        SCAN_QR,
        START_CAST,
        SWITCH_TO_CAMERA,
        SWITCH_TO_SCREEN,
        ENABLE_MIC,
        ENABLE_SYSTEM_AUDIO,
    }

    private var pendingAction: PendingAction = PendingAction.NONE
    private var showQrScanner by mutableStateOf(false)
    private var pendingUpdate by mutableStateOf<AndroidRelease?>(null)

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { results ->
        val action = pendingAction
        pendingAction = PendingAction.NONE
        val input = viewModel.inputState.value
        val criticalDenied = results.any { (perm, granted) ->
            val optionalScreenAudio = action == PendingAction.START_CAST &&
                perm == Manifest.permission.RECORD_AUDIO &&
                !input.micEnabled
            !granted && !optionalScreenAudio
        }
        if (criticalDenied) {
            viewModel.reportError("缺少所需权限，无法继续操作")
            return@registerForActivityResult
        }
        when (action) {
            PendingAction.SCAN_QR -> showQrScanner = true
            PendingAction.START_CAST -> launchCastAfterPermissions()
            PendingAction.SWITCH_TO_CAMERA -> CastController.switchToCamera()
            PendingAction.ENABLE_MIC -> CastController.toggleMic(true)
            PendingAction.ENABLE_SYSTEM_AUDIO -> CastController.toggleSystemAudio(true)
            else -> Unit
        }
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        val action = pendingAction
        pendingAction = PendingAction.NONE
        if (result.resultCode != Activity.RESULT_OK || result.data == null) {
            viewModel.reportError("已取消屏幕共享授权")
            return@registerForActivityResult
        }
        val input = viewModel.inputState.value
        when (action) {
            PendingAction.START_CAST -> {
                CastController.startCast(
                    context = this,
                    serverUrl = CastPreferences.serverUrl,
                    code = input.castCode,
                    source = input.selectedSource,
                    micEnabled = input.micEnabled,
                    systemAudioEnabled = input.systemAudioEnabled,
                    quality = input.quality,
                    compatibilityMode = CastPreferences(this).compatibilityMode,
                    projectionCode = result.resultCode,
                    projectionData = result.data,
                )
            }

            PendingAction.SWITCH_TO_SCREEN -> {
                CastController.switchToScreen(result.resultCode, result.data)
            }

            else -> Unit
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        viewModel.applyDeepLink(intent?.dataString)

        setContent {
            val inputState by viewModel.inputState.collectAsStateWithLifecycle()
            val sessionState by viewModel.sessionState.collectAsStateWithLifecycle()
            val actions = remember(viewModel) { buildCastActions() }

            CastTheme {
                LaunchedEffect(Unit) { checkAutoUpdate() }

                CastScreen(
                    inputState = inputState,
                    sessionState = sessionState,
                    actions = actions,
                )

                if (showQrScanner) {
                    QrScannerDialog(
                        onDismiss = { showQrScanner = false },
                        onScanned = { code ->
                            showQrScanner = false
                            viewModel.applyScannedCode(code)
                        },
                    )
                }

                pendingUpdate?.let { release ->
                    UpdateDialog(
                        release = release,
                        onDismiss = { pendingUpdate = null },
                    )
                }
            }
        }
    }

    private fun buildCastActions(): CastActions = CastActions(
        onCastCodeChange = viewModel::updateCastCode,
        onPasteText = viewModel::applyClipboardText,
        onSelectSource = viewModel::selectSource,
        onToggleMic = viewModel::toggleMic,
        onToggleSystemAudio = viewModel::toggleSystemAudio,
        onOpenSettings = { startActivity(Intent(this, SettingsActivity::class.java)) },
        onRequestScanQr = ::requestQrScan,
        onStartCast = ::requestStartCast,
        onStopCast = { CastController.stopCast(this) },
        onLiveSwitchSource = ::requestLiveSwitchSource,
        onLiveToggleMic = ::requestLiveToggleMic,
        onLiveToggleSystemAudio = ::requestLiveToggleSystemAudio,
        onFlipCamera = { CastController.controlCamera(flip = true) },
        onToggleCameraMirror = { CastController.controlCamera(toggleMirror = true) },
        onZoomCameraBy = { factor -> CastController.controlCamera(zoomFactor = factor) },
        onErrorShown = viewModel::clearError,
    )

    private suspend fun checkAutoUpdate() {
        if (!AppUpdater.shouldAutoCheck()) return
        val result = AppUpdater.checkForUpdate(this)
        if (result is UpdateCheckResult.Available) {
            pendingUpdate = result.release
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.reloadPreferences()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        viewModel.applyDeepLink(intent.dataString)
    }

    private fun requestQrScan() {
        if (hasPermission(Manifest.permission.CAMERA)) {
            showQrScanner = true
        } else {
            pendingAction = PendingAction.SCAN_QR
            permissionLauncher.launch(arrayOf(Manifest.permission.CAMERA))
        }
    }

    private fun requestStartCast() {
        val input = viewModel.inputState.value
        val missing = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= ANDROID_17_API &&
            !hasPermission(LOCAL_NETWORK_PERMISSION)
        ) {
            missing.add(LOCAL_NETWORK_PERMISSION)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            !hasPermission(Manifest.permission.POST_NOTIFICATIONS)
        ) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (input.selectedSource == CastSource.CAMERA && !hasPermission(Manifest.permission.CAMERA)) {
            missing.add(Manifest.permission.CAMERA)
        }
        val needSystemAudio = input.selectedSource == CastSource.SCREEN &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            input.systemAudioEnabled
        if ((input.micEnabled || needSystemAudio) && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
            missing.add(Manifest.permission.RECORD_AUDIO)
        }

        if (missing.isNotEmpty()) {
            pendingAction = PendingAction.START_CAST
            permissionLauncher.launch(missing.toTypedArray())
        } else {
            launchCastAfterPermissions()
        }
    }

    private fun launchCastAfterPermissions() {
        val input = viewModel.inputState.value
        if (input.selectedSource == CastSource.SCREEN) {
            val manager = getSystemService(MediaProjectionManager::class.java)
            if (manager == null) {
                viewModel.reportError("当前设备不支持屏幕捕捉")
                return
            }
            pendingAction = PendingAction.START_CAST
            screenCaptureLauncher.launch(manager.createScreenCaptureIntent())
        } else {
            CastController.startCast(
                context = this,
                serverUrl = CastPreferences.serverUrl,
                code = input.castCode,
                source = input.selectedSource,
                micEnabled = input.micEnabled,
                systemAudioEnabled = false,
                quality = input.quality,
                compatibilityMode = CastPreferences(this).compatibilityMode,
                projectionCode = Activity.RESULT_CANCELED,
                projectionData = null,
            )
        }
    }

    private fun requestLiveSwitchSource(nextSource: CastSource) {
        if (nextSource == CastSource.CAMERA) {
            if (hasPermission(Manifest.permission.CAMERA)) {
                CastController.switchToCamera()
            } else {
                pendingAction = PendingAction.SWITCH_TO_CAMERA
                permissionLauncher.launch(arrayOf(Manifest.permission.CAMERA))
            }
        } else if (CastController.uiState.value.hasScreenProjection) {
            CastController.switchToScreen()
        } else {
            val manager = getSystemService(MediaProjectionManager::class.java) ?: return
            pendingAction = PendingAction.SWITCH_TO_SCREEN
            screenCaptureLauncher.launch(manager.createScreenCaptureIntent())
        }
    }

    private fun requestLiveToggleMic() {
        val enabled = CastController.uiState.value.micEnabled
        if (enabled) {
            CastController.toggleMic(false)
        } else if (hasPermission(Manifest.permission.RECORD_AUDIO)) {
            CastController.toggleMic(true)
        } else {
            pendingAction = PendingAction.ENABLE_MIC
            permissionLauncher.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
        }
    }

    private fun requestLiveToggleSystemAudio() {
        val enabled = CastController.uiState.value.systemAudioEnabled
        if (enabled) {
            CastController.toggleSystemAudio(false)
        } else if (hasPermission(Manifest.permission.RECORD_AUDIO)) {
            CastController.toggleSystemAudio(true)
        } else {
            pendingAction = PendingAction.ENABLE_SYSTEM_AUDIO
            permissionLauncher.launch(arrayOf(Manifest.permission.RECORD_AUDIO))
        }
    }

    private fun hasPermission(permission: String): Boolean =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    companion object {
        private const val ANDROID_17_API = 37
        private const val LOCAL_NETWORK_PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK"
    }
}

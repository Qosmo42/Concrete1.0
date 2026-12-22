package com.shxzhy.cast

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.lifecycleScope
import com.shxzhy.cast.data.AndroidRelease
import com.shxzhy.cast.data.AppUpdater
import com.shxzhy.cast.data.CastLogs
import com.shxzhy.cast.data.CastPreferences
import com.shxzhy.cast.data.CastStatus
import com.shxzhy.cast.data.UpdateCheckResult
import com.shxzhy.cast.rtc.CastController
import com.shxzhy.cast.ui.settings.SettingsScreen
import com.shxzhy.cast.ui.theme.CastTheme
import com.shxzhy.cast.ui.update.UpdateDialog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class SettingsActivity : ComponentActivity() {
    private var pendingRelease by mutableStateOf<AndroidRelease?>(null)
    private var checkingUpdate by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val prefs = CastPreferences(this)

        setContent {
            CastTheme {
                var quality by remember { mutableStateOf(prefs.qualityPreset) }
                var compatibilityMode by remember { mutableStateOf(prefs.compatibilityMode) }
                var isBatteryExempt by remember { mutableStateOf(isIgnoringBatteryOptimizations()) }

                LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
                    isBatteryExempt = isIgnoringBatteryOptimizations()
                }

                SettingsScreen(
                    quality = quality,
                    compatibilityMode = compatibilityMode,
                    isBatteryExempt = isBatteryExempt,
                    checkingUpdate = checkingUpdate,
                    versionLabel = BuildConfig.VERSION_NAME,
                    onSelectQuality = { next ->
                        prefs.qualityPreset = next
                        quality = next
                        if (CastController.uiState.value.status == CastStatus.CASTING) {
                            showToast("画质已保存，将在下次投屏时生效")
                        }
                    },
                    onToggleCompatibilityMode = { next ->
                        prefs.compatibilityMode = next
                        compatibilityMode = next
                        if (CastController.uiState.value.status == CastStatus.CASTING) {
                            showToast("兼容模式已保存，将在下次投屏时生效")
                        }
                    },
                    onRequestBatteryExemption = ::requestBatteryExemption,
                    onCheckUpdate = ::checkForUpdate,
                    onShareLogs = ::shareLogs,
                    onBack = { finish() },
                )

                pendingRelease?.let { release ->
                    UpdateDialog(
                        release = release,
                        onDismiss = { pendingRelease = null },
                    )
                }
            }
        }
    }

    private fun checkForUpdate() {
        if (checkingUpdate) return
        checkingUpdate = true
        lifecycleScope.launch {
            val result = AppUpdater.checkForUpdate(this@SettingsActivity)
            checkingUpdate = false
            when (result) {
                is UpdateCheckResult.Available -> pendingRelease = result.release

                UpdateCheckResult.UpToDate -> showToast("当前无可用更新")

                is UpdateCheckResult.PackageMismatch -> showToast(
                    "当前包名 (${result.localPackage}) 与服务端 (${result.serverPackage}) 不一致",
                )

                is UpdateCheckResult.Failed -> showToast(result.message)
            }
        }
    }

    private fun shareLogs() {
        lifecycleScope.launch(Dispatchers.IO) {
            val file = runCatching { CastLogs.collect(this@SettingsActivity) }
                .getOrElse { error ->
                    Log.w(TAG, "收集日志失败", error)
                    withContext(Dispatchers.Main) { showToast("日志导出失败") }
                    return@launch
                }
            val uri = FileProvider.getUriForFile(
                this@SettingsActivity,
                "$packageName.fileprovider",
                file,
            )
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            withContext(Dispatchers.Main) {
                startActivity(Intent.createChooser(send, "导出日志"))
            }
        }
    }

    private fun isIgnoringBatteryOptimizations(): Boolean =
        getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(packageName) == true

    private fun requestBatteryExemption() {
        val direct = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.fromParts("package", packageName, null),
        )
        val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        runCatching { startActivity(direct) }
            .recoverCatching { startActivity(fallback) }
    }

    private fun showToast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    companion object {
        private const val TAG = "SettingsActivity"
    }
}

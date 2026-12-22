package com.shxzhy.cast.ui.update

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AdminPanelSettings
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.SystemUpdateAlt
import androidx.compose.material3.BasicAlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.shxzhy.cast.data.AndroidRelease
import com.shxzhy.cast.data.AppUpdater
import com.shxzhy.cast.data.DownloadProgress
import kotlinx.coroutines.launch
import java.io.File
import java.util.Locale

private const val BYTES_PER_KB = 1024.0
private const val BYTES_PER_MB = BYTES_PER_KB * BYTES_PER_KB
private const val PERCENT_SCALE = 100f

private sealed interface DialogPhase {
    data object Ready : DialogPhase
    data class Downloading(val progress: DownloadProgress?) : DialogPhase
    data class NeedsPermission(val apkFile: File) : DialogPhase
    data class Error(val message: String) : DialogPhase
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun UpdateDialog(release: AndroidRelease, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var phase by remember(release) { mutableStateOf<DialogPhase>(DialogPhase.Ready) }

    fun installOrRequestPermission(apkFile: File) {
        if (AppUpdater.canInstallPackages(context)) {
            if (AppUpdater.launchInstaller(context, apkFile)) {
                onDismiss()
            } else {
                phase = DialogPhase.Error("无法拉起系统安装界面")
            }
        } else {
            phase = DialogPhase.NeedsPermission(apkFile)
        }
    }

    fun startDownload() {
        phase = DialogPhase.Downloading(null)
        scope.launch {
            AppUpdater.downloadApk(context, release) { progress ->
                phase = DialogPhase.Downloading(progress)
            }.onSuccess { file ->
                installOrRequestPermission(file)
            }.onFailure { error ->
                phase = DialogPhase.Error(error.message ?: "下载安装包失败")
            }
        }
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        val current = phase
        if (current is DialogPhase.NeedsPermission && AppUpdater.canInstallPackages(context)) {
            installOrRequestPermission(current.apkFile)
        }
    }

    val dismissible = phase !is DialogPhase.Downloading

    BasicAlertDialog(
        onDismissRequest = { if (dismissible) onDismiss() },
        properties = DialogProperties(
            dismissOnBackPress = dismissible,
            dismissOnClickOutside = dismissible,
        ),
    ) {
        Surface(
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            tonalElevation = 6.dp,
            modifier = Modifier
                .fillMaxWidth()
                .animateContentSize(),
        ) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 24.dp, vertical = 24.dp),
            ) {
                PhaseBadge(phase = phase)

                Spacer(modifier = Modifier.height(14.dp))

                Text(
                    text = updateDialogTitle(phase),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                )

                Spacer(modifier = Modifier.height(10.dp))

                AnimatedContent(
                    targetState = phase,
                    contentKey = { it::class },
                    label = "update_phase_body",
                    modifier = Modifier.fillMaxWidth(),
                ) { targetPhase ->
                    UpdateDialogBody(release = release, phase = targetPhase)
                }

                if (phase !is DialogPhase.Downloading) {
                    Spacer(modifier = Modifier.height(22.dp))
                    UpdateActionRow(
                        phase = phase,
                        onDownload = ::startDownload,
                        onOpenSettings = { AppUpdater.openUnknownSourcesSettings(context) },
                        onDismiss = onDismiss,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun PhaseBadge(phase: DialogPhase) {
    if (phase is DialogPhase.Downloading) {
        LoadingIndicator(
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.size(48.dp),
        )
        return
    }

    val (icon, containerColor, contentColor) = when (phase) {
        DialogPhase.Ready -> Triple(
            Icons.Rounded.SystemUpdateAlt,
            MaterialTheme.colorScheme.primaryContainer,
            MaterialTheme.colorScheme.onPrimaryContainer,
        )

        is DialogPhase.NeedsPermission -> Triple(
            Icons.Rounded.AdminPanelSettings,
            MaterialTheme.colorScheme.tertiaryContainer,
            MaterialTheme.colorScheme.onTertiaryContainer,
        )

        is DialogPhase.Error -> Triple(
            Icons.Rounded.ErrorOutline,
            MaterialTheme.colorScheme.errorContainer,
            MaterialTheme.colorScheme.onErrorContainer,
        )

        is DialogPhase.Downloading -> Triple(
            Icons.Rounded.SystemUpdateAlt,
            MaterialTheme.colorScheme.primaryContainer,
            MaterialTheme.colorScheme.onPrimaryContainer,
        )
    }

    ExpressiveBadge(
        icon = icon,
        containerColor = containerColor,
        contentColor = contentColor,
    )
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun ExpressiveBadge(icon: ImageVector, containerColor: Color, contentColor: Color) {
    Surface(
        shape = MaterialShapes.Cookie9Sided.toShape(),
        color = containerColor,
        modifier = Modifier.size(52.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = contentColor,
                modifier = Modifier.size(24.dp),
            )
        }
    }
}

private fun updateDialogTitle(phase: DialogPhase): String = when (phase) {
    DialogPhase.Ready -> "发现新版本"
    is DialogPhase.Downloading -> "正在下载更新"
    is DialogPhase.NeedsPermission -> "需要安装权限"
    is DialogPhase.Error -> "更新失败"
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun UpdateDialogBody(release: AndroidRelease, phase: DialogPhase) {
    when (phase) {
        DialogPhase.Ready -> {
            val subtitle = buildString {
                append(release.versionName)
                if (release.size > 0) {
                    append(" · ")
                    append(formatSize(release.size))
                }
            }
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                fontFamily = FontFamily.Monospace,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        is DialogPhase.Downloading -> DownloadingBody(progress = phase.progress)

        is DialogPhase.NeedsPermission -> {
            Text(
                text = "请允许安装未知应用，返回后将自动继续安装。",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        is DialogPhase.Error -> {
            Text(
                text = phase.message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun DownloadingBody(progress: DownloadProgress?) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 4.dp),
    ) {
        if (progress != null && progress.totalBytes > 0) {
            val target = (progress.percent / PERCENT_SCALE).coerceIn(0f, 1f)
            val animated by animateFloatAsState(targetValue = target, label = "apk_progress")
            LinearWavyProgressIndicator(
                progress = { animated },
                modifier = Modifier.fillMaxWidth(),
            )
            Text(
                text = "${progress.percent}% · ${formatSize(progress.bytesRead)} / ${formatSize(progress.totalBytes)}",
                style = MaterialTheme.typography.bodySmall,
                fontFamily = FontFamily.Monospace,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            LinearWavyProgressIndicator(modifier = Modifier.fillMaxWidth())
            Text(
                text = "正在连接服务器…",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun UpdateActionRow(
    phase: DialogPhase,
    onDownload: () -> Unit,
    onOpenSettings: () -> Unit,
    onDismiss: () -> Unit,
) {
    val secondaryLabel = when (phase) {
        DialogPhase.Ready -> "稍后再说"
        is DialogPhase.NeedsPermission -> "取消"
        is DialogPhase.Error -> "关闭"
        is DialogPhase.Downloading -> ""
    }
    val (primaryLabel, primaryAction) = when (phase) {
        DialogPhase.Ready -> "立即更新" to onDownload
        is DialogPhase.NeedsPermission -> "前往授权" to onOpenSettings
        is DialogPhase.Error -> "重试" to onDownload
        is DialogPhase.Downloading -> "" to onDismiss
    }

    Row(
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        FilledTonalButton(
            onClick = onDismiss,
            shapes = ButtonDefaults.shapes(),
            modifier = Modifier
                .weight(1f)
                .height(44.dp),
        ) {
            Text(text = secondaryLabel, fontWeight = FontWeight.Medium)
        }

        Button(
            onClick = primaryAction,
            shapes = ButtonDefaults.shapes(),
            modifier = Modifier
                .weight(1f)
                .height(44.dp),
        ) {
            Text(text = primaryLabel, fontWeight = FontWeight.SemiBold)
        }
    }
}

private fun formatSize(bytes: Long): String {
    if (bytes <= 0) return "0 KB"
    val mb = bytes / BYTES_PER_MB
    return if (mb < 1.0) {
        String.format(Locale.US, "%.0f KB", bytes / BYTES_PER_KB)
    } else {
        String.format(Locale.US, "%.1f MB", mb)
    }
}

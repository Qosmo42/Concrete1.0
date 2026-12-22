package com.shxzhy.cast.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.shxzhy.cast.data.QualityPreset

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SettingsScreen(
    quality: QualityPreset,
    compatibilityMode: Boolean,
    isBatteryExempt: Boolean,
    checkingUpdate: Boolean,
    versionLabel: String,
    onSelectQuality: (QualityPreset) -> Unit,
    onToggleCompatibilityMode: (Boolean) -> Unit,
    onRequestBatteryExemption: () -> Unit,
    onCheckUpdate: () -> Unit,
    onShareLogs: () -> Unit,
    onBack: () -> Unit,
) {
    var showQualityPicker by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        text = "投屏设置",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.SemiBold,
                    )
                },
                navigationIcon = {
                    IconButton(
                        onClick = onBack,
                        shapes = IconButtonDefaults.shapes(),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.ArrowBack,
                            contentDescription = "返回",
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
            )
        },
    ) { padding ->
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(
                verticalArrangement = Arrangement.spacedBy(24.dp),
                modifier = Modifier
                    .widthIn(max = 600.dp)
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(
                        PaddingValues(
                            start = 20.dp,
                            end = 20.dp,
                            top = padding.calculateTopPadding() + 8.dp,
                            bottom = padding.calculateBottomPadding() + 32.dp,
                        ),
                    ),
            ) {
                SettingsSection(title = "画面") {
                    SettingsRow(
                        title = "画面质量",
                        summary = quality.label,
                        position = SettingsRowPosition.FIRST,
                        onClick = { showQualityPicker = true },
                    )
                    SettingsSwitchRow(
                        title = "兼容模式",
                        supporting = "使用 VP8 软件编码，避免部分设备画面黑屏",
                        checked = compatibilityMode,
                        onCheckedChange = onToggleCompatibilityMode,
                        position = SettingsRowPosition.LAST,
                    )
                }

                SettingsSection(title = "后台保活") {
                    SettingsRow(
                        title = "忽略电池优化",
                        summary = if (isBatteryExempt) "已允许" else "未允许",
                        supporting = "减少切到后台投屏时被系统中断的概率",
                        position = SettingsRowPosition.SINGLE,
                        onClick = if (isBatteryExempt) null else onRequestBatteryExemption,
                    )
                }

                SettingsSection(title = "关于") {
                    SettingsRow(
                        title = "版本",
                        summary = versionLabel,
                        loading = checkingUpdate,
                        position = SettingsRowPosition.FIRST,
                        onClick = if (checkingUpdate) null else onCheckUpdate,
                    )
                    SettingsRow(
                        title = "导出日志",
                        position = SettingsRowPosition.LAST,
                        onClick = onShareLogs,
                    )
                }
            }
        }
    }

    if (showQualityPicker) {
        val options = QualityPreset.entries.map { ChoiceOption(it, it.label) }
        SingleChoiceDialog(
            title = "画面质量",
            options = options,
            selected = quality,
            onSelect = onSelectQuality,
            onDismiss = { showQualityPicker = false },
        )
    }
}

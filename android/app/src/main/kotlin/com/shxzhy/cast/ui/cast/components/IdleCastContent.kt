package com.shxzhy.cast.ui.cast.components

import android.os.Build
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ScreenShare
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Cast
import androidx.compose.material.icons.rounded.Mic
import androidx.compose.material.icons.rounded.MicOff
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilledTonalIconToggleButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.CastStatus
import com.shxzhy.cast.rtc.CastUiState
import com.shxzhy.cast.ui.cast.CastActions
import com.shxzhy.cast.ui.cast.CastInputState

private const val REQUIRED_CODE_LENGTH = 6

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun IdleCastContent(inputState: CastInputState, sessionState: CastUiState, actions: CastActions) {
    val isBusy = sessionState.status == CastStatus.PREPARING ||
        sessionState.status == CastStatus.WAITING_APPROVAL
    val supportsSystemAudio = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        CastCodeCard(
            castCode = inputState.castCode,
            enabled = !isBusy,
            onCastCodeChange = actions.onCastCodeChange,
            onPasteText = actions.onPasteText,
            onRequestScanQr = actions.onRequestScanQr,
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
            ) {
                ToggleButton(
                    checked = inputState.selectedSource == CastSource.SCREEN,
                    onCheckedChange = { if (it) actions.onSelectSource(CastSource.SCREEN) },
                    enabled = !isBusy,
                    shapes = ButtonGroupDefaults.connectedLeadingButtonShapes(),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
                ) {
                    Icon(Icons.AutoMirrored.Rounded.ScreenShare, contentDescription = null)
                    Spacer(Modifier.size(ToggleButtonDefaults.IconSpacing))
                    Text("屏幕", style = MaterialTheme.typography.labelLarge)
                }

                ToggleButton(
                    checked = inputState.selectedSource == CastSource.CAMERA,
                    onCheckedChange = { if (it) actions.onSelectSource(CastSource.CAMERA) },
                    enabled = !isBusy,
                    shapes = ButtonGroupDefaults.connectedTrailingButtonShapes(),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp),
                ) {
                    Icon(Icons.Rounded.Videocam, contentDescription = null)
                    Spacer(Modifier.size(ToggleButtonDefaults.IconSpacing))
                    Text("摄像头", style = MaterialTheme.typography.labelLarge)
                }
            }

            if (supportsSystemAudio && inputState.selectedSource == CastSource.SCREEN) {
                FilledTonalIconToggleButton(
                    checked = inputState.systemAudioEnabled,
                    onCheckedChange = { actions.onToggleSystemAudio() },
                    enabled = !isBusy,
                    shapes = IconButtonDefaults.toggleableShapes(),
                    colors = IconButtonDefaults.filledTonalIconToggleButtonColors(
                        checkedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                        checkedContentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    ),
                    modifier = Modifier.size(48.dp),
                ) {
                    Icon(
                        imageVector = if (inputState.systemAudioEnabled) {
                            Icons.AutoMirrored.Rounded.VolumeUp
                        } else {
                            Icons.AutoMirrored.Rounded.VolumeOff
                        },
                        contentDescription = if (inputState.systemAudioEnabled) "关闭系统内录" else "开启系统内录",
                    )
                }
            }

            FilledTonalIconToggleButton(
                checked = inputState.micEnabled,
                onCheckedChange = { actions.onToggleMic() },
                enabled = !isBusy,
                shapes = IconButtonDefaults.toggleableShapes(),
                colors = IconButtonDefaults.filledTonalIconToggleButtonColors(
                    checkedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                    checkedContentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ),
                modifier = Modifier.size(48.dp),
            ) {
                Icon(
                    imageVector = if (inputState.micEnabled) Icons.Rounded.Mic else Icons.Rounded.MicOff,
                    contentDescription = if (inputState.micEnabled) "关闭麦克风" else "开启麦克风",
                )
            }
        }

        if (isBusy) {
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.secondaryContainer,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        text = if (sessionState.status == CastStatus.WAITING_APPROVAL) {
                            val codeText = sessionState.pairCode
                            if (codeText.isNotBlank()) {
                                "等待接收端确认 · 配对码 $codeText"
                            } else {
                                "等待 ${sessionState.receiverName.ifBlank { "接收端" }} 确认…"
                            }
                        } else {
                            "正在连接…"
                        },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                    )
                    LinearWavyProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
            }
        }

        Spacer(modifier = Modifier.weight(1f))

        if (isBusy) {
            FilledTonalButton(
                onClick = actions.onStopCast,
                shapes = ButtonDefaults.shapes(),
                contentPadding = PaddingValues(vertical = 16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Rounded.Stop, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("取消", style = MaterialTheme.typography.titleMedium)
            }
        } else {
            Button(
                onClick = actions.onStartCast,
                enabled = inputState.castCode.length == REQUIRED_CODE_LENGTH,
                shapes = ButtonDefaults.shapes(),
                contentPadding = PaddingValues(vertical = 16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Rounded.Cast, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text("开始投屏", style = MaterialTheme.typography.titleMedium)
            }
        }

        Spacer(modifier = Modifier.height(6.dp))
    }
}

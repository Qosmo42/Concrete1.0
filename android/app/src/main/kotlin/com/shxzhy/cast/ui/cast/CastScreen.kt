package com.shxzhy.cast.ui.cast

import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import com.shxzhy.cast.R
import com.shxzhy.cast.data.CastStatus
import com.shxzhy.cast.rtc.CastUiState
import com.shxzhy.cast.ui.cast.components.ActiveCastContent
import com.shxzhy.cast.ui.cast.components.IdleCastContent

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun CastScreen(inputState: CastInputState, sessionState: CastUiState, actions: CastActions) {
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(sessionState.errorMessage) {
        val msg = sessionState.errorMessage
        if (!msg.isNullOrBlank()) {
            snackbarHostState.showSnackbar(msg)
            actions.onErrorShown()
        }
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        topBar = {
            CenterAlignedTopAppBar(
                title = {
                    Text(
                        text = stringResource(R.string.app_name),
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.SemiBold,
                    )
                },
                actions = {
                    IconButton(
                        onClick = actions.onOpenSettings,
                        shapes = IconButtonDefaults.shapes(),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Settings,
                            contentDescription = "投屏设置",
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = Color.Transparent),
            )
        },
    ) { innerPadding ->
        AnimatedContent(
            targetState = sessionState.status == CastStatus.CASTING,
            label = "cast-mode-transition",
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) { isCasting ->
            if (isCasting) {
                ActiveCastContent(sessionState = sessionState, actions = actions)
            } else {
                IdleCastContent(
                    inputState = inputState,
                    sessionState = sessionState,
                    actions = actions,
                )
            }
        }
    }
}

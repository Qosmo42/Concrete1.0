package com.shxzhy.cast.ui.cast

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.shxzhy.cast.data.CastPreferences
import com.shxzhy.cast.data.CastSource
import com.shxzhy.cast.data.CastStatus
import com.shxzhy.cast.data.QualityPreset
import com.shxzhy.cast.data.parseCastCode
import com.shxzhy.cast.data.sanitizeCastCode
import com.shxzhy.cast.rtc.CastController
import com.shxzhy.cast.rtc.CastUiState
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CastInputState(
    val castCode: String = "",
    val quality: QualityPreset = QualityPreset.FHD30,
    val selectedSource: CastSource = CastSource.SCREEN,
    val micEnabled: Boolean = false,
    val systemAudioEnabled: Boolean = true,
)

class CastViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = CastPreferences(application)

    private val _inputState = MutableStateFlow(
        CastInputState(
            quality = prefs.qualityPreset,
            micEnabled = prefs.micEnabled,
            systemAudioEnabled = prefs.systemAudioEnabled,
        ),
    )
    val inputState: StateFlow<CastInputState> = _inputState.asStateFlow()

    val sessionState: StateFlow<CastUiState> = CastController.uiState

    init {
        viewModelScope.launch {
            sessionState
                .map { it.status }
                .distinctUntilChanged()
                .collect { status ->
                    if (status == CastStatus.IDLE) {
                        reloadPreferences()
                    }
                }
        }
    }

    fun updateCastCode(raw: String) {
        _inputState.update { it.copy(castCode = sanitizeCastCode(raw)) }
    }

    fun selectSource(source: CastSource) {
        _inputState.update { it.copy(selectedSource = source) }
    }

    fun toggleMic() {
        _inputState.update {
            val next = !it.micEnabled
            prefs.micEnabled = next
            it.copy(micEnabled = next)
        }
    }

    fun toggleSystemAudio() {
        _inputState.update {
            val next = !it.systemAudioEnabled
            prefs.systemAudioEnabled = next
            it.copy(systemAudioEnabled = next)
        }
    }

    fun reloadPreferences() {
        _inputState.update {
            it.copy(
                quality = prefs.qualityPreset,
                micEnabled = prefs.micEnabled,
                systemAudioEnabled = prefs.systemAudioEnabled,
            )
        }
    }

    fun applyScannedCode(code: String) {
        updateCastCode(code)
    }

    fun applyDeepLink(uriString: String?) {
        if (uriString.isNullOrBlank()) return
        val code = parseCastCode(uriString) ?: return
        updateCastCode(code)
    }

    fun applyClipboardText(raw: String) {
        val code = parseCastCode(raw) ?: sanitizeCastCode(raw)
        if (code.isNotEmpty()) {
            updateCastCode(code)
        }
    }

    fun reportError(message: String) {
        CastController.updateState { it.copy(errorMessage = message) }
    }

    fun clearError() {
        CastController.clearError()
    }
}

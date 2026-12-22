package com.shxzhy.cast.data

import android.content.Context
import android.os.Build
import com.shxzhy.cast.BuildConfig

class CastPreferences(context: Context) {
    private val prefs = context.getSharedPreferences("cast_prefs", Context.MODE_PRIVATE)

    var qualityPreset: QualityPreset
        get() {
            val name = prefs.getString(KEY_QUALITY, QualityPreset.FHD30.name)
            return QualityPreset.entries.firstOrNull { it.name == name } ?: QualityPreset.FHD30
        }
        set(value) {
            prefs.edit().putString(KEY_QUALITY, value.name).apply()
        }

    var systemAudioEnabled: Boolean
        get() = prefs.getBoolean(KEY_SYSTEM_AUDIO, Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
        set(value) {
            prefs.edit().putBoolean(KEY_SYSTEM_AUDIO, value).apply()
        }

    var compatibilityMode: Boolean
        get() = prefs.getBoolean(KEY_COMPATIBILITY_MODE, false)
        set(value) {
            prefs.edit().putBoolean(KEY_COMPATIBILITY_MODE, value).apply()
        }

    var micEnabled: Boolean
        get() = prefs.getBoolean(KEY_MIC_ENABLED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_MIC_ENABLED, value).apply()
        }

    var useFrontCamera: Boolean
        get() = prefs.getBoolean(KEY_USE_FRONT_CAMERA, false)
        set(value) {
            prefs.edit().putBoolean(KEY_USE_FRONT_CAMERA, value).apply()
        }

    var frontCameraMirrored: Boolean
        get() = prefs.getBoolean(KEY_FRONT_CAMERA_MIRRORED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_FRONT_CAMERA_MIRRORED, value).apply()
        }

    companion object {
        private const val KEY_QUALITY = "quality"
        private const val KEY_SYSTEM_AUDIO = "system_audio"
        private const val KEY_MIC_ENABLED = "mic_enabled"
        private const val KEY_COMPATIBILITY_MODE = "compatibility_mode"
        private const val KEY_USE_FRONT_CAMERA = "use_front_camera"
        private const val KEY_FRONT_CAMERA_MIRRORED = "front_camera_mirrored"

        val serverUrl: String
            get() = normalizeServerUrl(BuildConfig.SERVER_URL)

        fun normalizeServerUrl(raw: String): String {
            val trimmed = raw.trim().trimEnd('/')
            if (trimmed.isEmpty()) return ""
            return if (trimmed.startsWith("http://", ignoreCase = true) ||
                trimmed.startsWith("https://", ignoreCase = true)
            ) {
                trimmed
            } else {
                "https://$trimmed"
            }
        }

        fun toWebSocketUrl(serverBaseUrl: String, path: String): String {
            val normalized = normalizeServerUrl(serverBaseUrl)
            val wsBase = when {
                normalized.startsWith("https://", ignoreCase = true) ->
                    "wss://" + normalized.removePrefix("https://")

                normalized.startsWith("http://", ignoreCase = true) ->
                    "ws://" + normalized.removePrefix("http://")

                else -> "wss://$normalized"
            }
            return wsBase.trimEnd('/') + path
        }
    }
}

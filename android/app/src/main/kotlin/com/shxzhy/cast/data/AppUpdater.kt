package com.shxzhy.cast.data

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.util.Log
import androidx.core.content.FileProvider
import com.shxzhy.cast.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.Request
import okhttp3.ResponseBody
import java.io.File
import java.io.FileOutputStream

@Serializable
data class AndroidRelease(
    val available: Boolean = false,
    @SerialName("package_name")
    val packageName: String = "",
    @SerialName("version_code")
    val versionCode: Int = 0,
    @SerialName("version_name")
    val versionName: String = "",
    val size: Long = 0,
    @SerialName("updated_at")
    val updatedAt: String = "",
    @SerialName("download_url")
    val downloadUrl: String = "",
)

sealed interface UpdateCheckResult {
    data class Available(val release: AndroidRelease) : UpdateCheckResult
    data object UpToDate : UpdateCheckResult
    data class PackageMismatch(val serverPackage: String, val localPackage: String) : UpdateCheckResult
    data class Failed(val message: String) : UpdateCheckResult
}

data class DownloadProgress(val percent: Int, val bytesRead: Long, val totalBytes: Long, val speedBytesPerSec: Long)

// 应用内更新检查、APK 下载与系统安装器拉起
object AppUpdater {
    private const val TAG = "AppUpdater"
    private const val HTTP_OK = 200
    private const val BUFFER_SIZE = 8192
    private const val PERCENT_TOTAL = 100
    private const val MILLIS_PER_SECOND = 1000L
    private const val PROGRESS_EMIT_STEP = 2
    private const val APK_MIME = "application/vnd.android.package-archive"

    private val json = Json { ignoreUnknownKeys = true }

    @Volatile
    private var autoChecked = false

    fun shouldAutoCheck(): Boolean {
        if (autoChecked) return false
        autoChecked = true
        return true
    }

    fun clearCachedUpdates(context: Context) {
        runCatching {
            File(context.cacheDir, "updates").listFiles()?.forEach { it.delete() }
        }
    }

    suspend fun checkForUpdate(context: Context): UpdateCheckResult = withContext(Dispatchers.IO) {
        val baseUrl = CastPreferences.serverUrl.trimEnd('/')
        val request = Request.Builder()
            .url("$baseUrl/api/app/android/latest")
            .header("Accept", "application/json")
            .build()

        runCatching {
            HttpClients.http.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    return@use UpdateCheckResult.Failed("检查更新失败 (HTTP ${response.code})")
                }
                val raw = response.body?.string().orEmpty()
                val envelope = json.decodeFromString<ApiResponse<AndroidRelease>>(raw)
                if (envelope.code != HTTP_OK || envelope.data == null) {
                    return@use UpdateCheckResult.Failed(envelope.message.ifBlank { "检查更新失败" })
                }
                evaluateRelease(context.packageName, envelope.data)
            }
        }.getOrElse { error ->
            Log.w(TAG, "检查更新异常: ${error.message}")
            UpdateCheckResult.Failed("无法连接服务器检查更新")
        }
    }

    private fun evaluateRelease(localPackage: String, release: AndroidRelease): UpdateCheckResult = when {
        !release.available || release.versionCode <= 0 -> UpdateCheckResult.UpToDate

        release.packageName != localPackage -> UpdateCheckResult.PackageMismatch(
            serverPackage = release.packageName,
            localPackage = localPackage,
        )

        release.versionCode > BuildConfig.VERSION_CODE -> UpdateCheckResult.Available(release)

        else -> UpdateCheckResult.UpToDate
    }

    suspend fun downloadApk(
        context: Context,
        release: AndroidRelease,
        onProgress: (DownloadProgress) -> Unit,
    ): Result<File> = withContext(Dispatchers.IO) {
        val dir = File(context.cacheDir, "updates").apply { mkdirs() }
        val target = File(dir, "cast-update.apk")
        val fullUrl = resolveDownloadUrl(release.downloadUrl)
        val request = Request.Builder().url(fullUrl).build()

        runCatching {
            HttpClients.download.newCall(request).execute().use { response ->
                check(response.isSuccessful) { "下载失败 (HTTP ${response.code})" }
                val body = checkNotNull(response.body) { "下载响应体为空" }
                writeBodyWithProgress(body, target, release.size, onProgress)
            }
            target
        }.onFailure { error ->
            Log.w(TAG, "下载 APK 失败: ${error.message}")
            target.delete()
        }
    }

    private fun resolveDownloadUrl(downloadUrl: String): String {
        if (downloadUrl.startsWith("http://") || downloadUrl.startsWith("https://")) {
            return downloadUrl
        }
        val baseUrl = CastPreferences.serverUrl.trimEnd('/')
        val path = if (downloadUrl.startsWith("/")) downloadUrl else "/$downloadUrl"
        return "$baseUrl$path"
    }

    private fun writeBodyWithProgress(
        body: ResponseBody,
        target: File,
        fallbackSize: Long,
        onProgress: (DownloadProgress) -> Unit,
    ) {
        val total = body.contentLength().takeIf { it > 0 } ?: fallbackSize
        body.byteStream().use { input ->
            FileOutputStream(target).use { output ->
                val buffer = ByteArray(BUFFER_SIZE)
                var read: Int
                var totalRead = 0L
                var lastPct = -1
                var lastTime = System.currentTimeMillis()
                var lastBytes = 0L

                while (input.read(buffer).also { read = it } != -1) {
                    output.write(buffer, 0, read)
                    totalRead += read
                    if (total <= 0) continue
                    val pct = ((totalRead * PERCENT_TOTAL) / total).toInt().coerceIn(0, PERCENT_TOTAL)
                    if (pct == PERCENT_TOTAL || pct - lastPct >= PROGRESS_EMIT_STEP) {
                        lastPct = pct
                        val now = System.currentTimeMillis()
                        val elapsedMs = (now - lastTime).coerceAtLeast(1L)
                        val speed = (totalRead - lastBytes) * MILLIS_PER_SECOND / elapsedMs
                        lastTime = now
                        lastBytes = totalRead
                        onProgress(DownloadProgress(pct, totalRead, total, speed))
                    }
                }
            }
        }
    }

    fun canInstallPackages(context: Context): Boolean = context.packageManager.canRequestPackageInstalls()

    fun openUnknownSourcesSettings(context: Context) {
        val intent = Intent(
            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
            Uri.fromParts("package", context.packageName, null),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { context.startActivity(intent) }
    }

    fun launchInstaller(context: Context, apkFile: File): Boolean = runCatching {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", apkFile)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, APK_MIME)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
    }.getOrElse { error ->
        Log.w(TAG, "打开安装器失败: ${error.message}")
        false
    }
}

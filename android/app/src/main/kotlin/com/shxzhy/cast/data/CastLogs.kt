package com.shxzhy.cast.data

import android.content.Context
import android.os.Build
import android.os.Process
import com.shxzhy.cast.BuildConfig
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// 收集本进程 logcat 与设备上下文并输出到可分享文本文件
object CastLogs {
    fun collect(context: Context): File {
        val dir = File(context.cacheDir, "logs").apply {
            mkdirs()
            listFiles()?.forEach { it.delete() }
        }
        val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date())
        val file = File(dir, "cast-logs-$stamp.txt")

        file.bufferedWriter().use { out ->
            out.appendLine("慧云快投 ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
            out.appendLine("Package: ${context.packageName}")
            out.appendLine("Server: ${BuildConfig.SERVER_URL}")
            out.appendLine(
                "Device: ${Build.MANUFACTURER} ${Build.MODEL}, " +
                    "Android ${Build.VERSION.RELEASE} (SDK ${Build.VERSION.SDK_INT})",
            )
            out.appendLine("Collected: ${Date()}")
            out.appendLine()
            out.appendLine("---- logcat (pid ${Process.myPid()}) ----")
            out.appendLine(dumpLogcat().orEmpty())
        }
        return file
    }

    private fun dumpLogcat(): String? = runCatching {
        val process = Runtime.getRuntime().exec(
            arrayOf("logcat", "-d", "-v", "time", "--pid=${Process.myPid()}"),
        )
        val output = process.inputStream.use { it.readBytes().decodeToString() }
        process.waitFor()
        process.destroy()
        output.ifBlank { null }
    }.getOrNull()
}

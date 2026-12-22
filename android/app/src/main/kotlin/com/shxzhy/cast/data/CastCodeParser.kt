package com.shxzhy.cast.data

import android.net.Uri
import java.util.Locale

private const val CAST_CODE_LENGTH = 6

fun sanitizeCastCode(raw: String): String =
    raw.uppercase(Locale.US).filter { it in '0'..'9' || it in 'A'..'Z' }.take(CAST_CODE_LENGTH)

fun parseCastCode(raw: String): String? {
    val trimmed = raw.trim().uppercase(Locale.US)
    val bareCode = trimmed.filter { it in '0'..'9' || it in 'A'..'Z' }
    if (trimmed.length == CAST_CODE_LENGTH && bareCode.length == CAST_CODE_LENGTH) {
        return bareCode
    }
    val uri = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return null
    val codeParam = uri.getQueryParameter("code")
        ?.uppercase(Locale.US)
        ?.filter { it in '0'..'9' || it in 'A'..'Z' }
        ?.take(CAST_CODE_LENGTH)
        .orEmpty()
    return codeParam.takeIf { it.length == CAST_CODE_LENGTH }
}

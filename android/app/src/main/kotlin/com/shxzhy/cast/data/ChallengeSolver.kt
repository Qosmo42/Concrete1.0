package com.shxzhy.cast.data

import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.Locale
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.coroutines.coroutineContext

object ChallengeSolver {
    private val json = Json { ignoreUnknownKeys = true }

    suspend fun fetchAndSolve(serverBaseUrl: String, client: OkHttpClient = HttpClients.http): String {
        return withContext(Dispatchers.IO) {
            val base = CastPreferences.normalizeServerUrl(serverBaseUrl)
            require(base.isNotEmpty()) { "服务器地址未配置" }

            val info = fetchSystemInfo(base, client)
            if (!info.challengeEnabled) {
                return@withContext ""
            }

            val req = Request.Builder()
                .url("$base/api/cast/challenge")
                .header("Cache-Control", "no-store")
                .get()
                .build()

            val bodyText = client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    throw IllegalStateException("获取连接校验失败 (HTTP ${resp.code})")
                }
                resp.body?.string() ?: throw IllegalStateException("服务器响应为空")
            }

            val challengeDto = json.decodeFromString<AltchaChallengeDto>(bodyText)
            withContext(Dispatchers.Default) {
                solve(challengeDto)
            }
        }
    }

    private fun fetchSystemInfo(base: String, client: OkHttpClient): SystemInfo {
        val req = Request.Builder()
            .url("$base/api/system/info")
            .header("Accept", "application/json")
            .get()
            .build()
        return runCatching {
            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val parsed = json.decodeFromString<ApiResponse<SystemInfo>>(raw)
                parsed.data ?: SystemInfo()
            }
        }.getOrDefault(SystemInfo())
    }

    // 与服务端 altcha-lib-go v2 保持一致：nonce||counter 大端拼装后做 PBKDF2
    private suspend fun solve(dto: AltchaChallengeDto): String {
        val params = dto.parameters
        val macAlgorithm = macAlgorithmFor(params.algorithm)
        val nonce = decodeHex(params.nonce)
        val salt = decodeHex(params.salt)
        val keyLength = if (params.keyLength > 0) params.keyLength else DEFAULT_KEY_LENGTH
        val keyPrefix = params.keyPrefix.lowercase(Locale.ROOT)
        val iterations = params.cost.coerceAtLeast(1)
        val password = ByteArray(nonce.size + COUNTER_BYTES)
        System.arraycopy(nonce, 0, password, 0, nonce.size)

        val startNanos = System.nanoTime()
        var counter = 0L
        while (true) {
            coroutineContext.ensureActive()
            if (System.nanoTime() - startNanos > SOLVE_TIMEOUT_NANOS) {
                throw IllegalStateException("人机挑战校验超时，请重试")
            }
            writeCounter(password, nonce.size, counter)
            val derivedKey = derivePbkdf2(macAlgorithm, password, salt, iterations, keyLength)
            val derivedHex = encodeHex(derivedKey)
            if (derivedHex.startsWith(keyPrefix)) {
                val elapsedMs = (System.nanoTime() - startNanos) / NANOS_PER_MILLI.toDouble()
                val payload = AltchaPayloadDto(
                    challenge = dto,
                    solution = AltchaSolutionDto(
                        counter = counter,
                        derivedKey = derivedHex,
                        time = elapsedMs,
                    ),
                )
                val encoded = json.encodeToString(payload).toByteArray(Charsets.UTF_8)
                return Base64.encodeToString(encoded, Base64.NO_WRAP)
            }
            counter += 1
        }
    }

    private fun macAlgorithmFor(algorithm: String): String = when (algorithm) {
        "", "PBKDF2/SHA-256" -> "HmacSHA256"
        "PBKDF2/SHA-384" -> "HmacSHA384"
        "PBKDF2/SHA-512" -> "HmacSHA512"
        else -> throw IllegalStateException("不支持的人机校验算法")
    }

    // 手动实现 PBKDF2，确保密码按原始字节参与 HMAC，不受平台字符集影响
    private fun derivePbkdf2(
        macAlgorithm: String,
        password: ByteArray,
        salt: ByteArray,
        iterations: Int,
        keyLength: Int,
    ): ByteArray {
        val mac = Mac.getInstance(macAlgorithm)
        mac.init(SecretKeySpec(password, macAlgorithm))
        val hashLength = mac.macLength
        val blockCount = (keyLength + hashLength - 1) / hashLength
        val output = ByteArray(keyLength)
        val input = ByteArray(salt.size + COUNTER_BYTES)
        System.arraycopy(salt, 0, input, 0, salt.size)
        var offset = 0
        for (block in 1..blockCount) {
            writeCounter(input, salt.size, block.toLong())
            var u = mac.doFinal(input)
            val mixed = u.copyOf()
            for (i in 1 until iterations) {
                mac.reset()
                u = mac.doFinal(u)
                for (j in mixed.indices) {
                    mixed[j] = (mixed[j].toInt() xor u[j].toInt()).toByte()
                }
            }
            val copyLength = minOf(hashLength, keyLength - offset)
            System.arraycopy(mixed, 0, output, offset, copyLength)
            offset += copyLength
        }
        return output
    }

    private fun writeCounter(password: ByteArray, offset: Int, counter: Long) {
        for (i in 0 until COUNTER_BYTES) {
            val shift = (COUNTER_BYTES - 1 - i) * BITS_PER_BYTE
            password[offset + i] = (counter ushr shift).toByte()
        }
    }

    private fun decodeHex(hex: String): ByteArray {
        if (hex.length % 2 != 0) {
            throw IllegalStateException("人机校验参数格式无效")
        }
        val output = ByteArray(hex.length / 2)
        for (i in output.indices) {
            val high = hexDigit(hex[i * 2])
            val low = hexDigit(hex[i * 2 + 1])
            output[i] = ((high shl NIBBLE_BITS) or low).toByte()
        }
        return output
    }

    private fun hexDigit(char: Char): Int = when (char) {
        in '0'..'9' -> char - '0'
        in 'a'..'f' -> char - 'a' + HEX_LETTER_OFFSET
        in 'A'..'F' -> char - 'A' + HEX_LETTER_OFFSET
        else -> throw IllegalStateException("人机校验参数格式无效")
    }

    private fun encodeHex(bytes: ByteArray): String {
        val chars = CharArray(bytes.size * 2)
        for (i in bytes.indices) {
            val value = bytes[i].toInt() and BYTE_MASK
            chars[i * 2] = HEX_DIGITS[value ushr NIBBLE_BITS]
            chars[i * 2 + 1] = HEX_DIGITS[value and NIBBLE_MASK]
        }
        return String(chars)
    }

    private const val DEFAULT_KEY_LENGTH = 32
    private const val COUNTER_BYTES = 4
    private const val BITS_PER_BYTE = 8
    private const val NIBBLE_BITS = 4
    private const val NIBBLE_MASK = 0x0F
    private const val BYTE_MASK = 0xFF
    private const val HEX_LETTER_OFFSET = 10
    private const val NANOS_PER_MILLI = 1_000_000L
    private const val SOLVE_TIMEOUT_NANOS = 90_000_000_000L
    private const val HEX_DIGITS = "0123456789abcdef"
}

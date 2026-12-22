package com.shxzhy.cast.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener

class SignalingClient(
    private val scope: CoroutineScope,
    private val client: OkHttpClient = HttpClients.webSocket,
    private val onOpen: () -> Unit,
    private val onMessage: (SignalingEnvelope) -> Unit,
    private val onClosed: (String?) -> Unit,
) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = false
    }

    private var webSocket: WebSocket? = null
    private var pingJob: Job? = null

    fun connect(serverBaseUrl: String) {
        close()
        val wsUrl = CastPreferences.toWebSocketUrl(serverBaseUrl, "/api/ws/send")
        val request = Request.Builder().url(wsUrl).build()

        webSocket = client.newWebSocket(
            request,
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    startPingLoop()
                    onOpen()
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    runCatching { json.decodeFromString<SignalingEnvelope>(text) }
                        .onSuccess(onMessage)
                }

                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                    webSocket.close(NORMAL_CLOSURE_CODE, null)
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    stopPingLoop()
                    onClosed(null)
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    stopPingLoop()
                    onClosed(t.message ?: "信令连接中断")
                }
            },
        )
    }

    fun send(envelope: SignalingEnvelope) {
        val text = json.encodeToString(envelope)
        webSocket?.send(text)
    }

    fun close(sendStop: Boolean = false) {
        stopPingLoop()
        if (sendStop) {
            runCatching { send(SignalingEnvelope(type = "cast:stop")) }
        }
        webSocket?.close(NORMAL_CLOSURE_CODE, "client_close")
        webSocket = null
    }

    private fun startPingLoop() {
        pingJob?.cancel()
        pingJob = scope.launch {
            while (isActive) {
                delay(PING_INTERVAL_MS)
                runCatching { send(SignalingEnvelope(type = "ping")) }
            }
        }
    }

    private fun stopPingLoop() {
        pingJob?.cancel()
        pingJob = null
    }

    companion object {
        private const val NORMAL_CLOSURE_CODE = 1000
        private const val PING_INTERVAL_MS = 25_000L
    }
}

package dev.phoneagent.portal.server

import android.os.SystemClock
import android.util.Log
import dev.phoneagent.portal.PortalApp
import dev.phoneagent.portal.core.Protocol
import dev.phoneagent.portal.core.Request
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import dev.phoneagent.portal.service.PortalAccessibilityService
import dev.phoneagent.portal.service.ScreenshotCapture
import org.java_websocket.WebSocket
import org.java_websocket.drafts.Draft
import org.java_websocket.exceptions.InvalidDataException
import org.java_websocket.exceptions.WebsocketNotConnectedException
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.handshake.ServerHandshakeBuilder
import org.java_websocket.server.WebSocketServer
import org.json.JSONObject
import java.net.InetSocketAddress
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.concurrent.Executors

private const val TAG = "PortalWS"

internal inline fun rpcResponse(
    request: Request,
    logError: (String, Throwable) -> Unit = { message, e -> Log.e(TAG, message, e) },
    dispatch: () -> Any
): JSONObject = try {
    Protocol.success(request.id, dispatch())
} catch (failure: RpcFailure) {
    Log.w(TAG, "RPC rejected: ${failure.error}", failure.cause)
    Protocol.error(request.id, failure)
} catch (e: SecurityException) {
    logError("Android denied operation", e)
    Protocol.error(request.id, RpcFailure(RpcError.ACTION_FAILED))
} catch (e: RuntimeException) {
    logError("Unhandled RPC failure for ${request.method}", e)
    Protocol.error(request.id, RpcFailure(RpcError.INTERNAL_ERROR))
}

internal fun authorized(token: String, header: String, resource: String): Boolean {
    fun matches(candidate: String) = MessageDigest.isEqual(candidate.toByteArray(), token.toByteArray())
    if (header.startsWith("Bearer ") && matches(header.substring(7))) return true
    // The generated token is URL-safe base64 without padding.
    return resource.substringAfter('?', "").split('&').any {
        it.startsWith("token=") && matches(it.substring(6))
    }
}

class PortalWsServer(private val app: PortalApp) :
    WebSocketServer(InetSocketAddress("127.0.0.1", PORT), 1) {
    companion object {
        const val PORT = 18765
    }

    private val commands = Executors.newSingleThreadExecutor()
    private val reads = Executors.newSingleThreadExecutor()
    private val images = Executors.newSingleThreadExecutor()
    private val dispatcher = PortalDispatcher(app, ScreenshotCapture(images))
    @Volatile var listening = false
        private set
    @Volatile var failed = false
        private set

    init {
        isReuseAddr = true
    }

    override fun onWebsocketHandshakeReceivedAsServer(
        conn: WebSocket, draft: Draft, request: ClientHandshake
    ): ServerHandshakeBuilder {
        if (!authorized(app.token, request.getFieldValue("Authorization"), request.resourceDescriptor)) {
            throw InvalidDataException(1008, "Unauthorized")
        }
        return super.onWebsocketHandshakeReceivedAsServer(conn, draft, request)
    }

    override fun onStart() {
        listening = true
        app.statusChanged()
        Log.i(TAG, "Listening on 127.0.0.1:$PORT")
    }

    override fun onOpen(conn: WebSocket, handshake: ClientHandshake) {
        Log.i(TAG, "Connected")
    }

    override fun onClose(conn: WebSocket, code: Int, reason: String, remote: Boolean) {
        if (connections.isEmpty()) PortalAccessibilityService.instance?.clearSnapshot()
        Log.i(TAG, "Disconnected code=$code")
    }

    override fun onError(conn: WebSocket?, ex: Exception) {
        Log.e(TAG, "WebSocket error", ex)
        if (conn == null) {
            failed = true
            listening = false
            app.statusChanged()
        }
    }

    override fun onMessage(conn: WebSocket, message: ByteBuffer) {
        conn.close(1003, "JSON text frames only")
    }

    override fun onMessage(conn: WebSocket, message: String) {
        val request = try {
            Protocol.parse(message)
        } catch (failure: RpcFailure) {
            send(conn, Protocol.error(failure.requestId, failure))
            return
        }
        val executor = when (request.method) {
            "system.ping", "notif.list" -> reads
            else -> commands
        }
        executor.execute {
            if (!conn.isOpen) return@execute
            val started = SystemClock.elapsedRealtime()
            val response = rpcResponse(request) { dispatcher.dispatch(request) }
            Log.d(TAG, "RPC elapsed_ms=${SystemClock.elapsedRealtime() - started}")
            send(conn, response)
        }
    }

    private fun send(conn: WebSocket, frame: JSONObject) {
        try {
            conn.send(frame.toString())
        } catch (e: WebsocketNotConnectedException) {
            Log.w(TAG, "Peer disconnected before response", e)
        }
    }

    fun shutdown() {
        stop(1000)
        commands.shutdownNow()
        reads.shutdownNow()
        images.shutdown()
        PortalAccessibilityService.instance?.clearSnapshot()
    }
}

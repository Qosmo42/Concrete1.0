package dev.phoneagent.portal.server

import dev.phoneagent.portal.core.Command
import dev.phoneagent.portal.core.Request
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class PortalDispatchTest {
    private val request = Request("req-42", "app.launch", JSONObject().put("package_name", "dev.example"))

    @Test fun bothLaunchPathsRequireAccessibilityBeforeResolvingAnIntent() {
        for (link in listOf(null, "example://feed")) {
            val failure = assertThrows(RpcFailure::class.java) {
                launch(Command.Launch("dev.example", link))
            }
            assertEquals(RpcError.A11Y_UNAVAILABLE, failure.error)
        }
    }

    @Test fun unexpectedExceptionIsLoggedIntactAndAnswersOnlyTheFailingRequest() {
        val exception = IllegalStateException("Binder detail", IllegalArgumentException("private cause"))
        val logs = mutableListOf<Pair<String, Throwable>>()
        val response = rpcResponse(request, { message, error -> logs.add(message to error) }) {
            throw exception
        }
        val (message, logged) = logs.single()
        assertEquals("Unhandled RPC failure for app.launch", message)
        assertSame(exception, logged)
        val expected = JSONObject(
            """{"jsonrpc":"2.0","id":"req-42","error":{"code":-32603,"message":"INTERNAL_ERROR"}}"""
        )
        assertTrue(expected.similar(response))

        val next = rpcResponse(request.copy(id = "req-43")) { JSONObject().put("ok", true) }
        assertEquals("req-43", next.getString("id"))
        assertTrue(next.getJSONObject("result").getBoolean("ok"))
    }

    @Test fun securityExceptionKeepsItsSpecificMapping() {
        val exception = SecurityException("access denied")
        val response = rpcResponse(request, { _, error -> assertSame(exception, error) }) {
            throw exception
        }
        assertEquals("req-42", response.getString("id"))
        assertEquals(-32004, response.getJSONObject("error").getInt("code"))
        assertEquals("ACTION_FAILED", response.getJSONObject("error").getString("message"))
    }
}

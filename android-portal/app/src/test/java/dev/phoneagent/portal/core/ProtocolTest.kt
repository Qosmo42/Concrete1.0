package dev.phoneagent.portal.core

import dev.phoneagent.portal.server.authorized
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class ProtocolTest {
    private val screen = Screen(1080, 2388, 0)
    private val node = UiNode(
        1, "button", "发送", "", "", "btn_send", listOf(920, 2180, 1056, 2268),
        true, false, false, false, false, false, false, true
    )
    private val tree = Observation(
        "snap-17", 1766028000123, "com.tencent.mm", ".ui.LauncherUI",
        false, true, "a1b2c3d4", listOf(node)
    )

    private fun assertJson(expected: String, actual: JSONObject) {
        assertTrue("Unexpected JSON: $actual", JSONObject(expected).similar(JSONObject(actual.toString())))
    }

    @Test fun observationSuccessMatchesCanonicalFields() {
        val response = Protocol.success("req-001", tree.json(screen, ScreenshotData(488, 1080, "YWJj")))
        assertJson(
            """
            {"jsonrpc":"2.0","id":"req-001","result":{
              "snapshot_id":"snap-17","timestamp_ms":1766028000123,"package_name":"com.tencent.mm",
              "activity_name":".ui.LauncherUI","keyboard_visible":false,"has_active_root":true,
              "tree_hash":"a1b2c3d4","screen":{"width":1080,"height":2388},
              "nodes":[{"id":1,"role":"button","text":"发送","desc":"","hint":"","resource_id":"btn_send",
                "bounds":[920,2180,1056,2268],"clickable":true,"editable":false,"scrollable":false,
                "checkable":false,"checked":false,"focused":false,"selected":false,"enabled":true}],
              "screenshot":{"width":488,"height":1080,"mime":"image/jpeg","base64":"YWJj"}
            }}
            """, response
        )
    }

    @Test fun screenshotFailureKeepsTheTreeAndExplicitNull() {
        for (error in listOf(RpcError.SCREENSHOT_COOLDOWN, RpcError.SCREENSHOT_SECURE_WINDOW)) {
            val result = tree.json(screen, null, error)
            assertEquals(error.name, result.getString("screenshot_error"))
            assertEquals(JSONObject.NULL, result.get("screenshot"))
            assertEquals("发送", result.getJSONArray("nodes").getJSONObject(0).getString("text"))
        }
        assertFalse(tree.json(screen, null).has("screenshot_error"))
    }

    @Test fun structuredFailureHasNoResultOrCompatibilityKeys() {
        val failure = RpcFailure(RpcError.SCREENSHOT_COOLDOWN, JSONObject().put("retry_after_ms", 650))
        assertJson(
            """{"jsonrpc":"2.0","id":"req-001","error":{"code":-32010,
                "message":"SCREENSHOT_COOLDOWN","data":{"retry_after_ms":650}}}""",
            Protocol.error("req-001", failure)
        )
        assertJson(
            """{"jsonrpc":"2.0","id":null,"error":{"code":-32600,"message":"INVALID_REQUEST"}}""",
            Protocol.error(null, RpcFailure(RpcError.INVALID_REQUEST))
        )
    }

    @Test fun internalErrorReturnsOnlyTheCanonicalCodeAndNameWithRequestId() {
        assertJson(
            """{"jsonrpc":"2.0","id":"req-42","error":{"code":-32603,"message":"INTERNAL_ERROR"}}""",
            Protocol.error("req-42", RpcFailure(RpcError.INTERNAL_ERROR))
        )
    }

    @Test fun notificationEventsAreIdless() {
        val posted = NotificationEvent(
            "k", "pkg", 43, "张总", "在吗", "", "", "群",
            listOf(NotificationMessage("张总", "在吗", 42)), false, true
        )
        assertJson(
            """{"jsonrpc":"2.0","method":"event.notification_posted","params":{
              "key":"k","package_name":"pkg","post_time_ms":43,"title":"张总","text":"在吗",
              "big_text":"","sub_text":"","conversation_title":"群","is_ongoing":false,
              "has_inline_reply":true,"messages":[{"sender":"张总","text":"在吗","time_ms":42}]}}""",
            posted.posted()
        )
        assertJson(
            """{"jsonrpc":"2.0","method":"event.notification_removed","params":{
              "key":"k","package_name":"pkg","timestamp_ms":45}}""",
            notificationRemoved("k", "pkg", 45)
        )
    }

    @Test fun settleAndPingScreensUseDistinctFields() {
        assertJson("""{"width":1080,"height":2388,"rotation":0}""", screen.json())
        assertJson(
            """{"settled":false,"elapsed_ms":4000,"event_count":15}""",
            SettleResult(false, 4000, 15).json()
        )
    }

    private fun command(method: String, params: String = "{}"): Command =
        Protocol.parse("""{"jsonrpc":"2.0","id":"x","method":"$method","params":$params}""").command(screen)

    @Test fun onlyCanonicalMethodsAndDefaultsAreAccepted() {
        assertEquals(Command.Ping, command("system.ping"))
        assertEquals(Command.Observe(true, 1080, 82), command("ui.observe"))
        assertEquals(Command.WaitIdle(250, 4000), command("ui.wait_idle"))
        val target = """{"snapshot_id":"s","node_id":1}"""
        assertEquals(Command.TapNode("s", 1), command("action.tap_node", target))
        val point = """{"x":7,"y":8}"""
        assertEquals(Command.Tap(7, 8, 55), command("action.tap", point))
        assertEquals(Command.LongPress(7, 8, 650), command("action.long_press", point))
        assertEquals(
            Command.Swipe(7, 8, 9, 10, 360),
            command("action.swipe", """{"start_x":7,"start_y":8,"end_x":9,"end_y":10}""")
        )
        assertEquals(
            Command.InputText("你好", null, null, false, false),
            command("action.input_text", """{"text":"你好"}""")
        )
        assertEquals(Command.Global("home"), command("action.global", """{"action":"home"}"""))
        assertEquals(Command.Launch("pkg", null), command("app.launch", """{"package_name":"pkg"}"""))
        assertEquals(Command.Apps, command("app.list"))
        assertEquals(Command.Notifications, command("notif.list"))
        assertEquals(Command.Reply("k", "好"), command("notif.reply", """{"key":"k","text":"好"}"""))
        val failure = assertThrows(RpcFailure::class.java) { command("action.click") }
        assertEquals(RpcError.METHOD_NOT_FOUND, failure.error)
    }

    @Test fun malformedFramesAndInvalidParamsDoNotReachHandlers() {
        for (frame in listOf("{}", "{", "[]", """{"jsonrpc":"2.0","method":"system.ping"}""",
            """{"jsonrpc":"2.0","id":"x","method":"app.list"}{}""")) {
            val failure = assertThrows(RpcFailure::class.java) { Protocol.parse(frame) }
            assertEquals(RpcError.INVALID_REQUEST, failure.error)
        }
        val bad = listOf(
            "system.ping" to "[]", "app.launch" to """{"package":"p"}""",
            "action.tap" to """{"x":"1","y":7}""", "action.tap" to """{"x":1080,"y":0}""",
            "action.tap" to """{"x":1.5,"y":0}""", "ui.observe" to """{"jpeg_quality":101}""",
            "ui.observe" to """{"include_screenshot":"false"}""",
            "ui.observe" to """{"maxImageDim":1080}""", "notif.list" to """{"extra":0}""",
            "action.input_text" to """{"node_id":1,"text":"x"}""",
            "action.input_text" to """{"snapshot_id":"s","text":"x"}""",
            "action.global" to """{"action":"power"}"""
        )
        for ((method, params) in bad) {
            val failure = assertThrows(RpcFailure::class.java) { command(method, params) }
            assertEquals(RpcError.INVALID_PARAMS, failure.error)
        }
    }

    @Test fun rejectsLenientJsonExtensionsBeforeDispatch() {
        val frame = """{"jsonrpc":"2.0","id":"x","method":"system.ping"}"""
        val malformed = listOf(
            frame.replace('"', '\''), frame.replace("\"id\"", "id"), frame + " /*", frame + " //comment",
            frame.replace("\"x\"", "\"x\",\"id\":\"y\""), frame.replace("\"x\"", "\"\\q\""),
            frame.replace("}", ",}"), frame.replace("\"x\"", "0x10"),
            """{"jsonrpc":"2.0","id":"x","method":"action.tap","params":{"x":0x10,"y":1}}"""
        )
        for (input in malformed) {
            val failure = assertThrows(RpcFailure::class.java) { Protocol.parse(input) }
            assertEquals(RpcError.INVALID_REQUEST, failure.error)
        }
    }

    @Test fun quotedTextIsDataAndNeverParsedAsFields() {
        val text = "中文 🗨️\n\"x\": 2, \\ // /* \t" + "长".repeat(16000)
        val input = command("action.input_text", JSONObject().put("text", text).toString())
        assertEquals(Command.InputText(text, null, null, false, false), input)
        val bad = assertThrows(RpcFailure::class.java) { command("action.tap", """{"x":[],"y":0}""") }
        assertEquals("x", bad.requestId)
        assertEquals(RpcError.INVALID_PARAMS, bad.error)
    }

    @Test fun authenticationMatchesCompleteBearerOrQueryTokenOnly() {
        val token = "sample-secret"
        assertTrue(authorized(token, "Bearer $token", "/"))
        assertTrue(authorized(token, "", "/?token=$token"))
        assertFalse(authorized(token, "", "/"))
        assertFalse(authorized(token, "Basic $token", "/?not_token=$token"))
        assertFalse(authorized(token, "Bearer $token!", "/?token=${token}2"))
    }
}

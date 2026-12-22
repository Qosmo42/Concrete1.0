package dev.phoneagent.portal.core

import org.json.JSONException
import org.json.JSONObject
import org.json.JSONTokener

// Android's JSONObject(String) accepts comments, bare names, hex integers and duplicate
// keys. Only decode JSON scalars inside the two object levels of an M1 request.
internal class RequestReader(private val frame: String) {
    private companion object {
        val string = Regex("""\"(?:[^\"\\\x00-\x1f]|\\(?:[\"\\/bfnrt]|u[0-9A-Fa-f]{4}))*+\"""")
        val literal = Regex("""true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?""")
    }

    private var cursor = 0
    private val envelope = JSONObject()

    private fun malformed(): Nothing = throw RpcFailure(RpcError.INVALID_REQUEST)

    private fun peek(): Char? {
        while (cursor < frame.length && frame[cursor] in " \t\n\r") cursor++
        return frame.getOrNull(cursor)
    }

    private fun consume(expected: Char): Boolean {
        if (peek() != expected) return false
        cursor++
        return true
    }

    private fun scalar(pattern: Regex): Any {
        val token = pattern.matchAt(frame, cursor) ?: malformed()
        cursor += token.value.length
        return JSONTokener(token.value).nextValue()
    }

    private fun fields(obj: JSONObject): JSONObject {
        if (!consume('{')) malformed()
        if (consume('}')) return obj
        do {
            if (peek() != '"') malformed()
            val key = scalar(string) as String
            if (obj.has(key) || !consume(':')) malformed()
            val value = when (peek()) {
                '"' -> scalar(string)
                '{' -> if (obj === envelope && key == "params") fields(JSONObject()) else invalidContainer(obj, key)
                '[' -> invalidContainer(obj, key)
                else -> scalar(literal)
            }
            obj.put(key, value)
        } while (consume(','))
        if (!consume('}')) malformed()
        return obj
    }

    private fun invalidContainer(obj: JSONObject, key: String): Nothing {
        if (obj === envelope && key != "params") malformed()
        throw RpcFailure(RpcError.INVALID_PARAMS, requestId = envelope.opt("id") as? String)
    }

    fun read(): JSONObject = try {
        val message = fields(envelope)
        if (peek() != null) malformed()
        message
    } catch (e: JSONException) {
        throw RpcFailure(RpcError.INVALID_REQUEST).apply { initCause(e) }
    }
}

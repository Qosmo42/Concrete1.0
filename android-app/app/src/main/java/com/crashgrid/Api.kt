package com.crashgrid

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Blocking calls: use off the main thread. Errors are thrown as IllegalStateException with a readable message. */
class Api(context: Context) {
    private val prefs = context.getSharedPreferences("auth", Context.MODE_PRIVATE)

    val signedIn get() = prefs.contains("refresh")
    val configured get() = BuildConfig.CG_API.startsWith("https://") && BuildConfig.CG_CLIENT_ID.isNotBlank()
    val email get() = prefs.getString("email", "") ?: ""

    fun login(email: String, password: String) {
        authenticate("USER_PASSWORD_AUTH", JSONObject().put("USERNAME", email).put("PASSWORD", password))
        prefs.edit().putString("email", email).apply()
    }

    fun signUp(email: String, password: String) {
        cognito("SignUp", JSONObject().put("ClientId", BuildConfig.CG_CLIENT_ID)
            .put("Username", email).put("Password", password)
            .put("UserAttributes", JSONArray().put(JSONObject().put("Name", "email").put("Value", email))))
    }

    fun confirmSignUp(email: String, code: String) {
        cognito("ConfirmSignUp", JSONObject().put("ClientId", BuildConfig.CG_CLIENT_ID)
            .put("Username", email).put("ConfirmationCode", code))
    }

    fun signOut() = prefs.edit().clear().apply()

    private fun cognito(action: String, body: JSONObject): JSONObject {
        check(configured) { "App is not configured (CG_API / CG_CLIENT_ID missing in gradle.properties)" }
        val (code, text) = http("https://cognito-idp.${BuildConfig.CG_REGION}.amazonaws.com/", "POST",
            body.toString().toByteArray(), mapOf(
                "Content-Type" to "application/x-amz-json-1.1",
                "X-Amz-Target" to "AWSCognitoIdentityProviderService.$action"))
        if (code != 200) {
            val message = runCatching { JSONObject(text).optString("message") }.getOrDefault("")
            error(message.ifBlank { "$action failed ($code)" })
        }
        return JSONObject(text)
    }

    private fun authenticate(flow: String, params: JSONObject) {
        val json = cognito("InitiateAuth", JSONObject().put("AuthFlow", flow)
            .put("ClientId", BuildConfig.CG_CLIENT_ID).put("AuthParameters", params))
        val result = json.optJSONObject("AuthenticationResult")
            ?: error("Sign-in needs another step: ${json.optString("ChallengeName")}")
        val edit = prefs.edit().putString("id", result.getString("IdToken"))
        if (result.has("RefreshToken")) edit.putString("refresh", result.getString("RefreshToken"))
        edit.apply()
    }

    fun call(method: String, path: String, body: JSONObject = JSONObject()): JSONObject {
        check(configured) { "App is not configured (CG_API / CG_CLIENT_ID missing in gradle.properties)" }
        fun send() = http(BuildConfig.CG_API.trimEnd('/') + path, method, body.toString().toByteArray(),
            mapOf("Content-Type" to "application/json", "Authorization" to (prefs.getString("id", "") ?: "")))
        var (code, text) = send()
        if (code == 401) {
            authenticate("REFRESH_TOKEN_AUTH",
                JSONObject().put("REFRESH_TOKEN", prefs.getString("refresh", "")))
            send().let { code = it.first; text = it.second }
        }
        if (code != 200) {
            val message = runCatching { JSONObject(text).optString("error") }.getOrDefault("")
            error(message.ifBlank { "$method $path -> $code" })
        }
        return JSONObject(text)
    }

    fun cancelIncident(id: String) = call("POST", "/incidents/$id/cancel")

    fun setContact(email: String) = call("PUT", "/contacts", JSONObject().put("emails", JSONArray().put(email)))

    fun upload(url: String, bytes: ByteArray) {
        check(http(url, "PUT", bytes, emptyMap()).first == 200) { "upload failed" }
    }

    private fun http(url: String, method: String, body: ByteArray, headers: Map<String, String>): Pair<Int, String> {
        val c = URL(url).openConnection() as HttpURLConnection
        try {
            c.requestMethod = method
            c.connectTimeout = 10_000
            c.readTimeout = 10_000
            headers.forEach { (k, v) -> c.setRequestProperty(k, v) }
            c.doOutput = true
            c.outputStream.use { it.write(body) }
            val code = c.responseCode
            val stream = if (code < 400) c.inputStream else c.errorStream
            return code to (stream?.bufferedReader()?.use { it.readText() } ?: "")
        } finally {
            c.disconnect()
        }
    }
}

package dev.phoneagent.portal

import android.app.Application
import android.util.Base64
import dev.phoneagent.portal.server.PortalWsServer
import java.security.SecureRandom

class PortalApp : Application() {
    val token: String by lazy {
        val prefs = getSharedPreferences("portal", MODE_PRIVATE)
        prefs.getString("token", null) ?: run {
            val bytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
            val value = Base64.encodeToString(bytes, Base64.NO_WRAP or Base64.NO_PADDING or Base64.URL_SAFE)
            check(prefs.edit().putString("token", value).commit()) { "Could not persist Portal token" }
            value
        }
    }

    @Volatile var server: PortalWsServer? = null
    var onStatusChanged: (() -> Unit)? = null

    fun statusChanged() = mainExecutor.execute { onStatusChanged?.invoke() }
}

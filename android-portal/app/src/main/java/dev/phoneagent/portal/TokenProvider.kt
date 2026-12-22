package dev.phoneagent.portal

import android.content.ContentProvider
import android.content.ContentValues
import android.database.MatrixCursor
import android.net.Uri
import android.os.Binder
import android.os.Process

class TokenProvider : ContentProvider() {
    override fun onCreate() = true

    override fun query(
        uri: Uri, projection: Array<out String>?, selection: String?,
        selectionArgs: Array<out String>?, sortOrder: String?
    ): MatrixCursor {
        if (Binder.getCallingUid() != Process.SHELL_UID) throw SecurityException("ADB shell only")
        require(uri.path == "/token")
        val app = requireNotNull(context).applicationContext as PortalApp
        return MatrixCursor(arrayOf("token")).apply { addRow(arrayOf(app.token)) }
    }

    override fun getType(uri: Uri) = "vnd.android.cursor.item/vnd.dev.phoneagent.portal.token"
    override fun insert(uri: Uri, values: ContentValues?): Nothing = throw UnsupportedOperationException()
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int =
        throw UnsupportedOperationException()
    override fun update(
        uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?
    ): Int = throw UnsupportedOperationException()
}

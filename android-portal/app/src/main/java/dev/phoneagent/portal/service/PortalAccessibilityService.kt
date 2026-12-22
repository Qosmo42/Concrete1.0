@file:Suppress("DEPRECATION") // API 30–32 use pooled accessibility nodes.

package dev.phoneagent.portal.service

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.os.SystemClock
import android.util.Log
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import dev.phoneagent.portal.PortalApp
import dev.phoneagent.portal.core.Observation
import dev.phoneagent.portal.core.RootResolver
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure
import dev.phoneagent.portal.core.SettleTracker
import dev.phoneagent.portal.core.TreePruner

class PortalAccessibilityService : AccessibilityService() {
    companion object {
        private const val TAG = "PortalAccessibility"

        @Volatile
        var instance: PortalAccessibilityService? = null
            private set
    }

    val tracker = SettleTracker(clock = SystemClock::uptimeMillis)

    @Volatile
    private var foreground: Pair<String, String>? = null
    private var snapshotId: String? = null
    private var handles: Map<Int, AccessibilityNodeInfo> = emptyMap()

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        (application as PortalApp).statusChanged()
        Log.i(TAG, "Connected")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        tracker.onUiEvent(SystemClock.uptimeMillis(), event.eventType)
        if (event.eventType == AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            val name = event.packageName?.toString().orEmpty()
            val activity = event.className?.toString().orEmpty()
            foreground = name to if (activity.startsWith("$name.")) activity.removePrefix(name) else activity
        }
    }

    fun observe(width: Int, height: Int): Observation {
        val id = "snap-${SystemClock.elapsedRealtimeNanos()}"
        synchronized(this) {
            clearSnapshot()
            snapshotId = id
        }
        // Do not hold the service monitor across binder calls to the UI hierarchy.
        return RootResolver().use { resolver ->
            val roots = resolver.resolve(this)
            val tree = TreePruner(width, height).prune(roots.packageName, roots.roots)
            val activity = foreground?.takeIf { it.first == roots.packageName }?.second.orEmpty()
            val observation = Observation(
                id, System.currentTimeMillis(), roots.packageName, activity, roots.keyboardVisible,
                roots.hasActiveRoot, tree.treeHash, tree.nodes,
            )
            synchronized(this) {
                if (instance !== this || id != snapshotId) throw RpcFailure(RpcError.A11Y_UNAVAILABLE)
                handles = resolver.takeHandles(tree)
            }
            observation
        }
    }

    // The caller owns the returned copy, independently of snapshot eviction.
    fun obtainNode(snapshotId: String, nodeId: Int): AccessibilityNodeInfo? {
        val copy = synchronized(this) {
            if (snapshotId != this.snapshotId) return null
            AccessibilityNodeInfo.obtain(handles[nodeId] ?: return null)
        }
        var refreshed = false
        try {
            refreshed = copy.refresh()
            return if (refreshed) copy else null
        } finally {
            if (!refreshed) copy.recycle()
        }
    }

    @Synchronized
    fun clearSnapshot() {
        snapshotId = null
        handles.values.forEach { it.recycle() }
        handles = emptyMap()
    }

    override fun onInterrupt() {
        Log.i(TAG, "Feedback interrupted")
    }

    @Synchronized
    private fun disconnect() {
        clearSnapshot()
        if (instance === this) {
            instance = null
            (application as PortalApp).statusChanged()
            Log.i(TAG, "Disconnected")
        }
    }

    override fun onUnbind(intent: Intent): Boolean {
        disconnect()
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        disconnect()
        super.onDestroy()
    }
}

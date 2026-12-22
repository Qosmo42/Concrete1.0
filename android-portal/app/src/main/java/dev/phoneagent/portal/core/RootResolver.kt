@file:Suppress("DEPRECATION") // Explicit recycling is required on API 30–32.

package dev.phoneagent.portal.core

import android.accessibilityservice.AccessibilityService
import android.graphics.Rect
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION
import android.view.accessibility.AccessibilityWindowInfo.TYPE_SYSTEM
import java.util.Collections
import java.util.IdentityHashMap

internal data class ResolvedRoots(
    val roots: List<RawNode>,
    val packageName: String,
    val hasActiveRoot: Boolean,
    val keyboardVisible: Boolean,
)

internal data class WindowLayer<T>(val id: Int, val type: Int, val layer: Int, val window: T)

// Select windows before obtaining any roots. A missing active node must not exclude its own window.
internal fun <T> rootWindows(windows: List<WindowLayer<T>>, activeId: Int?): List<T> {
    val apps = windows.filter { it.type == TYPE_APPLICATION }
    val eligible = if (activeId == null) {
        apps.ifEmpty { windows.filter { it.type == TYPE_SYSTEM } }
    } else {
        val activeLayer = windows.firstOrNull { it.id == activeId }?.layer ?: return emptyList()
        apps.filter { it.layer > activeLayer }
    }
    return eligible.sortedByDescending { it.layer }.map { it.window }
}

// One owner per observation. Only the handles selected by the pruner leave this scope.
internal class RootResolver : AutoCloseable {
    private val owned = Collections.newSetFromMap(IdentityHashMap<AccessibilityNodeInfo, Boolean>())
    private val handles = mutableMapOf<RawNode, AccessibilityNodeInfo>()
    private val path = mutableSetOf<AccessibilityNodeInfo>()

    fun resolve(service: AccessibilityService): ResolvedRoots {
        val active = service.rootInActiveWindow?.also { owned.add(it) }
        val windows = service.windows
        try {
            val layers = windows.map { WindowLayer(it.id, it.type, it.layer, it) }
            val roots = mutableListOf<AccessibilityNodeInfo>()
            val windowIds = mutableSetOf<Int>()
            if (active != null) windowIds.add(active.windowId)
            for (window in rootWindows(layers, active?.windowId)) {
                if (window.id in windowIds) continue
                val root = window.root ?: continue
                if (owned.add(root) && windowIds.add(root.windowId)) roots.add(root)
            }
            if (active != null) roots.add(active)
            return ResolvedRoots(
                roots.mapNotNull { read(it, 0) },
                (active ?: roots.firstOrNull())?.packageName?.toString().orEmpty(),
                roots.isNotEmpty(),
                windows.any { it.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD },
            )
        } finally {
            windows.forEach { it.recycle() }
        }
    }

    private fun read(node: AccessibilityNodeInfo, depth: Int): RawNode? {
        // Separate Android wrappers can reference the same logical source on a cyclic path.
        if (!path.add(node)) return null
        val children = mutableListOf<RawNode>()
        if (depth < TreePruner.MAX_DEPTH) {
            for (i in 0 until node.childCount) {
                val child = node.getChild(i) ?: continue
                if (owned.add(child)) read(child, depth + 1)?.let { children.add(it) }
            }
        }
        path.remove(node)
        val rect = Rect().also { node.getBoundsInScreen(it) }
        val raw = RawNode(
            className = node.className?.toString().orEmpty(),
            bounds = listOf(rect.left, rect.top, rect.right, rect.bottom),
            text = node.text?.toString().orEmpty(),
            desc = node.contentDescription?.toString().orEmpty(),
            hint = node.hintText?.toString().orEmpty(),
            resourceId = node.viewIdResourceName.orEmpty(),
            visible = node.isVisibleToUser,
            clickable = node.isClickable,
            editable = node.isEditable,
            scrollable = node.isScrollable,
            checkable = node.isCheckable,
            checked = node.isChecked,
            focused = node.isFocused,
            selected = node.isSelected,
            enabled = node.isEnabled,
            children = children,
        )
        handles[raw] = node
        return raw
    }

    fun takeHandles(tree: PrunedTree): Map<Int, AccessibilityNodeInfo> {
        val selected = tree.nodes.indices.associate { i ->
            tree.nodes[i].id to handles.getValue(tree.sources[i])
        }
        selected.values.forEach { owned.remove(it) }
        return selected
    }

    override fun close() {
        owned.forEach { it.recycle() }
        owned.clear()
    }
}

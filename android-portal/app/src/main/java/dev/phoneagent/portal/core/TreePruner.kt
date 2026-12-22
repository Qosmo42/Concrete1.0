package dev.phoneagent.portal.core

import java.security.MessageDigest
import java.util.Collections
import java.util.IdentityHashMap

private val switchTypes = setOf("Switch", "SwitchCompat", "SwitchMaterial")
private val tabTypes = setOf("Tab", "TabView", "TabWidget", "TabLayout")

// Identity is significant: two controls may have identical labels, flags and bounds.
internal class RawNode(
    className: String,
    val bounds: List<Int>,
    val text: String = "",
    val desc: String = "",
    val hint: String = "",
    val resourceId: String = "",
    val visible: Boolean = true,
    val clickable: Boolean = false,
    val editable: Boolean = false,
    val scrollable: Boolean = false,
    val checkable: Boolean = false,
    val checked: Boolean = false,
    val focused: Boolean = false,
    val selected: Boolean = false,
    val enabled: Boolean = true,
    val children: List<RawNode> = emptyList(),
) {
    private val simpleName = className.substringAfterLast('.')
    val interactive = clickable || editable || scrollable || checkable

    fun role(): String = when {
        editable || simpleName.endsWith("EditText") -> "input"
        simpleName in switchTypes -> "switch"
        checkable || simpleName.endsWith("CheckBox") || simpleName.endsWith("RadioButton") -> "checkbox"
        simpleName.endsWith("Button") -> "button"
        simpleName.endsWith("ImageView") -> "image"
        simpleName.endsWith("WebView") -> "webview"
        simpleName in tabTypes -> "tab"
        simpleName.endsWith("ListView") || simpleName.endsWith("RecyclerView") ||
            simpleName.endsWith("ScrollView") || simpleName == "GridView" -> "list"
        clickable -> "button"
        simpleName.endsWith("TextView") -> "text"
        else -> "item"
    }
}

internal data class PrunedTree(
    val nodes: List<UiNode>,
    val sources: List<RawNode>,
    val treeHash: String,
)

internal class TreePruner(private val width: Int, private val height: Int) {
    companion object {
        const val MAX_DEPTH = 48
    }

    private class ButtonLabels(parent: RawNode) {
        private val description = parent.desc
        private val labels = linkedSetOf<String>().apply {
            if (parent.text.isNotBlank()) add(parent.text)
        }

        fun fold(label: String) {
            if (label != description) labels.add(label)
        }

        fun joined() = labels.joinToString(" · ")
    }

    private fun visible(node: RawNode): Boolean {
        val (l, t, r, b) = node.bounds
        val w = r.toLong() - l
        val h = b.toLong() - t
        if (!node.visible || w < 4 || h < 4) return false
        val overlapX = r.coerceIn(0, width) - l.coerceIn(0, width)
        val overlapY = b.coerceIn(0, height) - t.coerceIn(0, height)
        return overlapX.toDouble() * overlapY * 20 >= w.toDouble() * h
    }

    fun prune(packageName: String, roots: List<RawNode>): PrunedTree {
        val path = Collections.newSetFromMap(IdentityHashMap<RawNode, Boolean>())
        val kept = mutableListOf<Pair<RawNode, String>>()

        fun visit(node: RawNode, depth: Int, parentLabels: ButtonLabels?): Boolean {
            if (depth > MAX_DEPTH || !path.add(node)) return false
            val ownLabels = if (node.clickable) ButtonLabels(node) else null
            val labels = if (node.interactive) ownLabels else parentLabels
            var hasDescendants = false
            for (child in node.children) {
                if (visit(child, depth + 1, labels)) hasDescendants = true
            }
            path.remove(node)
            if (!hasDescendants && !visible(node)) return false
            val role = node.role()
            if (!node.interactive && role != "webview" &&
                node.text.isBlank() && node.desc.isBlank() && node.hint.isBlank()
            ) return hasDescendants
            val childLabel = node.text.ifBlank { node.desc }
            if (parentLabels != null && !node.interactive && (role == "text" || role == "image") &&
                childLabel.isNotBlank()
            ) {
                parentLabels.fold(childLabel)
            } else {
                kept.add(node to (ownLabels?.joined() ?: node.text))
            }
            return true
        }

        for (root in roots) visit(root, 0, null)
        kept.sortWith(compareBy({ it.first.bounds[1] / 24 }, { it.first.bounds[0] }))
        val nodes = kept.mapIndexed { index, (raw, label) ->
            UiNode(
                index + 1, raw.role(), label, raw.desc, raw.hint, raw.resourceId.substringAfterLast('/'),
                raw.bounds, raw.clickable, raw.editable, raw.scrollable, raw.checkable, raw.checked,
                raw.focused, raw.selected, raw.enabled,
            )
        }
        return PrunedTree(nodes, kept.map { it.first }, treeHash(packageName, nodes))
    }

    private fun treeHash(packageName: String, nodes: List<UiNode>): String {
        val digest = MessageDigest.getInstance("SHA-256")
        fun field(value: String) {
            digest.update(value.toByteArray())
            digest.update(0.toByte())
        }
        field(packageName)
        for (node in nodes) {
            field(node.role)
            field(node.text)
            field(node.desc)
            field(node.hint)
            field(node.resourceId)
            field(node.bounds.joinToString(","))
            val flags = booleanArrayOf(
                node.clickable, node.editable, node.scrollable, node.checkable,
                node.checked, node.focused, node.selected, node.enabled,
            )
            for (flag in flags) {
                digest.update(if (flag) 1.toByte() else 0.toByte())
            }
        }
        return digest.digest().take(4).joinToString("") { "%02x".format(it) }
    }
}

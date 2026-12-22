package dev.phoneagent.portal.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class TreePrunerTest {
    private val pruner = TreePruner(100, 200)
    private val bounds = listOf(0, 0, 100, 40)

    private fun text(s: String, left: Int = 0, top: Int = 0) =
        RawNode("android.widget.TextView", listOf(left, top, left + 40, top + 20), text = s)

    private fun wrapper(vararg children: RawNode) =
        RawNode("android.widget.FrameLayout", bounds, children = children.toList())

    private fun prune(vararg roots: RawNode) = pruner.prune("pkg", roots.toList())

    @Test
    fun promotesChildrenOfLayoutWrappersAndShortensResourceIds() {
        val child = RawNode("android.widget.EditText", bounds, resourceId = "pkg:id/query", editable = true)
        val wrappers = listOf("FrameLayout", "LinearLayout", "RelativeLayout", "ConstraintLayout", "ViewGroup", "View")
        val tree = prune(wrappers.fold(child) { node, name -> RawNode(name, bounds, children = listOf(node)) })
        assertEquals("input", tree.nodes.single().role)
        assertEquals("query", tree.nodes.single().resourceId)
        assertSame(child, tree.sources.single())
    }

    @Test
    fun foldsNestedLabelsOnlyIntoNearestClickableParentAndDeduplicates() {
        val action = RawNode("TextView", bounds, clickable = true, children = listOf(text("回复")))
        val row = RawNode(
            "LinearLayout", bounds, clickable = true, text = "张总",
            children = listOf(
                wrapper(text("张总"), text("明天的方案发我一下"), text("11:42")),
                action,
                text("屏幕外", 110),
            ),
        )
        val tree = prune(row)
        assertEquals(2, tree.nodes.size)
        assertEquals("张总 · 明天的方案发我一下 · 11:42", tree.nodes[tree.sources.indexOf(row)].text)
        assertEquals("回复", tree.nodes[tree.sources.indexOf(action)].text)
        assertTrue(tree.nodes.all { it.clickable && it.role == "button" })
    }

    @Test
    fun dropsBlankDecorationsWhilePromotingTheirChildrenAndKeepingWebSurfaces() {
        val web = RawNode("android.webkit.WebView", bounds)
        val label = text("标题")
        val hinted = RawNode("TextView", bounds, hint = "搜索")
        val tree = prune(
            RawNode("ImageView", bounds, resourceId = "pkg:id/decoration"),
            RawNode("TextView", bounds, text = "  ", desc = "\t", hint = "\n"),
            RawNode("DecorativePanel", bounds, children = listOf(label, web)),
            hinted,
        )
        assertEquals(listOf(label, web, hinted), tree.sources)
        assertEquals(listOf("text", "webview", "text"), tree.nodes.map { it.role })
    }

    @Test
    fun foldsIconDescriptionIntoTheClickableControlAndPreservesItsHandle() {
        val button = RawNode(
            "FrameLayout", bounds, clickable = true,
            children = listOf(wrapper(RawNode("ImageView", bounds, desc = "点赞"))),
        )
        val tree = prune(button)
        assertSame(button, tree.sources.single())
        assertEquals("点赞", tree.nodes.single().text)
        assertTrue(tree.nodes.single().clickable)
    }

    @Test
    fun deduplicatesChildLabelsAgainstParentDescriptionAndPrefersVisibleText() {
        val button = RawNode(
            "LinearLayout", bounds, clickable = true, desc = "操作",
            children = listOf(
                wrapper(RawNode("ImageView", bounds, desc = "操作")),
                RawNode("TextView", bounds, text = " ", desc = "分享"),
                RawNode("ImageView", bounds, desc = "分享"),
                RawNode("ImageView", bounds, text = "微信", desc = "应用图标"),
            ),
        )
        val node = prune(button).nodes.single()
        assertEquals("操作", node.desc)
        assertEquals("分享 · 微信", node.text)
    }

    @Test
    fun visibilityThresholdsIncludeExactlyFivePercentAndFourPixels() {
        val tree = prune(
            text("out", left = 100),
            text("too little", left = 99),
            text("five percent", left = 98),
            RawNode("TextView", listOf(0, 0, 3, 40), text = "thin"),
            RawNode("TextView", listOf(0, 0, 40, 3), text = "short"),
            RawNode("TextView", listOf(0, 0, 4, 4), text = "four"),
            RawNode("TextView", bounds, text = "hidden", visible = false),
            RawNode("TextView", listOf(20, 0, 0, 40), text = "inverted"),
        )
        assertEquals(listOf("four", "five percent"), tree.nodes.map { it.text })
    }

    @Test
    fun preservesSemanticAncestorOfVisibleDescendantThroughInvisibleWrapper() {
        val child = text("visible")
        val hiddenLayout = RawNode("ViewGroup", bounds, visible = false, children = listOf(child))
        val list = RawNode("RecyclerView", bounds, visible = false, scrollable = true, children = listOf(hiddenLayout))
        val tree = prune(list)
        assertEquals(setOf(child, list), tree.sources.toSet())
        assertEquals(setOf("list", "text"), tree.nodes.map { it.role }.toSet())
    }

    @Test
    fun cycleGuardDoesNotDropSiblingsOrRepeatedNodesOnSeparatePaths() {
        val children = mutableListOf<RawNode>()
        val cycle = RawNode("FrameLayout", bounds, children = children)
        val shared = text("kept")
        children.addAll(listOf(wrapper(cycle), shared, wrapper(shared)))
        assertEquals(listOf("kept", "kept"), prune(cycle).nodes.map { it.text })
    }

    @Test
    fun includesDepth48ButDoesNotDescendTo49() {
        var root = RawNode("TextView", bounds, text = "48", children = listOf(text("49")))
        repeat(48) { root = wrapper(root) }
        assertEquals("48", prune(root).nodes.single().text)
    }

    @Test
    fun readingOrderUsesRowBucketsAndCarriesMatchingNodeHandles() {
        val lower = text("lower", 0, 24)
        val right = text("right", 50, 2)
        val left = text("left", 5, 23)
        val tree = prune(lower, right, left)
        assertEquals(listOf(1, 2, 3), tree.nodes.map { it.id })
        assertEquals(listOf("left", "right", "lower"), tree.nodes.map { it.text })
        assertEquals(listOf(left, right, lower), tree.sources)
    }

    @Test
    fun hashTracksPrunedContentAndPackageButIgnoresWrapperChurn() {
        val hash = prune(text("a")).treeHash
        assertTrue(hash.matches(Regex("[0-9a-f]{8}")))
        assertEquals(hash, prune(wrapper(text("a"), text("out", 120))).treeHash)
        assertNotEquals(hash, prune(text("b")).treeHash)
        assertNotEquals(hash, prune(text("a", 5)).treeHash)
        assertNotEquals(hash, pruner.prune("other", listOf(text("a"))).treeHash)
    }

    @Test
    fun rolesAreCompact() {
        val classes = listOf("Button", "EditText", "TextView", "ImageView", "CheckBox",
            "Switch", "ListView", "TabView", "WebView", "Custom")
        assertEquals(
            listOf("button", "input", "text", "image", "checkbox", "switch", "list", "tab", "webview", "item"),
            prune(*classes.map { RawNode(it, bounds, text = "label") }.toTypedArray()).nodes.map { it.role },
        )
    }
}

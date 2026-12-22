package dev.phoneagent.portal.core

import android.view.accessibility.AccessibilityWindowInfo.TYPE_APPLICATION
import android.view.accessibility.AccessibilityWindowInfo.TYPE_INPUT_METHOD
import android.view.accessibility.AccessibilityWindowInfo.TYPE_SYSTEM
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RootResolverTest {
    private val windows = listOf(
        WindowLayer(1, TYPE_APPLICATION, 4, "active"),
        WindowLayer(2, TYPE_SYSTEM, 10, "status bar"),
        WindowLayer(3, TYPE_APPLICATION, 2, "lower app"),
        WindowLayer(4, TYPE_INPUT_METHOD, 11, "keyboard"),
        WindowLayer(5, TYPE_APPLICATION, 6, "dialog"),
        WindowLayer(6, TYPE_SYSTEM, 8, "navigation bar"),
        WindowLayer(7, TYPE_APPLICATION, 9, "popup"),
    )

    @Test
    fun missingActiveRootIncludesActiveWindowAndPrefersAppsInDescendingLayerOrder() {
        assertEquals(
            listOf("popup", "dialog", "active", "lower app"),
            rootWindows(windows, activeId = null),
        )
    }

    @Test
    fun missingActiveRootUsesSystemWindowsOnlyWhenNoApplicationWindowExists() {
        val system = windows.filter { it.type != TYPE_APPLICATION }
        assertEquals(listOf("status bar", "navigation bar"), rootWindows(system, activeId = null))
        assertTrue(rootWindows(system.filter { it.type == TYPE_INPUT_METHOD }, activeId = null).isEmpty())
    }

    @Test
    fun existingActiveRootAddsOnlyHigherApplicationOverlays() {
        assertEquals(listOf("popup", "dialog"), rootWindows(windows, activeId = 1))
        assertTrue(rootWindows(windows, activeId = 7).isEmpty())
        assertTrue(rootWindows(windows, activeId = 99).isEmpty())
    }
}

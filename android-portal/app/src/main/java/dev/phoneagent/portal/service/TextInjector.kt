package dev.phoneagent.portal.service

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.os.Bundle
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER
import dev.phoneagent.portal.core.RpcError
import dev.phoneagent.portal.core.RpcFailure

class TextInjector(private val service: PortalAccessibilityService) {
    @Suppress("DEPRECATION") // API 30–32 still pool AccessibilityNodeInfo.
    fun inputText(
        text: String,
        snapshotId: String?,
        nodeId: Int?,
        clear: Boolean,
        submit: Boolean,
    ): String {
        val node = if (snapshotId == null) {
            service.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
                ?: throw RpcFailure(RpcError.ACTION_FAILED)
        } else {
            service.obtainNode(snapshotId, checkNotNull(nodeId))
                ?: throw RpcFailure(RpcError.NODE_NOT_FOUND)
        }
        try {
            if (node.isPassword) throw RpcFailure(RpcError.ACTION_FAILED)
            val current = if (node.isShowingHintText) "" else node.text?.toString().orEmpty()
            val args = Bundle().apply {
                putCharSequence(
                    AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                    if (clear) text else current + text,
                )
            }
            val method = if (node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)) {
                "set_text"
            } else {
                paste(node, text, current.length, clear)
                "clipboard_paste"
            }
            if (submit && ACTION_IME_ENTER in node.actionList) {
                perform(node, ACTION_IME_ENTER.id)
            }
            return method
        } finally {
            node.recycle()
        }
    }

    private fun paste(node: AccessibilityNodeInfo, text: String, length: Int, clear: Boolean) {
        if (!node.isFocused) perform(node, AccessibilityNodeInfo.ACTION_FOCUS)
        // Select existing text for replacement, or put the cursor at the end for append.
        val start = if (clear) 0 else length
        if (length > 0 && (node.textSelectionStart != start || node.textSelectionEnd != length)) {
            val selection = Bundle().apply {
                putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, start)
                putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, length)
            }
            perform(node, AccessibilityNodeInfo.ACTION_SET_SELECTION, selection)
        }
        val clipboard = service.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText("PhoneAgent", text))
        perform(node, AccessibilityNodeInfo.ACTION_PASTE)
    }

    private fun perform(node: AccessibilityNodeInfo, action: Int, args: Bundle? = null) {
        if (!node.performAction(action, args)) throw RpcFailure(RpcError.ACTION_FAILED)
    }
}

package com.agent.app.chat.component

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.window.PopupPositionProvider
import com.agent.shared.agent.resource.AgentPromptCommand

/** 保持资源顺序作为同分项的次序，防止描述命中抢占完整命令。 */
internal fun matchingPromptCommands(commands: List<AgentPromptCommand>, query: String?): List<AgentPromptCommand> {
    if (query == null) return emptyList()
    if (query.isEmpty()) return commands
    val matches = List(4) { mutableListOf<AgentPromptCommand>() }
    for (command in commands) {
        val rank = when {
            command.name == query -> 0
            command.name.startsWith(query, ignoreCase = true) -> 1
            command.name.contains(query, ignoreCase = true) -> 2
            command.description.contains(query, ignoreCase = true) -> 3
            else -> continue
        }
        matches[rank].add(command)
    }
    return matches.flatten()
}

/** 键盘补全不接管选区扩展、换行或输入法组合。 */
internal enum class CompletionAction { PREVIOUS, NEXT, INSERT, DISMISS, CONSUME, PASS }

/** 空列表允许退出或换行，禁止 Enter 穿透到发送或中止操作。 */
internal fun completionAction(
    key: Key,
    shift: Boolean,
    ctrl: Boolean,
    commandMode: Boolean,
    count: Int,
): CompletionAction = when {
    shift -> CompletionAction.PASS
    key == Key.Escape -> CompletionAction.DISMISS
    key == Key.Enter && count == 0 -> CompletionAction.CONSUME
    count == 0 -> CompletionAction.PASS
    key == Key.DirectionUp -> CompletionAction.PREVIOUS
    key == Key.DirectionDown -> CompletionAction.NEXT
    key == Key.Tab || key == Key.Enter || (commandMode && ctrl && key == Key.Period) -> CompletionAction.INSERT
    else -> CompletionAction.PASS
}

/** 优先向上展开，输入区靠近顶部时翻转，并保证窄窗口中左缘可见。 */
internal class CompletionPositionProvider(private val gap: Int) : PopupPositionProvider {
    override fun calculatePosition(
        anchorBounds: IntRect,
        windowSize: IntSize,
        layoutDirection: LayoutDirection,
        popupContentSize: IntSize,
    ): IntOffset {
        val left = if (layoutDirection == LayoutDirection.Ltr) anchorBounds.left
            else anchorBounds.right - popupContentSize.width
        val above = anchorBounds.top - gap - popupContentSize.height
        val below = anchorBounds.bottom + gap
        val maxY = (windowSize.height - popupContentSize.height).coerceAtLeast(0)
        val top = if (above >= 0 || below > maxY) above else below
        return IntOffset(
            left.coerceIn(0, (windowSize.width - popupContentSize.width).coerceAtLeast(0)),
            top.coerceIn(0, maxY),
        )
    }
}

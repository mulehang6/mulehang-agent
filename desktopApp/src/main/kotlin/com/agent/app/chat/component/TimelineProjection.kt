package com.agent.app.chat.component

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import com.agent.app.chat.presentation.itemContentSize
import com.agent.app.chat.state.ChatConversationUiState
import com.agent.app.chat.state.StreamingItems
import com.agent.app.chat.state.TailSnapshot
import com.agent.shared.chat.model.ChatMessageItem
import com.agent.shared.chat.model.ChatRole
import com.agent.shared.chat.model.ConversationItem
import com.agent.shared.chat.model.ReasoningItem

/** 主面板、导航轨和自动滚动共享一份展示数据。 */
internal data class TimelineProjection(
    val turns: List<TimelineTurnPresentation>,
    val groups: List<TimelineDisplayItem>,
    val contentSize: Int,
    val anchors: Set<String>,
)

/** 连续增量沿用首帧的分组边界，切换分支或追加新条目时重新计算。 */
@Composable
internal fun rememberTimelineProjection(conversation: ChatConversationUiState): TimelineProjection {
    val items = conversation.items
    val entries = conversation.entries
    val streaming = items is StreamingItems && entries is TailSnapshot
    val initialItems = if (streaming) items.base else items
    val initialEntries = if (streaming) entries.base else entries
    val base = remember(initialItems, initialEntries, conversation.activeEntryId, conversation.treeFormatVersion) {
        projectTimeline(conversation.copy(items = initialItems, entries = initialEntries))
    }
    return remember(base, items) {
        if (streaming) base.withStreamingTail(initialItems.last(), items.last()) else base
    }
}

/** 保留树分支、旧会话和隐藏工具原有的投影规则。 */
internal fun projectTimeline(conversation: ChatConversationUiState): TimelineProjection {
    val turns = buildTimelineTurnPresentations(conversation)
    return TimelineProjection(
        turns = turns,
        groups = groupTimelineItems(conversation.items),
        contentSize = conversation.items.sumOf(::itemContentSize),
        anchors = turns.mapTo(mutableSetOf(), TimelineTurnPresentation::anchorId),
    )
}

/** 只替换正在生成的正文或思考，避免每帧重建整个树路径。 */
internal fun TimelineProjection.withStreamingTail(
    initial: ConversationItem,
    current: ConversationItem,
): TimelineProjection {
    val last = groups.last()
    val nextGroup = if (last is TimelineDisplayItem.ReasoningGroup && current is ReasoningItem) {
        last.copy(items = TailSnapshot(last.items, current))
    } else {
        TimelineDisplayItem.Content(current)
    }
    val assistant = (current as? ChatMessageItem)?.message?.takeIf { it.role == ChatRole.Assistant }
    val preview = assistant?.content?.trim()?.takeIf(String::isNotEmpty)
    return copy(
        groups = TailSnapshot(groups, nextGroup),
        turns = if (turns.isNotEmpty() && preview != null) {
            TailSnapshot(turns, turns.last().copy(assistantText = preview))
        } else turns,
        contentSize = contentSize - itemContentSize(initial) + itemContentSize(current),
    )
}

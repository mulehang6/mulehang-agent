package com.agent.app.chat.state

import com.agent.shared.agent.api.AgentConversationHistoryMessage.Assistant
import com.agent.shared.agent.api.AgentConversationHistoryPart
import com.agent.shared.agent.api.AgentStreamEvent
import com.agent.shared.chat.model.ChatMessageItem
import com.agent.shared.chat.model.ChatRole
import com.agent.shared.chat.model.ConversationEntry
import com.agent.shared.chat.model.ConversationItem
import com.agent.shared.chat.model.ReasoningItem

/**
 * 仅当活动叶、显示项和模型历史仍指向同一个流式片段时原位替换其快照。
 * 首帧、工具边界、历史分支和旧会话仍经完整归并，避免跨轮次合并。
 */
internal fun ChatConversationUiState.updateStreamingLeaf(
    event: AgentStreamEvent,
    contextWindow: Int?,
): ChatConversationUiState? {
    if (treeFormatVersion <= 0 || activeEntryId == null || activeEntryId != entries.lastOrNull()?.id ||
        streamingAssistantHistoryIndex != history.lastIndex
    ) return null
    val assistant = history.lastOrNull() as? Assistant ?: return null
    val entry: ConversationEntry
    val item: ConversationItem
    val part: AgentConversationHistoryPart
    when (event) {
        is AgentStreamEvent.TextDelta -> {
            if (streamingAssistantEntryId != activeEntryId || streamingAssistantItemIndex != items.lastIndex ||
                streamingReasoningEntryId != null || streamingReasoningItemIndex != null
            ) return null
            val leaf = entries.last() as? ConversationEntry.Message ?: return null
            val message = (items.lastOrNull() as? ChatMessageItem)?.message ?: return null
            val text = assistant.parts.lastOrNull() as? AgentConversationHistoryPart.Text ?: return null
            if (message.role != ChatRole.Assistant || message != leaf.message || text.text != message.content) return null
            val next = message.copy(content = message.content + event.text)
            entry = leaf.copy(message = next)
            item = ChatMessageItem(next)
            part = text.copy(text = next.content)
        }
        is AgentStreamEvent.ReasoningDelta -> {
            if (streamingReasoningEntryId != activeEntryId || streamingReasoningItemIndex != items.lastIndex ||
                streamingAssistantEntryId != null || streamingAssistantItemIndex != null
            ) return null
            val leaf = entries.last() as? ConversationEntry.Reasoning ?: return null
            val reasoning = items.lastOrNull() as? ReasoningItem ?: return null
            val previous = assistant.parts.lastOrNull() as? AgentConversationHistoryPart.Reasoning ?: return null
            if (!leaf.isStreaming || !reasoning.isStreaming || leaf.summaryText != previous.summary ||
                leaf.rawText != previous.rawText || leaf.summaryText != reasoning.summaryText ||
                leaf.rawText != reasoning.rawText
            ) return null
            val summary = leaf.summaryText.orEmpty() + event.summary.orEmpty()
            val raw = leaf.rawText.orEmpty() + (event.rawText ?: event.summary).orEmpty()
            entry = leaf.copy(summaryText = summary, rawText = raw)
            item = reasoning.copy(summaryText = summary, rawText = raw)
            part = previous.copy(summary = summary, rawText = raw)
        }
        else -> return null
    }
    val nextItems = StreamingItems(items, item)
    return copy(
        progressMessage = null,
        entries = TailSnapshot(entries, entry),
        items = nextItems,
        history = TailSnapshot(history, assistant.copy(parts = TailSnapshot(assistant.parts, part))),
        contextUsageFraction = providerContextUsageFraction
            ?: estimateContextUsage(nextItems, attachments.size, contextWindow),
    )
}

/** 共享只读前缀。连续覆盖始终引用初始列表，不逐帧嵌套，也不保留中间字符串。 */
internal open class TailSnapshot<T>(source: List<T>, private val tail: T) : AbstractList<T>(), RandomAccess {
    val base: List<T> = if (source is TailSnapshot<T>) source.base else source
    init {
        require(base.isNotEmpty()) { "A streaming snapshot requires an existing last item" }
    }

    override val size: Int get() = base.size

    override fun get(index: Int): T = if (index == lastIndex) tail else base[index]

    override fun equals(other: Any?): Boolean =
        if (other is TailSnapshot<*> && base === other.base) tail == other.tail else super.equals(other)

    override fun hashCode(): Int = super.hashCode()
}

/** 不变前缀的 token 估算仅计算一次，系统提示、附件和窗口仍按当前值计入。 */
internal class StreamingItems(source: List<ConversationItem>, item: ConversationItem) :
    TailSnapshot<ConversationItem>(source, item) {
    private val prefixTokens: Int = if (source is StreamingItems) source.prefixTokens
        else source.sumOf(::estimateTokens) - estimateTokens(source.last())
    val tokenCount: Int = prefixTokens + estimateTokens(item)
}

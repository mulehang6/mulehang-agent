package com.agent.app.chat.state

import com.agent.app.chat.component.projectTimeline
import com.agent.app.chat.component.withStreamingTail
import com.agent.shared.agent.api.AgentStreamEvent
import com.agent.shared.chat.model.ChatMessage
import com.agent.shared.chat.model.ChatRole
import com.agent.shared.chat.model.ConversationEntry
import kotlin.test.*
import kotlin.time.measureTime

/** 完整投影既是旧路径的性能基线，也是连续流式更新的正确性参照。 */
class StreamingEntryUpdateTest {
    @Test
    fun consecutiveFramesPreserveHistoryAndOlderSnapshots() {
        val start = fixture(12)
        for (event in listOf(AgentStreamEvent.TextDelta("ab"), AgentStreamEvent.ReasoningDelta(null, "推理"))) {
            val first = project(start, event)
            val original = project(start, event)
            val timeline = projectTimeline(first)
            var current = first
            repeat(25) {
                val expected = project(current, event)
                val actual = assertNotNull(current.updateStreamingLeaf(event, 100_000))
                assertEquals(expected, actual)
                assertEquals(expected.hashCode(), actual.hashCode())
                assertEquals(projectTimeline(expected), timeline.withStreamingTail(first.items.last(), actual.items.last()))
                current = actual
            }
            assertEquals(original, first)
            assertNull(current.copy(activeEntryId = "0").updateStreamingLeaf(event, 100_000))
            assertNull(current.copy(treeFormatVersion = 0).updateStreamingLeaf(event, 100_000))
            assertNull(current.copy(history = emptyList()).updateStreamingLeaf(event, 100_000))
            assertNull(current.updateStreamingLeaf(AgentStreamEvent.Started, 100_000))
        }
    }

    @Test
    fun actualProviderUsageTakesPrecedence() {
        val delta = AgentStreamEvent.TextDelta("片段")
        val start = fixture(2)
        assertNull(start.updateStreamingLeaf(delta, null))
        val first = project(start, delta).copy(providerContextUsageFraction = 0.54f)
        assertEquals(0.54f, first.updateStreamingLeaf(delta, null)?.contextUsageFraction)
        assertNull(first.updateStreamingLeaf(AgentStreamEvent.ReasoningDelta("x", null), null))
    }

    /** 同进程交替测量，时间只报告，不作为机器相关的断言。 */
    @Test
    fun compareLongConversationProjection() {
        val delta = AgentStreamEvent.TextDelta("片段")
        val start = project(fixture(2_000), delta)
        fun run(incremental: Boolean): ChatConversationUiState {
            var state = start
            repeat(100) {
                state = if (incremental) checkNotNull(state.updateStreamingLeaf(delta, 100_000))
                    else project(state, delta)
            }
            return state
        }
        val baseline = run(false)
        repeat(4) { assertEquals(baseline, run(true)) }
        val full = mutableListOf<Long>()
        val fast = mutableListOf<Long>()
        repeat(7) {
            for (mode in listOf(it % 2 == 0, it % 2 != 0)) {
                val result: ChatConversationUiState
                val nanos = measureTime { result = run(mode) }.inWholeNanoseconds
                assertEquals(baseline, result)
                (if (mode) fast else full).add(nanos)
            }
        }
        println("2000 entries, 100 deltas, median ns: full=${full.sorted()[3]} incremental=${fast.sorted()[3]}")
    }

    private fun fixture(size: Int): ChatConversationUiState {
        val entries = List(size) { i ->
            val role = if (i % 2 == 0) ChatRole.Assistant else ChatRole.User
            ConversationEntry.Message(i.toString(), if (i == 0) null else (i - 1).toString(), i.toLong(), ChatMessage(role, "消息 $i"))
        }
        return ChatConversationUiState(
            id = "test", title = "流式会话", workspacePath = "", treeFormatVersion = 1,
            entries = entries, activeEntryId = entries.last().id, headEntryId = entries.last().id,
        ).withEntryProjection()
    }

    private fun project(state: ChatConversationUiState, event: AgentStreamEvent) =
        applyConversationEntryEvent(reduceAgentEvent(state, event, 100_000), event, { "next" }, { 42L })
}

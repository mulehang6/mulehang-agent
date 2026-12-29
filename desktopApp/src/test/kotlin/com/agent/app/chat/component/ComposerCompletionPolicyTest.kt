package com.agent.app.chat.component

import androidx.compose.ui.input.key.Key
import androidx.compose.ui.unit.*
import com.agent.app.chat.state.ComposerDraft
import com.agent.app.chat.state.completePromptCommand
import com.agent.shared.agent.resource.*
import kotlin.test.*

/** 鼠标与键盘补全共用的命令、草稿和窗口边界规则。 */
class ComposerCompletionPolicyTest {
    @Test
    fun matchesNameBeforeDescriptionAndIgnoresPaths() {
        fun command(name: String) = AgentPromptCommand(
            name, "review", kind = AgentPromptCommandKind.BUILTIN, origin = AgentResourceOrigin.BUILTIN,
        )
        val commands = listOf("reload", "skill:review", "review-all", "review").map(::command)
        assertEquals(commands.reversed(), matchingPromptCommands(commands, "review"))
        assertEquals(commands, matchingPromptCommands(commands, ""))
        assertTrue(matchingPromptCommands(commands, null).isEmpty())
        assertNull(activeSlashCommandQuery("/src/Main.kt", 4))
        assertNull(activeSlashCommandQuery("//", 2))
        assertEquals("skill:", activeSlashCommandQuery("/skill:review", 7))
    }

    @Test
    fun replacesEntireCommandWithoutDuplicatingArguments() {
        assertEquals(ComposerDraft("/review ", 8), completePromptCommand("/re", 3, "review"))
        assertEquals(ComposerDraft("/review task", 8), completePromptCommand("/reload task", 3, "review"))
        assertNull(completePromptCommand("text", 1, "reload"))
        assertNull(completePromptCommand("/foo bar", 7, "reload"))
        assertNull(completePromptCommand("/", 0, "reload"))
    }

    @Test
    fun emptyResultsNeverSubmitAndShiftEnterStillInsertsNewline() {
        assertEquals(CompletionAction.CONSUME, completionAction(Key.Enter, false, false, true, 0))
        assertEquals(CompletionAction.PASS, completionAction(Key.Enter, true, false, true, 1))
        assertEquals(CompletionAction.INSERT, completionAction(Key.Tab, false, false, true, 1))
        assertEquals(CompletionAction.INSERT, completionAction(Key.Period, false, true, true, 1))
        assertEquals(CompletionAction.DISMISS, completionAction(Key.Escape, false, false, false, 0))
        assertEquals(CompletionAction.NEXT, completionAction(Key.DirectionDown, false, false, false, 2))
    }

    @Test
    fun popupFlipsAndClampsWithinViewport() {
        fun place(y: Int) = CompletionPositionProvider(6).calculatePosition(
            IntRect(140, y, 300, y + 40), IntSize(320, 400), LayoutDirection.Ltr, IntSize(220, 100),
        )
        assertEquals(IntOffset(100, 194), place(300))
        assertEquals(IntOffset(100, 66), place(20))
    }
}

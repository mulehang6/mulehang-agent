@file:OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class, androidx.compose.ui.InternalComposeUiApi::class)

package com.agent.app.chat.component

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEvent
import androidx.compose.ui.input.key.KeyEventType
import kotlin.test.assertEquals
import androidx.compose.ui.unit.dp
import com.agent.app.chat.state.*
import com.agent.shared.agent.resource.*
import com.agent.shared.chat.usecase.SendMessageUseCase
import com.agent.shared.session.AppSessionSnapshot
import androidx.compose.ui.semantics.*
import kotlinx.coroutines.cancel
import kotlin.test.assertTrue
import com.agent.app.design.*
import com.agent.shared.chat.model.*
import java.nio.file.Files
import java.nio.file.Path
import javax.swing.SwingUtilities
import kotlin.test.Test
import kotlin.test.assertNotEquals

/** 用真实 Jewel 组件检查时间线和命令浮层，不启动桌面窗口。 */
class TimelineRenderingTest : ChatWindowTestFixture() {
    @Test
    fun rendersBothThemesAndCompactCompletion() {
        SwingUtilities.invokeAndWait {
            for (dark in listOf(true, false)) {
                val width = if (dark) 760 else 420
                val palette = desktopPalette(if (dark) DesktopThemeMode.DARK else DesktopThemeMode.LIGHT)
                val profile = profile()
                val state = ChatWindowState(SendMessageUseCase(idleGateway()), AppSessionSnapshot(listOf(profile), profile))
                state.resourceSnapshot = AgentResourceSnapshot.empty().copy(commands = listOf(
                    command("reload", "重新加载项目资源、Skills 与扩展声明"),
                    command("review", "检查当前改动"),
                    command("skill:refactor", "整理选中的代码"),
                ))
                state.ui = state.ui.copy(composerFocusRequestId = 1)
                var sends = 0
                state.updateDraft("/")
                val scene = ImageComposeScene(width, 700) {
                    MulehangTheme(dark, palette) {
                        Box(Modifier.fillMaxSize().background(palette.workspaceBackground).padding(24.dp)) {
                            ConversationTimeline(conversation = sample)
                            ComposerPanel(state, { sends++ }, 300.dp, Modifier.align(Alignment.BottomStart).fillMaxWidth())
                        }
                    }
                }
                try {
                    repeat(4) { scene.render().close() }
                    val nodes = scene.semanticsOwners.flatMap { it.rootSemanticsNode.descendants() }
                    val row = nodes.first { node ->
                        node.config.getOrNull(SemanticsProperties.Text).orEmpty().any { it.text == "/review" }
                    }
                    val editor = nodes.first { it.config.contains(SemanticsActions.SetText) }
                    assertTrue(row.boundsInWindow.bottom < editor.boundsInWindow.top)
                    assertNotEquals(DetailIslandBackground, DetailIslandsOuterBackground)
                    fun press(key: Key) {
                        scene.sendKeyEvent(KeyEvent(key, KeyEventType.KeyDown))
                        scene.render().close()
                        scene.sendKeyEvent(KeyEvent(key, KeyEventType.KeyUp))
                        repeat(3) { scene.render().close() }
                    }
                    press(Key.DirectionDown)
                    val directory = Files.createDirectories(Path.of("build/verification"))
                    scene.render().use { image ->
                        image.encodeToData()!!.use { Files.write(directory.resolve("chat-$width.png"), it.bytes) }
                    }
                    press(Key.Enter)
                    assertEquals("/review ", state.ui.draft)
                    assertEquals(0, sends)
                    state.updateDraft("/unknown")
                    repeat(3) { scene.render().close() }
                    press(Key.Enter)
                    assertEquals(0, sends)
                    press(Key.Escape)
                    press(Key.Enter)
                    assertEquals(1, sends)
                } finally {
                    scene.close()
                    state.scope.cancel()
                }
            }
        }
    }

    private fun command(name: String, description: String) =
        AgentPromptCommand(name, description, kind = AgentPromptCommandKind.BUILTIN, origin = AgentResourceOrigin.BUILTIN)

    private fun SemanticsNode.descendants(): List<SemanticsNode> = listOf(this) + children.flatMap { it.descendants() }

    private val sample = ChatConversationUiState(
        id = "example", title = "代码审查", workspacePath = "",
        items = listOf(
            ChatMessageItem(ChatMessage(ChatRole.User, "帮我检查这次改动，重点看看聊天时间线的性能。")),
            ReasoningItem(rawText = "分析", durationMillis = 2400, isStreaming = false),
            ToolEventItem("read_file", ToolEventStatus.Finished),
            ToolEventItem("grep", ToolEventStatus.Finished),
            ChatMessageItem(ChatMessage(ChatRole.Assistant, "定位到两处重复计算。\n\n- 缓存 **历史消息** 的统计结果\n- 只更新当前正在生成的片段")),
        ),
    )
}

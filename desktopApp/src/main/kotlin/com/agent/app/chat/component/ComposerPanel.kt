@file:OptIn(
    androidx.compose.foundation.ExperimentalFoundationApi::class,
    androidx.compose.ui.ExperimentalComposeUiApi::class,
    org.jetbrains.jewel.foundation.ExperimentalJewelApi::class,
)

package com.agent.app.chat.component

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.isCtrlPressed
import androidx.compose.ui.input.key.isShiftPressed
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.isPrimaryPressed
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import com.agent.app.chat.state.ChatWindowState
import com.agent.app.chat.state.WorkspaceFileReference
import com.agent.app.chat.state.discoverWorkspaceFileReferences
import com.agent.app.chat.state.isStoppable
import com.agent.app.design.AppChipBackground
import com.agent.app.design.AppLine
import com.agent.app.design.AppMuted
import com.agent.app.design.AppText
import com.agent.app.design.ComposerBackground
import com.agent.app.design.ComposerInputBackground
import com.agent.app.design.DesktopPalette
import com.agent.app.design.JewelSurface
import com.agent.app.design.JewelSurfaceRole
import com.agent.app.platform.openFileWithWindowsDefaultApplication
import com.agent.app.platform.readClipboardImageAsPng
import com.agent.shared.chat.model.ExecutionState
import kotlinx.coroutines.launch
import kotlinx.coroutines.isActive
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.jetbrains.jewel.foundation.theme.JewelTheme
import org.jetbrains.jewel.ui.component.ActionButton
import org.jetbrains.jewel.ui.component.Icon
import org.jetbrains.jewel.ui.component.Text
import org.jetbrains.jewel.ui.component.TextArea
import org.jetbrains.jewel.ui.component.Tooltip
import org.jetbrains.jewel.ui.component.VerticalScrollbar
import org.jetbrains.jewel.ui.icons.AllIconsKeys

internal const val COMPOSER_INPUT_HORIZONTAL_PADDING_DP = 12
internal const val COMPOSER_INPUT_VERTICAL_PADDING_DP = 8
internal const val PERMISSION_MENU_HOVERED_ALPHA = 0.56f
internal const val PERMISSION_MENU_SELECTED_ALPHA = 0.76f
internal const val PERMISSION_MENU_PRESSED_ALPHA = 0.86f

/** 返回权限菜单在当前主题下可读的文字颜色。 */
internal fun permissionPresetMenuTextColor(palette: DesktopPalette): Color = palette.text

/** 返回可编辑内容和只读占位符共同使用的左上角坐标。 */
internal fun composerInputContentOffset(): DpOffset = DpOffset(
    x = COMPOSER_INPUT_HORIZONTAL_PADDING_DP.dp,
    y = COMPOSER_INPUT_VERTICAL_PADDING_DP.dp,
)

/**
 * 装配草稿编辑、补全和发送动作。
 */
@Composable
internal fun ComposerPanel(
    state: ChatWindowState,
    onSendDraft: () -> Unit,
    composerInputMaxHeight: Dp,
    modifier: Modifier = Modifier,
) {
    val activeConversation = state.ui.activeConversationOrNull
    val executionState = activeConversation?.executionState ?: ExecutionState.Idle
    val composerBorderProgress = if (shouldAnimateComposerBorder(executionState)) {
        rememberInfiniteTransition(label = "composer-border-flow").animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(tween(COMPOSER_BORDER_FLOW_DURATION_MILLIS, easing = LinearEasing)),
            label = "composer-border-progress",
        )
    } else null
    val permissionPreset = activeConversation?.permissionPreset ?: state.ui.permissionPreset
    val composerBorderColor = composerBorderTone(permissionPreset)
    val target = state.ui.activeTarget
    var draftFieldValue by remember(target) {
        mutableStateOf(TextFieldValue(state.ui.draft, TextRange(state.ui.draftSelectionStart)))
    }
    var inputWidth by remember { mutableIntStateOf(0) }
    var enterHeld by remember(target) { mutableStateOf(false) }
    var submitOnRelease by remember(target) { mutableStateOf(false) }
    val inputScrollState = rememberScrollState()
    val composerFocusRequester = remember { FocusRequester() }
    val scope = rememberCoroutineScope()
    var inputViewportHeight by remember { mutableStateOf(0) }
    val inputContentOffset = composerInputContentOffset()
    val iconActionButtonStyle = composerIconActionButtonStyle()
    val draft = state.ui.draft
    val cursor = state.ui.draftSelectionStart
    val editing = draftFieldValue.selection.collapsed && draftFieldValue.composition == null
    val slashQuery = if (editing) activeSlashCommandQuery(draft, cursor) else null
    val referenceQuery = if (editing) activeWorkspaceReferenceQuery(draft, cursor) else null
    var dismissed by remember(target, slashQuery, referenceQuery) { mutableStateOf(false) }
    val commandMode = slashQuery != null
    val visible = !dismissed && (commandMode || referenceQuery != null)
    val commands = state.availablePromptCommands
    val matches = remember(commands, slashQuery) { matchingPromptCommands(commands, slashQuery) }
    val workspace = activeConversation?.workspacePath ?: state.ui.newWorkspacePath
    var references by remember(workspace, referenceQuery) { mutableStateOf(emptyList<WorkspaceFileReference>()) }
    val count = if (commandMode) matches.size else references.size
    var selected by remember(target, slashQuery, referenceQuery, count) { mutableIntStateOf(0) }

    /** 鼠标和键盘共用同一个选择快照，文件校验失败时保留候选。 */
    fun insert(index: Int) {
        if (commandMode) {
            state.insertPromptCommand(matches.getOrNull(index) ?: return)
        } else {
            val reference = references.getOrNull(index) ?: return
            if (state.attachWorkspaceFile(reference.absolutePath) != null) return
        }
        dismissed = true
        composerFocusRequester.requestFocus()
    }

    LaunchedEffect(target, draft, cursor) {
        if (draftFieldValue.text != draft || draftFieldValue.selection.start != cursor) {
            draftFieldValue = TextFieldValue(draft, selection = TextRange(cursor))
        }
        if (cursor == draft.length) inputScrollState.scrollTo(inputScrollState.maxValue)
    }
    LaunchedEffect(state.ui.composerFocusRequestId) {
        if (state.ui.composerFocusRequestId > 0L) composerFocusRequester.requestFocus()
    }
    LaunchedEffect(workspace, referenceQuery, visible) {
        if (referenceQuery != null && visible) {
            kotlinx.coroutines.delay(90)
            references = withContext(Dispatchers.IO) {
                discoverWorkspaceFileReferences(workspace, referenceQuery) { !isActive }
            }
        }
    }

    JewelSurface(
        role = JewelSurfaceRole.INPUT,
        radius = 12.dp,
        solidColor = ComposerBackground,
        borderColor = Color.Transparent,
        modifier = modifier.drawWithContent {
            drawContent()
            val stroke = 1.5.dp.toPx()
            val inset = stroke / 2f
            val corner = 12.dp.toPx()
            val staticColor = composerBorderColor.copy(alpha = 0.72f)
            val borderPath = Path().apply {
                addRoundRect(
                    androidx.compose.ui.geometry.RoundRect(
                        left = inset,
                        top = inset,
                        right = size.width - inset,
                        bottom = size.height - inset,
                        radiusX = corner,
                        radiusY = corner,
                    ),
                )
            }
            drawPath(
                path = borderPath,
                color = staticColor,
                style = Stroke(width = stroke),
            )
            if (composerBorderProgress != null) {
                val pathMeasure = PathMeasure().apply { setPath(borderPath, forceClosed = true) }
                composerBorderFlowSegments(pathMeasure.length, composerBorderProgress.value).forEach { segment ->
                    val flowPath = Path()
                    if (pathMeasure.getSegment(segment.startDistance, segment.endDistance, flowPath)) {
                        drawPath(
                            path = flowPath,
                            color = composerBorderColor,
                            style = Stroke(width = stroke * 1.3f),
                        )
                    }
                }
            }
        },
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (state.activeDraftAttachments.isNotEmpty()) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.activeDraftAttachments.forEach { attachment ->
                        Tooltip(tooltip = { Text("单击使用 Windows 默认程序打开\n${attachment.path}") }) {
                            JewelSurface(
                                role = JewelSurfaceRole.CHROME,
                                radius = 999.dp,
                                solidColor = AppChipBackground,
                                borderColor = AppLine,
                                modifier = Modifier.clickable { openFileWithWindowsDefaultApplication(attachment.path) },
                            ) {
                                Row(
                                    modifier = Modifier.padding(start = 10.dp, end = 4.dp, top = 4.dp, bottom = 4.dp),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = attachment.name,
                                        style = JewelTheme.defaultTextStyle.copy(color = AppText),
                                    )
                                    ActionButton(
                                        onClick = { state.removeAttachment(attachment.path) },
                                        tooltip = { Text("移除 ${attachment.name}") },
                                        style = iconActionButtonStyle,
                                    ) { Icon(AllIconsKeys.Actions.Cancel, "移除 ${attachment.name}") }
                                }
                            }
                        }
                    }
                }
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(7.dp))
                    .background(ComposerInputBackground, RoundedCornerShape(7.dp))
                    .onSizeChanged { size ->
                        inputViewportHeight = size.height
                        inputWidth = size.width
                    }
                    .onPointerEvent(
                        eventType = PointerEventType.Move,
                        pass = PointerEventPass.Final,
                    ) { event ->
                        val pointerY = event.changes.firstOrNull()?.position?.y ?: return@onPointerEvent
                        val scrollDelta = composerSelectionScrollDelta(pointerY, inputViewportHeight)
                        if (event.buttons.isPrimaryPressed && scrollDelta != 0f) {
                            scope.launch {
                                inputScrollState.scrollTo((inputScrollState.value + scrollDelta).toInt())
                            }
                        }
                    }
                    .heightIn(max = composerInputMaxHeight),
            ) {
                if (visible && inputWidth > 0) {
                    ComposerReferenceBrowser(
                        widthPx = inputWidth,
                        commandMode = commandMode,
                        count = count,
                        selectedIndex = selected,
                        onSelect = { selected = it },
                        onInsert = ::insert,
                        onDismiss = { dismissed = true },
                    ) { index ->
                        if (commandMode) {
                            val command = matches[index]
                            val hint = command.argumentHint?.takeIf(String::isNotBlank)
                            CompletionLabel(
                                "/${command.name}",
                                listOfNotNull(hint, command.description).joinToString("   "),
                                index == selected,
                            )
                        } else {
                            CompletionLabel("@${references[index].relativePath}", null, index == selected)
                        }
                    }
                }
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(inputScrollState)
                        .padding(
                            start = inputContentOffset.x,
                            top = inputContentOffset.y,
                            end = COMPOSER_INPUT_HORIZONTAL_PADDING_DP.dp + 6.dp,
                            bottom = inputContentOffset.y,
                        ),
                ) {
                    TextArea(
                        value = draftFieldValue,
                        onValueChange = { updated ->
                            draftFieldValue = updated
                            state.updateDraft(updated.text, updated.selection.start)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 56.dp)
                            .focusRequester(composerFocusRequester)
                            .onFocusChanged {
                                if (!it.hasFocus) {
                                    enterHeld = false
                                    submitOnRelease = false
                                }
                            }
                            .onPreviewKeyEvent { event ->
                                if (event.key == Key.Enter) {
                                    if (event.type == KeyEventType.KeyUp) {
                                        enterHeld = false
                                        val submit = submitOnRelease
                                        submitOnRelease = false
                                        if (!submit) return@onPreviewKeyEvent false
                                    } else if (event.type == KeyEventType.KeyDown) {
                                        if (enterHeld) return@onPreviewKeyEvent true
                                        enterHeld = true
                                        submitOnRelease = false
                                    }
                                }
                                if (
                                    event.type == KeyEventType.KeyDown &&
                                    event.key == Key.V &&
                                    event.isCtrlPressed
                                ) {
                                    val pastedImage = readClipboardImageAsPng()
                                    if (pastedImage != null) {
                                        state.addClipboardImage(pastedImage)
                                        return@onPreviewKeyEvent true
                                    }
                                }
                                if (draftFieldValue.composition != null) return@onPreviewKeyEvent false
                                if (event.type == KeyEventType.KeyDown) {
                                    if (visible) {
                                        val action = completionAction(
                                            event.key, event.isShiftPressed, event.isCtrlPressed, commandMode, count,
                                        )
                                        when (action) {
                                            CompletionAction.NEXT -> selected = (selected + 1) % count
                                            CompletionAction.PREVIOUS -> selected = (selected + count - 1) % count
                                            CompletionAction.INSERT -> insert(selected)
                                            CompletionAction.DISMISS -> dismissed = true
                                            CompletionAction.CONSUME, CompletionAction.PASS -> Unit
                                        }
                                        if (action != CompletionAction.PASS) {
                                            return@onPreviewKeyEvent true
                                        }
                                    }
                                    if (event.key == Key.Enter) {
                                        submitOnRelease = !event.isShiftPressed
                                        return@onPreviewKeyEvent !event.isShiftPressed
                                    }
                                }
                                val selectionScrollDelta = composerKeyboardSelectionScrollDelta(
                                    key = event.key,
                                    isShiftPressed = event.isShiftPressed,
                                )
                                if (event.type == KeyEventType.KeyDown && selectionScrollDelta != 0f) {
                                    scope.launch {
                                        inputScrollState.scrollTo(
                                            (inputScrollState.value + selectionScrollDelta).toInt(),
                                        )
                                    }
                                }
                                if (shouldSubmitComposerKey(event.key, event.type, event.isShiftPressed)) {
                                    if (executionState.isStoppable()) {
                                        state.pauseActiveRun()
                                    } else if (executionState == ExecutionState.Paused ||
                                        executionState == ExecutionState.Interrupted
                                    ) {
                                        state.resumeActiveRun()
                                    } else {
                                        onSendDraft()
                                    }
                                    true
                                } else {
                                    false
                                }
                            },
                        placeholder = null,
                        undecorated = true,
                    )
                }
                if (draftFieldValue.text.isEmpty()) {
                    Text(
                        text = "描述任务，输入 / 选择命令，@ 引用文件",
                        color = AppMuted,
                        modifier = Modifier
                            .align(Alignment.TopStart)
                            .padding(
                                start = inputContentOffset.x,
                                top = inputContentOffset.y,
                            ),
                    )
                }
                if (shouldShowComposerInputScrollbar(inputScrollState.maxValue)) {
                    VerticalScrollbar(
                        scrollState = inputScrollState,
                        modifier = Modifier
                            .align(Alignment.CenterEnd)
                            .fillMaxHeight()
                            .padding(vertical = 8.dp, horizontal = 3.dp),
                    )
                }
            }

            ComposerActions(state, onSendDraft)
        }
    }
}

/** 返回权限菜单项在悬停、选中和按下状态下的语义色背景；静止行保持透明。 */
internal fun permissionPresetMenuRowBackground(
    tone: Color,
    selected: Boolean,
    hovered: Boolean,
    pressed: Boolean,
): Color = when {
    selected -> tone.copy(alpha = PERMISSION_MENU_SELECTED_ALPHA)
    pressed -> tone.copy(alpha = PERMISSION_MENU_PRESSED_ALPHA)
    hovered -> tone.copy(alpha = PERMISSION_MENU_HOVERED_ALPHA)
    else -> Color.Transparent
}

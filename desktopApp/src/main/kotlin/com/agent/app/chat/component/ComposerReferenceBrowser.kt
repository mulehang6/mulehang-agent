package com.agent.app.chat.component

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.onPointerEvent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.agent.app.design.*
import org.jetbrains.jewel.foundation.theme.JewelTheme
import org.jetbrains.jewel.ui.component.Text
import org.jetbrains.jewel.ui.component.VerticalScrollbar

/** 浮层锚定输入区，键盘焦点始终由编辑器持有。 */
@Composable
internal fun ComposerReferenceBrowser(
    widthPx: Int,
    commandMode: Boolean,
    count: Int,
    selectedIndex: Int,
    onSelect: (Int) -> Unit,
    onInsert: (Int) -> Unit,
    onDismiss: () -> Unit,
    content: @Composable RowScope.(Int) -> Unit,
) {
    val density = LocalDensity.current
    val gap = with(density) { 16.dp.roundToPx() }
    val width = with(density) { widthPx.toDp() }.coerceAtMost(560.dp)
    Popup(
        popupPositionProvider = remember(gap) { CompletionPositionProvider(gap) },
        onDismissRequest = onDismiss,
        properties = PopupProperties(focusable = false),
    ) {
        JewelSurface(role = JewelSurfaceRole.FLOATING, radius = 8.dp, modifier = Modifier.width(width)) {
            Column(Modifier.padding(6.dp)) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        if (commandMode) "命令" else "工作区文件",
                        style = JewelTheme.defaultTextStyle.copy(color = AppText, fontWeight = FontWeight.Medium),
                    )
                    Spacer(Modifier.weight(1f))
                    if (width >= 300.dp) {
                        Text("↑ ↓  选择     Enter / Tab  插入     Esc  关闭", color = AppMuted, fontSize = 12.sp)
                    }
                }
                if (count == 0) {
                    Text(
                        if (commandMode) "没有匹配的命令" else "没有匹配的文件",
                        modifier = Modifier.padding(8.dp),
                        color = AppMuted,
                    )
                } else {
                    val list = rememberLazyListState()
                    LaunchedEffect(count, selectedIndex) {
                        list.ensureItemVisibleMinimal(selectedIndex)
                    }
                    Box(Modifier.fillMaxWidth().height((40 * count.coerceAtMost(6)).dp)) {
                        LazyColumn(state = list, modifier = Modifier.heightIn(max = 240.dp)) {
                            items(count) { index ->
                                CompletionRow(
                                    selected = selectedIndex == index,
                                    onSelect = { onSelect(index) },
                                    onInsert = { onInsert(index) },
                                ) { content(index) }
                            }
                        }
                        VerticalScrollbar(
                            scrollState = list,
                            modifier = Modifier.align(Alignment.CenterEnd).fillMaxHeight(),
                        )
                    }
                }
            }
        }
    }
}

/** 只有指针真实移动时更改选择，键盘滚动经过静止鼠标不会跳回。 */
@OptIn(ExperimentalComposeUiApi::class)
@Composable
private fun CompletionRow(
    selected: Boolean,
    onSelect: () -> Unit,
    onInsert: () -> Unit,
    content: @Composable RowScope.() -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth().height(40.dp)
            .clip(RoundedCornerShape(5.dp))
            .background(if (selected) AppSelectedBackground else Color.Transparent)
            .semantics { this.selected = selected }
            .onPointerEvent(PointerEventType.Move) { onSelect() }
            .clickable(onClick = onInsert)
            .padding(start = 9.dp, end = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** 名称和描述各占一列，长路径和多行描述不改变行高。 */
@Composable
internal fun RowScope.CompletionLabel(name: String, description: String?, selected: Boolean) {
    Text(
        name,
        modifier = if (description.isNullOrBlank()) Modifier.weight(1f) else Modifier.weight(0.46f),
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
        style = JewelTheme.defaultTextStyle.copy(
            color = AppText,
            fontFamily = FontFamily.Monospace,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
        ),
    )
    if (!description.isNullOrBlank()) {
        Text(
            description,
            modifier = Modifier.weight(0.54f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            color = AppMuted,
        )
    }
}

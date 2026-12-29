package com.agent.app.chat.component

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.agent.app.design.*
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import org.jetbrains.jewel.ui.component.Text

private val turnTime = DateTimeFormatter.ofPattern("HH:mm")

/** 每轮只标记一次助手身份，底下的思考、工具与正文共享同一阅读起点。 */
@Composable
internal fun AssistantRoleHeader() {
    Row(
        modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Canvas(
            Modifier.size(20.dp).background(
                Brush.linearGradient(listOf(Color(0xFF3574F0), Color(0xFF8957DE))),
                RoundedCornerShape(5.dp),
            ),
        ) {
            val points = listOf(Offset(5f, 14f), Offset(5f, 6f), Offset(10f, 11f), Offset(15f, 6f), Offset(15f, 14f))
            for (i in 1..points.lastIndex) {
                val from = points[i - 1]
                val to = points[i]
                drawLine(Color.White, from * (size.width / 20), to * (size.width / 20), 1.7.dp.toPx(), StrokeCap.Round)
            }
        }
        Text("Mulehang", color = AppText, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

/** 使用真实发送时间，旧版线性消息没有时间戳时省略。 */
@Composable
internal fun UserRoleHeader(createdAt: Long?) {
    Text("你", color = AppText, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    if (createdAt != null && createdAt > 0) {
        val time = remember(createdAt) {
            Instant.ofEpochMilli(createdAt).atZone(ZoneId.systemDefault()).format(turnTime)
        }
        Text(time, color = AppMuted, fontSize = 12.sp)
    }
}

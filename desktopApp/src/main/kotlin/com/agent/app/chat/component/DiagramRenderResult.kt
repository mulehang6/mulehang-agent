package com.agent.app.chat.component

/** 后台 Mermaid 渲染的成功 SVG 或可以回退为源码的失败。 */
internal sealed interface DiagramRenderResult {
    /** 官方 Mermaid 已在离线 JCEF 中生成并固化样式的矢量 SVG。 */
    data class Success(
        val svg: String,
    ) : DiagramRenderResult

    /** 渲染器、页面或 Mermaid 自身报告的可恢复失败。 */
    data class Failure(
        val failure: DiagramPreviewFailure,
    ) : DiagramRenderResult
}

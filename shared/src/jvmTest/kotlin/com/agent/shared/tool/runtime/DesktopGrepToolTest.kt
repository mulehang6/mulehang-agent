package com.agent.shared.tool.runtime

import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertTrue

/**
 * 验证 grep 代码搜索工具。
 */
class DesktopGrepToolTest {
    /** 单行超长时也必须截断内容，忽略文件或不匹配的扩展名不得出现在结果中。 */
    @Test
    fun enforcesCharacterLimitForLongLines() {
        val root = Files.createTempDirectory("grep-limit")
        Files.writeString(Files.createDirectories(root.resolve(".gradle")).resolve("a.kt"), "target ignored")
        Files.writeString(root.resolve("a.txt"), "target ignored")
        Files.writeString(root.resolve("b.kt"), "target" + "X".repeat(10000))
        val output = DesktopGrepTool().execute(DesktopGrepTool.Args("target", root.toString(), glob = "*.kt", maxChars = 200))
        assertTrue("ignored" !in output)
        assertTrue(output.startsWith(root.resolve("b.kt").toString()))
        assertTrue(output.endsWith("partial=true reason=maxChars"))
        assertTrue(output.substringBefore("\npartial").length <= 200)
    }

    /**
     * 命中过多时应标记 partial，提示 agent 缩小范围。
     */
    @Test
    fun `grep should mark partial when output exceeds max results`() {
        val root = Files.createTempDirectory("mulehang-grep")
        Files.writeString(root.resolve("a.txt"), "targetSymbol\n")
        Files.writeString(root.resolve("b.txt"), "targetSymbol\n")

        val result = DesktopGrepTool().execute(
            DesktopGrepTool.Args(
                pattern = "targetSymbol",
                path = root.toString(),
                maxResults = 1,
            ),
        )

        assertTrue(result.contains("partial=true"))
    }

    /**
     * 请求上下文行时，输出中应包含前后文标记。
     */
    @Test
    fun `grep should include context lines when requested`() {
        val root = Files.createTempDirectory("mulehang-grep")
        Files.writeString(
            root.resolve("sample.txt"),
            listOf("before", "targetSymbol", "after").joinToString(separator = System.lineSeparator()),
        )

        val result = DesktopGrepTool().execute(
            DesktopGrepTool.Args(
                pattern = "targetSymbol",
                path = root.toString(),
                contextLines = 1,
            ),
        )

        assertTrue(result.contains("before"))
        assertTrue(result.contains("after"))
    }
}

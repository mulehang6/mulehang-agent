package com.agent.shared.tool.runtime

import java.nio.file.Paths

/**
 * 按 glob 在磁盘上搜索文件。
 */
class DesktopGlobTool {
    /**
     * glob 搜索参数。
     */
    data class Args(
        val pattern: String,
        val path: String = ".",
        val maxResults: Int = 50,
    )

    /**
     * 执行一次 glob 搜索并返回按行分隔的绝对路径。
     */
    fun execute(args: Args): String {
        val root = Paths.get(args.path).toAbsolutePath().normalize()
        return searchFiles(root, args.pattern, args.maxResults.coerceIn(1, 200))
            .joinToString(separator = System.lineSeparator())
    }
}

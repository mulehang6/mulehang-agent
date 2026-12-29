package com.agent.shared.tool.runtime

import java.nio.file.FileVisitResult
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.SimpleFileVisitor
import java.nio.file.attribute.BasicFileAttributes
import java.util.TreeSet

/**
 * glob 和 JVM grep 共享匹配与遍历规则。忽略目录在入口剪枝，排序前排除不匹配的文件。
 * glob 只保留路径最靠前的指定数量，不能按文件系统的枚举顺序提前截断。
 */
internal fun searchFiles(root: Path, pattern: String?, limit: Int? = null): Collection<Path> {
    val matchers = pattern?.trim()?.takeIf(String::isNotEmpty)?.let { glob ->
        val portable = glob.replace('\\', '/')
        val recursive = if ('/' in portable) portable else "**/$portable"
        setOf(recursive, recursive.removePrefix("**/")).map { root.fileSystem.getPathMatcher("glob:$it") }
    }
    val paths = TreeSet<Path>()
    val realRoot by lazy { root.toRealPath() }
    Files.walkFileTree(root, object : SimpleFileVisitor<Path>() {
        override fun preVisitDirectory(dir: Path, attrs: BasicFileAttributes): FileVisitResult =
            if (dir != root && DesktopIgnoredPaths.containsIgnoredSegment(dir.fileName)) FileVisitResult.SKIP_SUBTREE
            else FileVisitResult.CONTINUE

        override fun visitFile(file: Path, attrs: BasicFileAttributes): FileVisitResult {
            val localLink = attrs.isSymbolicLink && Files.isRegularFile(file) &&
                runCatching { file.toRealPath().startsWith(realRoot) }.getOrDefault(false)
            if ((attrs.isRegularFile || localLink) && !DesktopIgnoredPaths.containsIgnoredSegment(file.fileName)) {
                val relative = if (file == root) file.fileName else root.relativize(file)
                if (matchers == null || matchers.any { it.matches(relative) }) {
                    paths.add(file)
                    if (limit != null && paths.size > limit) paths.pollLast()
                }
            }
            return FileVisitResult.CONTINUE
        }
    })
    return paths
}

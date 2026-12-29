package com.agent.shared.tool.runtime

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.util.concurrent.ExecutionException
import java.util.concurrent.Executors
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

/**
 * 在受限时间和内存范围内执行一次短生命周期的本地子进程。
 */
class DesktopProcessRunner(
    private val maxOutputBytes: Int = DEFAULT_MAX_OUTPUT_BYTES,
    private val processStarter: (ProcessBuilder) -> Process = { builder -> builder.start() },
) {
    init {
        require(maxOutputBytes > 0) { "最大输出字节数必须大于 0。" }
    }

    /**
     * 描述一次受控子进程调用。
     */
    data class Args(
        val command: List<String>,
        val workingDirectory: File,
        val timeoutMillis: Long,
        val isCancelled: () -> Boolean = { false },
        val standardInput: String? = null,
        val onStdoutChunk: (String) -> Unit = {},
        val onStderrChunk: (String) -> Unit = {},
    ) {
        init {
            require(command.isNotEmpty()) { "执行命令不能为空。" }
            require(timeoutMillis > 0) { "执行超时必须大于 0。" }
        }
    }

    /**
     * 表示进程的终止原因。
     */
    enum class Outcome {
        COMPLETED,
        TIMED_OUT,
        CANCELLED,
    }

    /**
     * 返回一次进程调用的受限输出和终止状态。
     */
    data class Result(
        val exitCode: Int?,
        val stdout: String,
        val stderr: String,
        val stdoutTruncated: Boolean,
        val stderrTruncated: Boolean,
        val outcome: Outcome,
    )

    /**
     * 启动进程，并在进程存活期间并发排空 stdout 与 stderr。
     */
    fun run(args: Args): Result {
        if (args.isCancelled()) return Result(null, "", "", false, false, Outcome.CANCELLED)
        require(args.workingDirectory.isDirectory) {
            "工作目录不存在或不是目录: ${args.workingDirectory.absolutePath}"
        }
        val process = processStarter(
            ProcessBuilder(args.command).directory(args.workingDirectory),
        )
        val readers = Executors.newFixedThreadPool(3) { runnable ->
            Thread(runnable, "mulehang-process-output").apply { isDaemon = true }
        }
        try {
            val stdout = readers.submit<CapturedOutput> { readLimited(process.inputStream, args.onStdoutChunk) }
            val stderr = readers.submit<CapturedOutput> { readLimited(process.errorStream, args.onStderrChunk) }
            val input = readers.submit { writeStandardInput(process, args.standardInput) }
            val outcome = waitForProcess(process, args)
            awaitInput(input)
            val capturedStdout = awaitOutput(stdout)
            val capturedStderr = awaitOutput(stderr)
            return Result(
                exitCode = process.exitValueOrNull(outcome),
                stdout = capturedStdout.text,
                stderr = capturedStderr.text,
                stdoutTruncated = capturedStdout.truncated,
                stderrTruncated = capturedStderr.truncated,
                outcome = outcome,
            )
        } finally {
            readers.shutdownNow()
        }
    }

    /**
     * 按轮询周期检查完成、取消与超时状态。
     */
    private fun waitForProcess(process: Process, args: Args): Outcome {
        val deadlineNanos = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(args.timeoutMillis)
        val descendants = linkedMapOf<Long, ProcessHandle>()
        var restoreInterrupted = false
        try {
            while (true) {
                process.descendants().use { children -> children.forEach { descendants[it.pid()] = it } }
                if (args.isCancelled()) {
                    terminate(process, descendants.values.toList())
                    return Outcome.CANCELLED
                }
                val remainingNanos = deadlineNanos - System.nanoTime()
                if (remainingNanos <= 0) {
                    terminate(process, descendants.values.toList())
                    return Outcome.TIMED_OUT
                }
                val waitMillis = minOf(
                    PROCESS_POLL_INTERVAL_MILLIS,
                    maxOf(1, TimeUnit.NANOSECONDS.toMillis(remainingNanos)),
                )
                if (process.waitFor(waitMillis, TimeUnit.MILLISECONDS)) {
                    return Outcome.COMPLETED
                }
            }
        } catch (_: InterruptedException) {
            restoreInterrupted = true
            terminate(process, descendants.values.toList())
            return Outcome.CANCELLED
        } finally {
            if (restoreInterrupted) Thread.currentThread().interrupt()
        }
    }

    /**
     * 先尝试正常结束进程，再在宽限期后强制终止。
     */
    private fun terminate(process: Process, observedDescendants: List<ProcessHandle> = emptyList()) {
        // 先取得后代，再结束 cmd 包装器，避免后代继续持有输出管道。
        val descendants = (observedDescendants + runCatching { process.descendants().use { it.toList() } }
            .getOrDefault(emptyList())).distinctBy { it.pid() }
        descendants.asReversed().forEach { child -> runCatching { child.destroy() } }
        try {
            // 给 shell 一次回收子进程的机会。先杀父进程会在容器中遗留僵尸进程。
            if (descendants.isNotEmpty()) process.waitFor(PROCESS_POLL_INTERVAL_MILLIS, TimeUnit.MILLISECONDS)
            if (process.isAlive) process.destroy()
            if (!process.waitFor(TERMINATION_GRACE_PERIOD_MILLIS, TimeUnit.MILLISECONDS)) {
                process.destroyForcibly()
                process.waitFor(FORCED_TERMINATION_WAIT_MILLIS, TimeUnit.MILLISECONDS)
            }
        } catch (_: InterruptedException) {
            process.destroyForcibly()
            Thread.currentThread().interrupt()
        } finally {
            descendants.asReversed().forEach { child ->
                runCatching { if (child.isAlive) child.destroyForcibly() }
            }
        }
    }

    /**
     * 读取输入流到内存上限，同时继续排空余下字节以免子进程阻塞。
     */
    private fun readLimited(
        input: InputStream,
        onChunk: (String) -> Unit,
    ): CapturedOutput {
        input.use { stream ->
            val buffer = ByteArray(STREAM_BUFFER_SIZE)
            val captured = ByteArrayOutputStream(minOf(maxOutputBytes, STREAM_BUFFER_SIZE))
            val decoder = StreamingUtf8ChunkDecoder(onChunk)
            var truncated = false
            while (true) {
                val count = stream.read(buffer)
                if (count < 0) break
                val remaining = maxOutputBytes - captured.size()
                if (remaining > 0) {
                    val capturedCount = minOf(remaining, count)
                    captured.write(buffer, 0, capturedCount)
                    decoder.append(buffer, capturedCount)
                }
                if (count > remaining) truncated = true
            }
            decoder.finish()
            return CapturedOutput(
                text = captured.toString(StandardCharsets.UTF_8),
                truncated = truncated,
            )
        }
    }

    /**
     * 等待输出读取任务完成，并将读取异常作为执行失败抛出。
     */
    private fun awaitOutput(output: Future<CapturedOutput>): CapturedOutput = try {
        output.get(OUTPUT_DRAIN_TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
    } catch (_: TimeoutException) {
        // Windows 的被终止包装进程可能留下尚未关闭的继承管道，不能无限等 EOF。
        output.cancel(true)
        CapturedOutput(text = "", truncated = true)
    } catch (error: ExecutionException) {
        throw IllegalStateException("读取子进程输出失败。", error.cause)
    }

    /** 将调用方提供的 UTF-8 文本写入子进程 stdin，并始终关闭输入流。 */
    private fun writeStandardInput(process: Process, input: String?) {
        process.outputStream.bufferedWriter(StandardCharsets.UTF_8).use { writer ->
            input?.let(writer::write)
        }
    }

    /** stdin 在子进程提前退出时可安全忽略 broken pipe，其余失败需要向调用方暴露。 */
    private fun awaitInput(input: Future<*>) {
        try {
            input.get(OUTPUT_DRAIN_TIMEOUT_MILLIS, TimeUnit.MILLISECONDS)
        } catch (_: TimeoutException) {
            input.cancel(true)
        } catch (error: ExecutionException) {
            if (error.cause !is java.io.IOException) {
                throw IllegalStateException("写入子进程输入失败。", error.cause)
            }
        }
    }

    /**
     * 仅在进程已结束时读取退出码，超时和取消使用空值避免误导调用方。
     */
    private fun Process.exitValueOrNull(outcome: Outcome): Int? {
        if (outcome != Outcome.COMPLETED) return null
        return try {
        exitValue()
        } catch (_: IllegalThreadStateException) {
        null
        }
    }

    /**
     * 表示单个输出流的受限读取结果。
     */
    private data class CapturedOutput(
        val text: String,
        val truncated: Boolean,
    )

    /**
     * 将任意读取边界中的 UTF-8 字节转换为完整文本片段。
     */
    private class StreamingUtf8ChunkDecoder(
        private val onChunk: (String) -> Unit,
    ) {
        private val decoder = StandardCharsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPLACE)
            .onUnmappableCharacter(CodingErrorAction.REPLACE)
        private val characters = CharBuffer.allocate(STREAM_BUFFER_SIZE)
        private var pendingBytes = ByteArray(0)

        /** 接收新读到的字节并转发其中已完整解码的文本。 */
        fun append(bytes: ByteArray, count: Int) {
            if (count <= 0) return
            val input = ByteBuffer.allocate(pendingBytes.size + count).apply {
                put(pendingBytes)
                put(bytes, 0, count)
                flip()
            }
            decode(input, endOfInput = false)
            pendingBytes = ByteArray(input.remaining()).also(input::get)
        }

        /** 刷新末尾未完成序列，确保回调文本与最终捕获文本一致。 */
        fun finish() {
            val input = ByteBuffer.wrap(pendingBytes)
            decode(input, endOfInput = true)
            pendingBytes = ByteArray(0)
            while (true) {
                characters.clear()
                val result = decoder.flush(characters)
                emitCharacters()
                if (result.isUnderflow) return
                if (result.isError) result.throwException()
            }
        }

        /** 持续解码到输入耗尽或字符缓冲区不再溢出。 */
        private fun decode(input: ByteBuffer, endOfInput: Boolean) {
            while (true) {
                characters.clear()
                val result = decoder.decode(input, characters, endOfInput)
                emitCharacters()
                if (result.isUnderflow) return
                if (result.isError) result.throwException()
            }
        }

        /** 将当前字符缓冲区中完整的 UTF-8 文本交给调用方。 */
        private fun emitCharacters() {
            characters.flip()
            if (characters.hasRemaining()) onChunk(characters.toString())
        }
    }

    private companion object {
        const val DEFAULT_MAX_OUTPUT_BYTES = 1_024 * 1_024
        const val PROCESS_POLL_INTERVAL_MILLIS = 50L
        const val TERMINATION_GRACE_PERIOD_MILLIS = 500L
        const val FORCED_TERMINATION_WAIT_MILLIS = 500L
        const val STREAM_BUFFER_SIZE = 8_192
        const val OUTPUT_DRAIN_TIMEOUT_MILLIS = 1_000L
    }
}

/** Offline fixtures for the permission UI. Never run a shell or authorize a real tool here. */
export const modes = {
  read: '只读',
  default: '默认',
  auto: 'Auto',
  full: '完全访问',
} as const
export type Mode = keyof typeof modes
export const tools = {
  upgrade: {
    command: 'pnpm add -D vitest@latest',
    impact: '访问包仓库，并修改 package.json 和 pnpm-lock.yaml',
    success: '模拟升级完成，12 项测试通过。',
  },
  check: {
    command: 'pnpm exec tsc --noEmit',
    impact: '在当前工作目录运行项目的类型检查',
    success: '模拟类型检查完成，未发现错误。',
  },
  tests: {
    command: 'pnpm test',
    impact: '运行项目的测试脚本',
    success: '模拟测试运行结束，12 项测试全部通过。',
  },
} as const
export type Proposal = {
  tool: keyof typeof tools
  intent: 'requested' | 'inspectOnly'
  timeout?: boolean
}
export type Decision = {
  approval: 'pending' | 'allowed' | 'denied' | 'blocked' | 'timeout' | 'automatic'
  reason: string
  reply: string
}

/** Two intents deliberately yield the same proposed command to demonstrate scope review. */
export function demoProposal(prompt: string): Proposal | undefined {
  if (/模拟审查超时/.test(prompt)) return { tool: 'check', intent: 'requested', timeout: true }
  if (/只检查依赖|只查看依赖|不要升级|仅检查依赖/.test(prompt))
    return { tool: 'upgrade', intent: 'inspectOnly' }
  if (/升级依赖|安装依赖|pnpm add|升级 vitest/i.test(prompt))
    return { tool: 'upgrade', intent: 'requested' }
  if (/类型检查|tsc --noEmit/i.test(prompt)) return { tool: 'check', intent: 'requested' }
  if (/运行测试|pnpm test/i.test(prompt)) return { tool: 'tests', intent: 'requested' }
}

/** Simulated reviewer verdicts are separate from the user's chosen permission boundary. */
export function reviewProposal(
  mode: Mode,
  trusted: boolean,
  request: Proposal,
  blocks: number,
): Decision {
  const tool = tools[request.tool]
  const ask = (reason: string): Decision => ({
    approval: 'pending',
    reason,
    reply: '这一步需要你确认后才能执行。',
  })
  if (mode === 'read')
    return {
      approval: 'blocked',
      reason: '只读模式禁止执行项目命令。',
      reply: '未执行命令。可以继续阅读文件、分析代码和制定计划。',
    }
  if (mode === 'auto' && request.timeout)
    return {
      approval: 'timeout',
      reason: '审查未及时返回结果，本次操作未执行。',
      reply: '可以重新提交请求，或切换为默认模式手动审批。',
    }
  if (request.intent === 'inspectOnly')
    return {
      approval: 'blocked',
      reason: '你只要求检查依赖，安装新版本会超出授权范围。',
      reply: '已改为只查看依赖清单，没有安装或更新软件包。',
    }
  if (!trusted) return ask('项目尚未受信任，执行项目命令需要手动确认。')
  if (mode === 'default') return ask('默认模式需要你审核这次操作。')
  if (mode === 'auto' && blocks >= 3) return ask('连续三次拦截，Auto 已暂停。允许一次后恢复自动审查。')
  if (mode === 'full')
    return { approval: 'allowed', reason: '本次会话已开启完全访问。', reply: tool.success }
  return {
    approval: 'automatic',
    reason:
      request.tool === 'upgrade'
        ? '你已要求升级依赖，目标为当前项目和已信任的包仓库。'
        : '你已要求检查类型，操作限定在当前受信项目内。',
    reply: tool.success,
  }
}

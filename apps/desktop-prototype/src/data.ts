export const paths = ['src/lib/cache.ts', 'src/lib/cache.test.ts', 'src/config.ts']
export const projects = [
  { name: 'atlas-api', branch: 'feat/cache-ttl', trusted: true },
  { name: 'studio-web', branch: 'main', trusted: true },
  { name: 'design-system', branch: 'fix/popover', trusted: false },
]
export const models = ['Claude Sonnet 4.6', 'Claude Opus 4.6', 'GPT-5.4', 'DeepSeek V4 Flash']
export const efforts = ['低', '中', '高']
export const skills = ['code-review', 'debug', 'grill-me', 'sharpen', 'reframe']

// Every review retains its own immutable before and after snapshots.
export type Files = Record<string, string>
export const before: Files = {
  [paths[0]]: [
    'type Entry<T> = {',
    '  value: T',
    '}',
    '',
    'export class Cache<T> {',
    '  private store = new Map<string, Entry<T>>()',
    '',
    '  set(key: string, value: T) {',
    '    this.store.set(key, { value })',
    '  }',
    '',
    '  get(key: string) {',
    '    const entry = this.store.get(key)',
    '    return entry?.value',
    '  }',
    '}',
  ].join('\n'),
  [paths[1]]: [
    "import { Cache } from './cache'",
    "import { expect, test, vi } from 'vitest'",
    '',
    "test('returns stored values', () => {",
    '  const cache = new Cache<number>()',
    "  cache.set('count', 42)",
    "  expect(cache.get('count')).toBe(42)",
    '})',
  ].join('\n'),
  [paths[2]]: 'export const PORT = 3000\nexport const MAX_RETRIES = 3',
}
export const after: Files = {
  [paths[0]]: [
    "import { DEFAULT_TTL } from '../config'",
    '',
    'type Entry<T> = {',
    '  value: T',
    '  expiresAt: number',
    '}',
    '',
    'export class Cache<T> {',
    '  private store = new Map<string, Entry<T>>()',
    '',
    '  set(key: string, value: T, ttl = DEFAULT_TTL) {',
    '    this.store.set(key, {',
    '      value,',
    '      expiresAt: Date.now() + ttl,',
    '    })',
    '  }',
    '',
    '  get(key: string) {',
    '    const entry = this.store.get(key)',
    '    if (!entry) return undefined',
    '    if (Date.now() >= entry.expiresAt) {',
    '      this.store.delete(key)',
    '      return undefined',
    '    }',
    '    return entry.value',
    '  }',
    '}',
  ].join('\n'),
  [paths[1]]:
    before[paths[1]] +
    '\n' +
    [
      '',
      "test('expires at the TTL boundary', () => {",
      '  vi.useFakeTimers()',
      '  try {',
      '    const cache = new Cache<number>()',
      "    cache.set('count', 42, 1000)",
      '    vi.advanceTimersByTime(999)',
      "    expect(cache.get('count')).toBe(42)",
      '    vi.advanceTimersByTime(1)',
      "    expect(cache.get('count')).toBeUndefined()",
      '  } finally {',
      '    vi.useRealTimers()',
      '  }',
      '})',
    ].join('\n'),
  [paths[2]]:
    before[paths[2]] + '\n\n// 5 minutes in milliseconds\nexport const DEFAULT_TTL = 5 * 60 * 1000',
}
export const examples: Files[] = [
  after,
  {
    'src/App.tsx': 'export function App() {\n  return <main>Studio</main>\n}',
    'src/theme.css': ':root {\n  --ink: #191919;\n  --paper: #fafafa;\n}',
    'README.md': '# Studio Web\n\nUse pnpm to start the app.',
  },
  {
    'src/Popover.tsx': 'export function Popover() {\n  return <div role="dialog">Menu</div>\n}',
    'tokens.json': '{\n  "radius": 8,\n  "spacing": 4\n}',
  },
]
export const seeds = [
  [
    0,
    '为缓存添加 TTL 支持',
    '现在',
    '给缓存加上 TTL 支持，默认 5 分钟，过期后自动清理。记得补上测试。',
    '缓存已支持 TTL，默认有效期为 **5 分钟**。\n\n写入时可以单独指定有效期。读取到过期条目时，缓存会移除该条目并返回 `undefined`。\n\n12 项测试全部通过，包括到期边界测试。',
  ],
  [
    0,
    '升级 Vitest 测试依赖',
    '8m',
    '升级 Vitest 到最新版本，并跑一遍测试。',
    '我检查了项目依赖。更新 Vitest 会改动依赖清单和锁文件。',
  ],
  [
    1,
    '优化首页加载性能',
    '36m',
    '检查首页的加载瓶颈。',
    '首屏加载了未使用的图表模块。可以改为进入数据面板后再加载。',
  ],
  [
    0,
    '排查登录接口超时',
    '1h',
    '帮我确认登录接口超时的原因。',
    '耗时主要集中在连接池等待。建议先记录连接获取时长，再评估连接数上限。',
  ],
  [
    2,
    '统一组件圆角',
    '3h',
    '检查组件使用的圆角。',
    '当前目录未受信任。项目扩展已停用，可在设置中检查资源来源。',
  ],
  [
    1,
    '修复暗色主题闪烁',
    '1d',
    '为什么刷新时会闪一下白色？',
    '主题初始化发生在首次绘制之后。可以把读取颜色偏好的逻辑提前到页面头部。',
  ],
  [
    0,
    '重构请求日志中间件',
    '1d',
    '整理一下中间件的日志字段。',
    '已整理请求 ID、路径、耗时和响应状态。敏感请求头会在写入日志前过滤。',
  ],
  [
    1,
    '调整移动端导航',
    '3d',
    '给小屏幕设计一个折叠菜单。',
    '建议在窄屏下保留标题和菜单入口，展开后将焦点移到第一个导航项。',
  ],
  [
    2,
    'Popover 定位问题',
    '3d',
    '修复弹窗超出窗口的问题。',
    '建议在底部空间不足时向上翻转，并限制弹出层的最大高度。',
  ],
] as const

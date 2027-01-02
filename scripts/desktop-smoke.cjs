const { _electron } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mule-desktop-'))
const cwd = path.join(home, 'atlas-api')
fs.mkdirSync(cwd)
require('node:child_process').execFileSync('git', ['init', '-q', cwd])
fs.writeFileSync(path.join(cwd, 'test.txt'), 'first\n')
// Exercise the real history reader with multiple project names and tool rows, without starting Pi.
function seedHistory(dir) {
  const records = [
    ['harbor', '离线编辑在重新连接后同步，防止重复提交。', 12],
    ['atlas-api', '修复缓存并发写入的问题', 28],
    ['fieldnotes', '导出 Markdown 笔记', 52],
    ['harbor', '检查断线重试逻辑', 85],
    ['playground', '更新 Node.js 版本', 175],
    ['fieldnotes', '让搜索支持快捷键', 270],
    ['atlas-api', '分页接口的错误处理', 1600],
  ]
  for (const [n, [name, prompt, minutes]] of records.entries()) {
    const root = path.join(home, name)
    fs.mkdirSync(root, { recursive: true })
    const folder = path.join(dir, '--' + root.replace(/^[\/]/, '').replace(/[\/:]/g, '-') + '--')
    fs.mkdirSync(folder, { recursive: true })
    const id = crypto.randomUUID(),
      date = new Date(Date.now() - minutes * 60000),
      timestamp = date.toISOString()
    const file = path.join(folder, id + '.jsonl')
    const rows = [{ type: 'session', version: 3, id, cwd: root, timestamp }]
    const add = (role, content, extra = {}) =>
      rows.push({
        type: 'message',
        timestamp,
        id: rows.length.toString(16).padStart(8, '0'),
        parentId: rows.length === 1 ? null : rows.at(-1).id,
        message: {
          role,
          content: [{ type: 'text', text: content }],
          timestamp: date.valueOf(),
          ...extra,
        },
      })
    add('user', prompt)
    if (!n) {
      add('assistant', '先检查本地写入和重试逻辑。')
      for (const toolName of ['read', 'edit', 'bash'])
        add('toolResult', 'private tool result', { toolName, isError: false })
      add(
        'assistant',
        '离线编辑现在会在重新连接后自动同步。\n\n- **先写入本地**。每次编辑都先保存到本地队列。\n- **按顺序重试**。遇到失败时暂停，保留其余改动。\n- **避免重复提交**。服务端按请求 ID 去重。\n\n| 验证项目 | 结果 |\n| --- | --- |\n| 单元测试 | 14 项通过 |\n| 类型检查 | 通过 |\n| 生产构建 | 通过 |\n\n断网后刷新页面，再恢复网络，未发送的改动仍能同步。',
      )
    }
    fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join('\n') + '\n')
    fs.utimesSync(file, date, date)
  }
}
const server = require('node:http').createServer((req, res) => {
  let raw = ''
  req.on('data', (data) => (raw += data))
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    function send(delta, finish_reason = null) {
      res.write(
        'data: ' +
          JSON.stringify({
            id: 'p',
            object: 'chat.completion.chunk',
            model: 'local',
            created: 1,
            choices: [{ index: 0, delta, finish_reason }],
          }) +
          '\n\n',
      )
    }
    send({ role: 'assistant' })
    send({
      content: raw.includes('有效期可以单独调整吗')
        ? '可以。写入时传入 `ttl` 即可覆盖默认值，其他条目的有效期不受影响。'
        : '缓存现在支持 **TTL**。\n\n- 默认有效期为 5 分钟\n- 过期的条目在读取时清除\n\n可通过参数 \u0060ttl\u0060 调整有效期。',
    })
    send({}, 'stop')
    res.end('data: [DONE]\n\n')
  })
})
;(async () => {
  let app, win
  server.listen(0, '127.0.0.1')
  await require('node:events').once(server, 'listening')
  fs.writeFileSync(
    path.join(home, 'models.json'),
    JSON.stringify({
      providers: {
        local: {
          api: 'openai-completions',
          apiKey: 'local',
          baseUrl: 'http://127.0.0.1:' + server.address().port + '/v1',
          models: [{ id: 'local', contextWindow: 32000, maxTokens: 1000 }],
        },
      },
    }),
  )
  fs.writeFileSync(
    path.join(home, 'settings.json'),
    JSON.stringify({ defaultProvider: 'local', defaultModel: 'local', retry: { enabled: false } }),
  )
  try {
    const boot = Date.now()
    const exe = process.argv[2] ? path.resolve(process.argv[2]) : require('electron')
    const args = [
      ...(process.platform === 'linux' ? ['--ozone-platform=headless', '--disable-gpu'] : []),
      ...(process.env.MULEHANG_TEST_CONTAINER === '1' ? ['--no-sandbox', '--no-zygote'] : []),
      '--user-data-dir=' + path.join(home, 'user'),
      ...(!process.argv[2] ? ['.'] : []),
    ]
    const env = {
      HOME: home,
      USERPROFILE: home,
      USER: process.env.USER ?? 'user',
      TEMP: home,
      TMP: home,
      TMPDIR: home,
      SystemRoot: process.env.SystemRoot,
      APPDATA: home,
      LOCALAPPDATA: home,
      PATH: process.env.PATH,
      PI_OFFLINE: '1',
      PI_CODING_AGENT_DIR: home,
      PI_SKIP_VERSION_CHECK: '1',
      XDG_CONFIG_HOME: home,
      XDG_CACHE_HOME: home,
    }
    const launch = async () => {
      app = await _electron.launch({
        executablePath: exe,
        args,
        env,
        timeout: 12000,
      })
      win = await app.firstWindow({ timeout: 12000 })
      win.on('pageerror', (e) => console.log('pageerror', e.message))
      win.on('console', (msg) => {
        if (msg.type() === 'error') console.log('renderer', msg.text().slice(0, 450))
      })
      win.setDefaultTimeout(20000)
      await win.setViewportSize({ width: 1280, height: 820 })
      await app.evaluate(({ dialog }, cwd) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [cwd] })
        globalThis.prompts = []
        dialog.showMessageBox = async (_parent, opts) => {
          globalThis.prompts.push(opts.title)
          return { response: 1 }
        }
      }, cwd)
    }
    await launch()
    await win.locator('button[title="新建会话"]').click()
    await win.locator('button[title="发送"]').waitFor()
    const workers = () =>
      app.evaluate(({ app }) =>
        app
          .getAppMetrics()
          .filter((m) => m.name?.startsWith('Pi · '))
          .map((m) => ({ pid: m.pid, kib: m.memory.workingSetSize })),
      )
    console.log('BOOT', Date.now() - boot, 'ms', await workers())
    await win.locator('.composer textarea').fill('给缓存加上 TTL 支持，默认五分钟。')
    await win.locator('button[title="发送"]').click()
    await win.locator('.assistant').waitFor()
    await win.waitForTimeout(400)
    assert.equal(await win.locator('.composer textarea').inputValue(), '')
    if (process.env.MULEHANG_TEST_IMAGES)
      await win.screenshot({ path: path.join(process.env.MULEHANG_TEST_IMAGES, 'work.png') })
    await win.reload()
    await win.locator('.assistant').waitFor()
    console.log('RELOAD')
    const shot = async (page, name) => {
      if (process.env.MULEHANG_TEST_IMAGES)
        await page.screenshot({ path: path.join(process.env.MULEHANG_TEST_IMAGES, name + '.png') })
    }
    const card = win.locator('.row[aria-current=true]')
    await card.click()
    await win.locator('.row[aria-current=true] + .rowtools').waitFor()
    await win.mouse.move(600, 220)
    await win.locator('.row[aria-current=true] + .rowtools').waitFor({ state: 'hidden' })
    assert.equal(await win.locator('aside .search button').count(), 0)
    await card.click({ button: 'right' })
    await win.getByRole('menu').waitFor()
    await shot(win, 'menu')
    await win.getByRole('menuitem', { name: '置顶', exact: true }).click()
    await card.focus()
    await win.keyboard.press('Shift+F10')
    await win.getByRole('menuitem', { name: '取消置顶' }).click()
    await win.getByText('撤销整理').waitFor()
    const popup = app.waitForEvent('window', { timeout: 9000 })
    await win.locator('[title="设置"]').click()
    const prefs = await popup
    prefs.setDefaultTimeout(9000)
    await prefs.getByText('按项目排列').waitFor()
    assert.equal(await prefs.evaluate(() => typeof window.mulehang), 'undefined')
    await prefs.getByText('按项目排列').click()
    await win.locator('nav h3').waitFor()
    await shot(prefs, 'settings')
    await prefs.getByRole('switch').click()
    await win.locator('.work.compact').waitFor()
    await prefs.getByRole('switch').click()
    await win.locator('.work:not(.compact)').waitFor()
    await prefs.getByText('浅色', { exact: true }).click()
    await win.locator('.work.light').waitFor()
    await shot(win, 'day')
    await prefs.getByText('深色', { exact: true }).click()
    await win.locator('.work:not(.light)').waitFor()
    await prefs.getByText('最近使用').click()
    await win.locator('nav h3').waitFor({ state: 'hidden' })
    const closed = prefs.waitForEvent('close')
    // The native child may disappear before Chromium acknowledges keydown.
    await prefs.keyboard.press('Escape').catch((error) => {
      if (!prefs.isClosed()) throw error
    })
    await closed
    console.log('MENU, SETTINGS')
    await card.click({ button: 'right' })
    await win.getByRole('menuitem', { name: '释放会话' }).click()
    await win.waitForFunction(
      async () => Object.keys((await window.mulehang.restore()).live).length === 0,
    )
    await win.locator('.default-model').waitFor()
    assert.equal(await win.getByText('连接 Pi').count(), 0)
    await win.locator('.composer textarea').fill('有效期可以单独调整吗？')
    await win.locator('.composer textarea').press('Enter')
    await win.locator('.assistant').nth(1).waitFor()
    assert.deepEqual(await app.evaluate(() => globalThis.prompts), [])
    assert.equal((await workers()).length, 1)
    console.log('PASS automatic resume')
    await win.locator('.composer textarea').fill('draft A')
    await win.locator('button[title="新建会话"]').click()
    await win.waitForFunction(() => document.querySelectorAll('.row').length === 2)
    await win.locator('.composer textarea').fill('draft B')
    await win.locator('.row').filter({ hasText: '给缓存' }).first().click()
    await win.waitForFunction(() => document.querySelector('.composer textarea')?.value === 'draft A')
    await win.locator('.row[aria-current=true]').hover()
    await win.locator('.row[aria-current=true] + .rowtools').waitFor()
    await shot(win, 'hover')
    await win.locator('.row[aria-current=true] + .rowtools [title="Settle"]').click()
    await win.locator('button.shelf').click()
    await win.locator('.settled .row').click({ button: 'right' })
    const bounds = await win.locator('dialog.context').boundingBox()
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= win.viewportSize().height)
    await win.keyboard.press('End')
    assert.equal(await win.locator('dialog button:focus').textContent(), '释放会话')
    await win.keyboard.press('Escape')
    await win.locator('dialog.context').waitFor({ state: 'hidden' })
    await win.getByText('撤销整理').click()
    await win.locator('select[aria-label="权限模式"]').selectOption('readonly')
    await win.waitForFunction(
      () => document.querySelector('select[aria-label="权限模式"]')?.value === 'readonly',
    )
    await win.locator('select[aria-label="权限模式"]').selectOption('default')
    await win.waitForFunction(
      () => document.querySelector('select[aria-label="权限模式"]')?.value === 'default',
    )
    assert.equal(await win.locator('.composer textarea').inputValue(), 'draft A')
    console.log('SWITCH, SETTLE/UNDO, MODE')
    await win.locator('button[title="文件"]').click()
    await win.locator('[title="新建文件"]').click()
    await win.getByPlaceholder('输入相对文件名').fill('lib/例子.txt')
    await win.getByText('创建', { exact: true }).click()
    await win.locator('.editor textarea').fill('hello')
    await win.locator('[title="保存"]').click()
    await win.locator('[title="返回目录"]').click()
    assert.equal(fs.readFileSync(path.join(cwd, 'lib/例子.txt'), 'utf8'), 'hello')
    await win.getByText('test.txt', { exact: true }).first().click()
    await win.locator('.editor textarea').fill('second\n')
    await win.locator('[title="保存"]').click()
    await win.waitForTimeout(250)
    assert.equal(fs.readFileSync(path.join(cwd, 'test.txt'), 'utf8'), 'second\n')
    console.log('SAVE')
    fs.writeFileSync(path.join(cwd, 'test.txt'), 'from disk')
    await win.locator('.editor textarea').fill('unsaved draft')
    await win.locator('[title="保存"]').click()
    await win.locator('.compare').waitFor()
    assert.equal(await win.locator('.editor textarea').inputValue(), 'unsaved draft')
    assert.equal(fs.readFileSync(path.join(cwd, 'test.txt'), 'utf8'), 'from disk')
    console.log('CONFLICT')
    await win.locator('button[title="关闭面板"]').click()
    fs.writeFileSync(path.join(cwd, 'test.txt'), 'row one\nrow two\nrow three\n')
    await win.locator('button[title="变更"]').click()
    await win.locator('.patch .spread').filter({ hasText: 'test.txt' }).click()
    await win.locator('.hunks button.plus').first().click()
    await win
      .locator('.hunks button.plus')
      .nth(1)
      .click({ modifiers: ['Shift'] })
    await win.locator('.question textarea').fill('请核对')
    await win.getByText('加入对话草稿').click()
    await win.waitForFunction(() =>
      document.querySelector('.composer textarea')?.value.includes('请核对'),
    )
    assert.match(
      await win.locator('.composer textarea').inputValue(),
      /draft A[\s\S]+新行1–2 · row one\nrow two\n请核对/,
    )
    console.log('REVIEW')
    await win.locator('button[title="关闭面板"]').click()
    await win.locator('button[title="终端"]').click()
    await win.getByText('新终端').click()
    await win.locator('.xterm').waitFor()
    await win.keyboard.type(
      process.platform === 'win32' ? 'Write-Output (4921 + 361)' : 'echo $((4921 + 361))',
    )
    await win.keyboard.press('Enter')
    await win.waitForFunction(async () =>
      Object.values((await window.mulehang.restore()).terms)
        .flat()[0]
        ?.text.includes('5282'),
    )
    const terms = await win.evaluate(async () =>
      Object.values((await window.mulehang.restore()).terms).flat(),
    )
    console.log('PTY', terms.length)
    assert.ok(terms[0].text.includes('5282'))
    if (process.env.MULEHANG_TEST_IMAGES)
      await win.screenshot({ path: path.join(process.env.MULEHANG_TEST_IMAGES, 'term.png') })
    console.log('PASS desktop')
    if (process.env.MULEHANG_TEST_SCALE === '1') {
      const started = Date.now()
      for (let n = 3; n <= 5; n++) {
        await win.locator('button[title="新建会话"]').click()
        await win.waitForFunction((n) => document.querySelectorAll('.row').length === n, n)
        if (n === 3 || n === 5) {
          const metrics = await app.evaluate(({ app }) =>
            app
              .getAppMetrics()
              .filter((m) => m.name?.startsWith('Pi · '))
              .map((m) => m.memory.workingSetSize),
          )
          console.log('SESSIONS', n, 'elapsed(ms)', Date.now() - started, 'worker RSS(KiB)', metrics)
        }
      }
      const pid = (await workers())[0]?.pid
      if (!pid) throw Error('worker missing')
      process.kill(pid, 'SIGKILL')
      await win.waitForFunction(
        async () => Object.keys((await window.mulehang.restore()).live).length === 4,
      )
      await win.waitForFunction(async () =>
        Object.values((await window.mulehang.restore()).live).every(
          (l) => l.stage === '就绪' || l.stage === '已完成',
        ),
      )
      console.log('PASS worker crash isolation')
    }
    const child = app.process()
    await app.close()
    app = undefined
    assert.ok(child.exitCode != null || child.signalCode != null)
    // Only after the actual desktop has exited can the CLI take over its session.
    const dir = path.join(home, 'sessions')
    const sessions = fs
      .readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.jsonl'))
    const saved = sessions.filter((file) =>
      fs.readFileSync(path.join(dir, file), 'utf8').includes('给缓存加上'),
    )
    assert.equal(saved.length, 1)
    const cli = path.resolve(
      __dirname,
      '../node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js',
    )
    const output = require('node:child_process').execFileSync(
      process.execPath,
      [
        cli,
        '--mode',
        'rpc',
        '--session',
        path.join(dir, saved[0]),
        '--no-extensions',
        '--no-skills',
        '--no-themes',
        '--no-prompt-templates',
      ],
      {
        input: JSON.stringify({ type: 'get_messages', id: 'verify' }) + '\n',
        env,
        cwd,
        encoding: 'utf8',
        timeout: 20000,
      },
    )
    const reply = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .find((r) => r.id === 'verify')
    assert.ok(reply?.success)
    assert.deepEqual(
      reply.data.messages.map((m) => m.role),
      ['system', 'user', 'assistant', 'user', 'assistant'],
    )
    assert.ok(
      JSON.stringify(reply.data.messages[1].content).includes('给缓存加上 TTL 支持，默认五分钟。'),
    )
    assert.ok(JSON.stringify(reply.data.messages[2].content).includes('缓存现在支持'))
    console.log('PASS CLI readback after desktop exit')
    // Exercise a genuinely cold start, with only Pi's trust decision and JSONL on disk.
    fs.writeFileSync(path.join(home, 'trust.json'), JSON.stringify({ [fs.realpathSync(cwd)]: true }))
    seedHistory(dir)
    await launch()
    await win.locator('.row').filter({ hasText: '给缓存' }).first().click()
    await win.locator('.assistant').nth(1).waitFor()
    assert.equal((await workers()).length, 0)
    await win.locator('.composer textarea').fill('重启后继续')
    await win.locator('.composer textarea').press('Enter')
    await win.locator('.assistant').nth(2).waitFor()
    assert.equal((await workers()).length, 1)
    assert.deepEqual(await app.evaluate(() => globalThis.prompts), [])
    console.log('PASS cold restart with Pi CLI trust')
    await win.locator('.row[aria-current=true]').click({ button: 'right' })
    await win.getByRole('menuitem', { name: '重命名' }).click()
    await win.getByLabel('会话名称').fill('调整缓存过期策略')
    await win.getByLabel('会话名称').press('Enter')
    await win.locator('.row b').filter({ hasText: '调整缓存过期策略' }).waitFor()
    await win.locator('.row[aria-current=true]:enabled').waitFor()
    console.log('PASS rename from context menu')
    await win.locator('.row').filter({ hasText: '离线编辑' }).click()
    await win.locator('.activity button').first().waitFor()
    await win.mouse.move(900, 90)
    await shot(win, 'workspace')
    await win.locator('.activity button').first().click()
    assert.equal(await win.locator('.tooltitle').count(), 3)
    assert.ok(!(await win.locator('body').innerText()).includes('private tool result'))
    await shot(win, 'activity')
    await win.getByTitle('筛选会话').click()
    await win.locator('.filters').getByText('已置顶').click()
    assert.equal(await win.locator('.row').count(), 0)
    await win.getByTitle('筛选会话').click()
    await win.locator('.filters').getByText('全部').click()
    await win.getByTitle('收起侧栏').click()
    await win.getByTitle('展开侧栏').click()
    await win.getByTitle('切换侧面板').click()
    await win.locator('.surfaces').waitFor()
    await shot(win, 'surfaces')
    await win.keyboard.press('Escape')
    await win.setViewportSize({ width: 800, height: 600 })
    await win.locator('.inspector').waitFor({ state: 'hidden' })
    await win.locator('button[title="项目操作"]').click()
    await win.locator('.inspector.floating').waitFor()
    await win.keyboard.press('Escape')
    await win.locator('.inspector').waitFor({ state: 'hidden' })
    assert.equal(await win.evaluate(() => document.documentElement.scrollWidth), 800)
    const resources = app.waitForEvent('window', { timeout: 9000 })
    await win.getByTitle('模型与资源').click()
    const popupResources = await resources
    await popupResources.locator('section h2').filter({ hasText: '模型与资源' }).waitFor()
    await popupResources.close()
    console.log('PASS project filters, activity, panel switcher, narrow layout and resources')
  } catch (e) {
    console.error(e.stack?.slice(0, 1600))
    if (win)
      console.log(
        (
          await win
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(0, 700),
      )
    process.exitCode = 1
  } finally {
    if (app) {
      const child = app.process()
      await app.close()
      assert.ok(child.exitCode != null || child.signalCode != null)
    }
    server.closeAllConnections()
    server.close()
    fs.rmSync(home, { force: true, recursive: true })
  }
})()

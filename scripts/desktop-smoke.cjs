const { _electron } = require('playwright')
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'mule-desktop-'))
const cwd = path.join(home, 'atlas-api')
fs.mkdirSync(cwd)
require('node:child_process').execFileSync('git', ['init', '-q', cwd])
fs.writeFileSync(path.join(cwd, 'test.txt'), 'first\n')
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
      content:
        '缓存现在支持 **TTL**。\n\n- 默认有效期为 5 分钟\n- 过期的条目在读取时清除\n\n可通过参数 \u0060ttl\u0060 调整有效期。',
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
      dialog.showMessageBox = async () => ({ response: 1 })
    }, cwd)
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
    await win.locator('.composer textarea').fill('draft A')
    await win.locator('button[title="新建会话"]').click()
    await win.waitForFunction(() => document.querySelectorAll('.row').length === 2)
    await win.locator('.composer textarea').fill('draft B')
    await win.locator('.row').filter({ hasText: '给缓存' }).first().click()
    await win.waitForFunction(() => document.querySelector('.composer textarea')?.value === 'draft A')
    await win.locator('.row[aria-current=true]').hover()
    await win.locator('.row[aria-current=true] + .rowtools [title="Settle"]').click()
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
      ['system', 'user', 'assistant'],
    )
    assert.ok(JSON.stringify(reply.data.messages[1].content).includes('给缓存加上 TTL 支持，默认五分钟。'))
    assert.ok(JSON.stringify(reply.data.messages[2].content).includes('缓存现在支持'))
    console.log('PASS CLI readback after desktop exit')
  } catch (e) {
    console.error(e.message?.slice(0, 1600))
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

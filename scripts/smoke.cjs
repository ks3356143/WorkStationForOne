const { app, BrowserWindow, ipcMain } = require('electron')
const { createServer } = require('node:http')
const { join } = require('node:path')
const {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} = require('node:fs')
const { tmpdir } = require('node:os')
const summarizeChecks = require('./lib/smoke-summary.cjs')

// 冒烟跑真实主进程：SQLite、preload 与 IPC 全部走生产路径。
// 数据库、Chromium 存储与单实例锁都隔离到临时目录，避免污染真实工作站。
// 退出时 Chromium 仍持有缓存句柄，当次目录删不干净；改为启动时清理一小时前的残留。
function pruneStaleDirs() {
  const base = tmpdir()
  for (const name of readdirSync(base)) {
    if (!name.startsWith('ws-smoke-')) continue
    const path = join(base, name)
    try {
      if (Date.now() - statSync(path).mtimeMs < 60 * 60 * 1000) continue
      rmSync(path, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 })
    } catch {
      // 被其他进程占用时留到下次启动再清。
    }
  }
}

pruneStaleDirs()

const dataDir = mkdtempSync(join(tmpdir(), 'ws-smoke-'))
const userDir = join(dataDir, 'user')
const sessionDir = join(dataDir, 'session')
const agentWorkspace = join(dataDir, 'workspace')
const stubMcpServer = join(__dirname, 'stub-mcp-server.cjs')
const localSkillDir = join(dataDir, 'local-skill')
const sessionScanRoot = join(dataDir, 'home')
mkdirSync(userDir, { recursive: true })
mkdirSync(sessionDir, { recursive: true })
mkdirSync(agentWorkspace, { recursive: true })
mkdirSync(join(agentWorkspace, 'src'), { recursive: true })
writeFileSync(join(agentWorkspace, 'smoke-note.txt'), 'workspace smoke preview')
writeFileSync(join(agentWorkspace, 'src', 'main.ts'), 'const smoke = true')
writeFileSync(join(agentWorkspace, 'checkpoint.txt'), '原始内容')
writeFileSync(join(agentWorkspace, 'data.csv'), '名称,数量\n苹果,3\n香蕉,5\n')
mkdirSync(localSkillDir, { recursive: true })
writeFileSync(
  join(localSkillDir, 'SKILL.md'),
  '---\nname: local-skill\ndescription: local smoke skill\n---\nLocal smoke skill body.\n'
)
process.env.WS_PICK_SKILL = localSkillDir

// 更新横幅用：一个本地插件源，清单里 demo-skill 的版本高于已装版本，
// 这样启动检查能产出真实候选，横幅的「全部更新」才可点。
const updateSourceDir = join(dataDir, 'update-source')
mkdirSync(join(updateSourceDir, '.claude-plugin'), { recursive: true })
mkdirSync(join(updateSourceDir, 'plugins', 'demo-skill', '.claude-plugin'), { recursive: true })
writeFileSync(
  join(updateSourceDir, '.claude-plugin', 'marketplace.json'),
  JSON.stringify({
    name: 'wsfo-official',
    owner: { name: 'smoke' },
    plugins: [{ name: 'demo-skill', source: './plugins/demo-skill', description: 'Demo skill' }]
  })
)
writeFileSync(
  join(updateSourceDir, 'plugins', 'demo-skill', '.claude-plugin', 'plugin.json'),
  JSON.stringify({ name: 'demo-skill', version: '1.2.0', description: 'Demo skill' })
)
process.env.WS_SMOKE_UPDATE_SOURCE = updateSourceDir

// 专家市场用：一个本地子代理 Markdown 源，供添加源 / 浏览 / 导入断言
const expertSourceDir = join(dataDir, 'expert-source')
mkdirSync(expertSourceDir, { recursive: true })
writeFileSync(
  join(expertSourceDir, 'reviewer.md'),
  '---\nname: smoke-reviewer\ndescription: 冒烟代码审查专家\nmcp: [context7]\n---\n你是冒烟代码审查专家。\n'
)
writeFileSync(join(expertSourceDir, 'not-an-expert.md'), '没有 frontmatter 的普通文档\n')

// 本机会话扫描只读指向临时 home，绝不读取真实的 ~/.claude 或 ~/.codex
const claudeScanDir = join(sessionScanRoot, '.claude', 'projects', '-smoke-workspace')
const codexScanDir = join(sessionScanRoot, '.codex', 'sessions', '2026', '10', '30')
mkdirSync(claudeScanDir, { recursive: true })
mkdirSync(codexScanDir, { recursive: true })
// 插件导入扫描也读这个临时 home：给两个 Agent 各放一份最小配置
const scanClaudePlugins = join(sessionScanRoot, '.claude', 'plugins')
mkdirSync(join(scanClaudePlugins, 'cache', 'smoke-market', 'smoke-plugin', '1.0.0'), {
  recursive: true
})
writeFileSync(
  join(scanClaudePlugins, 'known_marketplaces.json'),
  JSON.stringify({
    'smoke-market': { source: { source: 'github', repo: 'smoke/plugins' } }
  })
)
writeFileSync(
  join(scanClaudePlugins, 'installed_plugins.json'),
  JSON.stringify({
    version: 2,
    plugins: {
      'smoke-plugin@smoke-market': [
        {
          scope: 'user',
          installPath: join(scanClaudePlugins, 'cache', 'smoke-market', 'smoke-plugin', '1.0.0'),
          version: '1.0.0'
        }
      ]
    }
  })
)
mkdirSync(join(sessionScanRoot, '.codex'), { recursive: true })
writeFileSync(
  join(sessionScanRoot, '.codex', 'config.toml'),
  [
    '[marketplaces.smoke-market]',
    'source_type = "git"',
    'source = "https://github.com/smoke/plugins.git"',
    '',
    '[plugins."smoke-plugin@smoke-market"]',
    'enabled = true',
    ''
  ].join('\n')
)
writeFileSync(
  join(claudeScanDir, 'smoke-claude-import.jsonl'),
  [
    JSON.stringify({
      type: 'user',
      cwd: agentWorkspace,
      timestamp: '2026-10-30T09:00:00.000Z',
      message: { content: '导入 Claude 冒烟会话' }
    }),
    JSON.stringify({
      type: 'assistant',
      cwd: agentWorkspace,
      timestamp: '2026-10-30T09:01:00.000Z',
      message: {
        role: 'assistant',
        content: [
          { type: 'text', text: '先读一下文件。' },
          {
            type: 'tool_use',
            id: 'tool-1',
            name: 'Read',
            input: { file_path: 'smoke-note.txt' }
          }
        ]
      }
    }),
    JSON.stringify({
      type: 'user',
      cwd: agentWorkspace,
      timestamp: '2026-10-30T09:02:00.000Z',
      message: {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'ok' }]
      },
      toolUseResult: {}
    }),
    JSON.stringify({ type: 'summary', summary: 'Claude 冒烟会话' })
  ].join('\n')
)
writeFileSync(
  join(codexScanDir, 'rollout-smoke-import.jsonl'),
  [
    JSON.stringify({
      type: 'session_meta',
      payload: { session_id: 'smoke-codex-import', cwd: agentWorkspace }
    }),
    JSON.stringify({
      type: 'response_item',
      payload: {
        role: 'user',
        content: [{ type: 'input_text', text: '导入 Codex 冒烟会话' }]
      }
    })
  ].join('\n')
)
process.env.WS_SESSION_SCAN_ROOT = sessionScanRoot
app.setPath('userData', userDir)
app.setPath('sessionData', sessionDir)
process.env.WS_DATA_DIR = join(dataDir, 'db')
// 原生目录选择器在自动化里跳过，但仍由主进程走同一套目录校验。
process.env.WS_PICK_WORKSPACE = agentWorkspace
process.env.WS_EXPORT_PATH = join(dataDir, 'session-export.md')
// Agent 走 stub CLI：验证真实 IPC → 子进程 → 渲染整条链路，但不调用模型、不消耗额度
process.env.WS_AGENT_CLI = join(__dirname, 'stub-agent.cjs')
process.env.WS_CODEX_CLI = join(__dirname, 'stub-codex.cjs')
// 插件市场操作单独走 stub，避免冒烟访问真实市场或写用户 ~/.claude
process.env.WS_CLAUDE_PLUGIN_CLI = join(__dirname, 'stub-plugin-cli.cjs')
// 不抢 Cherry Studio 等外部应用的 Ctrl+Alt+Space
process.env.WS_DISABLE_CAPTURE_SHORTCUT = '1'
// 提醒轮询调快，并把命中记录写到文件，供主进程侧断言
const reminderLog = join(dataDir, 'reminders.log')
process.env.WS_REMINDER_TICK_MS = '400'
process.env.WS_REMINDER_LOG = reminderLog
// 后台审批通知：冒烟不弹原生 toast，只记录触发；真实焦点判断由单测覆盖
const attentionLog = join(dataDir, 'attention.log')
process.env.WS_ATTENTION_LOG = attentionLog
process.env.WS_ATTENTION_FORCE = '1'
// 插件导入扫描用临时 home，绝不读用户真实的 ~/.claude 或 ~/.codex
process.env.WS_PLUGIN_SCAN_ROOT = sessionScanRoot

// Provider 测试连接的本地探针：只验证请求路径、鉴权头与结果映射，不访问外网。
let providerProbeUrl = ''
let mcpProbeUrl = ''
const listenEphemeralProbe = (server, label, assignUrl) =>
  new Promise((resolve, reject) => {
    server.once('error', (error) => {
      console.error(`[smoke] ${label} 探针服务失败`, error)
      reject(error)
    })
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address.port !== 'number') {
        reject(new Error(`${label} probe did not bind an ephemeral port`))
        return
      }
      assignUrl(`http://127.0.0.1:${address.port}`)
      resolve(address.port)
    })
  })
const providerProbe = createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/anthropic-tutor/v1/messages') {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      let system = ''
      try {
        system = String(JSON.parse(body)?.system ?? '')
      } catch {
        system = ''
      }
      const authOk = req.headers.authorization === 'Bearer tutor-smoke-key'
      let userText = ''
      try {
        userText = JSON.stringify(JSON.parse(body)?.messages ?? [])
      } catch {
        userText = ''
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          content: [
            {
              type: 'text',
              text: userText.includes('出练习卡')
                ? '练习如下：\n问：什么是机会成本？\n答：放弃的其他选择中价值最高的一项。'
                : '学习辅导冒烟回复：' +
                  (authOk ? '鉴权通过，' : '鉴权失败，') +
                  (system.includes('参考卡片') ? '已收到卡片上下文。' : '未收到卡片上下文。')
            }
          ]
        })
      )
    })
    return
  }
  if (req.method === 'POST' && req.url === '/responses') {
    let body = ''
    req.setEncoding('utf8')
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      let model = ''
      try {
        model = JSON.parse(body)?.model ?? ''
      } catch {
        model = ''
      }
      if (model === 'missing-model') {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Model Not Exist' } }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ object: 'response', output_text: 'OK' }))
    })
    return
  }
  req.resume()
  if (req.method === 'GET' && req.url === '/models') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ data: [{ id: 'smoke-model-a' }, { id: 'smoke-model-b' }] }))
    return
  }
  res.writeHead(404, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ error: { message: 'probe endpoint not found' } }))
})
const providerProbeReady = listenEphemeralProbe(providerProbe, 'Provider', (url) => {
  providerProbeUrl = url
})
providerProbeReady.catch(() => {})

// HTTP 外部 MCP 探针：走真实的 Streamable HTTP initialize / tools/list，并校验加密请求头解密后的透传。
const mcpHttpRequests = []
const mcpHttpProbe = createServer((req, res) => {
  let body = ''
  req.setEncoding('utf8')
  req.on('data', (chunk) => {
    body += chunk
  })
  req.on('end', () => {
    let message = null
    try {
      message = JSON.parse(body)
    } catch {
      message = null
    }
    if (req.method !== 'POST' || req.url !== '/mcp') {
      res.writeHead(404, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'not found' } }))
      return
    }
    if (req.headers['x-smoke-key'] !== 'smoke-secret') {
      res.writeHead(401, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: { message: 'missing smoke key' } }))
      return
    }
    mcpHttpRequests.push({
      method: message?.method ?? '',
      session: req.headers['mcp-session-id'] ?? ''
    })
    if (message?.method === 'notifications/initialized') {
      res.writeHead(202)
      res.end()
      return
    }
    if (message?.method === 'initialize') {
      res.writeHead(200, {
        'content-type': 'application/json',
        'mcp-session-id': 'smoke-http-session'
      })
      res.end(
        JSON.stringify({
          jsonrpc: '2.0',
          id: message.id,
          result: {
            protocolVersion: message.params?.protocolVersion ?? '2025-06-18',
            capabilities: { tools: {} },
            serverInfo: { name: 'smoke-http-mcp', version: '1.0.0' }
          }
        })
      )
      return
    }
    if (message?.method === 'tools/list') {
      // SSE 分支：真实 Streamable HTTP 服务器常以 text/event-stream 返回。
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end(
        `event: message\ndata: ${JSON.stringify({
          jsonrpc: '2.0',
          id: message.id,
          result: {
            tools: [
              {
                name: 'http_echo',
                description: 'HTTP echo',
                inputSchema: { type: 'object' },
                annotations: { readOnlyHint: true, destructiveHint: false }
              },
              {
                name: 'http_write',
                description: 'HTTP write tool',
                inputSchema: { type: 'object' },
                annotations: { readOnlyHint: false, destructiveHint: false }
              }
            ]
          }
        })}\n\n`
      )
      return
    }
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: message?.id ?? null,
        error: { code: -32601, message: 'unsupported method' }
      })
    )
  })
})
const mcpHttpProbeReady = listenEphemeralProbe(mcpHttpProbe, 'HTTP MCP', (url) => {
  mcpProbeUrl = url
})
mcpHttpProbeReady.catch(() => {})

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
async function waitUntil(fn, timeout = 5000, interval = 100) {
  const started = Date.now()
  while (Date.now() - started < timeout) {
    try {
      const value = await fn()
      if (value) return value
    } catch {}
    await sleep(interval)
  }
  return false
}

const consoleErrors = []
const contextShot = process.env.WS_SMOKE_CONTEXT_SHOT?.trim()
const checkpointShot = process.env.WS_SMOKE_CHECKPOINT_SHOT?.trim()
const threadShot = process.env.WS_SMOKE_THREAD_SHOT?.trim()
const errorShot = process.env.WS_SMOKE_ERROR_SHOT?.trim()
const toolsShot = process.env.WS_SMOKE_TOOLS_SHOT?.trim()
const toolsShot2 = process.env.WS_SMOKE_TOOLS_SHOT2?.trim()
const toolsTheme = process.env.WS_SMOKE_TOOLS_THEME?.trim()
const recShot = process.env.WS_SMOKE_REC_SHOT?.trim()
const reviewShot = process.env.WS_SMOKE_REVIEW_SHOT?.trim()
const reviewSize = process.env.WS_SMOKE_REVIEW_SIZE?.trim()
const reviewTheme = process.env.WS_SMOKE_REVIEW_THEME?.trim()
const turnShot = process.env.WS_SMOKE_TURN_SHOT?.trim()
const turnSize = process.env.WS_SMOKE_TURN_SIZE?.trim()
const turnTheme = process.env.WS_SMOKE_TURN_THEME?.trim()
const weeklyShot = process.env.WS_SMOKE_WEEKLY_SHOT?.trim()
const weeklySize = process.env.WS_SMOKE_WEEKLY_SIZE?.trim()
const weeklyTheme = process.env.WS_SMOKE_WEEKLY_THEME?.trim()
const triageShot = process.env.WS_SMOKE_TRIAGE_SHOT?.trim()
const triageSize = process.env.WS_SMOKE_TRIAGE_SIZE?.trim()
const triageTheme = process.env.WS_SMOKE_TRIAGE_THEME?.trim()
const habitStatsShot = process.env.WS_SMOKE_HABIT_SHOT?.trim()
const habitStatsSize = process.env.WS_SMOKE_HABIT_SIZE?.trim()
const habitStatsTheme = process.env.WS_SMOKE_HABIT_THEME?.trim()
// 工具面截图可指定窗口尺寸（如 1180x720），用于最小尺寸检查
const toolsSize = (process.env.WS_SMOKE_TOOLS_SIZE?.trim() ?? '')
  .split('x')
  .map((value) => Number.parseInt(value, 10))
const uiSize = process.env.WS_SMOKE_UI_SIZE?.trim() ?? '1440x900'
const [uiWidth, uiHeight] = uiSize.split('x').map((value) => Number.parseInt(value, 10))
let win = null

app.on('browser-window-created', (_event, created) => {
  // 生产窗口默认允许节流；冒烟要按真实时间等待动画与 IPC 回包。
  created.webContents.setBackgroundThrottling(false)
  created.webContents.on('console-message', (event) => {
    if (event.level === 'error') {
      consoleErrors.push(`${event.message} (${event.sourceId}:${event.lineNumber})`)
    }
    if (contextShot && String(event.message ?? '').includes('SMOKE_CONTEXT_SHOT')) {
      void created.webContents
        .capturePage()
        .then((image) => writeFileSync(contextShot, image.toPNG()))
        .catch(() => {})
    }
    if (checkpointShot && String(event.message ?? '').includes('SMOKE_CHECKPOINT_SHOT')) {
      void created.webContents
        .capturePage()
        .then((image) => writeFileSync(checkpointShot, image.toPNG()))
        .catch(() => {})
    }
    if (threadShot && String(event.message ?? '').includes('SMOKE_THREAD_SHOT')) {
      void created.webContents
        .capturePage()
        .then((image) => writeFileSync(threadShot, image.toPNG()))
        .catch(() => {})
    }
    if (errorShot && String(event.message ?? '').includes('SMOKE_ERROR_SHOT')) {
      void created.webContents
        .capturePage()
        .then((image) => writeFileSync(errorShot, image.toPNG()))
        .catch(() => {})
    }
    if (toolsShot2 && String(event.message ?? '').includes('SMOKE_TOOLS_SHOT2')) {
      void created.webContents
        .capturePage()
        .then((image) => writeFileSync(toolsShot2, image.toPNG()))
        .catch(() => {})
    }
    if (recShot && String(event.message ?? '').includes('SMOKE_REC_SHOT')) {
      void created.webContents
        .capturePage()
        .then((image) => writeFileSync(recShot, image.toPNG()))
        .catch(() => {})
    }
    if (reviewShot && String(event.message ?? '').includes('SMOKE_REVIEW_SHOT')) {
      if (reviewSize) {
        const [shotWidth, shotHeight] = reviewSize.split('x').map(Number)
        if (shotWidth >= 1180 && shotHeight >= 720) {
          created.setContentSize(shotWidth, shotHeight)
        }
      }
      setTimeout(() => {
        void created.webContents
          .capturePage()
          .then((image) => writeFileSync(reviewShot, image.toPNG()))
          .catch(() => {})
      }, 900)
    }
    if (turnShot && String(event.message ?? '').includes('SMOKE_TURN_SHOT')) {
      if (turnSize) {
        const [shotWidth, shotHeight] = turnSize.split('x').map(Number)
        if (shotWidth >= 1180 && shotHeight >= 720) {
          created.setContentSize(shotWidth, shotHeight)
        }
      }
      setTimeout(() => {
        void created.webContents
          .capturePage()
          .then((image) => writeFileSync(turnShot, image.toPNG()))
          .catch(() => {})
      }, 900)
    }
    if (weeklyShot && String(event.message ?? '').includes('SMOKE_WEEKLY_SHOT')) {
      if (weeklySize) {
        const [shotWidth, shotHeight] = weeklySize.split('x').map(Number)
        if (shotWidth >= 1180 && shotHeight >= 720) {
          created.setContentSize(shotWidth, shotHeight)
        }
      }
      setTimeout(() => {
        void created.webContents
          .capturePage()
          .then((image) => writeFileSync(weeklyShot, image.toPNG()))
          .catch(() => {})
      }, 900)
    }
    if (triageShot && String(event.message ?? '').includes('SMOKE_TRIAGE_SHOT')) {
      if (triageSize) {
        const [shotWidth, shotHeight] = triageSize.split('x').map(Number)
        if (shotWidth >= 1180 && shotHeight >= 720) {
          created.setContentSize(shotWidth, shotHeight)
        }
      }
      setTimeout(() => {
        void created.webContents
          .capturePage()
          .then((image) => writeFileSync(triageShot, image.toPNG()))
          .catch(() => {})
      }, 900)
    }
    if (habitStatsShot && String(event.message ?? '').includes('SMOKE_HABIT_SHOT')) {
      if (habitStatsSize) {
        const [shotWidth, shotHeight] = habitStatsSize.split('x').map(Number)
        if (shotWidth >= 1180 && shotHeight >= 720) {
          created.setContentSize(shotWidth, shotHeight)
        }
      }
      setTimeout(() => {
        void created.webContents
          .capturePage()
          .then((image) => writeFileSync(habitStatsShot, image.toPNG()))
          .catch(() => {})
      }, 900)
    }
    if (
      toolsShot &&
      // SHOT2 的文本包含 SHOT，必须互斥判断，否则第一张会被拍两次
      !String(event.message ?? '').includes('SMOKE_TOOLS_SHOT2') &&
      String(event.message ?? '').includes('SMOKE_TOOLS_SHOT')
    ) {
      const [shotWidth, shotHeight] = toolsSize
      if (shotWidth >= 1180 && shotHeight >= 720) {
        created.setContentSize(shotWidth, shotHeight)
      }
      setTimeout(
        () => {
          void created.webContents
            .capturePage()
            .then((image) => writeFileSync(toolsShot, image.toPNG()))
            .catch(() => {})
        },
        shotWidth ? 900 : 0
      )
    }
  })
  if (!win) {
    win = created
    if (uiWidth >= 1180 && uiHeight >= 720) created.setContentSize(uiWidth, uiHeight)
  }
})

// 加载真实入口：单实例锁、数据库、IPC 与 preload 都由它建立。
require('../out/main/index.js')

async function waitForWindow(timeout = 20_000) {
  const started = Date.now()
  while (!win && Date.now() - started < timeout) await sleep(100)
  if (!win) throw new Error('主窗口未创建：确认 out/ 已构建，且没有实例占用同一 userData')
  return win
}

async function run() {
  await Promise.all([providerProbeReady, mcpHttpProbeReady])
  await waitForWindow()
  const backupDir = join(process.env.WS_DATA_DIR, 'backups')
  mkdirSync(backupDir, { recursive: true })
  writeFileSync(join(backupDir, 'workstation-99999999-999999.db'), 'not a database')
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve))
  }
  // 测试不抢前台：窗口保持渲染但完全透明、不进任务栏、不激活。
  win.setSkipTaskbar(true)
  win.setOpacity(0)
  win.showInactive()
  await waitUntil(
    () =>
      win.webContents.executeJavaScript(
        `document.readyState === 'complete' && document.querySelectorAll('.w1-navitem').length >= 5`
      ),
    15_000
  )

  await win.webContents.executeJavaScript(
    `window.__WS_MCP_STUB__ = ${JSON.stringify(stubMcpServer)}; window.__WS_AGENT_WORKSPACE__ = ${JSON.stringify(agentWorkspace)}; window.__WS_UPDATE_SOURCE__ = ${JSON.stringify(updateSourceDir)}; window.__WS_SMOKE_SHOT__ = ${Boolean(contextShot)}; window.__WS_SMOKE_CHECKPOINT_SHOT__ = ${Boolean(checkpointShot)}; window.__WS_SMOKE_ERROR_SHOT__ = ${Boolean(errorShot)}; window.__WS_SMOKE_TOOLS_SHOT__ = ${Boolean(toolsShot)}; window.__WS_SMOKE_TOOLS_SHOT2__ = ${Boolean(toolsShot2)}; window.__WS_SMOKE_TOOLS_THEME__ = ${JSON.stringify(toolsTheme ?? '')}; window.__WS_SMOKE_REC_SHOT__ = ${Boolean(recShot)}; window.__WS_SMOKE_REVIEW_SHOT__ = ${Boolean(reviewShot)}; window.__WS_SMOKE_REVIEW_THEME__ = ${JSON.stringify(reviewTheme ?? '')}; window.__WS_SMOKE_TURN_SHOT__ = ${Boolean(turnShot)}; window.__WS_SMOKE_TURN_THEME__ = ${JSON.stringify(turnTheme ?? '')}; window.__WS_SMOKE_WEEKLY_SHOT__ = ${Boolean(weeklyShot)}; window.__WS_SMOKE_WEEKLY_THEME__ = ${JSON.stringify(weeklyTheme ?? '')}; window.__WS_SMOKE_TRIAGE_SHOT__ = ${Boolean(triageShot)}; window.__WS_SMOKE_TRIAGE_THEME__ = ${JSON.stringify(triageTheme ?? '')}; window.__WS_SMOKE_HABIT_SHOT__ = ${Boolean(habitStatsShot)}; window.__WS_SMOKE_HABIT_THEME__ = ${JSON.stringify(habitStatsTheme ?? '')}; window.__WS_SMOKE_FORCE_MONDAY__ = ${process.env.WS_SMOKE_FORCE_MONDAY === '1'}; window.__WS_SMOKE_UI_SIZE__ = ${JSON.stringify(uiSize)}; window.__WS_PROVIDER_PROBE_URL__ = ${JSON.stringify(providerProbeUrl)}; window.__WS_MCP_PROBE_URL__ = ${JSON.stringify(mcpProbeUrl)}`
  )
  // Injected as a template literal: regex backslashes need double escaping.
  let results
  try {
    results = await win.webContents.executeJavaScript(
      [
        require('./smoke/01-shell.cjs'),
        require('./smoke/02-tasks-core.cjs'),
        require('./smoke/03-reminders-today.cjs'),
        require('./smoke/04-tasks-month.cjs'),
        require('./smoke/05-agent-core.cjs'),
        require('./smoke/06-agent-sessions.cjs'),
        require('./smoke/07-today-subtasks.cjs'),
        require('./smoke/08-settings.cjs'),
        require('./smoke/09-agent-codex.cjs'),
        require('./smoke/10-capability-plugins.cjs'),
        require('./smoke/11-capability-tools.cjs'),
        require('./smoke/12-tool-surface.cjs'),
        require('./smoke/13-mood-focus-calc.cjs'),
        require('./smoke/14-notes.cjs'),
        require('./smoke/15-learning.cjs'),
        require('./smoke/16-shortcuts-errors.cjs'),
        require('./smoke/17-effects-daily.cjs')
      ].join('\n')
    )
  } catch (error) {
    console.error(`[smoke] renderer script failed: ${error}`)
    const snapshot = await win.webContents
      .executeJavaScript(
        '({ progress: window.__smokeProgress ?? [], root: document.getElementById("root")?.textContent?.slice(0, 120) ?? null, scripts: [...document.scripts].map((s) => s.src) })'
      )
      .catch((snapshotError) => String(snapshotError))
    console.error(JSON.stringify({ consoleErrors, snapshot }, null, 2))
    fail()
    return
  }

  results.checks.push(...(await runCaptureChecks(win)))
  results.checks.push({
    name: 'HTTP 外部 MCP 请求头解密后透传',
    ok: mcpHttpRequests.some(
      (item) => item.method === 'tools/list' && item.session === 'smoke-http-session'
    ),
    detail: JSON.stringify(mcpHttpRequests.slice(0, 8))
  })

  // 主进程侧的证据：这一轮 UI 操作必须真的落进 SQLite。
  const dbFile = join(dataDir, 'db', 'workstation.db')
  let dbStats = null
  try {
    const { DatabaseSync } = require('node:sqlite')
    const db = new DatabaseSync(dbFile, { readOnly: true })
    const count = (sql) => Number(db.prepare(sql).get().n)
    dbStats = {
      tasks: count('SELECT COUNT(*) AS n FROM tasks WHERE deleted_at IS NULL'),
      notes: count('SELECT COUNT(*) AS n FROM notes'),
      learning: count('SELECT COUNT(*) AS n FROM learning_items'),
      reviews: count('SELECT COUNT(*) AS n FROM learning_reviews'),
      links: count('SELECT COUNT(*) AS n FROM note_links'),
      fsrs: count('SELECT COUNT(*) AS n FROM learning_items WHERE stability IS NOT NULL'),
      agentSessions: count('SELECT COUNT(*) AS n FROM agent_sessions'),
      agentMessages: count('SELECT COUNT(*) AS n FROM agent_messages'),
      importedMessages: count("SELECT COUNT(*) AS n FROM agent_messages WHERE origin = 'import'"),
      importedTools: count(
        "SELECT COUNT(*) AS n FROM agent_messages WHERE origin = 'import' AND tools_json IS NOT NULL"
      ),
      agentResume: count('SELECT COUNT(*) AS n FROM agent_sessions WHERE resume_id IS NOT NULL'),
      codexSessions: count("SELECT COUNT(*) AS n FROM agent_sessions WHERE agent = 'codex'"),
      codexResume: count(
        "SELECT COUNT(*) AS n FROM agent_sessions WHERE agent = 'codex' AND resume_id IS NOT NULL"
      ),
      agentWorkspaces: count("SELECT COUNT(*) AS n FROM agent_sessions WHERE workspace <> ''"),
      agentRuns: count('SELECT COUNT(*) AS n FROM agent_runs'),
      toolCallsObserved: count(
        "SELECT COUNT(*) AS n FROM agent_tool_calls WHERE decision = 'observed'"
      ),
      toolCallsApproval: count(
        "SELECT COUNT(*) AS n FROM agent_tool_calls WHERE kind = 'approval'"
      ),
      contextDigests: count("SELECT COUNT(*) AS n FROM agent_sessions WHERE context_digest <> ''"),
      plugins: count('SELECT COUNT(*) AS n FROM agent_plugins'),
      mcpServers: count('SELECT COUNT(*) AS n FROM mcp_servers'),
      mcpHttp: count("SELECT COUNT(*) AS n FROM mcp_servers WHERE transport = 'http'"),
      mcpHttpTools: count(
        "SELECT COUNT(*) AS n FROM mcp_server_tools WHERE server_id IN (SELECT id FROM mcp_servers WHERE transport = 'http')"
      ),
      mcpAudit: count("SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'mcp'"),
      mcpWrites: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'mcp' AND action = 'write'"
      ),
      mcpPolicy: count('SELECT COUNT(*) AS n FROM mcp_domain_modes'),
      mcpTask: count(
        "SELECT COUNT(*) AS n FROM tasks WHERE title = 'MCP 写入测试' AND deleted_at IS NULL"
      ),
      mcpApprovalTask: count(
        "SELECT COUNT(*) AS n FROM tasks WHERE title = 'MCP 审批写入' AND deleted_at IS NULL"
      ),
      mcpApproveAudit: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'mcp' AND action = 'approve'"
      ),
      mcpAutoTask: count(
        "SELECT COUNT(*) AS n FROM tasks WHERE title = 'MCP 自动写入' AND deleted_at IS NULL"
      ),
      approvalRules: count('SELECT COUNT(*) AS n FROM approval_rules'),
      approvalRuleAudit: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'system' AND detail LIKE 'approval-rule:%'"
      ),
      approvalRuleRevokeAudit: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'system' AND action = 'settings' AND detail LIKE 'approval-rule:revoke%'"
      ),
      autoApproveAudit: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'mcp' AND action = 'approve' AND detail = 'auto:workspace'"
      ),
      claudeAutoApproveAudit: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'mcp' AND action = 'approve' AND detail = 'auto:workspace' AND title LIKE 'mcp__%'"
      ),
      codexAutoApproveAudit: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'mcp' AND action = 'approve' AND detail = 'auto:workspace' AND title LIKE 'MCP · %'"
      ),
      mcpAuditLeak: count(
        "SELECT COUNT(*) AS n FROM audit_log WHERE domain = 'mcp' AND (detail LIKE '%Bearer%' OR detail LIKE '%token%')"
      ),
      providers: count('SELECT COUNT(*) AS n FROM provider_profiles'),
      providerTokens: count(
        'SELECT COUNT(*) AS n FROM provider_profiles WHERE token_encrypted IS NOT NULL'
      ),
      providerActive: count('SELECT COUNT(*) AS n FROM provider_profiles WHERE active = 1')
    }
    db.close()
  } catch (error) {
    console.error(`[smoke] 读取临时数据库失败：${error}`)
  }
  const dbReady = Boolean(
    dbStats && dbStats.tasks > 0 && dbStats.notes > 0 && dbStats.learning > 0 && dbStats.reviews > 0
  )
  results.checks.push({
    name: '笔记双链已落库',
    ok: Boolean(dbStats && dbStats.links > 0),
    detail: dbStats ? String(dbStats.links) : '无数据'
  })
  results.checks.push({
    name: 'FSRS 状态已落库',
    ok: Boolean(dbStats && dbStats.fsrs > 0),
    detail: dbStats ? String(dbStats.fsrs) : '无数据'
  })
  results.checks.push({
    name: '智能体会话与消息已落库',
    ok: Boolean(dbStats && dbStats.agentSessions >= 2 && dbStats.agentMessages >= 10),
    detail: dbStats ? `${dbStats.agentSessions} 会话 / ${dbStats.agentMessages} 条` : '无数据'
  })
  results.checks.push({
    name: 'Claude 与 Codex 的 resume id 已保存',
    ok: Boolean(dbStats && dbStats.agentResume >= 2),
    detail: dbStats ? String(dbStats.agentResume) : '无数据'
  })
  results.checks.push({
    name: 'Codex 会话与 resume id 已落库',
    ok: Boolean(dbStats && dbStats.codexSessions === 1 && dbStats.codexResume === 1),
    detail: dbStats ? `${dbStats.codexSessions} 会话 / resume ${dbStats.codexResume}` : '无数据'
  })
  results.checks.push({
    name: 'Agent 会话工作区已落库',
    ok: Boolean(dbStats && dbStats.agentWorkspaces >= 2),
    detail: dbStats ? String(dbStats.agentWorkspaces) : '无数据'
  })
  results.checks.push({
    name: '导入历史消息已落库',
    ok: Boolean(dbStats && dbStats.importedMessages > 0 && dbStats.importedTools > 0),
    detail: dbStats ? `${dbStats.importedMessages} 条 / 工具卡 ${dbStats.importedTools}` : '无数据'
  })
  results.checks.push({
    name: 'Agent 运行用量已落库',
    ok: Boolean(dbStats && dbStats.agentRuns > 0),
    detail: dbStats ? String(dbStats.agentRuns) : '无数据'
  })
  results.checks.push({
    name: '评估落痕记录工具调用与审批决策',
    ok: Boolean(dbStats && dbStats.toolCallsObserved > 0 && dbStats.toolCallsApproval > 0),
    detail: dbStats
      ? `observed ${dbStats.toolCallsObserved} / approval ${dbStats.toolCallsApproval}`
      : '无数据'
  })
  results.checks.push({
    name: '长会话回合后写入滚动摘要',
    ok: Boolean(dbStats && dbStats.contextDigests > 0),
    detail: dbStats ? String(dbStats.contextDigests) : '无数据'
  })
  results.checks.push({
    name: '能力中心插件与 MCP 已落库',
    ok: Boolean(
      dbStats &&
        dbStats.plugins === 1 &&
        dbStats.mcpServers === 2 &&
        dbStats.mcpHttp === 1 &&
        dbStats.mcpHttpTools === 2
    ),
    detail: dbStats
      ? `${dbStats.plugins} 插件 / ${dbStats.mcpServers} MCP / HTTP 工具 ${dbStats.mcpHttpTools}`
      : '无数据'
  })
  let codexConfig = ''
  try {
    codexConfig = readFileSync(join(dataDir, 'db', 'codex-home', 'config.toml'), 'utf8')
  } catch {
    // 没有 Codex Provider 运行过就没有配置文件，下面按失败断言
  }
  const codexExternalReady =
    codexConfig.includes('[mcp_servers.workstationforone]') &&
    codexConfig.includes('[mcp_servers.memory]') &&
    codexConfig.includes('default_tools_approval_mode = "prompt"') &&
    !codexConfig.includes('sk-smoke-codex-secret')
  results.checks.push({
    name: 'Codex Provider 配置下发外部 MCP 且不含密钥值',
    ok: codexExternalReady,
    detail: codexExternalReady
      ? 'memory + workstationforone'
      : codexConfig.slice(0, 160) || '无配置'
  })
  results.checks.push({
    name: 'MCP 调用已写审计',
    ok: Boolean(dbStats && dbStats.mcpAudit > 0),
    detail: dbStats ? String(dbStats.mcpAudit) : '无数据'
  })
  results.checks.push({
    name: 'MCP 写入任务与审计已落库',
    ok: Boolean(dbStats && dbStats.mcpTask === 1 && dbStats.mcpWrites > 0),
    detail: dbStats ? `task ${dbStats.mcpTask} / write ${dbStats.mcpWrites}` : '无数据'
  })
  results.checks.push({
    name: 'MCP 审批写入与决定已落库',
    ok: Boolean(dbStats && dbStats.mcpApprovalTask === 1 && dbStats.mcpApproveAudit > 0),
    detail: dbStats
      ? `task ${dbStats.mcpApprovalTask} / approve ${dbStats.mcpApproveAudit}`
      : '无数据'
  })
  results.checks.push({
    name: '工作区规则自动写入已落库',
    ok: Boolean(dbStats && dbStats.mcpAutoTask === 1 && dbStats.autoApproveAudit > 0),
    detail: dbStats ? `task ${dbStats.mcpAutoTask} / auto ${dbStats.autoApproveAudit}` : '无数据'
  })
  results.checks.push({
    name: '审批规则已撤销且审计留痕',
    ok: Boolean(
      dbStats &&
        dbStats.approvalRules === 0 &&
        dbStats.approvalRuleAudit > 0 &&
        dbStats.approvalRuleRevokeAudit >= 2
    ),
    detail: dbStats
      ? `rules ${dbStats.approvalRules} / audit ${dbStats.approvalRuleAudit} / revoke ${dbStats.approvalRuleRevokeAudit}`
      : '无数据'
  })
  results.checks.push({
    name: 'Claude 桥工作区自动批准已审计',
    ok: Boolean(dbStats && dbStats.claudeAutoApproveAudit > 0),
    detail: dbStats ? String(dbStats.claudeAutoApproveAudit) : '无数据'
  })
  results.checks.push({
    name: 'Codex MCP 规则自动批准已审计',
    ok: Boolean(dbStats && dbStats.codexAutoApproveAudit > 0),
    detail: dbStats ? String(dbStats.codexAutoApproveAudit) : '无数据'
  })
  results.checks.push({
    name: 'MCP 域权限默认值已落库',
    ok: Boolean(dbStats && dbStats.mcpPolicy === 4),
    detail: dbStats ? String(dbStats.mcpPolicy) : '无数据'
  })
  results.checks.push({
    name: 'MCP 审计不含 token',
    ok: Boolean(dbStats && dbStats.mcpAuditLeak === 0),
    detail: dbStats ? String(dbStats.mcpAuditLeak) : '无数据'
  })
  results.checks.push({
    name: 'Provider 配置与加密 Key 已落库',
    ok: Boolean(
      dbStats && dbStats.providers > 0 && dbStats.providerTokens > 0 && dbStats.providerActive === 0
    ),
    detail: dbStats
      ? `${dbStats.providers} 条 / token ${dbStats.providerTokens} / active ${dbStats.providerActive}`
      : '无数据'
  })
  // 审计：UI 操作必须留下记录（这里读库，不依赖渲染层）
  // 按动作查而不是只取最近 N 条：后续新增审计类型会把早期记录挤出窗口，
  // 那样失败反映的是窗口大小，不是功能回归。
  let auditRows = []
  try {
    const { DatabaseSync } = require('node:sqlite')
    const auditDb = new DatabaseSync(dbFile, { readOnly: true })
    auditRows = auditDb
      .prepare(
        `SELECT domain, action, title FROM audit_log
         WHERE (domain = 'task' AND action IN ('create', 'complete'))
            OR (domain = 'note' AND action = 'create')
            OR (domain = 'habit' AND action = 'checkin')
         ORDER BY id DESC`
      )
      .all()
    const total = auditDb.prepare('SELECT COUNT(*) AS n FROM audit_log').get()
    auditRows.total = total?.n ?? 0
    auditDb.close()
  } catch (error) {
    console.error(`[smoke] 读取审计失败：${error}`)
  }
  const auditHas = (domain, action) =>
    auditRows.some((row) => row.domain === domain && row.action === action)
  results.checks.push({
    name: '审计记录任务新增与完成',
    ok: auditHas('task', 'create') && auditHas('task', 'complete'),
    detail: `匹配 ${auditRows.length} 条 / 全库 ${auditRows.total ?? 0} 条`
  })
  results.checks.push({
    name: '审计记录笔记与习惯写入',
    ok: auditHas('note', 'create') && auditHas('habit', 'checkin'),
    detail: auditRows
      .slice(0, 6)
      .map((row) => `${row.domain}:${row.action}`)
      .join(', ')
  })

  let reminderLines = []
  try {
    const { readFileSync } = require('node:fs')
    reminderLines = readFileSync(reminderLog, 'utf8')
      .split(String.fromCharCode(10))
      .map((line) => line.trim())
      .filter(Boolean)
  } catch {
    reminderLines = []
  }
  results.checks.push({
    name: '到点提醒真的触发并落日志',
    ok: reminderLines.some((line) => line.includes('提醒测试')),
    detail: reminderLines.join(' / ') || 'empty'
  })

  let attentionLines = []
  try {
    const { readFileSync } = require('node:fs')
    attentionLines = readFileSync(attentionLog, 'utf8')
      .split(String.fromCharCode(10))
      .map((line) => line.trim())
      .filter(Boolean)
  } catch {
    attentionLines = []
  }
  results.checks.push({
    name: '后台审批与问答通知已触发',
    ok:
      attentionLines.some((line) => line.startsWith('permission ')) &&
      attentionLines.some((line) => line.startsWith('question ')) &&
      attentionLines.some((line) => line.includes('tasks_create')),
    detail: attentionLines.slice(0, 4).join(' / ') || 'empty'
  })

  let backupFiles = []
  try {
    const { readdirSync } = require('node:fs')
    backupFiles = readdirSync(join(dataDir, 'db', 'backups')).filter((name) => name.endsWith('.db'))
  } catch (error) {
    console.error(`[smoke] 读取备份目录失败：${error}`)
  }
  // 长会话窗口：写入 80 条消息后重载，确认只挂最近 60 条，滚到顶部自动补上更早一批。
  try {
    await win.webContents.executeJavaScript(require('./smoke/post-01-long-thread-seed.cjs'))
    const reloaded = new Promise((resolve) => win.webContents.once('did-finish-load', resolve))
    win.webContents.reload()
    await reloaded
    await waitUntil(
      () =>
        win.webContents.executeJavaScript(
          `[...document.querySelectorAll('.w1-navitem .w1-navtext b')].some((el) => el.textContent?.trim() === 'Agent')`
        ),
      15_000
    )
    const longThread = await win.webContents.executeJavaScript(
      require('./smoke/post-02-long-thread.cjs')(
        threadShot ? "console.log('SMOKE_THREAD_SHOT'); await sleep(5000)" : ''
      )
    )
    results.checks.push(...longThread.checks)
  } catch (error) {
    results.checks.push({ name: '长会话窗口验证', ok: false, detail: String(error) })
  }

  // Provider 错误驱动降级：两个 claude 配置时，错误卡提供「换备用重试」，点击切换激活并重试。
  try {
    const routing = await win.webContents.executeJavaScript(
      require('./smoke/post-03-provider-routing.cjs')(JSON.stringify(agentWorkspace))
    )
    results.checks.push(...routing.checks)
  } catch (error) {
    results.checks.push({ name: 'Provider 降级验证', ok: false, detail: String(error) })
  }

  // 多智能体编排地基：建团队（负责人 + worker）共享 teamId，黑板读写落库。
  try {
    const team = await win.webContents.executeJavaScript(
      require('./smoke/post-04-team-orchestration.cjs')(JSON.stringify(agentWorkspace))
    )
    results.checks.push(...team.checks)
  } catch (error) {
    results.checks.push({ name: '多智能体编排验证', ok: false, detail: String(error) })
  }

  // 专家与轻量市场：放在所有会话 / 用量 / dbStats 断言之后，新增会话不干扰前面计数。
  try {
    const experts = await win.webContents.executeJavaScript(
      require('./smoke/post-05-experts-market.cjs')(JSON.stringify(expertSourceDir))
    )
    results.checks.push(...experts.checks)
  } catch (error) {
    results.checks.push({ name: '专家与市场验证', ok: false, detail: String(error) })
  }

  // 提示词模板：数据层 + 设置管理分区 + Composer / 选择器插入。
  try {
    const prompts = await win.webContents.executeJavaScript(require('./smoke/post-06-prompts.cjs'))
    results.checks.push(...prompts.checks)
  } catch (error) {
    results.checks.push({ name: '提示词模板验证', ok: false, detail: String(error) })
  }

  // 每日笔记：今日视图入口 → 创建并打开当天日记。
  try {
    const daily = await win.webContents.executeJavaScript(require('./smoke/post-07-daily-note.cjs'))
    results.checks.push(...daily.checks)
  } catch (error) {
    results.checks.push({ name: '每日笔记验证', ok: false, detail: String(error) })
  }

  // 炫酷样式与专注增强：进度环 / 聚光描边 / 全息箔光 / 环境音。
  try {
    const flair = await win.webContents.executeJavaScript(
      require('./smoke/post-08-flair-focus.cjs')
    )
    results.checks.push(...flair.checks)
  } catch (error) {
    results.checks.push({ name: '炫酷样式与专注增强验证', ok: false, detail: String(error) })
  }

  // 新功能批：自定义强调色 / 会话时间轴 / CSV 预览。
  try {
    const batch = await win.webContents.executeJavaScript(
      require('./smoke/post-09-accent-timeline-csv.cjs')
    )
    results.checks.push(...batch.checks)
  } catch (error) {
    results.checks.push({ name: '新功能批验证', ok: false, detail: String(error) })
  }

  // 舒服体验：呼吸引导 / 按钮弹簧 / 完成提示音开关 / 平滑滚动。
  try {
    const comfort = await win.webContents.executeJavaScript(require('./smoke/post-10-comfort.cjs'))
    results.checks.push(...comfort.checks)
  } catch (error) {
    results.checks.push({ name: '舒服体验验证', ok: false, detail: String(error) })
  }

  // 面板加载错误态：摘掉真实 IPC handler 制造真实拒绝，再装回空数据 handler 验证重试恢复。
  // 必须放在所有断言之后：恢复用的 handler 返回空数据，前面的断言会读到假结果。
  try {
    try {
      results.checks.push(
        ...(
          await win.webContents.executeJavaScript(
            require('./smoke/post-10-study-tutor.cjs')(JSON.stringify(providerProbeUrl))
          )
        ).checks
      )
    } catch (error) {
      results.checks.push({ name: '学习助手验证', ok: false, detail: String(error) })
    }

    const panelErrorPage = require('./smoke/post-11-panel-error.cjs')
    const panelErrorSteps = require('./smoke/post-12-panel-error-steps.cjs')
    const runPage = (code) => win.webContents.executeJavaScript(panelErrorPage(code))

    ipcMain.removeHandler('agent:team-list')
    let r = await runPage(panelErrorSteps[0])
    results.checks.push(...r.checks)
    ipcMain.handle('agent:team-list', () => [])
    r = await runPage(panelErrorSteps[1])
    results.checks.push(...r.checks)

    ipcMain.removeHandler('experts:list')
    r = await runPage(panelErrorSteps[2])
    results.checks.push(...r.checks)
    ipcMain.handle('experts:list', () => [])
    r = await runPage(panelErrorSteps[3])
    results.checks.push(...r.checks)

    ipcMain.removeHandler('experts:market-sources')
    r = await runPage(panelErrorSteps[4])
    results.checks.push(...r.checks)
    ipcMain.handle('experts:market-sources', () => [])
    r = await runPage(panelErrorSteps[5])
    results.checks.push(...r.checks)

    // 用抛错的 handler 制造真实拒绝（仍走真实 IPC 路径）：只 removeHandler 时，
    // 复跑中出现过卡片全新挂载却读取成功的情况，错误态就永远等不到。
    ipcMain.removeHandler('agent:local-model-get')
    ipcMain.handle('agent:local-model-get', () => {
      throw new Error('smoke: 本机模型读取失败')
    })
    r = await runPage(panelErrorSteps[6])
    results.checks.push(...r.checks)
    ipcMain.removeHandler('agent:local-model-get')
    ipcMain.handle('agent:local-model-get', () => ({ enabled: false, baseUrl: '', model: '' }))
    r = await runPage(panelErrorSteps[7])
    results.checks.push(...r.checks)
  } catch (error) {
    results.checks.push({ name: '面板加载错误态', ok: false, detail: String(error) })
  }

  if (!dbReady) results.checks.push({ name: '数据库就绪', ok: false, detail: 'database not ready' })
  if (backupFiles.length === 0) {
    results.checks.push({ name: '备份文件存在', ok: false, detail: 'no backup files' })
  }
  if (consoleErrors.length > 0) {
    results.checks.push({
      name: '渲染进程无控制台错误',
      ok: false,
      detail: consoleErrors.join('\n')
    })
  }
  const summary = summarizeChecks(results.checks)
  const failures = summary.failed
  console.log(
    JSON.stringify(
      {
        ...results,
        summary,
        database: { file: dbFile, ...dbStats, ready: dbReady },
        backups: backupFiles,
        consoleErrors,
        failures
      },
      null,
      2
    )
  )
  if (failures > 0 || consoleErrors.length > 0) {
    console.error(`[smoke] ${failures} failed check(s), ${consoleErrors.length} console error(s)`)
    fail()
    return
  }
  app.quit()
}

async function runCaptureChecks(mainWin) {
  const inboxCountScript = require('./smoke/post-13-capture-inbox-count.cjs')
  const gotoTasksScript = require('./smoke/post-14-capture-goto-tasks.cjs')
  const typeTaskScript = require('./smoke/post-15-capture-type-task.cjs')
  const checks = []
  const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
  const inboxCount = () => mainWin.webContents.executeJavaScript(inboxCountScript)

  await mainWin.webContents.executeJavaScript(gotoTasksScript)
  const beforeReady = await waitUntil(async () => (await inboxCount()) >= 0, 5000)
  const before = beforeReady ? await inboxCount() : -1

  await mainWin.webContents.executeJavaScript('window.ws.capture.open()')
  const captureReady = await waitUntil(
    () =>
      BrowserWindow.getAllWindows().some(
        (window) =>
          !window.isDestroyed() &&
          window.webContents.getURL().includes('#capture') &&
          window.webContents
            .executeJavaScript(`Boolean(document.querySelector('.cap-input'))`)
            .catch(() => false)
      ),
    8000
  )
  const captureWin = BrowserWindow.getAllWindows().find(
    (window) => !window.isDestroyed() && window.webContents.getURL().includes('#capture')
  )
  check(
    '捕获窗打开',
    Boolean(captureReady && captureWin),
    captureReady ? '' : 'capture input not ready'
  )

  if (captureWin) {
    await captureWin.webContents.executeJavaScript(typeTaskScript)
    const hidden = await waitUntil(() => !captureWin.isVisible(), 5000)
    check('捕获后窗口隐藏', hidden, hidden ? '' : 'still visible after 5s')
    if (!captureWin.isDestroyed()) captureWin.destroy()
  }

  const after = await waitUntil(async () => {
    const count = await inboxCount()
    return count === before + 1 ? count : false
  }, 5000)
  check('捕获任务出现在主窗口', after === before + 1, `${before} -> ${after}`)
  return checks
}

function cleanup() {
  try {
    providerProbe.close()
  } catch {
    // 探针已关闭
  }
  try {
    mcpHttpProbe.close()
  } catch {
    // 探针已关闭
  }
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch {
    // 临时目录清理失败不影响冒烟结论。
  }
}

function fail(code = 1) {
  // app.exit 不触发 before-quit / will-quit：先手动关库（主进程的 before-quit 处理器），
  // 再清临时目录，否则 Windows 上文件仍被占用、目录会残留在 %TEMP%。
  try {
    app.emit('before-quit', { preventDefault() {} })
  } catch {
    // 退出路径不再抛错
  }
  cleanup()
  app.exit(code)
}

app
  .whenReady()
  .then(run)
  .catch((error) => {
    console.error(error)
    fail()
  })

app.on('will-quit', cleanup)

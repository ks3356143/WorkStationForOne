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
  await sleep(1800)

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
    await win.webContents.executeJavaScript(`(async () => {
      const session = await window.ws.agent.createSession({
        id: 's-smoke-long',
        agent: 'claude',
        title: '长会话验证'
      })
      const now = Date.now()
      for (let index = 0; index < 80; index += 1) {
        await window.ws.agent.saveMessage({
          id: 'smoke-long-' + index,
          sessionId: session.id,
          role: index % 2 === 0 ? 'user' : 'assistant',
          text: '长会话消息 ' + index,
          timeLabel: '刚刚',
          createdAt: now + index
        })
      }
      return true
    })()`)
    const reloaded = new Promise((resolve) => win.webContents.once('did-finish-load', resolve))
    win.webContents.reload()
    await reloaded
    await sleep(2600)
    const longThread = await win.webContents.executeJavaScript(`(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
      const all = (selector) => [...document.querySelectorAll(selector)]
      const byText = (selector, text) => all(selector).find((el) => el.textContent.includes(text))
      const waitFor = async (fn, timeout = 5000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          if (await fn()) return true
          await sleep(100)
        }
        return false
      }
      const nav = all('.w1-navitem').find(
        (el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === 'Agent'
      )
      nav?.click()
      await waitFor(() => Boolean(byText('.w1-sess', '长会话验证')))
      byText('.w1-sess', '长会话验证')?.click()
      // 等增量窗口真正渲染出来（顶部「还有」入口 + 至少一条消息），不再靠固定 1.5 秒。
      await waitFor(
        () =>
          Boolean(document.querySelector('.w1-threadmore')) &&
          all('.w1-umsg, .w1-amsg').length > 0,
        5000
      )
      const countMessages = () => all('.w1-umsg, .w1-amsg').length
      const before = countMessages()
      const more = byText('.w1-threadmore', '还有')
      const moreText = more?.textContent ?? ''
      ${threadShot ? "console.log('SMOKE_THREAD_SHOT'); await sleep(5000)" : ''}
      const thread = document.querySelector('.w1-thread')
      if (thread) thread.scrollTop = 0
      thread?.dispatchEvent(new Event('scroll', { bubbles: true }))
      await waitFor(() => all('.w1-threadmore').length > 0, 1500)
      const loaderAfterScroll = all('.w1-threadmore').length > 0
      const loadedMore = await waitFor(() => countMessages() === 80)
      // 回复收进笔记 / 任务：按钮在助手消息的 meta 行
      const agentTagCount = async () => {
        const tags = await window.ws.notes.tags()
        return tags.tags.find((row) => row.tag === 'Agent')?.count ?? 0
      }
      const noteBefore = await agentTagCount()
      const tasksBefore = await window.ws.tasks.list()
      const beforeTaskIds = new Set(tasksBefore.map((task) => task.id))
      const noteButton = all('.w1-amsg .w1-capture').find((button) =>
        (button.textContent ?? '').includes('存为笔记')
      )
      noteButton?.click()
      const noteSaved = await waitFor(async () => (await agentTagCount()) === noteBefore + 1, 3000)
      const noteToast = document.querySelector('.w1-toast')?.textContent ?? ''
      const taskButton = all('.w1-amsg .w1-capture').find((button) =>
        (button.textContent ?? '').includes('建任务')
      )
      taskButton?.click()
      const taskSaved = await waitFor(
        async () => (await window.ws.tasks.list()).length === tasksBefore.length + 1,
        3000
      )
      const capturedTask = (await window.ws.tasks.list()).find((task) => !beforeTaskIds.has(task.id))
      // 任务 / 笔记交给 Agent：只预填输入栏，不自动发送
      const taskNav = all('.w1-navitem').find(
        (el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '任务'
      )
      taskNav?.click()
      await waitFor(() => all('.w1-todorowwrap').length > 0, 3000)
      // 懒加载的 Agent 视图可能还在退场；等它卸载后再读任务行，避免把手交接到旧 Composer。
      await waitFor(() => !document.querySelector('#composer-input'), 3000)
      const firstTaskRow = all('.w1-todorowwrap')[0]
      const firstTaskTitle =
        firstTaskRow?.querySelector('.w1-todotitletext')?.textContent?.trim() ?? ''
      firstTaskRow?.querySelector('.w1-todobody')?.click()
      let taskDetailOpened = await waitFor(() => Boolean(document.querySelector('.w1-todohand')), 2500)
      if (!taskDetailOpened) {
        // 列表可能还在 View Transition 里换节点，第一次点击落在旧行上：重新取第一行再点一次。
        const retryTaskRow = all('.w1-todorowwrap')[0]
        retryTaskRow?.querySelector('.w1-todobody')?.click()
        taskDetailOpened = await waitFor(() => Boolean(document.querySelector('.w1-todohand')), 2500)
      }
      document.querySelector('.w1-todohand')?.click()
      let taskHandoff = await waitFor(() => {
        const input = document.querySelector('#composer-input')
        return Boolean(input) && (input.value ?? '').includes('标题：' + firstTaskTitle)
      }, 3000)
      if (!taskHandoff) {
        // 懒加载的 Agent 视图切入较慢时第一次点击可能落空，重试一次再判定
        document.querySelector('.w1-todohand')?.click()
        taskHandoff = await waitFor(() => {
          const input = document.querySelector('#composer-input')
          return Boolean(input) && (input.value ?? '').includes('标题：' + firstTaskTitle)
        }, 4000)
      }
      const agentViewAfterTask = await waitFor(
        () =>
          document.querySelector('.w1-navitem.on .w1-navtext b')?.textContent?.trim() === 'Agent',
        5000
      )
      const taskHandoffError = document.querySelector('.w1-todohandofferror')?.textContent?.trim() ?? ''
      const taskHandoffButtonCount = all('.w1-todohand').length
      const taskHandoffButtonText = document.querySelector('.w1-todohand')?.textContent?.trim() ?? ''
      const taskHandoffButtonDisabled = document.querySelector('.w1-todohand')?.disabled === true
      // 选工作区会让 Composer 重挂载；提示词要能重新填回来
      const workspaceGate = document.querySelector('.w1-aworkspacegate .w1-pb')
      if (workspaceGate) workspaceGate.click()
      await waitFor(() => document.querySelector('#composer-input')?.disabled === false, 5000)
      const taskHandoffKept = await waitFor(() => {
        const input = document.querySelector('#composer-input')
        return Boolean(input) && (input.value ?? '').includes('标题：' + firstTaskTitle)
      }, 3000)
      const firstTaskId = firstTaskRow?.dataset.taskId ?? ''
      const linkedBundle = await window.ws.agent.sessions()
      const linked = linkedBundle.sessions.find((session) =>
        session.taskId === firstTaskId && session.title.includes(firstTaskTitle)
      )
      const linkedThreadBefore = linked ? await window.ws.agent.thread(linked.id) : []
      const noAutoSend = Boolean(linked) && linkedThreadBefore.length === 0
      const sourceChipEl = document.querySelector('.w1-agenttask')
      const sourceChip = Boolean(sourceChipEl)
      const sourceChipRect = sourceChipEl?.getBoundingClientRect()
      const sourceChipFits =
        Boolean(sourceChipRect) &&
        sourceChipRect.width > 0 &&
        sourceChipRect.left >= -0.5 &&
        sourceChipRect.right <= window.innerWidth + 0.5

      if (linked) {
        await window.ws.agent.saveMessage({
          id: 'smoke-task-agent-' + Date.now(),
          sessionId: linked.id,
          role: 'assistant',
          text: '任务推进完成，已更新 a.ts。',
          timeLabel: '刚刚',
          createdAt: Date.now(),
          tools: [{
            name: 'Write', meta: 'a.ts', status: 'ok',
            diffs: [{ path: 'a.ts', oldText: 'A' + String.fromCharCode(10), newText: 'B' + String.fromCharCode(10), kind: 'update' }]
          }]
        })
      }
      const trace = firstTaskId ? await window.ws.agent.taskTrace(firstTaskId) : []
      const traceReady = trace.some((item) => item.session.id === linked?.id && item.changes?.additions === 1)
      document.querySelector('.w1-agenttask')?.click()
      const returnedToTask = await waitFor(() => all('.w1-todorowwrap').length > 0, 4000)
      const traceRow = await waitFor(() => Boolean(document.querySelector('.w1-taskagentrow')), 4000)
      const traceStateText = document.querySelector('.w1-taskagentstate')?.textContent?.trim() ?? ''
      const traceStateReady = traceStateText.includes('空闲') && traceStateText.length > 2
      const traceRowsFit = all('.w1-taskagentrow').every((row) => {
        const rect = row.getBoundingClientRect()
        return (
          rect.width > 0 &&
          rect.left >= -0.5 &&
          rect.right <= window.innerWidth + 0.5 &&
          row.scrollWidth <= row.clientWidth + 1
        )
      })
      const taskStillOpen = (await window.ws.tasks.list()).find((task) => task.id === firstTaskId)?.done === false
      const notesNav = all('.w1-navitem').find(
        (el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '笔记'
      )
      notesNav?.click()
      await waitFor(() => !document.querySelector('#composer-input'), 3000)
      await waitFor(() => all('.w1-nvrowbtn').length > 0, 4000)
      const noteRow = all('.w1-nvrowbtn').find(
        (row) => (row.querySelector('.w1-nvtext')?.textContent ?? '').trim().length > 8
      ) ?? all('.w1-nvrowbtn')[0]
      noteRow?.click()
      const currentNoteDetail = () => all('.w1-notedetail').at(-1)
      const noteDetailButton = (text) =>
        [...(currentNoteDetail()?.querySelectorAll('.w1-pb') ?? [])].find((button) =>
          (button.textContent ?? '').includes(text)
        )
      const noteSummaryButton = () =>
        [...(currentNoteDetail()?.querySelectorAll('.w1-nlhandoff .w1-pb') ?? [])].find((button) =>
          (button.textContent ?? '').includes('总结')
        )
      const notePrefilled = () => {
        const input = document.querySelector('#composer-input')
        return Boolean(input) && (input.value ?? '').includes('请总结下面这篇笔记')
      }
      await waitFor(() => Boolean(currentNoteDetail()), 3000)
      let noteDetailOpened = Boolean(currentNoteDetail())
      if (!noteDetailOpened) {
        // 虚拟列表与转场会换掉行节点：重新取一行再点一次，仍不出现才判定失败。
        const retryNoteRow =
          all('.w1-nvrowbtn').find(
            (row) => (row.querySelector('.w1-nvtext')?.textContent ?? '').trim().length > 8
          ) ?? all('.w1-nvrowbtn')[0]
        retryNoteRow?.click()
        noteDetailOpened = await waitFor(() => Boolean(currentNoteDetail()), 3000)
      }
      const clickNoteButton = (button) =>
        button?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
      await waitFor(() => Boolean(noteDetailButton('交给 Agent')), 2000)
      clickNoteButton(noteDetailButton('交给 Agent'))
      let noteMenuShown = await waitFor(() => Boolean(noteSummaryButton()), 2500)
      if (!noteMenuShown) {
        clickNoteButton(noteDetailButton('交给 Agent'))
        noteMenuShown = await waitFor(() => Boolean(noteSummaryButton()), 2500)
      }
      clickNoteButton(noteSummaryButton())
      let noteHandoff = await waitFor(notePrefilled, 5000)
      if (!noteHandoff) {
        if (!noteSummaryButton()) {
          clickNoteButton(noteDetailButton('交给 Agent'))
          await waitFor(() => Boolean(noteSummaryButton()), 2500)
        }
        clickNoteButton(noteSummaryButton())
        noteHandoff = await waitFor(notePrefilled, 5000)
      }
      return {
        checks: [
          { name: '长会话只渲染最近窗口', ok: before === 60, detail: String(before) },
          {
            name: '顶部显示更早消息入口',
            ok: Boolean(more) && moreText.includes('还有 20 条'),
            detail: moreText
          },
          {
            name: '滚到顶部自动加载更早消息',
            ok: loadedMore,
            detail:
              String(countMessages()) +
              ' | top=' +
              String(thread?.scrollTop) +
              ' sh=' +
              String(thread?.scrollHeight) +
              ' ch=' +
              String(thread?.clientHeight) +
              ' loader=' +
              String(loaderAfterScroll)
          },
          {
            name: '回复可存为笔记',
            ok: noteSaved && noteToast.includes('已存为笔记'),
            detail: noteToast
          },
          {
            name: '回复可建任务',
            ok:
              taskSaved &&
              Boolean(capturedTask) &&
              capturedTask.title.length > 0 &&
              capturedTask.notes.length > 0,
            detail: capturedTask ? capturedTask.title.slice(0, 40) : 'missing'
          },
          {
            name: '任务可交给 Agent（只预填）',
            ok: taskHandoff && agentViewAfterTask && taskHandoffKept,
            detail:
              firstTaskTitle +
              ' | ' +
              agentViewAfterTask +
              ' | 保留 ' +
              taskHandoffKept +
              ' | err=' +
              (taskHandoffError || 'none') +
              ' | buttons=' +
              taskHandoffButtonCount +
              ' | text=' +
              (taskHandoffButtonText || 'none') +
              ' | disabled=' +
              taskHandoffButtonDisabled
          },
          { name: '任务交接创建专属关联会话且不自动发送', ok: Boolean(linked) && noAutoSend, detail: linked?.id ?? 'missing' },
          { name: 'Agent 页显示来源任务入口', ok: sourceChip && sourceChipFits, detail: String(sourceChip) + ' | fits=' + String(sourceChipFits) + ' | w=' + String(Math.round(sourceChipRect?.width ?? 0)) },
          {
            name: '任务追踪显示回复与文件改动',
            ok: traceReady && traceRow && traceStateReady && traceRowsFit,
            detail:
              JSON.stringify(trace[0]?.changes ?? null) +
              ' | state=' +
              (traceStateText || 'none') +
              ' | fits=' +
              String(traceRowsFit)
          },
          { name: '来源任务可返回且任务仍待手动完成', ok: returnedToTask && taskStillOpen, detail: String(returnedToTask) + ' / ' + String(taskStillOpen) },
          {
            name: '笔记可交给 Agent（总结）',
            ok: noteHandoff,
            detail: noteHandoff
              ? '预填成功'
              : JSON.stringify({
                  detail: Boolean(currentNoteDetail()),
                  button: Boolean(noteDetailButton('交给 Agent')),
                  menu: Boolean(noteSummaryButton()),
                  composing: Boolean(document.querySelector('#composer-input')),
                  nav: all('.w1-navitem.on')
                    .map((item) => item.querySelector('.w1-navtext b')?.textContent?.trim())
                    .join(','),
                  gate: Boolean(document.querySelector('.w1-aworkspacegate')),
                  agent: Boolean(document.querySelector('.w1-agent')),
                  text: currentNoteDetail()?.querySelector('.w1-notedetail-text')?.value?.slice(0, 40)
                })
          }
        ]
      }
    })()`)
    results.checks.push(...longThread.checks)
  } catch (error) {
    results.checks.push({ name: '长会话窗口验证', ok: false, detail: String(error) })
  }

  // Provider 错误驱动降级：两个 claude 配置时，错误卡提供「换备用重试」，点击切换激活并重试。
  try {
    const routing = await win.webContents.executeJavaScript(`(async () => {
      const WS = ${JSON.stringify(agentWorkspace)};
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const byText = (sel, text) =>
        [...document.querySelectorAll(sel)].find((el) => el.textContent.includes(text))
      const waitFor = async (fn, timeout = 4000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          try { if (await fn()) return true } catch {}
          await sleep(120)
        }
        return false
      }
      const list0 = await window.ws.provider.list()
      const claude0 = list0.filter((p) => p.target === 'claude')
      const second = await window.ws.provider.save({
        name: '备用冒烟', target: 'claude', wireApi: 'responses',
        baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat', priority: 5
      })
      await window.ws.provider.setActive('claude', claude0[0]?.id ?? null)
      const fb = await window.ws.provider.fallbackFor('claude')
      check('fallbackFor 返回非激活备用', !!fb && fb.id === second.id, fb ? fb.name : 'null')
      const list1 = await window.ws.provider.list()
      const savedSecond = list1.find((p) => p.id === second.id)
      check('备用优先级落库', savedSecond?.priority === 5, String(savedSecond?.priority))
      await window.ws.provider.setActive('claude', null)
      return { checks }
    })()`)
    results.checks.push(...routing.checks)
  } catch (error) {
    results.checks.push({ name: 'Provider 降级验证', ok: false, detail: String(error) })
  }

  // 多智能体编排地基：建团队（负责人 + worker）共享 teamId，黑板读写落库。
  try {
    const team = await win.webContents.executeJavaScript(`(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
      const WS = ${JSON.stringify(agentWorkspace)}
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          try { if (await fn()) return true } catch {}
          await sleep(120)
        }
        return false
      }
      const created = await window.ws.agent.createTeam({
        name: '冒烟小队',
        workspace: WS,
        workers: [
          { title: '冒烟 worker A', persona: '你是 A' },
          { title: '冒烟 worker B' }
        ]
      })
      check('建团队得到负责人与 worker', created.sessions.length === 3, String(created.sessions.length))
      const teams = await window.ws.agent.listTeams()
      const found = teams.find((t) => t.teamId === created.teamId)
      check(
        '团队会话共享 teamId 与工作区',
        !!found &&
          found.sessions.length === 3 &&
          found.sessions.every((s) => s.teamId === created.teamId && s.workspace === WS),
        String(found?.sessions.length ?? 0)
      )
      const leader = created.sessions[0]
      await window.ws.agent.postTeamNote(created.teamId, leader.id, 'user', '黑板第一条')
      await window.ws.agent.postTeamNote(created.teamId, created.sessions[1].id, 'assistant', '黑板第二条')
      const notes = await window.ws.agent.teamNotes(created.teamId)
      check(
        '团队黑板按时间读写',
        notes.length === 2 && notes[0].text === '黑板第一条' && notes[1].role === 'assistant',
        String(notes.length)
      )
      const lm0 = await window.ws.agent.getLocalModel()
      check('本地模型默认关闭', lm0.enabled === false && lm0.baseUrl === '', JSON.stringify(lm0))
      let rejected = false
      try {
        await window.ws.agent.setLocalModel({
          baseUrl: 'https://api.example.com',
          model: 'm',
          enabled: true
        })
      } catch {
        rejected = true
      }
      check('本地模型拒绝非回环地址', rejected, String(rejected))
      const lm1 = await window.ws.agent.setLocalModel({
        baseUrl: 'http://127.0.0.1:11434',
        model: 'qwen2.5:7b',
        enabled: true
      })
      check(
        '本地模型配置落库',
        lm1.enabled === true && lm1.model === 'qwen2.5:7b',
        JSON.stringify(lm1)
      )
      await window.ws.agent.setLocalModel({
        baseUrl: lm1.baseUrl,
        model: lm1.model,
        enabled: false
      })
      const threads = await window.ws.agent.threads()
      let source = null
      for (const session of threads.sessions) {
        const messages = await window.ws.agent.thread(session.id)
        const hit = messages.find(
          (m) => m.role === 'assistant' && !m.error && (m.tools?.length ?? 0) > 0
        )
        if (hit) {
          source = { sessionId: session.id, messageId: hit.id }
          break
        }
      }
      const evolved = source
        ? await window.ws.agent.evolveExpert(source.sessionId, source.messageId)
        : null
      const expertList = await window.ws.experts.list()
      check(
        '成功回合可提炼为专家',
        !!evolved && expertList.some((e) => e.id === evolved.id && !e.builtin),
        evolved ? evolved.name : 'missing'
      )
      // 舰队「团队」面板：列表 + 打开黑板
      if (one('.w1-fleetsheet')) {
        one('.w1-fleetclose')?.click()
        await waitFor(() => !one('.w1-fleetsheet'), 3000)
      }
      one('.w1-st-fleet')?.click()
      await waitFor(() => !!one('.w1-fleetsheet'), 3000)
      await new Promise((r) => setTimeout(r, 300))
      for (let i = 0; i < 2; i++) {
        const b = byText('.w1-fleetheadmeta .w1-capmini', '团队')
        if (b?.classList.contains('pri')) break
        b?.click()
        await waitFor(() => byText('.w1-fleetheadmeta .w1-capmini', '团队')?.classList.contains('pri'), 2000)
      }
      const teamRowSelector = '.w1-teamrow[data-team-id="' + created.teamId + '"]'
      let teamAnim = ''
      await waitFor(() => {
        const row = one(teamRowSelector)
        if (!row) return false
        teamAnim = getComputedStyle(row).animationName
        return true
      }, 60000)
      const teamRow = one(teamRowSelector)
      if (teamRow && !teamAnim) teamAnim = getComputedStyle(teamRow).animationName
      check(
        '团队面板列出团队',
        Boolean(teamRow),
        String(all('.w1-teamrow').length) + ' 行'
      )
      check('团队行入场动效', teamAnim === 'w1-item-in', teamAnim)
      teamRow?.click()
      const boardReady = await waitFor(
        () => !!one('.w1-teamboard') && (one('.w1-teamboard')?.textContent ?? '').includes('黑板'),
        2000
      )
      check(
        '团队黑板面板可打开',
        boardReady && (one('.w1-teammember')?.textContent ?? '').includes('负责人'),
        boardReady ? 'ok' : 'missing'
      )
      one('.w1-fleetclose')?.click()
      await waitFor(() => !one('.w1-fleetsheet'), 2000)
      return { checks }
    })()`)
    results.checks.push(...team.checks)
  } catch (error) {
    results.checks.push({ name: '多智能体编排验证', ok: false, detail: String(error) })
  }

  // 专家与轻量市场：放在所有会话 / 用量 / dbStats 断言之后，新增会话不干扰前面计数。
  try {
    const experts = await win.webContents.executeJavaScript(`(async () => {
      const EXPERT_SRC = ${JSON.stringify(expertSourceDir)};
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const setValue = (el, value) => {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) {
          try { if (await fn()) return true } catch {}
          await sleep(120)
        }
        return false
      }
      one('.w1-st-fleet')?.click()
      await waitFor(() => !!one('.w1-fleetsheet'), 2000)
      byText('.w1-fleetheadmeta .w1-capmini', '专家')?.click()
      const expertsReady = await waitFor(() => all('.w1-explist .w1-exprow').length >= 4, 3000)
      check(
        '专家区渲染内置专家',
        expertsReady &&
          (one('.w1-experts')?.textContent ?? '').includes('前端专家') &&
          (one('.w1-experts')?.textContent ?? '').includes('Go/Rust 后端专家'),
        String(all('.w1-explist .w1-exprow').length) + ' 行'
      )
      const expRow1 = one('.w1-explist .w1-exprow')
      const expRow2 = all('.w1-explist .w1-exprow')[1]
      const expAnim = expRow1 ? getComputedStyle(expRow1).animationName : ''
      const expD1 = expRow1 ? parseFloat(getComputedStyle(expRow1).animationDelay) : 0
      const expD2 = expRow2 ? parseFloat(getComputedStyle(expRow2).animationDelay) : 0
      check('专家行错峰入场', expAnim === 'w1-item-in' && expD2 > expD1, expAnim + ' / ' + expD1 + ',' + expD2)
      const expShell = one('.w1')
      expShell.classList.add('motion-off')
      const expOff = expRow1 ? getComputedStyle(expRow1).animationName : ''
      expShell.classList.remove('motion-off')
      check('专家行入场受动效总闸控制', expOff === 'none', expOff)
      byText('.w1-experts .w1-capmini', '新建专家')?.click()
      const formReady = await waitFor(() => !!one('.w1-expform'), 2000)
      setValue(one('.w1-expform .w1-expfield input'), '冒烟专家')
      setValue(one('.w1-expform textarea'), '你是冒烟测试专家。')
      byText('.w1-expformops .w1-capmini', '保存专家')?.click()
      const saved = await waitFor(
        () => all('.w1-explist .w1-exprow').some((r) => r.textContent?.includes('冒烟专家')),
        3000
      )
      const persisted = (await window.ws.experts.list()).find((e) => e.name === '冒烟专家')
      check(
        '自定义专家新建并落库',
        formReady && saved && !!persisted && persisted.builtin === false,
        persisted ? persisted.id : 'missing'
      )
      byText('.w1-experts .w1-capmini', '市场')?.click()
      const marketReady = await waitFor(() => !!one('.w1-expmarket'), 2000)
      await waitFor(() => {
        const btn = byText('.w1-expsrcform .w1-capmini', '添加源')
        return !!btn && !btn.disabled
      }, 3000)
      const srcInputs = all('.w1-expsrcform input')
      setValue(srcInputs[0], 'smoke-src')
      setValue(srcInputs[1], EXPERT_SRC)
      byText('.w1-expsrcform .w1-capmini', '添加源')?.click()
      const listed = await waitFor(
        () => all('.w1-expentrylist .w1-exprow').some((r) => r.textContent?.includes('smoke-reviewer')),
        4000
      )
      check(
        '市场源添加并扫描出条目（跳过非专家 md）',
        marketReady && listed && all('.w1-expentrylist .w1-exprow').length === 1,
        String(all('.w1-expentrylist .w1-exprow').length) +
          ' 条目 / ' +
          String(all('.w1-expsrcrow').length) +
          ' 源 / global=' +
          String(EXPERT_SRC) +
          ' / url=' +
          (all('.w1-expsrcform input')[1]?.value ?? '') +
          ' / name=' +
          (all('.w1-expsrcform input')[0]?.value ?? '')
      )
      const entryAnim = one('.w1-expentrylist .w1-exprow')
        ? getComputedStyle(one('.w1-expentrylist .w1-exprow')).animationName
        : ''
      const srcAnim = one('.w1-expsrcrow') ? getComputedStyle(one('.w1-expsrcrow')).animationName : ''
      check('市场条目与源行入场动效', entryAnim === 'w1-item-in' && srcAnim === 'w1-item-in', entryAnim + ' / ' + srcAnim)
      all('.w1-expentrylist .w1-exprow')
        .find((r) => r.textContent?.includes('smoke-reviewer'))
        ?.querySelector('.w1-fleetopen')?.click()
      const imported = await waitFor(
        async () => (await window.ws.experts.list()).some((e) => e.id === 'smoke-reviewer'),
        3000
      )
      check('市场专家一键导入落库', imported, String(imported))
      all('.w1-explist .w1-exprow')
        .find((r) => r.textContent?.includes('冒烟专家'))
        ?.querySelector('.w1-expops .w1-fleetopen')?.click()
      const personaSession = await waitFor(
        async () =>
          (await window.ws.agent.sessions()).sessions.some((s) => s.persona === '你是冒烟测试专家。'),
        3000
      )
      check('专家新建会话携带人设快照', personaSession, String(personaSession))
      // 等舰队退出动画结束再重开，避免复用旧实例把「专家」开关反向关掉
      await waitFor(() => !one('.w1-fleetsheet'), 3000)
      one('.w1-st-fleet')?.click()
      await waitFor(() => !!one('.w1-fleetsheet'), 2000)
      // 重开仍可能复用退出动画里的旧实例（专家 tab 还开着），单击会反向关掉；确保 tab 激活后再断言
      for (let i = 0; i < 2; i += 1) {
        const btn = byText('.w1-fleetheadmeta .w1-capmini', '专家')
        if (btn?.classList.contains('pri')) break
        btn?.click()
        await waitFor(
          () => byText('.w1-fleetheadmeta .w1-capmini', '专家')?.classList.contains('pri'),
          1500
        )
      }
      await waitFor(() => all('.w1-explist .w1-exprow').length >= 4, 3000)
      all('.w1-explist .w1-exprow')
        .find((r) => r.textContent?.includes('冒烟专家'))
        ?.querySelector('.w1-fleetarchive')?.click()
      await waitFor(
        () =>
          all('.w1-explist .w1-exprow')
            .find((r) => r.textContent?.includes('冒烟专家'))
            ?.querySelector('.w1-fleetarchive')
            ?.textContent?.includes('确认删除'),
        2000
      )
      all('.w1-explist .w1-exprow')
        .find((r) => r.textContent?.includes('冒烟专家'))
        ?.querySelector('.w1-fleetarchive')?.click()
      const removed = await waitFor(
        async () => !(await window.ws.experts.list()).some((e) => e.name === '冒烟专家'),
        3000
      )
      const delNames = (await window.ws.experts.list()).map((e) => e.name).join(',')
      check(
        '自定义专家两段确认删除',
        removed,
        String(removed) +
          ' / db=' +
          delNames +
          ' / panel=' +
          all('.w1-explist .w1-exprow')
            .map((r) => (r.textContent ?? '').slice(0, 10))
            .join('|')
      )
      one('.w1-fleetclose')?.click()
      return { checks }
    })()`)
    results.checks.push(...experts.checks)
  } catch (error) {
    results.checks.push({ name: '专家与市场验证', ok: false, detail: String(error) })
  }

  // 提示词模板：数据层 + 设置管理分区 + Composer / 选择器插入。
  try {
    const prompts = await win.webContents.executeJavaScript(`(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail: String(detail).slice(0, 120) })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const setValue = (el, value) => {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
        el.setSelectionRange(value.length, value.length)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const ws = window.ws
      const saved = await ws.prompts.save({ name: '冒烟审查', body: '审查 {文件} 并给出建议' })
      const listed = (await ws.prompts.list()).some((t) => t.id === saved.id)
      check('提示词模板保存落库', !!saved.id && listed, saved.id)

      one('.w1-settings')?.click()
      await waitFor(() => !!one('.w1-settings-sheet'), 2000)
      const sectionShown = await waitFor(
        () => (one('.w1-setgroup[aria-label="提示词模板"]')?.textContent ?? '').includes('冒烟审查'),
        2000
      )
      check('设置页提示词分区列出模板', sectionShown, one('.w1-setgroup[aria-label="提示词模板"]')?.textContent?.slice(0, 40) ?? 'missing')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
      await waitFor(() => !one('.w1-settings-sheet'), 2000)

      const navAgent = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === 'Agent')
      navAgent?.click()
      await sleep(600)
      one('.w1-gadd')?.click()
      await waitFor(() => !!one('.w1-aworkspacegate .w1-pb'), 2000)
      one('.w1-aworkspacegate .w1-pb')?.click()
      await waitFor(() => one('#composer-input') && !one('#composer-input').disabled, 3000)
      const input = one('#composer-input')
      let pickerShown = false
      if (input && !input.disabled) {
        setValue(input, '/')
        pickerShown = await waitFor(
          () => (one('.w1-ctxpick-list[aria-label="提示词模板"]')?.textContent ?? '').includes('冒烟审查'),
          2000
        )
      }
      check('Composer / 弹出模板选择器', pickerShown, one('#composer-input')?.disabled ? 'input disabled' : 'picker')
      byText('.w1-ctxpick-list[aria-label="提示词模板"] .w1-ctxpick-row', '冒烟审查')?.click()
      const inserted = await waitFor(() => (one('#composer-input')?.value ?? '').includes('审查'), 2000)
      check('选择模板插入正文', inserted, one('#composer-input')?.value?.slice(0, 40) ?? 'missing')
      await ws.prompts.remove(saved.id)
      return { checks }
    })()`)
    results.checks.push(...prompts.checks)
  } catch (error) {
    results.checks.push({ name: '提示词模板验证', ok: false, detail: String(error) })
  }

  // 每日笔记：今日视图入口 → 创建并打开当天日记。
  try {
    const daily = await win.webContents.executeJavaScript(`(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail: String(detail).slice(0, 100) })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const navToday = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '今日')
      navToday?.click()
      await sleep(500)
      const btn = one('button[aria-label="打开今日日记"]')
      check('今日视图有今日日记入口', !!btn, btn ? 'ok' : 'missing')
      btn?.click()
      const opened = await waitFor(() => one('.w1-navitem.on .w1-navtext b')?.textContent?.trim() === '笔记', 2000)
      const key = new Date().toLocaleDateString('sv-SE')
      const title = key + ' 日记'
      const found = await waitFor(async () => (await window.ws.notes.search(title, 5, '日记')).some((n) => n.text.split('\\n')[0] === title), 2000)
      check('今日日记创建并打开', opened && found, title)
      return { checks }
    })()`)
    results.checks.push(...daily.checks)
  } catch (error) {
    results.checks.push({ name: '每日笔记验证', ok: false, detail: String(error) })
  }

  // 炫酷样式与专注增强：进度环 / 聚光描边 / 全息箔光 / 环境音。
  try {
    const flair = await win.webContents.executeJavaScript(`(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail: String(detail).slice(0, 100) })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const waitFor = async (fn, timeout = 3000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const navToday = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === '今日')
      navToday?.click()
      await sleep(500)
      const rings = all('.w1-timeprog .w1-tpring')
      check('今日进度环渲染（今日/今年）', rings.length === 2 && (one('.w1-timeprog')?.getAttribute('aria-label') ?? '').includes('%'), rings.length + ' 环')
      check('卡片聚光描边层存在', !!one('.w1-card .w1-spotborder'), one('.w1-card .w1-spotborder') ? 'ok' : 'missing')
      const tiltCard = one('.w1-bento .w1-card')
      if (tiltCard) tiltCard.style.animation = 'none'
      await sleep(80)
      const cardTransform = tiltCard ? getComputedStyle(tiltCard).transform : ''
      check('今日卡片不再 3D 微倾', !cardTransform.includes('matrix3d'), cardTransform.slice(0, 30))
      const shiftLayer = one('.w1-card .w1-shiftlayer')
      const shiftTransform = shiftLayer ? getComputedStyle(shiftLayer).transform : 'none'
      const shiftSkewed = shiftTransform.startsWith('matrix(') && !shiftTransform.startsWith('matrix(1, 0, 0, 1,')
      check('Shift 错层不旋转（内框不歪）', !!shiftLayer && !shiftSkewed, shiftTransform.slice(0, 30))
      const fxLayers = !!one('.w1-fx') && !!one('.w1-aurora') && !!one('.w1-grid') && !!one('.w1-grain')
      check('全局氛围特效层渲染', fxLayers, fxLayers ? 'ok' : 'missing')
      const grainOk = !!one('.w1-grain') && getComputedStyle(one('.w1-grain')).pointerEvents === 'none'
      check('胶片颗粒层存在且不拦交互', grainOk, grainOk ? 'ok' : 'missing')

      one('.w1-acts .w1-btn.pri')?.click()
      const focusOpen = await waitFor(() => !!one('.w1-focus-box'), 2000)
      check('专注盒全息箔光层存在', focusOpen && !!one('.w1-focus-foil'), one('.w1-focus-foil') ? 'ok' : 'missing')
      const soundBtn = byText('.w1-focus-acts .w1-pb', '环境音')
      check('专注环境音开关存在', !!soundBtn, soundBtn?.textContent ?? 'missing')
      soundBtn?.click()
      const cycled = await waitFor(() => (byText('.w1-focus-acts .w1-pb', '白噪音') ?? null) !== null, 1500)
      check('环境音可切换白噪音', cycled, byText('.w1-focus-acts .w1-pb', '白噪音')?.textContent ?? 'missing')
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
      await waitFor(() => !one('.w1-focus-box'), 2000)
      return { checks }
    })()`)
    results.checks.push(...flair.checks)
  } catch (error) {
    results.checks.push({ name: '炫酷样式与专注增强验证', ok: false, detail: String(error) })
  }

  // 新功能批：自定义强调色 / 会话时间轴 / CSV 预览。
  try {
    const batch = await win.webContents.executeJavaScript(`(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail: String(detail).slice(0, 100) })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const waitFor = async (fn, timeout = 4000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))

      if (one('.w1-settings-sheet')) { esc(); await waitFor(() => !one('.w1-settings-sheet')) }
      one('.w1-settings')?.click()
      await waitFor(() => !!one('.w1-settings-sheet'))
      await sleep(300)
      const pick = one('.w1-accentpick')
      check('设置页有强调色选择器', !!pick, pick ? 'ok' : 'missing')
      if (pick) {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(pick, '#ff0000')
        pick.dispatchEvent(new Event('input', { bubbles: true }))
        await sleep(100)
        const token = getComputedStyle(document.documentElement).getPropertyValue('--ac-rgb').trim()
        check('强调色写入根令牌', token === '255 0 0', token)
        pick.closest('.w1-setrow')?.querySelector('.w1-setbtn')?.click()
        await sleep(100)
      }
      esc()
      await waitFor(() => !one('.w1-settings-sheet'))

      if (one('.w1-fleetsheet')) { one('.w1-fleetclose')?.click(); await waitFor(() => !one('.w1-fleetsheet')) }
      one('.w1-st-fleet')?.click()
      await waitFor(() => !!one('.w1-fleetsheet'))
      await sleep(300)
      const tlBtn = byText('.w1-fleetheadmeta .w1-capmini', '时间轴')
      check('舰队有时间轴入口', !!tlBtn, tlBtn ? 'ok' : 'missing')
      tlBtn?.click()
      const tlOpen = await waitFor(() => !!one('.w1-timeline') || (one('.w1-fleetusage')?.textContent ?? '').includes('还没有运行记录'))
      check('时间轴面板可打开', tlOpen, one('.w1-timeline') ? 'timeline' : 'empty')
      one('.w1-fleetclose')?.click()
      await waitFor(() => !one('.w1-fleetsheet'))

      const navAgent = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === 'Agent')
      navAgent?.click()
      await sleep(600)
      if (one('#composer-input')?.disabled) {
        one('.w1-gadd')?.click()
        await waitFor(() => !!one('.w1-aworkspacegate .w1-pb'))
        one('.w1-aworkspacegate .w1-pb')?.click()
        await waitFor(() => one('#composer-input') && !one('#composer-input').disabled)
      }
      one('.w1-aworkspacefiles')?.click()
      const wsOpen = await waitFor(() => !!one('.w1-wssheet'))
      byText('.w1-wssheet button', 'data.csv')?.click()
      const csvTable = await waitFor(() => !!one('.w1-csvtable'))
      check('CSV 文件预览为表格', wsOpen && csvTable && (one('.w1-csvtable')?.textContent ?? '').includes('苹果'), one('.w1-csvtable') ? 'table' : 'missing')
      esc()
      await waitFor(() => !one('.w1-wssheet'))
      return { checks }
    })()`)
    results.checks.push(...batch.checks)
  } catch (error) {
    results.checks.push({ name: '新功能批验证', ok: false, detail: String(error) })
  }

  // 舒服体验：呼吸引导 / 按钮弹簧 / 完成提示音开关 / 平滑滚动。
  try {
    const comfort = await win.webContents.executeJavaScript(`(async () => {
      const checks = []
      const check = (name, ok, detail = '') => checks.push({ name, ok, detail: String(detail).slice(0, 100) })
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const all = (sel) => [...document.querySelectorAll(sel)]
      const one = (sel) => document.querySelector(sel)
      const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
      const waitFor = async (fn, timeout = 4000) => {
        const started = Date.now()
        while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(120) }
        return false
      }
      const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
      const navTo = async (label) => {
        all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === label)?.click()
        await sleep(600)
      }

      await navTo('今日')
      const breathBtn = one('button[aria-label="打开呼吸引导"]')
      check('今日有呼吸引导入口', !!breathBtn, breathBtn ? 'ok' : 'missing')
      breathBtn?.click()
      const breathOpen = await waitFor(() => !!one('.w1-breath-box'))
      check('呼吸引导可打开', breathOpen, one('.w1-breath-orb') ? 'orb' : 'missing')
      esc()
      await waitFor(() => !one('.w1-breath-box'))

      const anyBtn = one('.w1-btn')
      const easing = anyBtn ? getComputedStyle(anyBtn).transitionTimingFunction : ''
      check('按钮弹簧回弹缓动', easing.includes('1.56'), easing.slice(0, 40))

      await navTo('任务')
      const scrollBehavior = one('.w1-todoscroll') ? getComputedStyle(one('.w1-todoscroll')).scrollBehavior : ''
      check('任务列表平滑滚动', scrollBehavior === 'smooth', scrollBehavior)

      if (one('.w1-settings-sheet')) { esc(); await waitFor(() => !one('.w1-settings-sheet')) }
      one('.w1-settings')?.click()
      await waitFor(() => !!one('.w1-settings-sheet'))
      await sleep(300)
      const chimeRow = byText('.w1-setrow', '完成提示音')
      check('设置页有完成提示音开关', !!chimeRow, chimeRow ? 'ok' : 'missing')
      esc()
      await waitFor(() => !one('.w1-settings-sheet'))
      return { checks }
    })()`)
    results.checks.push(...comfort.checks)
  } catch (error) {
    results.checks.push({ name: '舒服体验验证', ok: false, detail: String(error) })
  }

  // 面板加载错误态：摘掉真实 IPC handler 制造真实拒绝，再装回空数据 handler 验证重试恢复。
  // 必须放在所有断言之后：恢复用的 handler 返回空数据，前面的断言会读到假结果。
  try {
    const runPage = (code) =>
      win.webContents.executeJavaScript(`(async () => {
        const checks = []
        const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
        const all = (sel) => [...document.querySelectorAll(sel)]
        const one = (sel) => document.querySelector(sel)
        const byText = (sel, text) =>
      all(sel).find(
        (el) => el.textContent.includes(text) && !el.closest('[data-active="false"]')
      )
        const waitFor = async (fn, timeout = 6000) => {
          const started = Date.now()
          while (Date.now() - started < timeout) {
            try { if (await fn()) return true } catch {}
            await sleep(120)
          }
          return false
        }
        const currentLocalModel = () =>
          all('.w1-setpane')
            .find((pane) => getComputedStyle(pane).position !== 'absolute')
            ?.querySelector('.w1-localmodel') ?? null
        const esc = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))
        const closeFleet = async () => {
          if (one('.w1-fleetsheet')) { one('.w1-fleetclose')?.click(); await waitFor(() => !one('.w1-fleetsheet')) }
        }
        const openFleet = async () => {
          await closeFleet()
          one('.w1-st-fleet')?.click()
          await waitFor(() => !!one('.w1-fleetsheet'))
          await sleep(300)
        }
        const activateTab = async (label) => {
          for (let i = 0; i < 2; i++) {
            const b = byText('.w1-fleetheadmeta .w1-capmini', label)
            if (b?.classList.contains('pri')) return
            b?.click()
            await waitFor(() => byText('.w1-fleetheadmeta .w1-capmini', label)?.classList.contains('pri'), 2000)
          }
        }
        const closeSettings = async () => {
          // App 的全局 Esc 是 if/else 链：舰队 / 提醒面板开着时，Esc 先关它们。循环按几次，
          // 仍关不掉就直接点遮罩（SettingsSheet 的遮罩 mousedown 会关闭自己）。
          for (let i = 0; i < 3; i++) {
            if (!one('.w1-settings-sheet')) return
            esc()
            await waitFor(() => !one('.w1-settings-sheet'), 1200)
          }
          if (one('.w1-settings-sheet')) {
            // 只点「包着设置面板的那个遮罩」，避免点掉别处先匹配到的弹层遮罩。
            const sheet = one('.w1-settings-sheet')
            const backdrop = all('.w1-modalbackdrop').find((el) => el.contains(sheet))
            backdrop?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
            await waitFor(() => !one('.w1-settings-sheet'), 2000)
          }
        }
        const openSettings = async () => {
          // 反复「关→开」直到真的出现错误态卡片：旧实例不会重新读取（探针已确认 handler 生效）。
          for (let attempt = 0; attempt < 3; attempt++) {
            await closeSettings()
            // 冒烟窗口是透明非激活的，Chromium 可能暂停 rAF：这里只能用定时等待。
            await sleep(80)
            one('.w1-settings')?.click()
            await waitFor(() => !!one('.w1-settings-sheet'))
            const errored = await waitFor(
              () => all('.w1-localmodel').some((card) => !!card.querySelector('.w1-loaderr')),
              1500
            )
            if (errored) return
          }
          await waitFor(() => Boolean(currentLocalModel()), 3000)
          await sleep(300)
        }
        ${code}
        return { checks }
      })()`)

    ipcMain.removeHandler('agent:team-list')
    let r = await runPage(`
      await openFleet()
      await activateTab('团队')
      const err = await waitFor(() => !!one('.w1-teams .w1-loaderr'))
      check(
        '团队列表失败显示错误与重试',
        err && !!one('.w1-teams .w1-loaderr .w1-capmini'),
        one('.w1-teams .w1-loaderr')?.textContent?.slice(0, 60) ?? 'missing'
      )
    `)
    results.checks.push(...r.checks)
    ipcMain.handle('agent:team-list', () => [])
    r = await runPage(`
      const hadErr = !!one('.w1-teams .w1-loaderr')
      one('.w1-teams .w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () => (one('.w1-teams')?.textContent ?? '').includes('还没有团队')
      )
      check('团队列表重试后恢复', hadErr && ok, one('.w1-teams')?.textContent?.slice(0, 60) ?? 'missing')
      const noneAnim = one('.w1-teams .w1-fleetnone')
        ? getComputedStyle(one('.w1-teams .w1-fleetnone')).animationName
        : ''
      check('团队空态入场动效', noneAnim === 'w1-empty-in', noneAnim)
      await closeFleet()
    `)
    results.checks.push(...r.checks)

    ipcMain.removeHandler('experts:list')
    r = await runPage(`
      await openFleet()
      await activateTab('专家')
      const err = await waitFor(() => !!one('.w1-experts .w1-loaderr'))
      check(
        '专家列表失败显示错误与重试',
        err && !!one('.w1-experts .w1-loaderr .w1-capmini'),
        one('.w1-experts .w1-loaderr')?.textContent?.slice(0, 60) ?? 'missing'
      )
    `)
    results.checks.push(...r.checks)
    ipcMain.handle('experts:list', () => [])
    r = await runPage(`
      const hadErr = !!one('.w1-experts .w1-loaderr')
      one('.w1-experts .w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () => (one('.w1-experts')?.textContent ?? '').includes('还没有专家')
      )
      check('专家列表重试后恢复', hadErr && ok, one('.w1-experts')?.textContent?.slice(0, 60) ?? 'missing')
    `)
    results.checks.push(...r.checks)

    ipcMain.removeHandler('experts:market-sources')
    r = await runPage(`
      await activateTab('专家')
      const marketBtn = byText('.w1-experts .w1-capmini', '市场')
      if (!marketBtn?.classList.contains('pri')) marketBtn?.click()
      const err = await waitFor(() => !!one('.w1-expmarket .w1-loaderr'))
      check(
        '专家市场失败显示错误与重试',
        err && !!one('.w1-expmarket .w1-loaderr .w1-capmini'),
        one('.w1-expmarket .w1-loaderr')?.textContent?.slice(0, 60) ?? 'missing'
      )
    `)
    results.checks.push(...r.checks)
    ipcMain.handle('experts:market-sources', () => [])
    r = await runPage(`
      const hadErr = !!one('.w1-expmarket .w1-loaderr')
      one('.w1-expmarket .w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () => (one('.w1-expmarket')?.textContent ?? '').includes('还没有市场源')
      )
      check('专家市场重试后恢复', hadErr && ok, one('.w1-expmarket')?.textContent?.slice(0, 60) ?? 'missing')
      await closeFleet()
    `)
    results.checks.push(...r.checks)

    // 用抛错的 handler 制造真实拒绝（仍走真实 IPC 路径）：只 removeHandler 时，
    // 复跑中出现过卡片全新挂载却读取成功的情况，错误态就永远等不到。
    ipcMain.removeHandler('agent:local-model-get')
    ipcMain.handle('agent:local-model-get', () => {
      throw new Error('smoke: 本机模型读取失败')
    })
    r = await runPage(`
      await openSettings()
      // openSettings 关不掉早已开着的面板时，卡片不会重挂载也就不会重读；切走再切回设置页签
      // 会按 settingsTab 重建 pane，强制重读（面板本身不用关）。
      for (let attempt = 0; attempt < 3; attempt++) {
        if (all('.w1-localmodel').some((card) => !!card.querySelector('.w1-loaderr'))) break
        if (all('.w1-localmodel').length > 0) {
          byText('.w1-settabs button', '能力中心')?.click()
          await waitFor(() => all('.w1-localmodel').length === 0, 2000)
        }
        byText('.w1-settabs button', '基础')?.click()
        await waitFor(
          () => all('.w1-localmodel').some((card) => !!card.querySelector('.w1-loaderr')),
          3000
        )
      }
      // 探针：渲染层此刻能不能看到抛错的 handler（区分「卡片没重读」与「handler 没生效」）。
      const probeRead = await window.ws.agent
        .getLocalModel()
        .then(() => 'ok', (error) => 'err:' + String(error?.message ?? error))
      // 直接在所有卡片里找错误态：残留的旧面板 / 退场面板会让 currentLocalModel() 选到已经读成功的旧实例。
      const errCard = () => all('.w1-localmodel').find((card) => !!card.querySelector('.w1-loaderr')) ?? null
      const err = await waitFor(() => Boolean(errCard()))
      const localModel = errCard()
      check(
        '本机模型读取失败显示错误与重试',
        err && !!localModel?.querySelector('.w1-loaderr .w1-capmini') && localModel?.querySelector('input')?.disabled === true,
        (localModel?.querySelector('.w1-loaderr')?.textContent ?? 'missing') +
          ' | card=' + Boolean(localModel) +
          ' | cards=' + all('.w1-localmodel').length +
          ' | sheets=' + all('.w1-settings-sheet').length +
          ' | panes=' + all('.w1-setpane').length +
          ' | paneIdx=' + all('.w1-setpane').findIndex((pane) => pane.contains(localModel)) +
          ' | tab=' + (all('.w1-settablabel').find((el) => el.closest('button')?.getAttribute('aria-selected') === 'true')?.textContent?.trim() ?? 'none') +
          ' | probe=' + probeRead +
          ' | sheet=' + Boolean(one('.w1-settings-sheet')) +
          ' | disabled=' + String(localModel?.querySelector('input')?.disabled)
      )
    `)
    results.checks.push(...r.checks)
    ipcMain.removeHandler('agent:local-model-get')
    ipcMain.handle('agent:local-model-get', () => ({ enabled: false, baseUrl: '', model: '' }))
    r = await runPage(`
      const errCard = all('.w1-localmodel').find((card) => !!card.querySelector('.w1-loaderr')) ?? null
      const hadErr = Boolean(errCard)
      errCard?.querySelector('.w1-loaderr .w1-capmini')?.click()
      const ok = await waitFor(
        () =>
          !all('.w1-localmodel').some((card) => !!card.querySelector('.w1-loaderr')) &&
          all('.w1-localmodel').some((card) => card.querySelector('input')?.disabled === false)
      )
      const latestModel = currentLocalModel()
      check('本机模型重试后恢复', hadErr && ok, latestModel?.textContent?.slice(0, 60) ?? 'missing')
      await closeSettings()
    `)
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
  const checks = []
  const check = (name, ok, detail = '') => checks.push({ name, ok, detail })
  const inboxCount = () =>
    mainWin.webContents.executeJavaScript(`(() => {
      const row = [...document.querySelectorAll('.w1-todorow')].find(
        (el) => el.querySelector('.w1-todolabel')?.textContent?.trim() === '收集箱'
      )
      return Number(row?.querySelector('.w1-todocount')?.textContent ?? -1)
    })()`)

  await mainWin.webContents.executeJavaScript(`(() => {
    const item = [...document.querySelectorAll('.w1-navitem')].find(
      (node) => node.querySelector('.w1-navtext b')?.textContent?.trim() === '任务'
    )
    item?.click()
  })()`)
  await sleep(500)

  const before = await inboxCount()
  await mainWin.webContents.executeJavaScript('window.ws.capture.open()')
  await sleep(900)

  const captureWin = BrowserWindow.getAllWindows().find((window) =>
    window.webContents.getURL().includes('#capture')
  )
  check('捕获窗打开', Boolean(captureWin))

  if (captureWin) {
    await captureWin.webContents.executeJavaScript(`(() => {
      const input = document.querySelector('.cap-input')
      if (!input) return false
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, '冒烟捕获任务')
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      return true
    })()`)
    await sleep(900)
    check('捕获后窗口隐藏', !captureWin.isVisible())
    captureWin.destroy()
  }

  const after = await inboxCount()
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

// 可复用性能审计（npm run perf）：真实主进程 + 临时库灌数据，零额度、不调真实模型。
// 测长列表滚动帧间隔/p95、视图切换与勾选延迟、长任务、auto-animate 增删开销。
const { app } = require('electron')
const collectPerfFailures = require('./lib/perf-gate.cjs')
const { join } = require('node:path')
const { mkdirSync, mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')

const root = mkdtempSync(join(tmpdir(), 'ws-perf-'))
const dataDir = join(root, 'data')
const userDir = join(root, 'user')
mkdirSync(dataDir, { recursive: true })
mkdirSync(userDir, { recursive: true })
const cleanup = () => {
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch {}
}
process.on('exit', cleanup)
process.env.WS_DATA_DIR = dataDir
process.env.WS_DISABLE_CAPTURE_SHORTCUT = '1'
process.env.WS_REMINDER_TICK_MS = '3600000'
process.env.WS_ATTENTION_LOG = '1'
app.setPath('userData', userDir)

let win = null
const nativeRenderErrors = []
app.on('browser-window-created', (_e, created) => {
  if (!win) win = created
  created.webContents.on('console-message', (event) => {
    if (event.level === 'error') nativeRenderErrors.push(event.message)
  })
})
for (const event of ['render-process-gone', 'unresponsive']) {
  app.on(event, (_event, ...args) => {
    nativeRenderErrors.push(`${event}: ${String(args[0] ?? '')}`)
  })
}
require('../out/main/index.js')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitForWindow(timeout = 25000) {
  const started = Date.now()
  while (!win && Date.now() - started < timeout) await sleep(100)
  if (!win) throw new Error('主窗口未创建')
  return win
}

async function run() {
  if (process.env.WS_PERF_INJECT_FATAL === '1') throw new Error('WS_PERF_INJECT_FATAL')
  await waitForWindow()
  if (win.webContents.isLoadingMainFrame())
    await new Promise((r) => win.webContents.once('did-finish-load', r))
  win.setSkipTaskbar(true)
  win.setOpacity(0)
  win.showInactive()
  // 错误监听必须通过新文档脚本注入后再重载，才能捕获应用启动窗口。
  await win.webContents.executeJavaScript(`(() => {
    window.__WS_PERF_ERRORS__ = []
    addEventListener('error', (event) => window.__WS_PERF_ERRORS__.push(event.message || 'window error'))
    addEventListener('unhandledrejection', (event) => window.__WS_PERF_ERRORS__.push(String(event.reason)))
    return true
  })()`)
  const debuggerApi = win.webContents.debugger
  debuggerApi.attach('1.3')
  await debuggerApi.sendCommand('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => {
      window.__WS_PERF_ERRORS__ = []
      addEventListener('error', (event) => window.__WS_PERF_ERRORS__.push(event.message || 'window error'))
      addEventListener('unhandledrejection', (event) => window.__WS_PERF_ERRORS__.push(String(event.reason)))
    })()`
  })
  const reloaded = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('performance audit reload timed out')), 30000)
    win.webContents.once('did-finish-load', () => {
      clearTimeout(timer)
      resolve()
    })
  })
  await debuggerApi.sendCommand('Page.reload', { ignoreCache: true })
  await reloaded
  const reloadStarted = Date.now()
  while (Date.now() - reloadStarted < 30000) {
    if (await win.webContents.executeJavaScript(`Boolean(document.querySelector('.w1.is-booted'))`))
      break
    await sleep(100)
  }
  if (
    !(await win.webContents.executeJavaScript(`Boolean(document.querySelector('.w1.is-booted'))`))
  ) {
    throw new Error('performance audit shell did not boot after reload')
  }
  await sleep(2000)

  const result = await win.webContents.executeJavaScript(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const one = (s) => document.querySelector(s)
    const all = (s) => [...document.querySelectorAll(s)]
    const ws = window.ws
    const out = { seed: {}, scroll: {}, interaction: { taskToggleMs: null }, longtasks: {}, autoAnimate: {} }
    const renderErrors = window.__WS_PERF_ERRORS__ ?? []

    const seedStartedAt = performance.now()
    const measureFrames = async (action, ms = 1100) => {
      const deltas = []; let last = performance.now(); let raf
      const loop = (t) => { deltas.push(t - last); last = t; raf = requestAnimationFrame(loop) }
      raf = requestAnimationFrame(loop)
      await action()
      await sleep(ms)
      cancelAnimationFrame(raf)
      deltas.shift()
      if (!deltas.length) return { avg: 0, p95: 0, max: 0, jank: 0, frames: 0 }
      const sorted = [...deltas].sort((a, b) => a - b)
      return {
        avg: +(deltas.reduce((a, b) => a + b, 0) / deltas.length).toFixed(1),
        p95: +(sorted[Math.floor(sorted.length * 0.95)] || 0).toFixed(1),
        max: +Math.max(...deltas).toFixed(1),
        jank: deltas.filter((d) => d > 33).length,
        frames: deltas.length
      }
    }
    const waitFor = async (fn, timeout = 3000) => {
      const started = Date.now()
      while (Date.now() - started < timeout) { try { if (await fn()) return true } catch {} await sleep(50) }
      return false
    }
    const navTo = async (label) => {
      const item = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === label)
      item?.click(); await sleep(700)
    }
    const scrollContainer = () => {
      const cands = all('div').filter((el) => el.scrollHeight > el.clientHeight + 50 && el.clientHeight > 200)
      return cands.sort((a, b) => b.scrollHeight - a.scrollHeight)[0] || null
    }
    const scrollTest = async (el) => {
      if (!el) return null
      el.scrollTop = 0; await sleep(150)
      return measureFrames(async () => {
        const step = Math.max(120, el.scrollHeight / 40)
        for (let y = 0; y <= el.scrollHeight; y += step) { el.scrollTop = y; await sleep(16) }
      }, 400)
    }

    for (let i = 0; i < 400; i++) {
      const next = (i + 1) % 400
      await ws.notes.create('图谱性能节点 ' + i + '\\n[[图谱性能节点 ' + next + ']]', 'graph-perf')
    }

    let ltCount = 0, longtasksObserved = false
    const ltSamples = []
    const timeline = { observerStart: Math.round(performance.now()) }
    let currentPhase = 'warmup'
    const mark = (name) => {
      timeline[name] = Math.round(performance.now())
      currentPhase = name
    }
    try {
      const obs = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          ltCount++
          ltSamples.push({ start: Math.round(e.startTime), duration: Math.round(e.duration), phase: currentPhase })
        }
      })
      obs.observe({ entryTypes: ['longtask'] })
      longtasksObserved = true
    } catch {}

    await navTo('笔记'); await sleep(500)
    all('.w1-nvgraphbtn').find((el) => el.textContent?.trim() === '图谱')?.click()
    const graphWarmed = await waitFor(() => all('.w1-gnode').length === 400, 5000)
    if (!graphWarmed) renderErrors.push('graph400 warmup nodes were not rendered')
    all('.w1-nvgraphbtn').find((el) => el.textContent?.trim() === '列表')?.click()
    await waitFor(() => !one('.w1-notegraphcanvas'), 3000)

    window.__WS_GRAPH_LAYOUT_MS__ = undefined
    const graphLongTasksBefore = ltCount
    const graphStartedAt = performance.now()
    all('.w1-nvgraphbtn').find((el) => el.textContent?.trim() === '图谱')?.click()
    const graphReady = await waitFor(
      () => all('.w1-gnode').length === 400 && Number.isFinite(window.__WS_GRAPH_LAYOUT_MS__),
      5000
    )
    out.interaction.graph400ReadyMs = Math.round(performance.now() - graphStartedAt)
    out.interaction.graph400Ms = Math.round(window.__WS_GRAPH_LAYOUT_MS__ ?? performance.now() - graphStartedAt)
    out.interaction.graph400LongTasks = ltCount - graphLongTasksBefore
    if (!graphReady) renderErrors.push('graph400 nodes were not rendered')
    all('.w1-nvgraphbtn').find((el) => el.textContent?.trim() === '列表')?.click()
    await waitFor(() => Boolean(one('.w1-nvlist')), 3000)

    mark('seedNotesStart')
    for (let i = 0; i < 800; i += 16) await Promise.all(Array.from({ length: Math.min(16, 800 - i) }, (_, k) => ws.notes.create('性能测试笔记 ' + (i + k) + '：这是一段用于滚动测试的正文内容，包含一些文字以撑开行高。', 'perf')))
    mark('seedNotesEnd')
    out.seed.notes = 800
    let tasks = 0
    mark('seedTasksStart')
    for (let i = 0; i < 500; i += 16) { const batch = await Promise.allSettled(Array.from({ length: Math.min(16, 500 - i) }, (_, k) => ws.tasks.create({ title: '性能任务 ' + (i + k) }))); tasks += batch.filter((r) => r.status === 'fulfilled').length }
    mark('seedTasksEnd')
    out.seed.tasks = tasks
    await ws.agent.createSession({ id: 's-perf', agent: 'claude', title: '性能会话' })
    for (let i = 0; i < 150; i++) {
      await ws.agent.saveMessage({ id: 'm-perf-' + i, sessionId: 's-perf', role: i % 2 ? 'assistant' : 'user', text: '性能消息 ' + i + '：' + '内容'.repeat(20), timeLabel: '刚刚', createdAt: Date.now() + i, origin: 'app' })
    }
    out.seed.messages = 150
    out.seedMs = Math.round(performance.now() - seedStartedAt)

    mark('scrollStart')
    const ltBeforeInteraction = ltSamples.length
    mark('scroll:notes')
    await navTo('笔记'); await sleep(500)
    out.scroll.notes = await scrollTest(scrollContainer())
    mark('scroll:tasks')
    await navTo('任务'); await sleep(500)
    out.scroll.tasks = await scrollTest(scrollContainer())
    mark('scroll:agent')
    await navTo('Agent'); await sleep(700)
    out.scroll.agent = await scrollTest(scrollContainer())

    const switchLatency = async (label) => {
      const item = all('.w1-navitem').find((el) => el.querySelector('.w1-navtext b')?.textContent?.trim() === label)
      if (!item) throw new Error('navigation target missing: ' + label)
      const start = performance.now()
      item.click()
      const ready = await waitFor(() => {
        const roots = { 今日: '.w1-main', 任务: '.w1-todos', Agent: '.w1-agent', 笔记: '.w1-notesview', 学习: '.w1-learn' }
        return one('.w1-navitem.on .w1-navtext b')?.textContent?.trim() === label && Boolean(one(roots[label]))
      }, 2000)
      if (!ready) throw new Error('navigation target did not render: ' + label)
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      return Math.round(performance.now() - start)
    }
    for (const label of ['今日', '任务', 'Agent', '笔记', '学习']) await navTo(label)
    mark('viewSwitch')
    out.interaction.viewSwitch = {
      today: await switchLatency('今日'),
      tasks: await switchLatency('任务'),
      notes: await switchLatency('笔记'),
      learning: await switchLatency('学习')
    }

    await navTo('任务'); await sleep(500)
    mark('taskToggle')
    const checkbox = one('.w1-todocb:not([disabled])')
    if (checkbox) {
      const start = performance.now()
      checkbox.click()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      out.interaction.taskToggleMs = Math.round(performance.now() - start)
    } else {
      renderErrors.push('task toggle checkbox was not rendered')
    }

    await navTo('任务'); await sleep(400)
    mark('autoAnimate')
    const ids = []
    out.autoAnimate.addRemove = await measureFrames(async () => {
      for (let i = 0; i < 25; i++) {
        try { const t = await ws.tasks.create({ title: '动效压测 ' + i }); if (t && t.id) ids.push(t.id) } catch {}
        await sleep(20)
      }
      for (const id of ids) { try { await ws.tasks.remove(id) } catch {} await sleep(15) }
    }, 300)

    const interactionSamples = ltSamples.slice(ltBeforeInteraction)
    const interactionTotal = interactionSamples.reduce((sum, sample) => sum + sample.duration, 0)
    const interactionMax = interactionSamples.reduce((max, sample) => Math.max(max, sample.duration), 0)
    out.longtasks = {
      observed: longtasksObserved,
      count: interactionSamples.length,
      maxMs: Math.round(interactionMax),
      totalMs: Math.round(interactionTotal),
      window: 'scroll -> view switch -> toggle -> autoAnimate',
      prepareCount: ltBeforeInteraction,
      prepareMaxMs: Math.round(
        ltSamples.slice(0, ltBeforeInteraction).reduce((max, sample) => Math.max(max, sample.duration), 0)
      ),
      samples: interactionSamples,
      prepareSamples: ltSamples.slice(0, ltBeforeInteraction),
      timeline
    }
    out.renderErrors = [...new Set(renderErrors)]
    return out
  })()`)
  debuggerApi.detach()
  return result
}

const quitForPerf = (code) => {
  // 不能用 process.exitCode + app.quit()：Electron 退出时不会把非零码带出来，发布门禁就检测不到 perf 失败。
  // app.exit 不触发 before-quit / will-quit：先手动关库（主进程的 before-quit 处理器），再清临时目录，
  // 否则 Windows 上文件仍被占用、目录会残留在 %TEMP%。
  try {
    app.emit('before-quit', { preventDefault() {} })
  } catch {
    // 退出路径不再抛错
  }
  cleanup()
  app.exit(code)
}

run()
  .then((result) => {
    if (process.env.WS_PERF_INJECT_ZERO_FRAMES === '1') result.scroll.notes.frames = 0
    result.renderErrors = [...new Set([...(result.renderErrors || []), ...nativeRenderErrors])]
    console.log(`PERF_RESULT ${JSON.stringify(result, null, 2)}`)
    const failures = collectPerfFailures(result)
    if (failures.length) {
      console.error(`PERF_GATE_FAILED ${JSON.stringify(failures)}`)
      cleanup()
      quitForPerf(1)
      return
    }
    cleanup()
    quitForPerf(0)
  })
  .catch((error) => {
    if (nativeRenderErrors.length)
      console.error(`PERF_RENDER_ERRORS ${JSON.stringify(nativeRenderErrors)}`)
    console.log(`PERF_FATAL ${String(error?.stack || error)}`)
    cleanup()
    quitForPerf(1)
  })

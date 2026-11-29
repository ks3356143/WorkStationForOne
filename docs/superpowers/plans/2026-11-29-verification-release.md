# v0.96.0 验证与发布门禁 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 runtime-verify、perf、便携包和冒烟升级为可信发布门禁，并提供严格顺序的 `release:check`。

**Architecture:** 抽取可单测的 DevTools 发现、性能判定、冒烟汇总与发布编排 helper；Electron 脚本继续走真实主进程、preload、SQLite 和打包产物。所有失败路径都必须非零退出，并保留诊断报告。

**Tech Stack:** Node.js 24、Electron 45、Vitest、WebSocket/CDP、SQLite、npm scripts。

**Spec:** `docs/superpowers/specs/2026-11-29-reliability-security-performance-design.md`

## Global Constraints

- 保留 v0.94.0–v0.95.0 全部动效；本轮只修复缺陷，不重做视觉系统。
- 保持 Electron `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 不添加 `--dangerously-*` 参数，不修改 `~/.claude`、`~/.codex`、CC Switch 或桌面客户端配置。
- 不新增数据库字段或 IPC 通道；共享类型仅允许增加可选内部字段。
- 所有安全策略 fail-closed；读取失败不得默认放行或默认启用危险工具。
- 每个切片先跑针对性测试与 typecheck，完整回归只在收尾运行。
- 未经用户明确要求，不创建 Git 提交或推送。
- 不得把 `.screenshots/`、`dist/`、`.qoder/` 加入版本库。

---

### Task 1: 动态 DevTools 端点发现

**Files:**
- Create: `scripts/lib/devtools.mjs`
- Create: `scripts/lib/devtools.test.mjs`

**Interfaces:**
- Produces: `readDevToolsActivePort(profileDir: string, options?: { timeoutMs?: number; intervalMs?: number }): Promise<number>`
- Produces: `listPageTargets(port: number, fetchImpl?: typeof fetch): Promise<Array<{ type: string; webSocketDebuggerUrl?: string }>>`

- [ ] **Step 1: Write failing tests**

```js
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listPageTargets, readDevToolsActivePort } from './devtools.mjs'

describe('DevTools discovery', () => {
  it('reads the ephemeral port from DevToolsActivePort', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ws-devtools-'))
    try {
      writeFileSync(join(dir, 'DevToolsActivePort'), '54321\n/devtools/browser/test\n')
      await expect(readDevToolsActivePort(dir, { timeoutMs: 500, intervalMs: 10 })).resolves.toBe(54321)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('rejects malformed or missing port files', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ws-devtools-'))
    try {
      writeFileSync(join(dir, 'DevToolsActivePort'), 'not-a-port\n')
      await expect(readDevToolsActivePort(dir, { timeoutMs: 80, intervalMs: 10 })).rejects.toThrow(
        'DevToolsActivePort'
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('returns only page targets with websocket URLs', async () => {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => [
        { type: 'page', webSocketDebuggerUrl: 'ws://page' },
        { type: 'service_worker' },
        { type: 'page' }
      ]
    })
    await expect(listPageTargets(1234, fetchImpl)).resolves.toEqual([
      { type: 'page', webSocketDebuggerUrl: 'ws://page' }
    ])
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- scripts/lib/devtools.test.mjs`
Expected: FAIL because `scripts/lib/devtools.mjs` does not exist.

- [ ] **Step 3: Implement helper**

```js
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

export async function readDevToolsActivePort(
  profileDir,
  { timeoutMs = 30000, intervalMs = 50 } = {}
) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const text = await readFile(join(profileDir, 'DevToolsActivePort'), 'utf8')
      const port = Number(text.split(/\r?\n/, 1)[0])
      if (Number.isInteger(port) && port > 0 && port < 65536) return port
    } catch {}
    await sleep(intervalMs)
  }
  throw new Error(`timeout: DevToolsActivePort (${timeoutMs}ms)`)
}

export async function listPageTargets(port, fetchImpl = fetch) {
  const response = await fetchImpl(`http://127.0.0.1:${port}/json/list`)
  if (!response.ok) throw new Error(`DevTools /json/list -> ${response.status}`)
  const targets = await response.json()
  if (!Array.isArray(targets)) throw new Error('DevTools /json/list did not return an array')
  return targets.filter((target) => target?.type === 'page' && target.webSocketDebuggerUrl)
}
```

- [ ] **Step 4: Run tests to verify GREEN**

Run: `npm test -- scripts/lib/devtools.test.mjs`
Expected: 3 tests pass.

### Task 2: runtime-verify 真门禁

**Files:**
- Modify: `scripts/runtime-verify.mjs`

**Interfaces:**
- Consumes: Task 1 helpers。
- Produces: `WS_VERIFY_INJECT_CONSOLE_ERROR=1` 强制注入一次意外渲染错误。
- Produces: `.screenshots/runtime-report.json` 分离 expected 与 unexpected console errors。

- [ ] **Step 1: Add failing gate probe**

```bash
WS_VERIFY_INJECT_CONSOLE_ERROR=1 node scripts/runtime-verify.mjs
code=$?
test "$code" -ne 0
```

- [ ] **Step 2: Run probe to verify RED**

Run the command above against current code.
Expected: FAIL because the environment variable is ignored and runtime-verify exits 0.

- [ ] **Step 3: Implement dynamic port, report directory and exit gate**
  在每次 launch 前删除临时 profile 的 `DevToolsActivePort`，Electron 参数改为 `--remote-debugging-port=0`，用 Task 1 helper 读取端口并选择第一个 page target。phase-1 shell boot 后支持注入 `console.error('WS_VERIFY_INJECTED_ERROR')`。所有报告写入前调用 `mkdir('.screenshots', { recursive: true })`。最终退出码同时考虑断言失败、意外控制台错误和未捕获异常：

```js
process.exitCode =
  report.summary.failed > 0 ||
  report.summary.unexpectedConsoleErrors > 0 ||
  report.summary.exceptions > 0
    ? 1
    : 0
```

`main().catch` 保留现有清理逻辑，并通过同一 `writeReport()` 写失败报告后退出 1。

- [ ] **Step 4: Verify GREEN and clean-checkout behavior**

```bash
npm run verify
WS_VERIFY_INJECT_CONSOLE_ERROR=1 node scripts/runtime-verify.mjs; test $? -ne 0
rm -rf .screenshots
npm run verify
test -f .screenshots/runtime-report.json
```

Expected: clean run passes; injected run exits 1; missing `.screenshots/` is recreated.

### Task 3: perf 有效性与阈值门禁

**Files:**
- Create: `scripts/lib/perf-gate.cjs`
- Create: `scripts/lib/perf-gate.test.mjs`
- Modify: `scripts/perf-audit.cjs`

**Interfaces:**
- Produces: `collectPerfFailures(result: PerfResult): string[]`
- Produces: `WS_PERF_INJECT_ZERO_FRAMES=1`、`WS_PERF_INJECT_FATAL=1` 负例测试缝。
- `PerfResult` 增加 `renderErrors` 与 `longtasks.observed`。

- [ ] **Step 1: Write failing gate tests**

```js
import { describe, expect, it } from 'vitest'
import collectPerfFailures from './perf-gate.cjs'

const valid = {
  seed: { notes: 800, tasks: 500, messages: 150 },
  scroll: {
    notes: { frames: 60, jank: 0 },
    tasks: { frames: 60, jank: 0 },
    agent: { frames: 60, jank: 0 }
  },
  interaction: {
    viewSwitch: { today: 40, tasks: 45, notes: 50, learning: 55 },
    taskToggleMs: 20
  },
  longtasks: { observed: true, count: 0, maxMs: 0, totalMs: 0 },
  autoAnimate: { addRemove: { frames: 25, jank: 0 } },
  renderErrors: []
}

describe('perf gate', () => {
  it('accepts a complete valid audit', () => {
    expect(collectPerfFailures(valid)).toEqual([])
  })

  it('rejects zero frames, non-finite metrics and render errors', () => {
    const result = structuredClone(valid)
    result.scroll.notes.frames = 0
    result.interaction.taskToggleMs = Number.NaN
    result.renderErrors.push('boom')
    expect(collectPerfFailures(result)).toEqual(
      expect.arrayContaining([
        'scroll.notes.frames must be >= 10',
        'interaction.taskToggleMs must be finite',
        'renderErrors must be empty'
      ])
    )
  })

  it('enforces every performance threshold', () => {
    const result = structuredClone(valid)
    result.scroll.tasks.jank = 1
    result.autoAnimate.addRemove.jank = 1
    result.longtasks.count = 1
    result.interaction.viewSwitch.notes = 121
    result.interaction.taskToggleMs = 51
    expect(collectPerfFailures(result)).toHaveLength(5)
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- scripts/lib/perf-gate.test.mjs`
Expected: FAIL because `perf-gate.cjs` does not exist.

- [ ] **Step 3: Implement pure gate**

```js
function walkNumbers(value, path, failures) {
  if (typeof value === 'number' && !Number.isFinite(value)) failures.push(`${path} must be finite`)
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) walkNumbers(child, `${path}.${key}`, failures)
  }
}

function collectPerfFailures(result) {
  const failures = []
  walkNumbers(result, 'result', failures)
  for (const [name, count] of Object.entries({ notes: 800, tasks: 500, messages: 150 })) {
    if (result.seed?.[name] !== count) failures.push(`seed.${name} must equal ${count}`)
  }
  for (const name of ['notes', 'tasks', 'agent']) {
    if (!(result.scroll?.[name]?.frames >= 10)) failures.push(`scroll.${name}.frames must be >= 10`)
    if (result.scroll?.[name]?.jank !== 0) failures.push(`scroll.${name}.jank must equal 0`)
  }
  if (!(result.autoAnimate?.addRemove?.frames >= 10)) {
    failures.push('autoAnimate.addRemove.frames must be >= 10')
  }
  if (result.autoAnimate?.addRemove?.jank !== 0) {
    failures.push('autoAnimate.addRemove.jank must equal 0')
  }
  if (result.longtasks?.observed !== true) failures.push('longtasks observer was unavailable')
  if (result.longtasks?.count !== 0) failures.push('longtasks.count must equal 0')
  for (const [name, ms] of Object.entries(result.interaction?.viewSwitch ?? {})) {
    if (!(ms <= 120)) failures.push(`interaction.viewSwitch.${name} must be <= 120`)
  }
  if (!(result.interaction?.taskToggleMs <= 50)) {
    failures.push('interaction.taskToggleMs must be <= 50')
  }
  if (result.renderErrors?.length) failures.push('renderErrors must be empty')
  return failures
}

module.exports = collectPerfFailures
```

- [ ] **Step 4: Wire gate into Electron and ensure nonzero exit**
  在 renderer audit 中收集 `error`、`unhandledrejection` 与 long-task observer 可用性；`taskToggleMs` 找不到可用 checkbox 时返回 `null`，由 gate 判失败。`run()` 返回 result；支持两个负例环境变量。尾部改为：

```js
const collectPerfFailures = require('./lib/perf-gate.cjs')

run()
  .then((result) => {
    if (process.env.WS_PERF_INJECT_ZERO_FRAMES === '1') result.scroll.notes.frames = 0
    console.log(`PERF_RESULT ${JSON.stringify(result, null, 2)}`)
    const failures = collectPerfFailures(result)
    if (failures.length) {
      console.error(`PERF_GATE_FAILED ${JSON.stringify(failures)}`)
      app.exit(1)
      return
    }
    app.exit(0)
  })
  .catch((error) => {
    console.log(`PERF_FATAL ${String(error?.stack || error)}`)
    app.exit(1)
  })
```

- [ ] **Step 5: Verify GREEN and negative paths**

```bash
npm test -- scripts/lib/perf-gate.test.mjs
npm run perf
WS_PERF_INJECT_ZERO_FRAMES=1 node scripts/perf-audit.mjs; test $? -ne 0
WS_PERF_INJECT_FATAL=1 node scripts/perf-audit.mjs; test $? -ne 0
```

Expected: valid audit exits 0; zero-frame and fatal audits exit 1; Electron closes in all paths.

### Task 4: 便携包真启动

**Files:**
- Create: `scripts/portable-smoke.mjs`
- Create: `scripts/portable-smoke.test.mjs`
- Modify: `scripts/package.mjs`
- Modify: `package.json`

**Interfaces:**
- Produces: `smokePortablePackage({ exe, cwd, env, timeoutMs }): Promise<{ title: string; booted: boolean; errors: string[] }>`
- Produces: `npm run package:smoke`
- Produces: `node scripts/package.mjs --skip-portable-smoke` 仅供 release 编排。

- [ ] **Step 1: Write failing portable-smoke test**

```js
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { smokePortablePackage } from './portable-smoke.mjs'

describe('portable smoke', () => {
  it('fails before spawn when the packaged executable is missing', async () => {
    await expect(
      smokePortablePackage({
        exe: join(tmpdir(), 'ws-missing-portable.exe'),
        cwd: process.cwd(),
        env: {}
      })
    ).rejects.toThrow('portable executable not found')
  })
})
```

- [ ] **Step 2: Run test to verify RED**

Run: `npm test -- scripts/portable-smoke.test.mjs`
Expected: FAIL because `scripts/portable-smoke.mjs` does not exist.

- [ ] **Step 3: Implement isolated portable launch**
  创建临时 data/user 目录，spawn `WorkStationForOne.exe`，注入 `WS_DATA_DIR`、`WS_DISABLE_CAPTURE_SHORTCUT=1`、`--user-data-dir=<temp>`、`--remote-debugging-port=0`，用 Task 1 helper 找 page target。CDP 收集 `Runtime.exceptionThrown`、`Runtime.consoleAPICalled(type=error)`、`Log.entryAdded(level=error)`，enable 后 reload 一次并条件等待 `.w1.is-booted`。断言标题、`readyState='complete'`、`window.require/process` 均为 undefined。finally 关闭 WebSocket、结束进程树并清理临时目录；Windows 优雅关闭超时后用 `taskkill /PID <pid> /T /F`。

- [ ] **Step 4: Make packaging fail fast and launch by default**
  `package.mjs` 构建前检查 `electron.exe` 存在；重命名后检查 `WorkStationForOne.exe` 存在。除非传 `--skip-portable-smoke`，否则调用 `smokePortablePackage()`。package.json 增加：

```json
"package:smoke": "node scripts/portable-smoke.mjs",
"release:check": "node scripts/release-check.mjs"
```

- [ ] **Step 5: Verify GREEN**

```bash
npm test -- scripts/portable-smoke.test.mjs
npm run package
npm run package:smoke
```

Expected: missing executable fails immediately; package and standalone smoke launch the real EXE and clean up.

### Task 5: release:check 严格顺序编排

**Files:**
- Create: `scripts/release-check.mjs`
- Create: `scripts/release-check.test.mjs`
- Modify: `package.json`

**Interfaces:**
- Produces: `RELEASE_STAGES`
- Produces: `runReleaseStages(runner?: typeof spawnSync): Promise<number>`

- [ ] **Step 1: Write failing orchestration tests**

```js
import { describe, expect, it } from 'vitest'
import { RELEASE_STAGES, runReleaseStages } from './release-check.mjs'

describe('release check', () => {
  it('declares the exact release order', () => {
    expect(RELEASE_STAGES.map((stage) => stage.name)).toEqual([
      'typecheck', 'check', 'test', 'smoke', 'verify', 'perf', 'package', 'package:smoke'
    ])
  })

  it('stops immediately after the first failed stage', async () => {
    const calls = []
    const code = await runReleaseStages((_command, args) => {
      calls.push(args.join(' '))
      return { status: args[1] === 'check' ? 2 : 0 }
    })
    expect(code).toBe(2)
    expect(calls).toEqual(['run typecheck', 'run check'])
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- scripts/release-check.test.mjs`
Expected: FAIL because `scripts/release-check.mjs` does not exist.

- [ ] **Step 3: Implement runner**

```js
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const RELEASE_STAGES = [
  { name: 'typecheck', args: ['run', 'typecheck'] },
  { name: 'check', args: ['run', 'check'] },
  { name: 'test', args: ['run', 'test'] },
  { name: 'smoke', args: ['run', 'smoke'] },
  { name: 'verify', args: ['run', 'verify'] },
  { name: 'perf', args: ['run', 'perf'] },
  { name: 'package', args: ['run', 'package', '--', '--skip-portable-smoke'] },
  { name: 'package:smoke', args: ['run', 'package:smoke'] }
]

export async function runReleaseStages(runner = spawnSync) {
  for (const stage of RELEASE_STAGES) {
    console.log(`\n[release:check] ${stage.name}`)
    const result = runner('npm', stage.args, {
      stdio: 'inherit',
      shell: process.platform === 'win32'
    })
    if (result.status !== 0) return result.status ?? 1
  }
  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runReleaseStages()
}
```

- [ ] **Step 4: Verify GREEN**

```bash
npm test -- scripts/release-check.test.mjs
npm run release:check
```

Expected: unit tests pass; full command runs every stage in order and stops at first nonzero exit.

### Task 6: smoke 条件等待与 skipped 口径

**Files:**
- Create: `scripts/lib/smoke-summary.cjs`
- Create: `scripts/lib/smoke-summary.test.mjs`
- Modify: `scripts/smoke.cjs`

**Interfaces:**
- Produces: `summarizeChecks(checks: SmokeCheck[]): { total, passed, failed, skipped }`
- `SmokeCheck = { name: string; ok: boolean | null; skipped?: boolean; detail?: string }`
- Produces: `WS_SMOKE_FORCE_MONDAY=1` 确定性触发周一分支。

- [ ] **Step 1: Write failing summary and source-contract tests**

```js
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import summarizeChecks from './smoke-summary.cjs'

describe('smoke summary', () => {
  it('separates skipped checks from passed and failed', () => {
    expect(summarizeChecks([
      { name: 'a', ok: true },
      { name: 'b', ok: null, skipped: true },
      { name: 'c', ok: false }
    ])).toEqual({ total: 3, passed: 1, failed: 1, skipped: 1 })
  })

  it('keeps navigation helpers free of fixed sleeps', () => {
    const source = readFileSync(new URL('../smoke.cjs', import.meta.url), 'utf8')
    const block = source.slice(source.indexOf('const navTo'), source.indexOf('const taskRow'))
    expect(block).not.toContain('await sleep(')
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- scripts/lib/smoke-summary.test.mjs`
Expected: FAIL because helper is missing and `navTo` contains `await sleep(600)`.

- [ ] **Step 3: Implement summary and conditional navigation**

```js
function summarizeChecks(checks) {
  const skipped = checks.filter((check) => check.skipped === true)
  const failed = checks.filter((check) => check.skipped !== true && !check.ok)
  const passed = checks.filter((check) => check.skipped !== true && check.ok)
  return { total: checks.length, passed: passed.length, failed: failed.length, skipped: skipped.length }
}

module.exports = summarizeChecks
```

renderer harness 的 `check` 增加第四参 `skipped`，skipped 时存 `ok:null`。`navTo` 点击后同时等待 `activeNav()===label` 与目标根节点出现；`taskScopeTo` 等待 `.w1-todorow.on .w1-todolabel` 匹配。`openPalette` 等待 `.w1-paletteinput`。其余固定 sleep 仅保留在明确的动画帧/过渡断言处并就近注释原因。注入 `window.__WS_SMOKE_FORCE_MONDAY__`，周一分支改为：

```js
check('过去日期可补打卡', false, '周一没有过去日期，跳过', true)
check('补打卡可再次取消', false, '周一没有过去日期，跳过', true)
```

最终 JSON 使用 `summarizeChecks(results.checks)`，失败统计排除 skipped。

- [ ] **Step 4: Verify GREEN and deterministic skipped output**

```bash
npm test -- scripts/lib/smoke-summary.test.mjs
npm run smoke
WS_SMOKE_FORCE_MONDAY=1 npm run smoke
```

Expected: normal run `skipped:0`; forced-Monday run exits 0 with `skipped:2`.

### Task 7: 文档与版本口径

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `docs/development/smoke.md`

**Interfaces:**
- 记录 verify 意外错误门禁、perf 阈值、便携包启动、`release:check`、smoke `passed/failed/skipped` 语义。
- 补 `0.93.0`（2026-11-15）；版本号统一升级留到三轨整合。

- [ ] **Step 1: Add failing documentation contract checks**

```bash
node -e "const fs=require('fs');const c=fs.readFileSync('CHANGELOG.md','utf8');if(!c.includes('## [0.93.0] - 2026-11-15'))process.exit(1)"
node -e "const fs=require('fs');const s=fs.readFileSync('docs/development/smoke.md','utf8');if(!s.includes('skipped')||!s.includes('release:check'))process.exit(1)"
```

- [ ] **Step 2: Run checks to verify RED**

Expected: both checks fail against current documentation.

- [ ] **Step 3: Backfill 0.93.0 and update verification wording**
  在 0.94.0 与 0.92.1 之间插入 0.93.0：任务月视图、今日心情与趋势、今日专注与番茄钟、命令面板计算器。`[Unreleased]` 记录轨道二变化。`docs/development/smoke.md` 增加结果口径、`release:check` 顺序、生成目录忽略说明，并删除固定“585 项通过”的过期口径。

- [ ] **Step 4: Verify GREEN**

```bash
node -e "const fs=require('fs');const c=fs.readFileSync('CHANGELOG.md','utf8');if(!c.includes('## [0.93.0] - 2026-11-15'))process.exit(1)"
node -e "const fs=require('fs');const s=fs.readFileSync('docs/development/smoke.md','utf8');if(!s.includes('skipped')||!s.includes('release:check'))process.exit(1)"
git diff --check
```

Expected: all documentation contracts pass.

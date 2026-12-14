# 审查批次 D-3：PluginsTab 纯逻辑下沉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `PluginsTab` 里重复的市场快照补丁、本机导入选择规则、两段确认与源表单校验移进 `lib` 并补单测，组件只留 IPC 编排与 JSX，运行行为逐字不变。

**Architecture:** 三个新纯函数模块。`plugin-market` 收掉 `installSkill` / `removeSkill` 里**逐字重复两份**的市场快照补丁，外加文件预览与 Codex 版本行派生；`plugin-import` 承担勾选切换、按 Agent 过滤出真实存在的导入项、导入汇总；`plugin-messages` 承担 skill / plugin 两套确认键与按钮文案、源表单 trim 校验、组件标签查表。**一行式 notify 模板不下沉**——那不是规则也不是派生，抽出去只多一层间接。

**Tech Stack:** React 19 + TypeScript；Vitest（Node 环境，无 DOM）；Biome。

**Spec:** `docs/审查报告-2026-12-08.md` 第 353–355 行（批次 D）。前两批：D-1 NotesView（0.97.21，`28d8ee0`）、D-2 McpTab（0.97.22，`6413e17`）。

## Global Constraints

- 仅支持 Windows 的 Electron 应用；保持 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 本批**不改**数据库、迁移、IPC 契约、preload 桥、样式文件与冒烟脚本。纯渲染层重构。
- 组件只做编排，不重复业务规则；纯规则放进小接口并测试（`AGENTS.md`）。
- 新 lib 函数不得依赖 `document` / `window` / React。
- 版本号按 patch 递增：`0.97.22` → `0.97.23`，只写 `package.json`（`package-lock.json` 同步两处）。
- 文档用中文；`docs/status.md` 是唯一状态快照。
- 验证节奏：改动期间只跑 `npm run typecheck` + 定向测试；`smoke`（两轮）与 `verify` 放最后各跑一次。不跑截图矩阵。
- **不自动提交**：全链验证通过后停下，等用户明确说提交/推送。
- 行为逐字不变：文案（含空格、`·`、`+`、全角括号）与判定边界照抄现状。
- 新文件写完先 `npm run fmt` 再 `npm run check`。

## File Structure

| 文件 | 职责 |
| --- | --- |
| Create `src/renderer/src/lib/plugin-market.ts` | `markMarketInstalled` / `skillFilePreview` / `codexPluginVersionLine` |
| Create `src/renderer/src/lib/plugin-market.test.ts` | 钉住快照补丁只改目标项、null 透传、40 文件上限、版本行后缀 |
| Create `src/renderer/src/lib/plugin-import.ts` | `ImportSelection` / `EMPTY_IMPORT_SELECTION` / `toggleImportSelection` / `localImportPayload` / `localImportSummary` |
| Create `src/renderer/src/lib/plugin-import.test.ts` | 钉住勾选切换、跨 Agent 过滤、空选判定、汇总文案 |
| Create `src/renderer/src/lib/plugin-messages.ts` | 两套确认键与文案 / `pluginSourceInput` / `componentLabel` |
| Create `src/renderer/src/lib/plugin-messages.test.ts` | 钉住确认键命中、trim 校验、组件标签回退 |
| Modify `src/renderer/src/components/capability/PluginsTab.tsx` | 删掉搬走的逻辑，改为调用 lib |
| Modify `package.json` / `package-lock.json` / `docs/status.md` | 0.97.23 与状态条目 |

---

### Task 1: 市场快照与派生下沉到 `lib/plugin-market.ts`

**Files:**
- Create: `src/renderer/src/lib/plugin-market.ts`
- Test: `src/renderer/src/lib/plugin-market.test.ts`
- Modify: `src/renderer/src/components/capability/PluginsTab.tsx:126-135,213-222,612-617,731-736`

**Interfaces:**
- Consumes: `SkillMarketSnapshot` / `SkillMarketEntry` / `InstalledPluginRecord`（`@shared/ipc`）
- Produces:
  - `markMarketInstalled(snapshot: SkillMarketSnapshot | null, pluginId: string, installed: boolean): SkillMarketSnapshot | null`
  - `skillFilePreview(files: string[]): { visible: string[]; overflow: number }`
  - `codexPluginVersionLine(plugin: InstalledPluginRecord): string`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/plugin-market.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { InstalledPluginRecord, SkillMarketSnapshot } from '@shared/ipc'
import { codexPluginVersionLine, markMarketInstalled, skillFilePreview } from './plugin-market'

const entry = (pluginId: string, installed = false) => ({
  pluginId,
  name: pluginId,
  description: '',
  marketplace: 'claude-plugins-official',
  source: './x',
  installed,
  installCount: 0
})

const snapshot = (over: Partial<SkillMarketSnapshot> = {}): SkillMarketSnapshot => ({
  entries: [entry('a'), entry('b', true)],
  fetchedAt: 0,
  stale: false,
  ...over
})

const plugin = (over: Partial<InstalledPluginRecord> = {}): InstalledPluginRecord => ({
  id: 'p1',
  name: 'demo',
  market: 'codex',
  version: '',
  agent: 'codex',
  enabled: false,
  trusted: false,
  missingOnDisk: false,
  adopted: false,
  components: [],
  hasHooks: false,
  hasMcp: false,
  installPath: '',
  syncedSkills: [],
  ...over
})

describe('markMarketInstalled', () => {
  it('只改目标项的 installed，其它项保持同一引用', () => {
    const before = snapshot()
    const next = markMarketInstalled(before, 'a', true)
    expect(next?.entries[0].installed).toBe(true)
    expect(next?.entries[1]).toBe(before.entries[1])
    expect(before.entries[0].installed).toBe(false)
  })

  it('取消安装同样只改目标项', () => {
    expect(markMarketInstalled(snapshot(), 'b', false)?.entries[1].installed).toBe(false)
  })

  it('快照为 null 时原样透传，不造空快照', () => {
    expect(markMarketInstalled(null, 'a', true)).toBeNull()
  })

  it('保留 fetchedAt / stale / error 等元数据', () => {
    const next = markMarketInstalled(snapshot({ fetchedAt: 42, stale: true, error: '旧' }), 'a', true)
    expect(next?.fetchedAt).toBe(42)
    expect(next?.stale).toBe(true)
    expect(next?.error).toBe('旧')
  })

  it('目标不在清单里时内容不变', () => {
    const before = snapshot()
    expect(markMarketInstalled(before, 'missing', true)?.entries).toEqual(before.entries)
  })
})

describe('skillFilePreview', () => {
  it('最多列 40 个文件，其余折成溢出数', () => {
    const files = Array.from({ length: 45 }, (_, index) => `f${index}`)
    const preview = skillFilePreview(files)
    expect(preview.visible).toHaveLength(40)
    expect(preview.overflow).toBe(5)
  })

  it('不足 40 个时溢出为 0', () => {
    expect(skillFilePreview(['a'])).toEqual({ visible: ['a'], overflow: 0 })
    expect(skillFilePreview([])).toEqual({ visible: [], overflow: 0 })
  })
})

describe('codexPluginVersionLine', () => {
  it('无版本时显示未标注版本', () => {
    expect(codexPluginVersionLine(plugin())).toBe('未标注版本')
  })

  it('有同步 skill 时追加后缀', () => {
    expect(codexPluginVersionLine(plugin({ version: '1.2.0', syncedSkills: ['a', 'b'] }))).toBe(
      '1.2.0 · 已同步 2 个 skill'
    )
  })

  it('没有同步 skill 时不加后缀', () => {
    expect(codexPluginVersionLine(plugin({ version: '1.2.0' }))).toBe('1.2.0')
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/plugin-market.test.ts`
Expected: FAIL —— `Cannot find module './plugin-market'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/plugin-market.ts`：

```ts
import type { InstalledPluginRecord, SkillMarketSnapshot } from '@shared/ipc'

/** 安装 / 移除后只改目标条目的 installed，其余条目与快照元数据原样保留。 */
export function markMarketInstalled(
  snapshot: SkillMarketSnapshot | null,
  pluginId: string,
  installed: boolean
): SkillMarketSnapshot | null {
  if (!snapshot) return snapshot
  return {
    ...snapshot,
    entries: snapshot.entries.map((entry) =>
      entry.pluginId === pluginId ? { ...entry, installed } : entry
    )
  }
}

export function skillFilePreview(files: string[]): { visible: string[]; overflow: number } {
  return { visible: files.slice(0, 40), overflow: Math.max(0, files.length - 40) }
}

export function codexPluginVersionLine(plugin: InstalledPluginRecord): string {
  const version = plugin.version || '未标注版本'
  return plugin.syncedSkills.length > 0
    ? `${version} · 已同步 ${plugin.syncedSkills.length} 个 skill`
    : version
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/plugin-market.test.ts`
Expected: PASS（10 项）

- [x] **Step 5: 接线到组件**

`PluginsTab.tsx`：
1. 新增 `import { codexPluginVersionLine, markMarketInstalled, skillFilePreview } from '../../lib/plugin-market'`。
2. `installSkill` 的 `setMarket((snapshot) => …)` 整段改为 `setMarket((snapshot) => markMarketInstalled(snapshot, installed.id, true))`。
3. `removeSkill` 的 `setMarket((snapshot) => …)` 整段改为 `setMarket((snapshot) => markMarketInstalled(snapshot, skill.id, false))`。
4. Codex 行的 `<p>` 内容（原 612–617 行）改为 `<p>{codexPluginVersionLine(plugin)}</p>`。
5. 详情面板里 `inspection.files.slice(0, 40)` 与溢出判断改用预览：在 `inspection ? (` 分支内不方便加 const，直接在 JSX 用 `skillFilePreview(inspection.files)` 两次即可（纯函数、开销可忽略）：

```tsx
                          <div className="w1-skillfiles">
                            {skillFilePreview(inspection.files).visible.map((file) => (
                              <span key={file}>{file}</span>
                            ))}
                            {skillFilePreview(inspection.files).overflow > 0 ? (
                              <span>+{skillFilePreview(inspection.files).overflow} 个文件</span>
                            ) : null}
                          </div>
```

- [x] **Step 6: 格式化 + 类型检查 + 定向测试**

Run: `npm run fmt && npm run typecheck && npm test -- src/renderer/src/lib/plugin-market.test.ts`
Expected: 均通过

---

### Task 2: 本机导入选择下沉到 `lib/plugin-import.ts`

**Files:**
- Create: `src/renderer/src/lib/plugin-import.ts`
- Test: `src/renderer/src/lib/plugin-import.test.ts`
- Modify: `src/renderer/src/components/capability/PluginsTab.tsx:68-71,301,307-328,333-338`

**Interfaces:**
- Consumes: `LocalScanRecord` / `PluginAgent`（`@shared/ipc`）
- Produces:
  - `type ImportKind = 'markets' | 'plugins'`
  - `interface ImportSelection { markets: string[]; plugins: string[] }`
  - `const EMPTY_IMPORT_SELECTION: ImportSelection`
  - `toggleImportSelection(current: ImportSelection, kind: ImportKind, id: string): ImportSelection`
  - `localImportPayload(scan: LocalScanRecord[] | null, agent: PluginAgent, selection: ImportSelection): { markets: string[]; plugins: string[] }`
  - `interface LocalImportOutcome { importedMarkets: string[]; importedPlugins: string[]; skipped: Array<{ id: string; reason: string }> }`
  - `localImportSummary(outcome: LocalImportOutcome): string`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/plugin-import.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { LocalScanRecord } from '@shared/ipc'
import {
  EMPTY_IMPORT_SELECTION,
  localImportPayload,
  localImportSummary,
  toggleImportSelection,
  type ImportSelection
} from './plugin-import'

const scan = (over: Partial<LocalScanRecord> = {}): LocalScanRecord => ({
  agent: 'claude',
  detected: true,
  marketplaces: [{ name: 'official', source: './x', kind: 'git' }],
  plugins: [
    { id: 'p1', name: 'P1', market: 'official', version: '', enabled: false, installPath: '' }
  ],
  errors: [],
  ...over
})

describe('toggleImportSelection', () => {
  it('未选中则追加，已选中则移除，另一类不受影响', () => {
    const once = toggleImportSelection(EMPTY_IMPORT_SELECTION, 'markets', 'official')
    expect(once).toEqual({ markets: ['official'], plugins: [] })
    const twice = toggleImportSelection(once, 'markets', 'official')
    expect(twice).toEqual(EMPTY_IMPORT_SELECTION)
    const withPlugin = toggleImportSelection(once, 'plugins', 'p1')
    expect(withPlugin).toEqual({ markets: ['official'], plugins: ['p1'] })
  })

  it('不改原对象', () => {
    const before: ImportSelection = { markets: ['a'], plugins: [] }
    toggleImportSelection(before, 'markets', 'b')
    expect(before).toEqual({ markets: ['a'], plugins: [] })
  })
})

describe('localImportPayload', () => {
  it('只保留该 Agent 扫描结果里真实存在的项', () => {
    const selection: ImportSelection = { markets: ['official', 'ghost'], plugins: ['p1', 'nope'] }
    expect(localImportPayload([scan()], 'claude', selection)).toEqual({
      markets: ['official'],
      plugins: ['p1']
    })
  })

  it('另一个 Agent 的勾选项不会混进来', () => {
    const selection: ImportSelection = { markets: ['official'], plugins: ['p1'] }
    expect(localImportPayload([scan()], 'codex', selection)).toEqual({ markets: [], plugins: [] })
  })

  it('扫描为 null 或没有该 Agent 时返回空选', () => {
    const selection: ImportSelection = { markets: ['official'], plugins: ['p1'] }
    expect(localImportPayload(null, 'claude', selection)).toEqual({ markets: [], plugins: [] })
    expect(localImportPayload([], 'claude', selection)).toEqual({ markets: [], plugins: [] })
  })
})

describe('localImportSummary', () => {
  it('有跳过时追加跳过数', () => {
    expect(
      localImportSummary({
        importedMarkets: ['a'],
        importedPlugins: ['p1', 'p2'],
        skipped: [{ id: 'x', reason: '重名' }]
      })
    ).toBe('导入 1 个市场、2 个插件 · 1 项跳过')
  })

  it('没有跳过时不加后缀', () => {
    expect(
      localImportSummary({ importedMarkets: [], importedPlugins: ['p1'], skipped: [] })
    ).toBe('导入 0 个市场、1 个插件')
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/plugin-import.test.ts`
Expected: FAIL —— `Cannot find module './plugin-import'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/plugin-import.ts`：

```ts
import type { LocalScanRecord, PluginAgent } from '@shared/ipc'

export type ImportKind = 'markets' | 'plugins'

export interface ImportSelection {
  markets: string[]
  plugins: string[]
}

export const EMPTY_IMPORT_SELECTION: ImportSelection = { markets: [], plugins: [] }

export function toggleImportSelection(
  current: ImportSelection,
  kind: ImportKind,
  id: string
): ImportSelection {
  const list = current[kind]
  return {
    ...current,
    [kind]: list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
  }
}

/** 勾选是跨 Agent 共享的，提交前必须按当前 Agent 的扫描结果过滤掉不存在的项。 */
export function localImportPayload(
  scan: LocalScanRecord[] | null,
  agent: PluginAgent,
  selection: ImportSelection
): { markets: string[]; plugins: string[] } {
  const record = scan?.find((item) => item.agent === agent)
  return {
    markets: selection.markets.filter((id) => record?.marketplaces.some((m) => m.name === id)),
    plugins: selection.plugins.filter((id) => record?.plugins.some((p) => p.id === id))
  }
}

export interface LocalImportOutcome {
  importedMarkets: string[]
  importedPlugins: string[]
  skipped: Array<{ id: string; reason: string }>
}

export function localImportSummary(outcome: LocalImportOutcome): string {
  const skipped = outcome.skipped.length
  return `导入 ${outcome.importedMarkets.length} 个市场、${outcome.importedPlugins.length} 个插件${
    skipped > 0 ? ` · ${skipped} 项跳过` : ''
  }`
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/plugin-import.test.ts`
Expected: PASS（7 项）

- [x] **Step 5: 接线到组件**

`PluginsTab.tsx`：
1. 新增 `import { EMPTY_IMPORT_SELECTION, localImportPayload, localImportSummary, toggleImportSelection, type ImportSelection } from '../../lib/plugin-import'`。
2. `useState<{ markets: string[]; plugins: string[] }>({ markets: [], plugins: [] })` 改为 `useState<ImportSelection>(EMPTY_IMPORT_SELECTION)`。
3. `runScan` 的 `setImportSel({ markets: [], plugins: [] })` 改为 `setImportSel(EMPTY_IMPORT_SELECTION)`。
4. `toggleImport` 整个函数体改为 `setImportSel((current) => toggleImportSelection(current, kind, id))`。
5. `runLocalImport` 开头改为：

```ts
    const { markets, plugins } = localImportPayload(scan, agent, importSel)
    if (markets.length === 0 && plugins.length === 0) {
      notify('先勾选要导入的市场或插件')
      return
    }
```

6. 导入成功的 notify 改为 `notify(localImportSummary(outcome))`，删掉 `const skipped = …`。

- [x] **Step 6: 格式化 + 类型检查 + 定向测试**

Run: `npm run fmt && npm run typecheck && npm test -- src/renderer/src/lib/plugin-import.test.ts`
Expected: 均通过

---

### Task 3: 确认键、源表单校验与组件标签下沉到 `lib/plugin-messages.ts`

**Files:**
- Create: `src/renderer/src/lib/plugin-messages.ts`
- Test: `src/renderer/src/lib/plugin-messages.test.ts`
- Modify: `src/renderer/src/components/capability/PluginsTab.tsx:28-34,200-201,232-233,248-258,627,631,678,706,710`

**Interfaces:**
- Consumes: 无（纯字符串与查表）
- Produces:
  - `skillRemoveConfirmKey(id: string): string` → `skill:<id>`
  - `pluginRemoveConfirmKey(id: string): string` → `plug:<id>`
  - `skillRemoveLabel(id: string, confirmKey: string): string`
  - `pluginRemoveLabel(id: string, confirmKey: string): string`
  - `interface PluginSourceForm { name: string; url: string; ref: string }`
  - `pluginSourceInput(form: PluginSourceForm): PluginSourceForm | null`
  - `componentLabel(component: string): string`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/plugin-messages.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import {
  componentLabel,
  pluginRemoveConfirmKey,
  pluginRemoveLabel,
  pluginSourceInput,
  skillRemoveConfirmKey,
  skillRemoveLabel
} from './plugin-messages'

describe('两段确认', () => {
  it('skill 与 plugin 的确认键前缀不同', () => {
    expect(skillRemoveConfirmKey('s1')).toBe('skill:s1')
    expect(pluginRemoveConfirmKey('p1')).toBe('plug:p1')
  })

  it('skill 移除按钮只在命中时变确认移除', () => {
    expect(skillRemoveLabel('s1', skillRemoveConfirmKey('s1'))).toBe('确认移除')
    expect(skillRemoveLabel('s1', '')).toBe('移除')
    expect(skillRemoveLabel('s1', skillRemoveConfirmKey('other'))).toBe('移除')
  })

  it('plugin 卸载按钮只在命中时变确认卸载', () => {
    expect(pluginRemoveLabel('p1', pluginRemoveConfirmKey('p1'))).toBe('确认卸载')
    expect(pluginRemoveLabel('p1', '')).toBe('卸载')
  })

  it('skill 的确认键不会误触发 plugin 的确认态', () => {
    expect(pluginRemoveLabel('p1', skillRemoveConfirmKey('p1'))).toBe('卸载')
  })
})

describe('pluginSourceInput', () => {
  it('名称与地址都 trim，分支也 trim', () => {
    expect(pluginSourceInput({ name: ' community ', url: ' owner/repo ', ref: ' main ' })).toEqual({
      name: 'community',
      url: 'owner/repo',
      ref: 'main'
    })
  })

  it('名称或地址为空（含纯空白）时返回 null', () => {
    expect(pluginSourceInput({ name: '', url: 'owner/repo', ref: '' })).toBeNull()
    expect(pluginSourceInput({ name: '  ', url: 'owner/repo', ref: '' })).toBeNull()
    expect(pluginSourceInput({ name: 'community', url: '   ', ref: '' })).toBeNull()
  })

  it('分支可以留空', () => {
    expect(pluginSourceInput({ name: 'c', url: 'u', ref: '' })).toEqual({
      name: 'c',
      url: 'u',
      ref: ''
    })
  })
})

describe('componentLabel', () => {
  it('已知组件用中文标签', () => {
    expect(componentLabel('skills')).toBe('技能')
    expect(componentLabel('commands')).toBe('命令')
    expect(componentLabel('agents')).toBe('子代理')
    expect(componentLabel('hooks')).toBe('hooks')
    expect(componentLabel('mcp')).toBe('MCP')
  })

  it('未知组件原样返回', () => {
    expect(componentLabel('future-kind')).toBe('future-kind')
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/plugin-messages.test.ts`
Expected: FAIL —— `Cannot find module './plugin-messages'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/plugin-messages.ts`：

```ts
const COMPONENT_LABELS: Record<string, string> = {
  skills: '技能',
  commands: '命令',
  agents: '子代理',
  hooks: 'hooks',
  mcp: 'MCP'
}

export function componentLabel(component: string): string {
  return COMPONENT_LABELS[component] ?? component
}

export function skillRemoveConfirmKey(id: string): string {
  return `skill:${id}`
}

export function pluginRemoveConfirmKey(id: string): string {
  return `plug:${id}`
}

export function skillRemoveLabel(id: string, confirmKey: string): string {
  return confirmKey === skillRemoveConfirmKey(id) ? '确认移除' : '移除'
}

export function pluginRemoveLabel(id: string, confirmKey: string): string {
  return confirmKey === pluginRemoveConfirmKey(id) ? '确认卸载' : '卸载'
}

export interface PluginSourceForm {
  name: string
  url: string
  ref: string
}

/** 名称与地址必填（trim 后非空），分支可选；不合法返回 null 由调用方提示。 */
export function pluginSourceInput(form: PluginSourceForm): PluginSourceForm | null {
  const name = form.name.trim()
  const url = form.url.trim()
  if (!name || !url) return null
  return { name, url, ref: form.ref.trim() }
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/plugin-messages.test.ts`
Expected: PASS（10 项）

- [x] **Step 5: 接线到组件**

`PluginsTab.tsx`：
1. 新增 `import { componentLabel, pluginRemoveConfirmKey, pluginRemoveLabel, pluginSourceInput, skillRemoveConfirmKey, skillRemoveLabel, type PluginSourceForm } from '../../lib/plugin-messages'`。
2. 删掉第 28–34 行的 `COMPONENT_LABELS`。
3. `sourceForm` 的 state 类型改为 `useState<PluginSourceForm | null>(null)`。
4. `addSource` 开头改为：

```ts
    if (!api || !sourceForm || sourceBusy) return
    const input = pluginSourceInput(sourceForm)
    if (!input) {
      notify('填写名称与地址')
      return
    }
    setSourceBusy('add')
    void api
      .addPluginSource(input)
```

（删掉原来的 `const name = …` / `const url = …` / 空值判断与 `{ name, url, ref: sourceForm.ref.trim() }`。）
5. `removeSkill` 的确认判定与 `setConfirmKey` 改用 `skillRemoveConfirmKey(skill.id)`。
6. `removeCodexPlugin` 的确认判定与 `setConfirmKey` 改用 `pluginRemoveConfirmKey(plugin.id)`。
7. Codex 卸载按钮的 danger 类改为 `confirmKey === pluginRemoveConfirmKey(plugin.id) ? ' danger' : ''`，文案改为 `{pluginRemoveLabel(plugin.id, confirmKey)}`。
8. skill 移除按钮的 danger 类改为 `confirmKey === skillRemoveConfirmKey(skill.id) ? ' danger' : ''`，文案改为 `{skillRemoveLabel(skill.id, confirmKey)}`。
9. 组件标签渲染改为 `<i key={component}>{componentLabel(component)}</i>`。

- [x] **Step 6: 格式化 + Biome + 定向测试**

Run: `npm run fmt && npm run typecheck && npm run check && npm test -- src/renderer/src/lib/plugin-messages.test.ts`
Expected: 均通过（Biome 只允许既有的 5 条 `useTemplate` info）

---

### Task 4: 全链验证、版本与状态快照

**Files:**
- Modify: `package.json:3`、`package-lock.json`（两处 version）、`docs/status.md`

**Interfaces:**
- Consumes: Task 1–3 的全部 lib 导出
- Produces: 0.97.23 版本与 status.md 条目；无新增对外接口

- [x] **Step 1: 全量单测**

Run: `npm test`
Expected: 全绿，235 → 238 文件、1869 → 1896 项（新增 10 + 7 + 10 = 27 项；以真实输出为准）

- [x] **Step 2: 升版本**

`package.json` 与 `package-lock.json` 的 `0.97.22` → `0.97.23`（lock 两处）。

- [x] **Step 3: 第一轮冒烟（保留完整输出，不要 `| tail`）**

Run: `npm run smoke`
Expected: 682 项；`10-capability-plugins` 段必须通过。

- [x] **Step 4: 第二轮冒烟**

Run: `npm run smoke`
Expected: 与第一轮可比，插件段两轮都通过。

- [x] **Step 5: 运行时校验**

Run: `npm run verify`
Expected: 250/250，意外控制台错误 0。不与 `npm test` 并行。

- [x] **Step 6: 写 status.md 条目**

版本头改 v0.97.23，批次 D 说明追加 D-3，并在「可靠性与发布」末尾追加（数字用真实输出替换）：

```markdown
- 已重构（0.97.23，审查批次 D-3：PluginsTab 纯逻辑下沉）：`installSkill` / `removeSkill` 里逐字重复两份的市场快照补丁合并为 `lib/plugin-market.ts` 的 `markMarketInstalled`，同模块收 40 文件预览与 Codex 版本行派生；本机导入的勾选切换、按 Agent 过滤真实存在项与导入汇总移进 `lib/plugin-import.ts`；skill / plugin 两套确认键与按钮文案、源表单 trim 校验、组件标签查表移进 `lib/plugin-messages.ts`。一行式 notify 模板刻意留在组件。新增 27 项单测。验证：typecheck 与 Biome 无错误；238 文件 / 1896 项单测通过；两次完整冒烟（填真实通过/总数与失败项名字）；runtime-verify 250/250。
```

- [ ] **Step 7: 停下等用户确认提交**

不要自动 `git commit` / `git push`。汇报改动清单与验证数字，等用户明确说提交。

---

## 后续批次（各自独立成计划）

`TasksView`（1064 行 / 21 useState）、`AgentDock`（1048 行 / 13 useEffect，最复杂，放最后）。
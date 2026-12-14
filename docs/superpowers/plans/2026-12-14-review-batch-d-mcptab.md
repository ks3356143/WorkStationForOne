# 审查批次 D-2：McpTab 纯逻辑下沉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `McpTab` 的表单→保存入参规则、提示文案与徽标判定、工具面换位规则移进 `lib` 并补单测，组件只留 IPC 编排与 JSX，运行行为逐字不变。

**Architecture:** 三个新纯函数模块。`mcp-form` 承担表单状态与「stdio / http × headers / oauth」的入参分支（当前完全无测试，是最值得钉住的业务规则）；`mcp-messages` 承担全部提示文案、OAuth 徽标与两段确认的键/文案；`mcp-surface` 承担「首选分组固定置顶」的换位提示与更新后的列表补丁。所有 IPC 调用、busy 互斥、`setMcp` / `onSurfaceDirty` 编排留在组件。

**Tech Stack:** React 19 + TypeScript + Zustand；Vitest（Node 环境，无 DOM）；Biome。

**Spec:** `docs/审查报告-2026-12-08.md` 第 353–355 行（批次 D：大组件下沉，每个组件单独一批、单独验证）。前一批见 `2026-12-14-review-batch-d-notesview.md`（0.97.21，已提交 `28d8ee0`）。

## Global Constraints

- 仅支持 Windows 的 Electron 应用；保持 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 本批**不改**数据库、迁移、IPC 契约、preload 桥、样式文件与冒烟脚本。纯渲染层重构。
- 组件只做编排，不重复业务规则；纯规则放进小接口并测试（`AGENTS.md`）。
- 新 lib 函数不得依赖 `document` / `window` / React。
- 版本号按 patch 递增：`0.97.21` → `0.97.22`，只写 `package.json`（`package-lock.json` 同步两处）。
- 文档用中文；`docs/status.md` 是唯一状态快照。
- 验证节奏：改动期间只跑 `npm run typecheck` + 定向测试；`smoke`（两轮）与 `verify` 放最后各跑一次。不跑截图矩阵。
- **不自动提交**：全链验证通过后停下，等用户明确说提交/推送。
- 行为逐字不变：文案（含空格、`·`、`+`、全角括号）与判定边界照抄现状；测试先钉现状再搬。
- 新文件写完先 `npm run fmt` 再 `npm run check`（Biome 会重排 import 与换行，D-1 已踩过）。

## File Structure

| 文件 | 职责 |
| --- | --- |
| Create `src/renderer/src/lib/mcp-form.ts` | `McpFormState` / `EMPTY_MCP_FORM` / `mcpFormFromServer` / `mcpSaveInput` / `mcpFormShowsHeaders` |
| Create `src/renderer/src/lib/mcp-form.test.ts` | 钉住 args 拆行、auth 归一、oauth 省略 headers、env/header 只回填 key |
| Create `src/renderer/src/lib/mcp-messages.ts` | 导入汇总、工具权限/测试/更新提示、OAuth 徽标、两段确认键与按钮文案、工具标签 |
| Create `src/renderer/src/lib/mcp-messages.test.ts` | 逐字钉住文案与徽标三态、确认键匹配 |
| Create `src/renderer/src/lib/mcp-surface.ts` | `mcpMoveTitle`（首选分组置顶提示）/ `markMcpUpdated` |
| Create `src/renderer/src/lib/mcp-surface.test.ts` | 钉住边界索引、跨首选组提示、更新后只改目标项 |
| Modify `src/renderer/src/components/capability/McpTab.tsx` | 删掉搬走的逻辑，改为调用 lib |
| Modify `package.json` / `package-lock.json` / `docs/status.md` | 0.97.22 与状态条目 |

---

### Task 1: 表单与保存入参下沉到 `lib/mcp-form.ts`

**Files:**
- Create: `src/renderer/src/lib/mcp-form.ts`
- Test: `src/renderer/src/lib/mcp-form.test.ts`
- Modify: `src/renderer/src/components/capability/McpTab.tsx:27-74,295-316,580`

**Interfaces:**
- Consumes: `keyPlaceholders` / `parseKeyValueLines`（`./capabilities`）；`ExternalMcpServerRecord` / `ExternalMcpSaveInput` / `ExternalMcpAuthMode` / `ExternalMcpTargets`（`@shared/ipc`）
- Produces:
  - `interface McpFormState { id?: string; name: string; description: string; transport: 'stdio' | 'http'; auth: ExternalMcpAuthMode; command: string; args: string; url: string; env: string; headers: string; targets: ExternalMcpTargets }`
  - `const EMPTY_MCP_FORM: McpFormState`
  - `mcpFormFromServer(server: ExternalMcpServerRecord): McpFormState`
  - `mcpSaveInput(form: McpFormState): ExternalMcpSaveInput`
  - `mcpFormShowsHeaders(form: McpFormState): boolean`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/mcp-form.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { ExternalMcpServerRecord } from '@shared/ipc'
import {
  EMPTY_MCP_FORM,
  mcpFormFromServer,
  mcpFormShowsHeaders,
  mcpSaveInput,
  type McpFormState
} from './mcp-form'

const server = (over: Partial<ExternalMcpServerRecord> = {}): ExternalMcpServerRecord => ({
  id: 'mcp-1',
  auth: 'headers',
  oauth: null,
  key: 'memory',
  name: 'Memory',
  description: '记忆服务',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', 'pkg'],
  url: '',
  envKeys: [],
  headerKeys: [],
  targets: 'both',
  source: 'catalog',
  catalogId: 'memory',
  version: '',
  enabled: false,
  trusted: false,
  toolNames: [],
  tools: [],
  lastTestAt: null,
  lastError: '',
  createdAt: 0,
  updatedAt: 0,
  ...over
})

const form = (over: Partial<McpFormState> = {}): McpFormState => ({ ...EMPTY_MCP_FORM, ...over })

describe('mcpFormFromServer', () => {
  it('args 按行拼回，env / header 只回填 key 占位不回填值', () => {
    const next = mcpFormFromServer(
      server({ args: ['-y', 'pkg'], envKeys: ['TOKEN'], headerKeys: ['X-Key'] })
    )
    expect(next.args).toBe('-y\npkg')
    expect(next.env).toBe('TOKEN=')
    expect(next.headers).toBe('X-Key=')
    expect(next.id).toBe('mcp-1')
  })
})

describe('mcpSaveInput', () => {
  it('stdio：args 按行拆分并 trim 去空，带 command 不带 url', () => {
    const input = mcpSaveInput(form({ transport: 'stdio', command: 'npx', args: ' -y \n\n pkg \r\n' }))
    expect(input.args).toEqual(['-y', 'pkg'])
    expect(input.command).toBe('npx')
    expect('url' in input).toBe(false)
  })

  it('stdio：即使表单里留着 oauth 也归一为 headers', () => {
    expect(mcpSaveInput(form({ transport: 'stdio', auth: 'oauth' })).auth).toBe('headers')
  })

  it('http + headers：带 url 不带 command/args，auth 保留', () => {
    const input = mcpSaveInput(
      form({ transport: 'http', auth: 'headers', url: 'https://example.com/mcp', headers: 'X-Key=abc' })
    )
    expect(input.url).toBe('https://example.com/mcp')
    expect(input.auth).toBe('headers')
    expect(input.headers).toEqual({ 'X-Key': 'abc' })
    expect('command' in input).toBe(false)
    expect('args' in input).toBe(false)
  })

  it('http + oauth：整个 headers 字段省略，不是空对象', () => {
    const input = mcpSaveInput(form({ transport: 'http', auth: 'oauth', headers: 'X-Key=abc' }))
    expect(input.auth).toBe('oauth')
    expect('headers' in input).toBe(false)
  })

  it('env 走 KEY=VALUE 解析，targets 与 description 原样带上', () => {
    const input = mcpSaveInput(
      form({ name: 'Memory', description: '记忆', targets: 'claude', env: 'TOKEN=abc=def\n# 注释' })
    )
    expect(input.env).toEqual({ TOKEN: 'abc=def' })
    expect(input.targets).toBe('claude')
    expect(input.description).toBe('记忆')
    expect(input.name).toBe('Memory')
  })
})

describe('mcpFormShowsHeaders', () => {
  it('stdio 恒显示；http 只在 headers 认证时显示', () => {
    expect(mcpFormShowsHeaders(form({ transport: 'stdio', auth: 'oauth' }))).toBe(true)
    expect(mcpFormShowsHeaders(form({ transport: 'http', auth: 'headers' }))).toBe(true)
    expect(mcpFormShowsHeaders(form({ transport: 'http', auth: 'oauth' }))).toBe(false)
  })
})
```

注意：`keyPlaceholders`（`capabilities.ts:19`）只回填 `KEY=`、值留空，提交时不覆盖旧值——断言按此写。

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/mcp-form.test.ts`
Expected: FAIL —— `Cannot find module './mcp-form'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/mcp-form.ts`（`mcpFormFromServer` 从 `McpTab.tsx:60-74` 逐字搬；`mcpSaveInput` 从 `:297-316` 逐字搬）：

```ts
import type {
  ExternalMcpAuthMode,
  ExternalMcpSaveInput,
  ExternalMcpServerRecord,
  ExternalMcpTargets
} from '@shared/ipc'
import { keyPlaceholders, parseKeyValueLines } from './capabilities'

export interface McpFormState {
  id?: string
  name: string
  description: string
  transport: 'stdio' | 'http'
  auth: ExternalMcpAuthMode
  command: string
  args: string
  url: string
  env: string
  headers: string
  targets: ExternalMcpTargets
}

export const EMPTY_MCP_FORM: McpFormState = {
  name: '',
  description: '',
  transport: 'stdio',
  auth: 'headers',
  command: '',
  args: '',
  url: '',
  env: '',
  headers: '',
  targets: 'both'
}

export function mcpFormFromServer(server: ExternalMcpServerRecord): McpFormState {
  return {
    id: server.id,
    name: server.name,
    description: server.description,
    transport: server.transport,
    auth: server.auth,
    command: server.command,
    args: server.args.join('\n'),
    url: server.url,
    env: keyPlaceholders(server.envKeys),
    headers: keyPlaceholders(server.headerKeys),
    targets: server.targets
  }
}

/** stdio 带 command/args，http 带 url；只有 http+oauth 才整个省略 headers 字段。 */
export function mcpSaveInput(form: McpFormState): ExternalMcpSaveInput {
  return {
    name: form.name,
    description: form.description,
    transport: form.transport,
    targets: form.targets,
    auth: form.transport === 'http' ? form.auth : 'headers',
    ...(form.transport === 'stdio'
      ? {
          command: form.command,
          args: form.args
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
        }
      : { url: form.url }),
    env: parseKeyValueLines(form.env),
    ...(form.transport === 'http' && form.auth === 'oauth'
      ? {}
      : { headers: parseKeyValueLines(form.headers) })
  }
}

export function mcpFormShowsHeaders(form: McpFormState): boolean {
  return form.transport === 'stdio' || form.auth === 'headers'
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/mcp-form.test.ts`
Expected: PASS（7 项）

- [x] **Step 5: 接线到组件**

`McpTab.tsx`：
1. 删掉第 27–39 行的 `interface McpFormState`、第 47–58 行的 `EMPTY_FORM`、第 60–74 行的 `formFromServer`。
2. `import { installedCatalogIds, keyPlaceholders, mcpStatus, mcpTarget, parseKeyValueLines } from '../../lib/capabilities'` 改为只留仍在用的 `installedCatalogIds, mcpStatus, mcpTarget`（`keyPlaceholders` / `parseKeyValueLines` 已随函数搬走）。
3. 新增 `import { EMPTY_MCP_FORM, mcpFormFromServer, mcpFormShowsHeaders, mcpSaveInput, type McpFormState } from '../../lib/mcp-form'`。
4. `saveForm` 开头改为 `const input = mcpSaveInput(form)`，删掉原来 297–316 行的整段对象字面量。
5. 「自定义 Server」按钮的 `setForm({ ...EMPTY_FORM })` 改为 `setForm({ ...EMPTY_MCP_FORM })`。
6. 编辑按钮的 `setForm(formFromServer(server))` 改为 `setForm(mcpFormFromServer(server))`。
7. 请求头字段的外层条件 `form.transport === 'stdio' || form.auth === 'headers'` 改为 `mcpFormShowsHeaders(form)`。

- [x] **Step 6: 格式化 + 类型检查 + 定向测试**

Run: `npm run fmt && npm run typecheck && npm test -- src/renderer/src/lib/mcp-form.test.ts src/renderer/src/lib/capabilities.test.ts`
Expected: 均通过

---

### Task 2: 提示文案与徽标下沉到 `lib/mcp-messages.ts`

**Files:**
- Create: `src/renderer/src/lib/mcp-messages.ts`
- Test: `src/renderer/src/lib/mcp-messages.test.ts`
- Modify: `src/renderer/src/components/capability/McpTab.tsx:153-155,196-205,220-222,274-275,333-334,358-359,652-672,690-693,756-760,822,826`

**Interfaces:**
- Consumes: `McpImportResult` / `ExternalMcpServerRecord` / `ExternalMcpUpdateInfo` / `McpToolApproval`（`@shared/ipc`）
- Produces:
  - `mcpImportSummary(result: McpImportResult): string`
  - `mcpToolPolicyMessage(toolName: string, approval: McpToolApproval): string`
  - `mcpTestMessage(server: ExternalMcpServerRecord): string`
  - `mcpUpdatesMessage(list: ExternalMcpUpdateInfo[]): string`
  - `mcpOAuthBadge(server: ExternalMcpServerRecord): { label: string; className: string; title: string }`
  - `mcpTrustConfirmKey(id: string): string` → `trust:mcp:<id>`
  - `mcpRemoveConfirmKey(id: string): string` → `mcp:<id>`
  - `mcpToggleLabel(server: ExternalMcpServerRecord, confirmKey: string): string`
  - `mcpRemoveLabel(server: ExternalMcpServerRecord, confirmKey: string): string`
  - `mcpToolTags(server: ExternalMcpServerRecord): { visible: string[]; overflow: number }`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/mcp-messages.test.ts`（`server` 工厂与 Task 1 同形）：

```ts
import { describe, expect, it } from 'vitest'
import type { ExternalMcpServerRecord, ExternalMcpUpdateInfo, McpImportResult } from '@shared/ipc'
import {
  mcpImportSummary,
  mcpOAuthBadge,
  mcpRemoveConfirmKey,
  mcpRemoveLabel,
  mcpTestMessage,
  mcpToggleLabel,
  mcpToolPolicyMessage,
  mcpToolTags,
  mcpTrustConfirmKey,
  mcpUpdatesMessage
} from './mcp-messages'

const server = (over: Partial<ExternalMcpServerRecord> = {}): ExternalMcpServerRecord => ({
  id: 'mcp-1',
  auth: 'headers',
  oauth: null,
  key: 'memory',
  name: 'Memory',
  description: '',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', 'pkg'],
  url: '',
  envKeys: [],
  headerKeys: [],
  targets: 'both',
  source: 'catalog',
  catalogId: 'memory',
  version: '',
  enabled: false,
  trusted: false,
  toolNames: [],
  tools: [],
  lastTestAt: null,
  lastError: '',
  createdAt: 0,
  updatedAt: 0,
  ...over
})

const importResult = (over: Partial<McpImportResult> = {}): McpImportResult => ({
  added: [],
  skipped: [],
  errors: [],
  ...over
})

const update = (over: Partial<ExternalMcpUpdateInfo> = {}): ExternalMcpUpdateInfo => ({
  id: 'mcp-1',
  name: 'Memory',
  currentVersion: '1.0.0',
  latestVersion: '1.1.0',
  hasUpdate: true,
  ...over
})

describe('mcpImportSummary', () => {
  it('只有新增时只报新增数', () => {
    expect(mcpImportSummary(importResult({ added: [server(), server({ id: 'mcp-2' })] }))).toBe(
      '已导入 2 个'
    )
  })

  it('跳过与错误按顺序用 · 连接，错误带首个名字与原因', () => {
    expect(
      mcpImportSummary(
        importResult({
          added: [server()],
          skipped: ['Memory'],
          errors: [{ name: 'bad', message: '缺少 command' }]
        })
      )
    ).toBe('已导入 1 个 · 跳过 1 个重名 · 1 个错误（bad: 缺少 command）')
  })

  it('零新增也照报，不省略', () => {
    expect(mcpImportSummary(importResult())).toBe('已导入 0 个')
  })
})

describe('mcpToolPolicyMessage', () => {
  it('三种权限各自的措辞', () => {
    expect(mcpToolPolicyMessage('read_note', 'allow')).toBe('read_note：自动批准')
    expect(mcpToolPolicyMessage('read_note', 'ask')).toBe('read_note：每次询问')
    expect(mcpToolPolicyMessage('read_note', 'deny')).toBe('read_note：禁止')
  })
})

describe('mcpTestMessage', () => {
  it('有 lastError 报失败并带原因', () => {
    expect(mcpTestMessage(server({ lastError: '连接超时' }))).toBe('Memory 测试失败：连接超时')
  })

  it('正常时报工具数', () => {
    expect(mcpTestMessage(server({ toolNames: ['a', 'b'] }))).toBe('Memory 连接正常 · 2 个工具')
  })
})

describe('mcpUpdatesMessage', () => {
  it('只数 hasUpdate 的项', () => {
    expect(mcpUpdatesMessage([update(), update({ id: 'mcp-2', hasUpdate: false })])).toBe(
      '1 个 MCP 有更新'
    )
  })

  it('没有可更新时给固定文案', () => {
    expect(mcpUpdatesMessage([update({ hasUpdate: false })])).toBe('内置 MCP 都是最新版本')
    expect(mcpUpdatesMessage([])).toBe('内置 MCP 都是最新版本')
  })
})

describe('mcpOAuthBadge', () => {
  const oauth = (state: 'connected' | 'expired' | 'error', lastError = '') => ({
    state,
    issuer: 'https://mcp.example.com',
    scopes: 'default',
    expiresAt: null,
    lastError
  })

  it('已连接用成功色，过期与错误用警告色', () => {
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: oauth('connected') }))).toEqual({
      label: 'OAuth · 已连接',
      className: 'oauth-ok',
      title: ''
    })
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: oauth('expired') })).label).toBe(
      'OAuth · 已过期'
    )
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: oauth('error', '刷新失败') }))).toEqual({
      label: 'OAuth · 需重新登录',
      className: 'warn',
      title: '刷新失败'
    })
  })

  it('未登录（oauth 为 null）无颜色类', () => {
    expect(mcpOAuthBadge(server({ auth: 'oauth', oauth: null }))).toEqual({
      label: 'OAuth · 未登录',
      className: '',
      title: ''
    })
  })
})

describe('两段确认', () => {
  it('信任确认键与移除确认键格式固定', () => {
    expect(mcpTrustConfirmKey('mcp-1')).toBe('trust:mcp:mcp-1')
    expect(mcpRemoveConfirmKey('mcp-1')).toBe('mcp:mcp-1')
  })

  it('启用按钮三态：已启用 / 确认信任并启用 / 启用', () => {
    expect(mcpToggleLabel(server({ enabled: true }), '')).toBe('已启用')
    expect(mcpToggleLabel(server(), mcpTrustConfirmKey('mcp-1'))).toBe('确认信任并启用')
    expect(mcpToggleLabel(server(), '')).toBe('启用')
    expect(mcpToggleLabel(server(), mcpTrustConfirmKey('other'))).toBe('启用')
  })

  it('移除按钮只在确认键命中时变确认移除', () => {
    expect(mcpRemoveLabel(server(), mcpRemoveConfirmKey('mcp-1'))).toBe('确认移除')
    expect(mcpRemoveLabel(server(), '')).toBe('移除')
  })
})

describe('mcpToolTags', () => {
  it('最多列 5 个，其余折成溢出数', () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
    expect(mcpToolTags(server({ toolNames: names }))).toEqual({
      visible: ['a', 'b', 'c', 'd', 'e'],
      overflow: 2
    })
  })

  it('不足 5 个时溢出为 0', () => {
    expect(mcpToolTags(server({ toolNames: ['a'] }))).toEqual({ visible: ['a'], overflow: 0 })
    expect(mcpToolTags(server())).toEqual({ visible: [], overflow: 0 })
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/mcp-messages.test.ts`
Expected: FAIL —— `Cannot find module './mcp-messages'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/mcp-messages.ts`（文案逐字照抄 `McpTab.tsx` 现状）：

```ts
import type {
  ExternalMcpServerRecord,
  ExternalMcpUpdateInfo,
  McpImportResult,
  McpToolApproval
} from '@shared/ipc'

export function mcpImportSummary(result: McpImportResult): string {
  const firstError = result.errors[0]
  const parts = [
    `已导入 ${result.added.length} 个`,
    result.skipped.length > 0 ? `跳过 ${result.skipped.length} 个重名` : '',
    result.errors.length > 0
      ? `${result.errors.length} 个错误${firstError ? `（${firstError.name}: ${firstError.message}）` : ''}`
      : ''
  ].filter(Boolean)
  return parts.join(' · ')
}

export function mcpToolPolicyMessage(toolName: string, approval: McpToolApproval): string {
  const label = approval === 'allow' ? '自动批准' : approval === 'deny' ? '禁止' : '每次询问'
  return `${toolName}：${label}`
}

export function mcpTestMessage(server: ExternalMcpServerRecord): string {
  return server.lastError
    ? `${server.name} 测试失败：${server.lastError}`
    : `${server.name} 连接正常 · ${server.toolNames.length} 个工具`
}

export function mcpUpdatesMessage(list: ExternalMcpUpdateInfo[]): string {
  const count = list.filter((item) => item.hasUpdate).length
  return count > 0 ? `${count} 个 MCP 有更新` : '内置 MCP 都是最新版本'
}

export function mcpOAuthBadge(server: ExternalMcpServerRecord): {
  label: string
  className: string
  title: string
} {
  const state = server.oauth?.state
  const text =
    state === 'connected'
      ? '已连接'
      : state === 'expired'
        ? '已过期'
        : state === 'error'
          ? '需重新登录'
          : '未登录'
  return {
    label: `OAuth · ${text}`,
    className: state === 'connected' ? 'oauth-ok' : server.oauth ? 'warn' : '',
    title: server.oauth?.lastError || ''
  }
}

export function mcpTrustConfirmKey(id: string): string {
  return `trust:mcp:${id}`
}

export function mcpRemoveConfirmKey(id: string): string {
  return `mcp:${id}`
}

export function mcpToggleLabel(server: ExternalMcpServerRecord, confirmKey: string): string {
  if (server.enabled) return '已启用'
  return confirmKey === mcpTrustConfirmKey(server.id) ? '确认信任并启用' : '启用'
}

export function mcpRemoveLabel(server: ExternalMcpServerRecord, confirmKey: string): string {
  return confirmKey === mcpRemoveConfirmKey(server.id) ? '确认移除' : '移除'
}

export function mcpToolTags(server: ExternalMcpServerRecord): {
  visible: string[]
  overflow: number
} {
  return {
    visible: server.toolNames.slice(0, 5),
    overflow: Math.max(0, server.toolNames.length - 5)
  }
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/mcp-messages.test.ts`
Expected: PASS（13 项）

- [x] **Step 5: 接线到组件**

`McpTab.tsx`（每处都只换表达式，不动 IPC 与 busy 逻辑）：
1. 新增 `import { mcpImportSummary, mcpOAuthBadge, mcpRemoveConfirmKey, mcpRemoveLabel, mcpTestMessage, mcpToggleLabel, mcpToolPolicyMessage, mcpToolTags, mcpTrustConfirmKey, mcpUpdatesMessage } from '../../lib/mcp-messages'`。
2. `changeToolPolicy` 的 `notify(...)` 改为 `notify(mcpToolPolicyMessage(toolName, approval))`。
3. `runImport` 里 `const firstError = …` 到 `notify(parts.join(' · '))` 整段改为：

```ts
        const summary = mcpImportSummary(result)
        setJsonMessage(summary)
        notify(summary)
```

4. `toggleMcp` 的信任判定改为 `if (enable && !server.trusted && confirmKey !== mcpTrustConfirmKey(server.id))`，`setConfirmKey(mcpTrustConfirmKey(server.id))`。
5. `testMcp` 的两条 notify 合并为 `notify(mcpTestMessage(updated))`。
6. `removeMcp` 的 `confirmKey !== \`mcp:${server.id}\`` 与 `setConfirmKey(...)` 改用 `mcpRemoveConfirmKey(server.id)`。
7. `checkUpdates` 的 `const count = …` 与 notify 改为 `notify(mcpUpdatesMessage(list))`。
8. 列表行内 `const surfaceItem = …` 附近加 `const badge = mcpOAuthBadge(server)` 与 `const tags = mcpToolTags(server)`。
9. OAuth 徽标整块（原 652–672 行）替换为：

```tsx
                        {server.auth === 'oauth' ? (
                          <i className={badge.className} title={badge.title}>
                            {badge.label}
                          </i>
                        ) : null}
```

10. 工具标签两处（原 690–693 行）替换为：

```tsx
                        {tags.visible.map((tool) => (
                          <i key={tool}>{tool}</i>
                        ))}
                        {tags.overflow > 0 ? <i>+{tags.overflow}</i> : null}
```

11. 启用按钮文案（原 756–760 行）改为 `{mcpToggleLabel(server, confirmKey)}`。
12. 移除按钮的 danger 类改为 `confirmKey === mcpRemoveConfirmKey(server.id) ? ' danger' : ''`，文案改为 `{mcpRemoveLabel(server, confirmKey)}`。

- [x] **Step 6: 格式化 + 类型检查 + 定向测试**

Run: `npm run fmt && npm run typecheck && npm test -- src/renderer/src/lib/mcp-messages.test.ts`
Expected: 均通过

---

### Task 3: 工具面换位规则下沉到 `lib/mcp-surface.ts`

**Files:**
- Create: `src/renderer/src/lib/mcp-surface.ts`
- Test: `src/renderer/src/lib/mcp-surface.test.ts`
- Modify: `src/renderer/src/components/capability/McpTab.tsx:373-379,720-725,738-743`

**Interfaces:**
- Consumes: `ToolSurfaceMcpRecord` / `ExternalMcpUpdateInfo` / `ExternalMcpServerRecord`（`@shared/ipc`）
- Produces:
  - `mcpMoveTitle(surface: ToolSurfaceMcpRecord[], index: number, direction: 'up' | 'down'): string | undefined`
  - `markMcpUpdated(list: ExternalMcpUpdateInfo[], updated: ExternalMcpServerRecord): ExternalMcpUpdateInfo[]`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/mcp-surface.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type {
  ExternalMcpServerRecord,
  ExternalMcpUpdateInfo,
  ToolSurfaceMcpRecord
} from '@shared/ipc'
import { markMcpUpdated, mcpMoveTitle } from './mcp-surface'

const item = (id: string, preferred: boolean): ToolSurfaceMcpRecord => ({
  id,
  name: id,
  enabled: true,
  preferred,
  note: '',
  tools: []
})

const GROUP_HINT = '首选分组固定置顶；先取消 ★ 再和其它项换位'

describe('mcpMoveTitle', () => {
  const surface = [item('a', true), item('b', false), item('c', false)]

  it('首项不能上移、末项不能下移，都不给提示', () => {
    expect(mcpMoveTitle(surface, 0, 'up')).toBeUndefined()
    expect(mcpMoveTitle(surface, 2, 'down')).toBeUndefined()
  })

  it('跨越首选分组边界时给提示', () => {
    expect(mcpMoveTitle(surface, 1, 'up')).toBe(GROUP_HINT)
    expect(mcpMoveTitle(surface, 0, 'down')).toBe(GROUP_HINT)
  })

  it('同组内换位不给提示', () => {
    expect(mcpMoveTitle(surface, 2, 'up')).toBeUndefined()
    expect(mcpMoveTitle(surface, 1, 'down')).toBeUndefined()
  })

  it('索引越界或空列表不抛错', () => {
    expect(mcpMoveTitle([], 0, 'up')).toBeUndefined()
    expect(mcpMoveTitle(surface, 9, 'down')).toBeUndefined()
  })
})

describe('markMcpUpdated', () => {
  const list: ExternalMcpUpdateInfo[] = [
    { id: 'm1', name: 'A', currentVersion: '1.0.0', latestVersion: '1.1.0', hasUpdate: true },
    { id: 'm2', name: 'B', currentVersion: '2.0.0', latestVersion: '2.1.0', hasUpdate: true }
  ]
  const updated = { id: 'm1', version: '1.1.0' } as ExternalMcpServerRecord

  it('只把目标项的版本推进并清掉可更新标记', () => {
    const next = markMcpUpdated(list, updated)
    expect(next[0]).toEqual({ ...list[0], currentVersion: '1.1.0', hasUpdate: false })
    expect(next[1]).toBe(list[1])
  })

  it('列表里没有该项时原样返回内容', () => {
    expect(markMcpUpdated(list, { id: 'other', version: '9' } as ExternalMcpServerRecord)).toEqual(
      list
    )
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/mcp-surface.test.ts`
Expected: FAIL —— `Cannot find module './mcp-surface'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/mcp-surface.ts`：

```ts
import type {
  ExternalMcpServerRecord,
  ExternalMcpUpdateInfo,
  ToolSurfaceMcpRecord
} from '@shared/ipc'

const GROUP_HINT = '首选分组固定置顶；先取消 ★ 再和其它项换位'

/** 首选组固定置顶：只有换位会跨越首选/非首选边界时才提示先取消 ★。 */
export function mcpMoveTitle(
  surface: ToolSurfaceMcpRecord[],
  index: number,
  direction: 'up' | 'down'
): string | undefined {
  const neighbor = direction === 'up' ? index - 1 : index + 1
  const current = surface[index]
  if (!current || neighbor < 0 || neighbor >= surface.length) return undefined
  return current.preferred !== surface[neighbor]?.preferred ? GROUP_HINT : undefined
}

export function markMcpUpdated(
  list: ExternalMcpUpdateInfo[],
  updated: ExternalMcpServerRecord
): ExternalMcpUpdateInfo[] {
  return list.map((item) =>
    item.id === updated.id
      ? { ...item, currentVersion: updated.version, hasUpdate: false }
      : item
  )
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/mcp-surface.test.ts`
Expected: PASS（6 项）

- [x] **Step 5: 接线到组件**

`McpTab.tsx`：
1. 新增 `import { markMcpUpdated, mcpMoveTitle } from '../../lib/mcp-surface'`。
2. `applyUpdate` 的 `setUpdates((list) => list.map(...))` 整段改为 `setUpdates((list) => markMcpUpdated(list, updated))`。
3. 上移按钮的 `title={...}` 改为 `title={mcpMoveTitle(surfaceMcp, surfaceIndex, 'up')}`。
4. 下移按钮的 `title={...}` 改为 `title={mcpMoveTitle(surfaceMcp, surfaceIndex, 'down')}`。

- [x] **Step 6: 格式化 + Biome + 定向测试**

Run: `npm run fmt && npm run typecheck && npm run check && npm test -- src/renderer/src/lib/mcp-surface.test.ts`
Expected: 均通过（Biome 只允许既有的 5 条 `useTemplate` info）

---

### Task 4: 全链验证、版本与状态快照

**Files:**
- Modify: `package.json:3`、`package-lock.json`（两处 version）、`docs/status.md`

**Interfaces:**
- Consumes: Task 1–3 的全部 lib 导出
- Produces: 0.97.22 版本与 status.md 条目；无新增对外接口

- [x] **Step 1: 全量单测**

Run: `npm test`
Expected: 全绿，232 → 235 文件、1841 → 1867 项（新增 7 + 13 + 6 = 26 项；以真实输出为准）

- [x] **Step 2: 升版本**

`package.json` 与 `package-lock.json` 的 `0.97.21` → `0.97.22`（lock 两处）。

- [x] **Step 3: 第一轮冒烟（保留完整输出，不要 `| tail`）**

Run: `npm run smoke`
Expected: 682 项；`11-capability-tools` 与 MCP 相关断言必须通过。已知间歇失败的本机模型错误态两组若出现，记录名字与 detail。

- [x] **Step 4: 第二轮冒烟**

Run: `npm run smoke`
Expected: 与第一轮可比，MCP 段两轮都通过。

- [x] **Step 5: 运行时校验**

Run: `npm run verify`
Expected: 250/250，意外控制台错误 0。不与 `npm test` 并行。

- [x] **Step 6: 写 status.md 条目**

在「可靠性与发布」最后一条之后追加，并把版本头改成 v0.97.22（数字用真实输出替换）：

```markdown
- 已重构（0.97.22，审查批次 D-2：McpTab 纯逻辑下沉）：表单状态与「stdio / http × headers / oauth」保存入参规则移进 `lib/mcp-form.ts`（`mcpSaveInput` 此前完全无测试）；导入汇总、工具权限 / 测试 / 更新提示、OAuth 徽标三态、两段确认键与按钮文案、工具标签移进 `lib/mcp-messages.ts`；「首选分组固定置顶」的换位提示与更新后列表补丁移进 `lib/mcp-surface.ts`。IPC 调用、busy 互斥与 `onSurfaceDirty` 编排留在组件。新增 26 项单测。验证：typecheck 与 Biome 无错误；235 文件 / 1867 项单测通过；两次完整冒烟（填真实通过/总数与失败项名字）；runtime-verify 250/250。
```

- [ ] **Step 7: 停下等用户确认提交**

不要自动 `git commit` / `git push`。汇报改动清单与验证数字，等用户明确说提交。

---

## 后续批次（各自独立成计划）

`PluginsTab`（867 行 / 20 useState）、`TasksView`（1064 行 / 21 useState）、`NotesView` 已完成（D-1）、`AgentDock`（1048 行 / 13 useEffect，最复杂，放最后）。
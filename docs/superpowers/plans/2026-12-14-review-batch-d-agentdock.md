# 审查批次 D-5：AgentDock 纯逻辑下沉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `AgentDock` 的产物路径归一化、消息动作准入判定与线程回溯扫描移进 `lib`，把重复两份的「其它会话有待处理」判定收敛到已有的 `hasPendingApproval`，组件只留 IPC 编排、滚动/转场与 JSX，运行行为逐字不变。

**Architecture:** 三处改动。`lib/agent-artifacts` 收 `artifacts` 那段路径规则（工具名筛选、meta 首行、工作区根剥离、绝对路径与 `..` 排除、去重）——目前完全无测试。`lib/agent-message-actions` 收存笔记/建任务/提炼专家的准入条件与「上一条用户消息」「最新助手消息」两个回溯扫描。`store/selectors.ts` 新增两个 selector 复用**已存在的私有** `hasPendingApproval`（AgentDock 里那两段内联判定是它的第三份副本），并同步 `useWorkstation` 再导出与 `slice-contract.test.ts` 的导出面清单。滚动补偿、IntersectionObserver、ResizeObserver、审批卡贴底、删除二次确认等 DOM/生命周期编排全部留在组件。

**Tech Stack:** React 19 + TypeScript + Zustand；Vitest（Node 环境，无 DOM）；Biome。

**Spec:** `docs/审查报告-2026-12-08.md` 第 353–355 行（批次 D）。前四批：D-1 NotesView（0.97.21，`28d8ee0`）、D-2 McpTab（0.97.22，`6413e17`）、D-3 PluginsTab（0.97.23，`991d80a`）、D-4 TasksView（0.97.24，`f8486fd`）。

## Global Constraints

- 仅支持 Windows 的 Electron 应用；保持 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 本批**不改**数据库、迁移、IPC 契约、preload 桥、样式文件与冒烟脚本。纯渲染层重构。
- 组件只做编排，不重复业务规则；纯规则放进小接口并测试（`AGENTS.md`）。
- **store 契约**：`useWorkstation` 的公开导出面由 `store/slice-contract.test.ts` 钉住，新增 selector 必须同时改 `selectors.ts`、`useWorkstation.ts` 的再导出、契约清单三处。
- selector 必须返回稳定引用或原始值（`useSyncExternalStore` 约束）；本批两个新 selector 返回 string / number，安全。
- 新 lib 函数不得依赖 `document` / `window` / React。
- 版本号按 patch 递增：`0.97.24` → `0.97.25`，只写 `package.json`（`package-lock.json` 同步两处）。
- 文档用中文；`docs/status.md` 是唯一状态快照。
- 验证节奏：改动期间只跑 `npm run typecheck` + 定向测试；`smoke`（两轮）与 `verify` 放最后各跑一次。不跑截图矩阵。
- **不自动提交**：全链验证通过后停下，等用户明确说提交/推送。
- 行为逐字不变：正则、路径分隔符处理、判定边界照抄现状。
- 新文件写完先 `npm run fmt` 再 `npm run check`。

## File Structure

| 文件 | 职责 |
| --- | --- |
| Create `src/renderer/src/lib/agent-artifacts.ts` | `collectArtifacts(workspace, thread)` |
| Create `src/renderer/src/lib/agent-artifacts.test.ts` | 钉住工具名筛选、首行取值、根剥离、绝对路径/`..` 排除、去重 |
| Create `src/renderer/src/lib/agent-message-actions.ts` | `canCaptureReply` / `canEvolveExpert` / `previousUserMessage` / `latestAssistantMessageId` |
| Create `src/renderer/src/lib/agent-message-actions.test.ts` | 钉住三种准入条件差异与两个回溯扫描的边界 |
| Modify `src/renderer/src/store/selectors.ts` | 新增 `selectPendingElsewhereId` / `selectPendingElsewhereCount`，复用 `hasPendingApproval` |
| Modify `src/renderer/src/store/useWorkstation.ts:75-84` | 再导出两个新 selector |
| Modify `src/renderer/src/store/slice-contract.test.ts:286-292` | 导出面清单加两项（按字母序） |
| Create `src/renderer/src/store/selectors.test.ts` | 钉住「排除当前会话」「四类待处理都算」「计数与首个 id 一致」 |
| Modify `src/renderer/src/components/agent/AgentDock.tsx` | 删掉搬走的逻辑，改为调用 lib / selector |
| Modify `package.json` / `package-lock.json` / `docs/status.md` | 0.97.25 与状态条目 |

---

### Task 1: 产物路径归一化下沉到 `lib/agent-artifacts.ts`

**Files:**
- Create: `src/renderer/src/lib/agent-artifacts.ts`
- Test: `src/renderer/src/lib/agent-artifacts.test.ts`
- Modify: `src/renderer/src/components/agent/AgentDock.tsx:311-331`

**Interfaces:**
- Consumes: `ChatMessage` / `ToolCall`（`../types`；`ToolCall` 有 `name: string`、`meta: string`、`status: string`）
- Produces: `collectArtifacts(workspace: string | undefined, thread: ChatMessage[]): { path: string; name: string }[]`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/agent-artifacts.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '../types'
import { collectArtifacts } from './agent-artifacts'

const message = (tools: { name: string; meta: string }[]): ChatMessage => ({
  id: 'm1',
  role: 'assistant',
  text: '',
  time: '',
  tools: tools.map((tool) => ({ ...tool, status: 'done' }))
})

describe('collectArtifacts', () => {
  it('只收 write / edit / patch 类工具，大小写不敏感', () => {
    const thread = [
      message([
        { name: 'Write', meta: 'src/a.ts' },
        { name: 'multi_edit', meta: 'src/b.ts' },
        { name: 'ApplyPatch', meta: 'src/c.ts' },
        { name: 'Read', meta: 'src/d.ts' },
        { name: 'Bash', meta: 'src/e.ts' }
      ])
    ]
    expect(collectArtifacts(undefined, thread).map((item) => item.path)).toEqual([
      'src/a.ts',
      'src/b.ts',
      'src/c.ts'
    ])
  })

  it('只取 meta 首行并 trim', () => {
    const thread = [message([{ name: 'Write', meta: '  src/a.ts  \n第二行说明' }])]
    expect(collectArtifacts(undefined, thread)).toEqual([{ path: 'src/a.ts', name: 'a.ts' }])
  })

  it('不像路径的 meta 跳过', () => {
    const thread = [message([{ name: 'Write', meta: '已完成' }, { name: 'Write', meta: '' }])]
    expect(collectArtifacts(undefined, thread)).toEqual([])
  })

  it('带扩展名的单段文件名也算路径', () => {
    expect(collectArtifacts(undefined, [message([{ name: 'Write', meta: 'note.md' }])])).toEqual([
      { path: 'note.md', name: 'note.md' }
    ])
  })

  it('剥掉工作区根前缀，根与路径的分隔符都归一化', () => {
    const thread = [message([{ name: 'Write', meta: 'E:\\proj\\src\\a.ts' }])]
    expect(collectArtifacts('E:\\proj\\', thread)).toEqual([{ path: 'src/a.ts', name: 'a.ts' }])
  })

  it('根之外的绝对路径跳过（盘符与 POSIX 都算）', () => {
    const thread = [
      message([
        { name: 'Write', meta: 'C:/other/a.ts' },
        { name: 'Write', meta: '/etc/passwd' },
        { name: 'Write', meta: 'src/ok.ts' }
      ])
    ]
    expect(collectArtifacts('E:/proj', thread).map((item) => item.path)).toEqual(['src/ok.ts'])
  })

  it('没有工作区时绝对路径也跳过', () => {
    const thread = [message([{ name: 'Write', meta: '/etc/passwd' }])]
    expect(collectArtifacts(undefined, thread)).toEqual([])
  })

  it('含 .. 的路径跳过', () => {
    const thread = [message([{ name: 'Write', meta: '../secret.ts' }])]
    expect(collectArtifacts(undefined, thread)).toEqual([])
  })

  it('同一路径只保留首次出现', () => {
    const thread = [
      message([{ name: 'Write', meta: 'src/a.ts' }]),
      message([{ name: 'Edit', meta: 'src/a.ts' }, { name: 'Write', meta: 'src/b.ts' }])
    ]
    expect(collectArtifacts(undefined, thread).map((item) => item.path)).toEqual([
      'src/a.ts',
      'src/b.ts'
    ])
  })

  it('没有工具或空线程返回空数组', () => {
    expect(collectArtifacts(undefined, [])).toEqual([])
    expect(collectArtifacts(undefined, [{ id: 'm', role: 'user', text: '', time: '' }])).toEqual([])
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/agent-artifacts.test.ts`
Expected: FAIL —— `Cannot find module './agent-artifacts'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/agent-artifacts.ts`（从 `AgentDock.tsx:311-331` 逐字搬，只把 `activeSession?.workspace` 换成参数）：

```ts
import type { ChatMessage } from '../types'

/** 从写入类工具的首行 meta 收集产物路径：剥工作区根、排除绝对路径与 ..、按首次出现去重。 */
export function collectArtifacts(
  workspace: string | undefined,
  thread: ChatMessage[]
): { path: string; name: string }[] {
  const root = workspace?.replaceAll('\\', '/').replace(/\/+$/, '')
  const seen = new Set<string>()
  const result: { path: string; name: string }[] = []
  for (const message of thread) {
    for (const tool of message.tools ?? []) {
      if (!/write|edit|patch/i.test(tool.name)) continue
      const raw = tool.meta.split(/\r?\n/)[0]?.trim() ?? ''
      const pathLike = raw.includes('/') || raw.includes('\\') || /\.[A-Za-z0-9]{1,8}$/.test(raw)
      if (!raw || !pathLike) continue
      const normalized = raw.replaceAll('\\', '/')
      let path = normalized
      if (root && normalized.startsWith(`${root}/`)) path = normalized.slice(root.length + 1)
      else if (/^[A-Za-z]:\//.test(normalized) || normalized.startsWith('/')) continue
      if (path.includes('..') || seen.has(path)) continue
      seen.add(path)
      result.push({ path, name: path.split('/').at(-1) ?? path })
    }
  }
  return result
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/agent-artifacts.test.ts`
Expected: PASS（10 项）

- [x] **Step 5: 接线到组件**

`AgentDock.tsx`：
1. 新增 `import { collectArtifacts } from '../../lib/agent-artifacts'`。
2. `artifacts` 的 `useMemo` 整段（原 311–331 行）替换为：

```ts
  const artifacts = useMemo(
    () => collectArtifacts(activeSession?.workspace, thread),
    [activeSession?.workspace, thread]
  )
```

- [x] **Step 6: 格式化 + 类型检查 + 定向测试**

Run: `npm run fmt && npm run typecheck && npm test -- src/renderer/src/lib/agent-artifacts.test.ts`
Expected: 均通过

---

### Task 2: 消息动作准入与回溯扫描下沉到 `lib/agent-message-actions.ts`

**Files:**
- Create: `src/renderer/src/lib/agent-message-actions.ts`
- Test: `src/renderer/src/lib/agent-message-actions.test.ts`
- Modify: `src/renderer/src/components/agent/AgentDock.tsx:131-137,494-519,526-543,567-584`

**Interfaces:**
- Consumes: `ChatMessage`（`../types`）
- Produces:
  - `canCaptureReply(message: ChatMessage): boolean`
  - `canEvolveExpert(message: ChatMessage): boolean`
  - `previousUserMessage(thread: ChatMessage[], messageId: string): ChatMessage | undefined`
  - `latestAssistantMessageId(thread: ChatMessage[]): string | undefined`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/agent-message-actions.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '../types'
import {
  canCaptureReply,
  canEvolveExpert,
  latestAssistantMessageId,
  previousUserMessage
} from './agent-message-actions'

const message = (id: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role: 'assistant',
  text: '正文',
  time: '',
  ...over
})

describe('canCaptureReply', () => {
  it('助手、非错误、有正文才可存笔记或建任务', () => {
    expect(canCaptureReply(message('a'))).toBe(true)
    expect(canCaptureReply(message('a', { role: 'user' }))).toBe(false)
    expect(canCaptureReply(message('a', { error: true }))).toBe(false)
    expect(canCaptureReply(message('a', { text: '   ' }))).toBe(false)
  })

  it('导入的消息只要有正文仍可存（与提炼专家不同）', () => {
    expect(canCaptureReply(message('a', { imported: true }))).toBe(true)
  })
})

describe('canEvolveExpert', () => {
  it('还要求非导入且至少一个工具调用', () => {
    const tools = [{ name: 'Write', meta: 'a.ts', status: 'done' }]
    expect(canEvolveExpert(message('a', { tools }))).toBe(true)
    expect(canEvolveExpert(message('a'))).toBe(false)
    expect(canEvolveExpert(message('a', { tools: [] }))).toBe(false)
    expect(canEvolveExpert(message('a', { tools, imported: true }))).toBe(false)
    expect(canEvolveExpert(message('a', { tools, error: true }))).toBe(false)
    expect(canEvolveExpert(message('a', { tools, role: 'user' }))).toBe(false)
  })

  it('不检查正文（与存笔记的条件不同）', () => {
    expect(canEvolveExpert(message('a', { text: '', tools: [{ name: 'W', meta: '', status: '' }] }))).toBe(true)
  })
})

describe('previousUserMessage', () => {
  const thread = [
    message('u1', { role: 'user', text: '第一问' }),
    message('a1'),
    message('u2', { role: 'user', text: '第二问' }),
    message('a2')
  ]

  it('取目标之前最近的一条用户消息', () => {
    expect(previousUserMessage(thread, 'a2')?.id).toBe('u2')
    expect(previousUserMessage(thread, 'a1')?.id).toBe('u1')
  })

  it('目标不存在或前面没有用户消息时返回 undefined', () => {
    expect(previousUserMessage(thread, 'missing')).toBeUndefined()
    expect(previousUserMessage(thread, 'u1')).toBeUndefined()
    expect(previousUserMessage([], 'a1')).toBeUndefined()
  })
})

describe('latestAssistantMessageId', () => {
  it('从后往前找第一条非导入的助手消息', () => {
    const thread = [message('a1'), message('u1', { role: 'user' }), message('a2')]
    expect(latestAssistantMessageId(thread)).toBe('a2')
  })

  it('跳过导入的助手消息', () => {
    const thread = [message('a1'), message('a2', { imported: true })]
    expect(latestAssistantMessageId(thread)).toBe('a1')
  })

  it('没有符合条件的消息时返回 undefined', () => {
    expect(latestAssistantMessageId([])).toBeUndefined()
    expect(latestAssistantMessageId([message('u', { role: 'user' })])).toBeUndefined()
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/agent-message-actions.test.ts`
Expected: FAIL —— `Cannot find module './agent-message-actions'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/agent-message-actions.ts`：

```ts
import type { ChatMessage } from '../types'

/** 存笔记 / 建任务：助手、非错误、有正文。导入的消息也可以存。 */
export function canCaptureReply(message: ChatMessage): boolean {
  return message.role === 'assistant' && !message.error && message.text.trim().length > 0
}

/** 提炼专家：额外要求非导入且真的调用过工具；不检查正文。 */
export function canEvolveExpert(message: ChatMessage): boolean {
  return (
    message.role === 'assistant' &&
    !message.error &&
    !message.imported &&
    (message.tools?.length ?? 0) > 0
  )
}

/** 重试要重发的是这条回复之前最近的用户消息；找不到就不重试。 */
export function previousUserMessage(
  thread: ChatMessage[],
  messageId: string
): ChatMessage | undefined {
  for (
    let cursor = thread.findIndex((entry) => entry.id === messageId) - 1;
    cursor >= 0;
    cursor -= 1
  ) {
    const previous = thread[cursor]
    if (previous?.role === 'user') return previous
  }
  return undefined
}

export function latestAssistantMessageId(thread: ChatMessage[]): string | undefined {
  for (let cursor = thread.length - 1; cursor >= 0; cursor -= 1) {
    const entry = thread[cursor]
    if (entry?.role === 'assistant' && !entry.imported) return entry.id
  }
  return undefined
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/agent-message-actions.test.ts`
Expected: PASS（10 项）

- [x] **Step 5: 接线到组件**

`AgentDock.tsx`：
1. 新增 `import { canCaptureReply, canEvolveExpert, latestAssistantMessageId, previousUserMessage } from '../../lib/agent-message-actions'`。
2. `latestAssistantId` 的 `useMemo`（原 131–137 行）替换为：

```ts
  const latestAssistantId = useMemo(() => latestAssistantMessageId(thread), [thread])
```

3. `saveNote` 与 `saveTask` 的守卫都改为 `if (!canCaptureReply(message)) return`。
4. `saveExpert` 的多行守卫改为 `if (!canEvolveExpert(message)) return`。
5. `retry` 的回溯循环改为：

```ts
      const previous = previousUserMessage(latestThreadRef.current, message.id)
      if (previous) retryMessage(previous.text, previous.contextFiles, previous.images)
```

（保留 `if (!message.error || message.imported || useWorkstation.getState().streams[activeId]) return` 这一行不动。）

- [x] **Step 6: 格式化 + 类型检查 + 定向测试**

Run: `npm run fmt && npm run typecheck && npm test -- src/renderer/src/lib/agent-message-actions.test.ts`
Expected: 均通过

---

### Task 3: 待处理会话 selector 收敛到 `store/selectors.ts`

**Files:**
- Modify: `src/renderer/src/store/selectors.ts`（在 `selectPendingSessionId` 之后新增两个）
- Modify: `src/renderer/src/store/useWorkstation.ts:75-84`（再导出）
- Modify: `src/renderer/src/store/slice-contract.test.ts:286-292`（清单按字母序插入）
- Test: `src/renderer/src/store/selectors.test.ts`
- Modify: `src/renderer/src/components/agent/AgentDock.tsx:6,83-108`

**Interfaces:**
- Consumes: 已存在的私有 `hasPendingApproval(state, sessionId)`（`selectors.ts:18`）
- Produces:
  - `selectPendingElsewhereId(state: WorkstationState): string`
  - `selectPendingElsewhereCount(state: WorkstationState): number`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/store/selectors.test.ts`（沿用 `approval-queue.test.ts` 的 `setState(... as never)` 写法）：

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import {
  selectPendingElsewhereCount,
  selectPendingElsewhereId,
  useWorkstation
} from './useWorkstation'

const session = (id: string) => ({ id, status: 'idle' }) as never
const req = (requestId: string) =>
  ({ requestId, sessionId: 's2', toolName: 'Write', detail: '', inputPreview: '' }) as never

beforeEach(() => {
  useWorkstation.setState({
    sessions: [session('s1'), session('s2'), session('s3')],
    activeSessionId: 's1',
    permission: null,
    toolPermissions: {},
    toolPermissionQueues: {},
    mcpPermissions: {},
    agentQuestions: {}
  } as never)
})

describe('其它会话的待处理入口', () => {
  it('没有待处理时 id 为空串、计数为 0', () => {
    const state = useWorkstation.getState()
    expect(selectPendingElsewhereId(state)).toBe('')
    expect(selectPendingElsewhereCount(state)).toBe(0)
  })

  it('当前会话自己的待处理不算在内', () => {
    useWorkstation.setState({ toolPermissions: { s1: req('a') } } as never)
    const state = useWorkstation.getState()
    expect(selectPendingElsewhereId(state)).toBe('')
    expect(selectPendingElsewhereCount(state)).toBe(0)
  })

  it('工具审批 / MCP 审批 / 问题卡 / CLI 权限四类都算', () => {
    useWorkstation.setState({ toolPermissions: { s2: req('a') } } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('s2')
    useWorkstation.setState({ toolPermissions: {}, mcpPermissions: { s3: req('b') } } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('s3')
    useWorkstation.setState({ mcpPermissions: {}, agentQuestions: { s2: req('c') } } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('s2')
    useWorkstation.setState({
      agentQuestions: {},
      permission: { id: 'p', sessionId: 's3' }
    } as never)
    expect(selectPendingElsewhereId(useWorkstation.getState())).toBe('s3')
  })

  it('id 取会话列表里第一个命中的，计数是命中总数', () => {
    useWorkstation.setState({
      toolPermissions: { s3: req('a') },
      agentQuestions: { s2: req('b') }
    } as never)
    const state = useWorkstation.getState()
    expect(selectPendingElsewhereId(state)).toBe('s2')
    expect(selectPendingElsewhereCount(state)).toBe(2)
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/store/selectors.test.ts`
Expected: FAIL —— `selectPendingElsewhereId is not a function` / 导出不存在

- [x] **Step 3: 写实现（三处同步）**

`selectors.ts` 在 `selectPendingSessionId` 之后加：

```ts
/** 后台会话的审批不抢占当前聊天，但要在输入栏上方留一个入口。 */
export function selectPendingElsewhereId(state: WorkstationState): string {
  return (
    state.sessions.find(
      (session) => session.id !== state.activeSessionId && hasPendingApproval(state, session.id)
    )?.id ?? ''
  )
}

export function selectPendingElsewhereCount(state: WorkstationState): number {
  return state.sessions.filter(
    (session) => session.id !== state.activeSessionId && hasPendingApproval(state, session.id)
  ).length
}
```

`useWorkstation.ts` 的 `export { … } from './selectors'` 里按字母序加 `selectPendingElsewhereCount,` 与 `selectPendingElsewhereId,`（放在 `selectFirstRunningSessionId` 之后、`selectPendingSessionId` 之前）。

`slice-contract.test.ts` 的导出面清单同样按字母序插入这两项。

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/store/selectors.test.ts src/renderer/src/store/slice-contract.test.ts src/renderer/src/store/approval-queue.test.ts`
Expected: 全通过（契约测试必须绿，否则说明三处没同步）

- [x] **Step 5: 接线到组件**

`AgentDock.tsx`：
1. 第 6 行改为 `import { selectActiveSession, selectActiveThread, selectPendingElsewhereCount, selectPendingElsewhereId, useWorkstation } from '../../store/useWorkstation'`。
2. `pendingElsewhereId` 的内联 selector（原 83–95 行，含上方注释）替换为：

```ts
  // 后台会话的审批不抢占当前聊天，但要在输入栏上方留一个入口
  const pendingElsewhereId = useWorkstation(selectPendingElsewhereId)
```

3. `pendingElsewhereCount` 的内联 selector（原 96–108 行）替换为：

```ts
  const pendingElsewhereCount = useWorkstation(selectPendingElsewhereCount)
```

- [x] **Step 6: 格式化 + Biome + 定向测试**

Run: `npm run fmt && npm run typecheck && npm run check && npm test -- src/renderer/src/store/selectors.test.ts`
Expected: 均通过（Biome 只允许既有的 5 条 `useTemplate` info）

---

### Task 4: 全链验证、版本与状态快照

**Files:**
- Modify: `package.json:3`、`package-lock.json`（两处 version）、`docs/status.md`

**Interfaces:**
- Consumes: Task 1–3 的全部导出
- Produces: 0.97.25 版本与 status.md 条目；store 公开导出面新增两个 selector（契约清单已同步）

- [x] **Step 1: 全量单测**

Run: `npm test`
Expected: 全绿，240 → 243 文件、1917 → 1941 项（新增 10 + 10 + 4 = 24 项；以真实输出为准）

- [x] **Step 2: 升版本**

`package.json` 与 `package-lock.json` 的 `0.97.24` → `0.97.25`（lock 两处）。

- [x] **Step 3: 第一轮冒烟（保留完整输出，不要 `| tail`）**

Run: `npm run smoke`
Expected: 682 项；`05-agent-core`、`06-agent-sessions`、`09-agent-codex` 段必须通过。已知本机模型错误态 flake 若出现，记录名字与 detail。

- [x] **Step 4: 第二轮冒烟**

Run: `npm run smoke`
Expected: 与第一轮可比，Agent 段两轮都通过。

- [x] **Step 5: 运行时校验**

Run: `npm run verify`
Expected: 250/250，意外控制台错误 0。不与 `npm test` 并行。

- [x] **Step 6: 写 status.md 条目**

版本头改 v0.97.25，批次 D 说明追加 D-5，并在「可靠性与发布」末尾追加（数字用真实输出替换）：

```markdown
- 已重构（0.97.25，审查批次 D-5：AgentDock 纯逻辑下沉，批次 D 收官）：产物路径归一化（工具名筛选、meta 首行、工作区根剥离、绝对路径与 `..` 排除、去重）移进 `lib/agent-artifacts.ts`；存笔记/建任务与提炼专家的准入条件、「上一条用户消息」「最新非导入助手消息」两个回溯扫描移进 `lib/agent-message-actions.ts`；AgentDock 里重复两份的「其它会话有待处理」内联判定收敛为 `store/selectors.ts` 的 `selectPendingElsewhereId` / `selectPendingElsewhereCount`，复用已存在的私有 `hasPendingApproval`，`useWorkstation` 再导出与 `slice-contract.test.ts` 导出面清单同步。滚动补偿、IntersectionObserver / ResizeObserver、审批卡贴底与删除二次确认等编排留在组件。新增 24 项单测。验证：typecheck 与 Biome 无错误；243 文件 / 1941 项单测通过；两次完整冒烟（填真实通过/总数与失败项名字）；runtime-verify 250/250。
```

- [ ] **Step 7: 停下等用户确认提交**

不要自动 `git commit` / `git push`。汇报改动清单与验证数字，等用户明确说提交。

---

## 批次 D 收官后的剩余项

- `05-agent-core` 还有 30 处值得改的固定 sleep（`11-capability-tools` 26 处与 `17-effects-daily` 13 处多为输入节拍与截图分支，收益低）。
- 本机模型错误态 flake：0.97.24 已用确定性实验否定「面板已开导致卡片不重读」假设，根因仍未定位；下次失败需重新加 trace 抓每次「关→开」的现场。
- 另两条偶发失败未定位：`17-effects-daily`「本周回顾顺延写入下周一」、`05-agent-core`「工作区规则命中后第二次 MCP 写入无卡」。
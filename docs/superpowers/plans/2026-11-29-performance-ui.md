# v0.96.0 性能与 UI 契约修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 完成 v0.96.0 轨道三的图谱与 Agent 流式性能优化，并修复 MCP 倒计时、计划焦点、月视图滚动、motion-off、拖拽、普通列表共享转场及笔记焦点契约。

**Architecture:** 保持现有 Electron、React、Zustand、Motion 与 View Transition 架构。图谱继续使用确定性纯函数接口，通过空间哈希和自适应迭代降低计算量；Agent 通过引用保持与稳定回调减少流式重渲染；UI 修复复用现有共享转场追踪器和 Motion 降级模式，不引入新运行时。

**Tech Stack:** TypeScript、React 19、Zustand 5、Motion 14.7.1、Vitest、react-test-renderer、Electron smoke/perf/verify。

**Spec:** `docs/superpowers/specs/2026-11-29-reliability-security-performance-design.md`

## Global Constraints

- 保留 v0.94.0–v0.95.0 全部动效；本轮只修复缺陷，不重做视觉系统。
- 保持 Electron `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 不添加 `--dangerously-*` 参数，不修改 `~/.claude`、`~/.codex`、CC Switch 或桌面客户端配置。
- 不新增数据库字段或 IPC 通道；共享类型仅允许增加可选内部字段。
- 所有异步状态按会话 / 请求 ID 隔离，迟到响应不得覆盖新状态。
- 新效果与修复尊重 `prefers-reduced-motion`、`.motion-off` 和 1180×720 布局。
- 每个切片先跑针对性测试与 typecheck，完整回归只在收尾运行。
- 未经用户明确要求，不创建 Git 提交或推送。
- 本计划依赖轨道一、轨道二已完成；不得在安全修复未完成前进入体验层改动。

---

### Task 1: 笔记图谱空间哈希与自适应迭代

**Files:**
- Modify: `src/renderer/src/lib/note-graph.ts`
- Modify: `src/renderer/src/lib/note-graph.test.ts`

**Interfaces:**
- Produces: `graphIterationBudget(count: number): number`
- Preserves: `layoutNoteGraph(graph: NoteGraph, width = NOTE_GRAPH_WIDTH, height = NOTE_GRAPH_HEIGHT): NoteGraphLayout`

- [ ] **Step 1: Add failing adaptive iteration and 400-node benchmark tests**

```ts
import { performance } from 'node:perf_hooks'
import { graphIterationBudget, layoutNoteGraph } from './note-graph'

function graph400(): NoteGraph {
  const nodes = Array.from({ length: 400 }, (_, index) => ({
    id: `n-${index}`,
    title: `节点 ${index}`,
    time: '刚刚'
  }))
  const edges = nodes.map((node, index) => ({
    sourceId: node.id,
    targetId: nodes[(index + 1) % nodes.length]!.id,
    title: `链接 ${index}`
  }))
  return { nodes, edges }
}

describe('layoutNoteGraph performance', () => {
  it('按节点数选择迭代上限', () => {
    expect(graphIterationBudget(3)).toBe(150)
    expect(graphIterationBudget(120)).toBe(110)
    expect(graphIterationBudget(400)).toBe(80)
  })

  it('400 节点布局小于 50ms 且结果确定', () => {
    const graph = graph400()
    const start = performance.now()
    const first = layoutNoteGraph(graph)
    const elapsed = performance.now() - start
    expect(first.nodes).toHaveLength(400)
    expect(first.edges).toHaveLength(400)
    expect(elapsed).toBeLessThan(50)
    expect(layoutNoteGraph(graph)).toEqual(first)
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/renderer/src/lib/note-graph.test.ts`
Expected: FAIL，`graphIterationBudget` 尚不存在；现有 150 轮全量两两斥力基准超过 50ms。

- [ ] **Step 3: Implement spatial hash and adaptive loop**
  增加 `GRAPH_CELL_SIZE=160`、`GRAPH_REPULSION_RADIUS=160` 与 `buildSpatialHash(positions)`。每个节点只检查自身及相邻 3×3 cell，距离超过半径时跳过；保留现有边弹簧、向心力和 clamp。循环次数使用 `graphIterationBudget(count)`，最大位移连续 8 次小于 `0.035` 且至少 24 轮后提前停止。遍历顺序必须确定，不得使用随机数或 Map 迭代顺序差异。

- [ ] **Step 4: Run graph tests and typecheck**

Run: `npm test -- src/renderer/src/lib/note-graph.test.ts && npm run typecheck`
Expected: PASS；400 节点基准 <50ms，原确定性、边界、缩放、拖拽辅助函数测试全部通过。若 80 轮仍超 50ms，先优化距离平方比较与 cell 复用，不提高阈值。

### Task 2: Agent 流式引用保持与稳定动作回调

**Files:**
- Modify: `src/renderer/src/store/useWorkstation.ts`
- Modify: `src/renderer/src/store/useWorkstation.test.ts`
- Modify: `src/renderer/src/components/agent/MessageRow.tsx`
- Modify: `src/renderer/src/components/agent/AgentDock.tsx`
- Create: `src/renderer/src/components/agent/MessageRow.test.ts`

**Interfaces:**
- Produces: `MessageRow` 动作 props 改为 `onSaveNote?(message: ChatMessage)`、`onSaveTask?(message: ChatMessage)`、`onVerify?(message: ChatMessage, paths: string[])`、`onSaveExpert?(message: ChatMessage)`、`onFork?(message: ChatMessage)`、`onRetry?(message: ChatMessage)`。
- Preserves: 60 条线程窗口、Markdown 解析结果复用和现有审批/回退行为。

- [ ] **Step 1: Add store reference-preservation test**

```ts
it('流式追加只替换目标消息对象', () => {
  const store = useWorkstation.getState()
  store.beginAgentReply('s-1', 'run-stream')
  store.appendAgentText('s-1', '第一段')
  const before = useWorkstation.getState().threads['s-1']!
  const targetIndex = before.length - 1

  store.appendAgentText('s-1', '第二段')
  const after = useWorkstation.getState().threads['s-1']!

  expect(after[targetIndex]).not.toBe(before[targetIndex])
  expect(after[targetIndex]?.text).toBe('第一段第二段')
  before.forEach((message, index) => {
    if (index !== targetIndex) expect(after[index]).toBe(message)
  })
})
```

- [ ] **Step 2: Add MessageRow memo regression test**

```ts
import { act, createElement } from 'react'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatMessage } from '../../types'
import { MessageRow } from './MessageRow'

const markdownRender = vi.hoisted(() => vi.fn())
vi.mock('./AgentMarkdown', () => ({
  AgentMarkdown: ({ text }: { text: string }) => {
    markdownRender(text)
    return null
  }
}))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
  vi.stubGlobal('document', { querySelector: () => null })
  markdownRender.mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('MessageRow streaming memo', () => {
  it('目标消息变化时不重渲染其它消息', () => {
    const first: ChatMessage = { id: 'a', role: 'assistant', text: '固定消息', time: '刚刚' }
    const second: ChatMessage = { id: 'b', role: 'assistant', text: '流式', time: '刚刚' }
    const stable = {
      onSaveNote: vi.fn(), onSaveTask: vi.fn(), onVerify: vi.fn(),
      onSaveExpert: vi.fn(), onFork: vi.fn(), onRetry: vi.fn()
    }
    const row = (message: ChatMessage) =>
      createElement(MessageRow, { key: message.id, message, agent: 'claude', ...stable })
    let renderer!: ReactTestRenderer
    act(() => { renderer = create(createElement('div', null, row(first), row(second))) })
    markdownRender.mockClear()
    act(() => {
      renderer.update(createElement('div', null, row(first), row({ ...second, text: '流式内容' })))
    })
    expect(markdownRender.mock.calls.map(([text]) => text)).toEqual(['流式内容'])
    act(() => renderer.unmount())
  })
})
```

- [ ] **Step 3: Add AgentDock source-contract test**
  在 `MessageRow.test.ts` 读取 `AgentDock.tsx`，断言不存在 `onSaveNote={() =>`、`onSaveTask={() =>`、`onSaveExpert={() =>`、`onFork={() =>` 与 `onRetry={() =>`，防止再次引入内联闭包。

- [ ] **Step 4: Run tests to verify RED**

Run: `npm test -- src/renderer/src/store/useWorkstation.test.ts src/renderer/src/components/agent/MessageRow.test.ts`
Expected: store 引用测试通过；source-contract 暴露 AgentDock 内联回调。

- [ ] **Step 5: Stabilize AgentDock callbacks and adjust MessageRow interface**
  使用 `threadRef` 保存最新线程，将捕获、分叉、重试、验证、专家提炼改为 `useCallback`，依赖 store 动作与 `notify`。`visibleThread.map` 直接传递稳定函数。`MessageRow` 内部点击处调用 `onSaveNote?.(message)` 等新签名。`appendAgentText` 保持仅替换目标消息对象。

- [ ] **Step 6: Run targeted verification**

Run: `npm test -- src/renderer/src/store/useWorkstation.test.ts src/renderer/src/components/agent/MessageRow.test.ts src/renderer/src/lib/thread-window.test.ts && npm run typecheck`
Expected: PASS；流式 token 更新只触发目标 `MessageRow`。

### Task 3: MCP 倒计时按事件缓存并及时清理

**Files:**
- Modify: `src/renderer/src/lib/mcp-approval-deadline.ts`
- Modify: `src/renderer/src/lib/mcp-approval-deadline.test.ts`
- Modify: `src/renderer/src/lib/useAgentRun.ts`
- Modify: `src/renderer/src/store/useWorkstation.ts`
- Modify: `src/renderer/src/components/agent/McpApprovalCard.tsx`

**Interfaces:**
- Produces: `cacheMcpApprovalDeadline(requestId: string, now?: number): number`
- Produces: `readMcpApprovalDeadline(requestId: string): number | undefined`
- Preserves: `clearMcpApprovalDeadline(requestId: string): void` 与 `MCP_PERMISSION_TIMEOUT_MS=60_000`。

- [ ] **Step 1: Update deadline tests for event-time caching**

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cacheMcpApprovalDeadline,
  clearMcpApprovalDeadline,
  readMcpApprovalDeadline
} from './mcp-approval-deadline'

afterEach(() => {
  vi.useRealTimers()
  clearMcpApprovalDeadline('event-request')
})

describe('MCP approval deadline', () => {
  it('收到权限事件时缓存，重挂载只读同一截止时间', () => {
    expect(cacheMcpApprovalDeadline('event-request', 1000)).toBe(61000)
    expect(cacheMcpApprovalDeadline('event-request', 5000)).toBe(61000)
    expect(readMcpApprovalDeadline('event-request')).toBe(61000)
  })

  it('解决或超时后清理缓存', () => {
    vi.useFakeTimers()
    cacheMcpApprovalDeadline('event-request', 1000)
    clearMcpApprovalDeadline('event-request')
    expect(readMcpApprovalDeadline('event-request')).toBeUndefined()
    cacheMcpApprovalDeadline('event-request', 1000)
    vi.advanceTimersByTime(61001)
    expect(readMcpApprovalDeadline('event-request')).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/renderer/src/lib/mcp-approval-deadline.test.ts`
Expected: FAIL，新缓存/读取接口不存在。

- [ ] **Step 3: Implement event cache and read-only card**
  模块维护 `approvalDeadlines` 与 `approvalTimers`；首次缓存设置 61 秒自清理 timer，重复缓存返回同一截止时间。`useAgentRun` 的 `mcp.onPermission` 回调先缓存再写 store。`McpApprovalCard` 只读取缓存，缺失时使用安全降级截止时间，不再创建缓存。

- [ ] **Step 4: Cover all removal paths**
  在 `clearMcpPermission`、`finishAgentReply`、归档和删除会话时，删除 `mcpPermissions[sessionId]` 前清理对应 requestId。保留卡片 resolve 与 AgentDock resolve 的主动清理。

- [ ] **Step 5: Run verification**

Run: `npm test -- src/renderer/src/lib/mcp-approval-deadline.test.ts src/renderer/src/store/useWorkstation.test.ts src/main/mcp/permissions.test.ts && npm run typecheck`
Expected: PASS。

### Task 4: 计划面板跨列后恢复目标焦点

**Files:**
- Create: `src/renderer/src/lib/planning-focus.ts`
- Create: `src/renderer/src/lib/planning-focus.test.ts`
- Modify: `src/renderer/src/components/tasks/PlanningPanel.tsx`
- Modify: `scripts/smoke.cjs`

**Interfaces:**
- Produces: `focusPlanningTask(root: ParentNode | null, taskId: string): boolean`

- [ ] **Step 1: Write failing helper tests**

```ts
import { describe, expect, it, vi } from 'vitest'
import { focusPlanningTask } from './planning-focus'

describe('focusPlanningTask', () => {
  it('按 taskId 聚焦目标列按钮', () => {
    const target = { dataset: { taskId: 'task-1' }, focus: vi.fn() }
    const other = { dataset: { taskId: 'task-2' }, focus: vi.fn() }
    const root = { querySelectorAll: () => [other, target] } as unknown as ParentNode
    expect(focusPlanningTask(root, 'task-1')).toBe(true)
    expect(target.focus).toHaveBeenCalledOnce()
    expect(other.focus).not.toHaveBeenCalled()
  })

  it('目标不存在时返回 false', () => {
    const root = { querySelectorAll: () => [] } as unknown as ParentNode
    expect(focusPlanningTask(root, 'missing')).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/renderer/src/lib/planning-focus.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: Implement rAF focus restore**
  辅助函数查询 `.w1-planrow[data-task-id]` 并 focus。`PlanningPanel` 给两列按钮增加 `data-task-id={task.id}`；点击时记录 `pendingFocusTaskId`，`tasks` 变化后 rAF 聚焦目标，成功即清空。快速连续点击以最新 taskId 为准。

- [ ] **Step 4: Add smoke assertion and verify**

```js
const movedPlanTaskId = all('.w1-plancol')[1]
  ?.querySelector('.w1-planrow[data-task-id]')
  ?.getAttribute('data-task-id')
const planFocusRestored = await waitFor(
  () => Boolean(movedPlanTaskId) &&
    all('.w1-plancol')[1]?.querySelector('.w1-planrow[data-task-id]') === document.activeElement,
  2000
)
check('计划跨列后焦点跟随 taskId', planFocusRestored, String(document.activeElement?.className))
```

Run: `npm test -- src/renderer/src/lib/planning-focus.test.ts && npm run typecheck && npm run smoke`
Expected: PASS。

### Task 5: 月视图滚动与拖拽 transform 契约

**Files:**
- Modify: `src/renderer/src/styles/sections/04-todos.css`
- Modify: `src/renderer/src/components/tasks/MonthBoard.tsx`
- Modify: `src/renderer/src/components/tasks/WeekBoard.tsx`
- Modify: `scripts/smoke.cjs`

**Interfaces:**
- Produces: `.w1-monthview` 成为月视图唯一纵向滚动容器。
- Consumes: 现有 `draggedTaskId`、`layout` 与 `.dragging` 状态。

- [ ] **Step 1: Add 1180×720 month-view failing assertions**
  为 smoke 增加 `WS_SMOKE_UI_SIZE=1180x720` 支持，在主窗口创建后 `setContentSize`。月视图 42 格断言后检查 `min-height:0`、`overflow-y:auto`、`scrollHeight>clientHeight`，滚到底后断言末周矩形位于容器内。

- [ ] **Step 2: Run smoke to verify RED**

Run: `WS_SMOKE_UI_SIZE=1180x720 npm run smoke`
Expected: FAIL，当前 `.w1-monthview` 无滚动，末周被裁剪。

- [ ] **Step 3: Fix month scrolling**

```css
.w1-monthview {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 0 18px 14px;
}
```

保留现有响应式 padding 与格子高度规则。

- [ ] **Step 4: Restore dragging transform transition**
  为 `.w1-todorowwrap.dragging, .w1-wkchip.dragging, .w1-wktask.dragging, .w1-mtask.dragging` 显式设置 `transform` 与 `opacity` 过渡。`MonthBoard`/`WeekBoard` 在 `draggedTaskId===task.id` 时关闭 Motion `layout/layoutId`，拖拽结束后恢复，避免 CSS 抬升与 Motion layout 争抢 transform。

- [ ] **Step 5: Verify both sizes**

Run: `WS_SMOKE_UI_SIZE=1180x720 npm run smoke && WS_SMOKE_UI_SIZE=1440x900 npm run smoke && npm run typecheck`
Expected: PASS；末周可见、无横向溢出、拖拽抬升与归位不互相覆盖。

### Task 6: motion-off 跳过初始态并归零时长

**Files:**
- Modify: `src/renderer/src/components/FocusOverlay.tsx`
- Modify: `src/renderer/src/components/FocusOverlay.test.ts`
- Modify: `src/renderer/src/components/SettingsSheet.tsx`
- Modify: `src/renderer/src/components/QuickNoteModal.tsx`
- Modify: `src/renderer/src/components/ReminderSheet.tsx`
- Modify: `src/renderer/src/components/CommandPalette.tsx`
- Modify: `src/renderer/src/components/NoteDetail.tsx`
- Modify: `src/renderer/src/components/FleetSheet.tsx`
- Modify: `src/renderer/src/components/agent/WorkspaceSheet.tsx`
- Modify: `src/renderer/src/components/agent/CheckpointSheet.tsx`
- Modify: `src/renderer/src/components/agent/ToolApprovalCard.tsx`
- Modify: `src/renderer/src/components/agent/QuestionCard.tsx`
- Modify: `src/renderer/src/components/agent/McpApprovalCard.tsx`
- Modify: `src/renderer/src/components/agent/MessageRow.tsx`
- Modify: `src/renderer/src/components/agent/AgentDock.tsx`
- Modify: `scripts/smoke.cjs`

**Interfaces:**
- Consumes: `motionDisabled(): boolean`。
- Produces: 所有遗漏入口在禁用时 `initial=false`、`exit=undefined`、`transition.duration=0`。

- [ ] **Step 1: Add FocusOverlay motion-off failing test**

```ts
it('motion-off 时不产生位移或透明度入场', () => {
  vi.stubGlobal('window', { matchMedia: vi.fn(() => ({ matches: false })) })
  vi.stubGlobal('document', { querySelector: vi.fn(() => ({})) })
  const html = renderOverlay(true)
  expect(html).not.toContain('opacity:0')
  expect(html).not.toContain('translateY')
})
```

- [ ] **Step 2: Run test to verify RED**

Run: `npm test -- src/renderer/src/components/FocusOverlay.test.ts`
Expected: FAIL。

- [ ] **Step 3: Fix entry animations uniformly**
  每个入口导入 `motionDisabled` 并计算 `reduceMotion`，按同一模式修改：

```tsx
initial={reduceMotion ? false : { opacity: 0, transform: 'translateY(12px)' }}
animate={{ opacity: 1, transform: 'translateY(0px)' }}
exit={reduceMotion ? undefined : { opacity: 0, transform: 'translateY(8px)' }}
transition={{ duration: reduceMotion ? 0 : DURATION.modal, ease: EASE_OUT }}
```

不得只依赖 CSS `transition-duration:0`，因为 Motion JS 动画不受该 CSS 规则控制。

- [ ] **Step 4: Add settings motion-off smoke assertion**
  关闭动效后打开设置，等待两个 rAF，断言 opacity 为 1、transform 为 none/单位矩阵、`getAnimations()` 无 running 动画。

- [ ] **Step 5: Verify**

Run: `npm test -- src/renderer/src/components/FocusOverlay.test.ts && npm run typecheck && npm run smoke`
Expected: PASS。

### Task 7: 普通任务列表共享转场

**Files:**
- Modify: `src/renderer/src/components/tasks/TasksView.tsx`
- Modify: `src/renderer/src/components/tasks/TaskItem.tsx`
- Modify: `src/renderer/src/components/tasks/TaskEditor.tsx`
- Modify: `src/renderer/src/components/tasks/TaskItem.test.ts`
- Modify: `src/renderer/src/lib/shared-element.test.ts`
- Modify: `scripts/smoke.cjs`

**Interfaces:**
- Produces: `TaskItem.detailTransitionName?: string`、`TaskItem.returningTransitionName?: string`、`TaskEditor.transitionName?: string`。
- Consumes: `createSharedTransitionTracker`、`withSharedElementTransition`、`sharedElementName('task', taskId)`。

- [ ] **Step 1: Add failing TaskItem transition target tests**

```ts
it('展开态把临时共享名应用到详情标题输入框', () => {
  const html = renderTaskItem({ expanded: true, detailTransitionName: 'wsfo-task-abc-123' })
  expect(html).toContain('id="todo-title-abc-123"')
  expect(html).toContain('view-transition-name:wsfo-task-abc-123')
})

it('返回态把临时共享名应用到列表标题', () => {
  const html = renderTaskItem({ returningTransitionName: 'wsfo-task-abc-123' })
  expect(html).toContain('class="w1-todotitletext"')
  expect(html).toContain('view-transition-name:wsfo-task-abc-123')
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/renderer/src/components/tasks/TaskItem.test.ts`
Expected: FAIL。

- [ ] **Step 3: Connect ordinary list expand/collapse**
  `TaskItem` 标题 span 与 `TaskEditor` 标题 input 分别消费两个可选共享名。`TasksView` 为普通列表增加独立 tracker 与 `listSharedTaskId/listReturningTaskId`，不得复用看板 tracker。展开时以行标题为源、详情标题为目标；无看板返回源的收起路径反向使用同一临时身份。`finished` 按 token 清理，下一帧聚焦 `todo-row-${taskId}`。

- [ ] **Step 4: Add generation and smoke verification**
  保留现有 tracker 代次测试。普通列表 smoke 断言展开时详情标题持 `wsfo-task-*`，收起后共享名清空且焦点回到原行；连续快速展开两个任务不得出现重名。

- [ ] **Step 5: Verify**

Run: `npm test -- src/renderer/src/components/tasks/TaskItem.test.ts src/renderer/src/lib/shared-element.test.ts && npm run typecheck && npm run smoke`
Expected: PASS。

### Task 8: 笔记详情 Tab 焦点约束与入口焦点归还

**Files:**
- Create: `src/renderer/src/lib/focus-trap.ts`
- Create: `src/renderer/src/lib/focus-trap.test.ts`
- Modify: `src/renderer/src/components/NoteDetail.tsx`
- Modify: `scripts/smoke.cjs`

**Interfaces:**
- Produces: `nextTabbable(nodes: readonly HTMLElement[], active: Element | null, shiftKey: boolean): HTMLElement | null`

- [ ] **Step 1: Write failing focus-loop tests**

```ts
import { describe, expect, it, vi } from 'vitest'
import { nextTabbable } from './focus-trap'

describe('nextTabbable', () => {
  it('首项 Shift+Tab 与末项 Tab 循环到另一端', () => {
    const first = { focus: vi.fn() } as unknown as HTMLElement
    const last = { focus: vi.fn() } as unknown as HTMLElement
    expect(nextTabbable([first, last], first, true)).toBe(last)
    expect(nextTabbable([first, last], last, false)).toBe(first)
  })

  it('焦点在外部时进入首个或最后一个可聚焦元素', () => {
    const first = { focus: vi.fn() } as unknown as HTMLElement
    const last = { focus: vi.fn() } as unknown as HTMLElement
    expect(nextTabbable([first, last], null, false)).toBe(first)
    expect(nextTabbable([first, last], null, true)).toBe(last)
  })

  it('中间位置保持浏览器默认 Tab 顺序', () => {
    const first = { focus: vi.fn() } as unknown as HTMLElement
    const middle = { focus: vi.fn() } as unknown as HTMLElement
    const last = { focus: vi.fn() } as unknown as HTMLElement
    expect(nextTabbable([first, middle, last], middle, false)).toBeNull()
  })
})
```

- [ ] **Step 2: Run tests to verify RED**

Run: `npm test -- src/renderer/src/lib/focus-trap.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: Implement trap and fix restore effect**
  `nextTabbable` 只处理首尾循环，中间返回 null 交给浏览器。`NoteDetail` 打开焦点 effect 改为挂载时执行，避免每次 `note.text` 变化覆盖 restore 目标；清理时仅当 restore 目标仍连接才聚焦。对话框 `onKeyDown` 保留 Escape，新增 Tab：收集非 disabled、非 inert、tabIndex>=0 的元素，调用 `nextTabbable`，命中边界时 preventDefault 并 focus。

- [ ] **Step 4: Add smoke focus assertions**
  打开笔记详情，聚焦最后一个可聚焦元素后 Tab，断言回到首项；首项 Shift+Tab 断言回到末项；关闭后断言焦点回到打开它的笔记行。

- [ ] **Step 5: Verify**

Run: `npm test -- src/renderer/src/lib/focus-trap.test.ts && npm run typecheck && npm run smoke`
Expected: PASS。

### Task 9: 性能审计、版本与完整回归

**Files:**
- Modify: `scripts/perf-audit.cjs`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `CHANGELOG.md`
- Modify: `docs/status.md`

**Interfaces:**
- Consumes: 轨道二完成的 `release:check` 真门禁。
- Produces: `PERF_RESULT.interaction.graph400Ms` 与 `graph400LongTasks`。

- [ ] **Step 1: Add 400-node graph perf scenario**
  在创建普通 800 笔记前，先创建 400 个环状双链笔记，进入图谱并等待 400 个 `.w1-gnode`，记录 `graph400Ms` 与长任务增量；随后再创建原有普通笔记，保持滚动 seed 总量。

- [ ] **Step 2: Update version and docs**
  版本升到 `0.96.0`，同步 lock 根版本。CHANGELOG/status 记录空间哈希、Agent 稳定回调、MCP 事件倒计时与 UI 契约修复。

- [ ] **Step 3: Run targeted performance verification**

Run: `npm run perf`
Expected: `graph400Ms < 50`、`graph400LongTasks=0`；滚动与 auto-animate `jank=0`、长任务 0、视图切换 ≤120ms、任务勾选 ≤50ms。

- [ ] **Step 4: Run complete regression**

```bash
npm run typecheck
npm run check
npm test
WS_SMOKE_UI_SIZE=1180x720 npm run smoke
WS_SMOKE_UI_SIZE=1440x900 npm run smoke
npm run verify
npm run perf
npm run package
npm run release:check
```

Expected: 全部通过；无渲染进程控制台错误，1180×720 无新增溢出，便携包真启动通过。

- [ ] **Step 5: Independent review**
  使用 `superpowers:requesting-code-review` 审查完整 diff，重点检查空间哈希确定性、MessageRow 引用保持、MCP 缓存清理、共享转场代次、motion-off JS 动画、Tab 边界与拖拽 CSS/Motion 冲突。Critical/Important 必须修复并重跑对应测试；不得执行 `git commit` 或 `git push`。

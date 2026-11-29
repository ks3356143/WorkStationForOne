# 数据、Agent 与安全边界修复 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 修复 v0.96.0 轨道一的乐观更新、Agent 并发与检查点、计划模式、OAuth/通知、恢复和 IPC 边界缺陷。

**Architecture:** 保留本地优先架构；用按实体 key 隔离的变更协调器统一回滚，用启动闸门统一 Agent 并发，并把安全检查放在发卡、自动放行和进程启动之前。安全检查均 fail-closed，不新增数据库字段或 IPC 通道。

**Tech Stack:** TypeScript、React 19、Zustand 5、Electron 45、SQLite、Vitest 5、Biome 2。

**Spec:** `docs/superpowers/specs/2026-11-29-reliability-security-performance-design.md`

## Global Constraints

- 保留 v0.94.0–v0.95.0 全部动效；本轮只修复缺陷，不重做视觉系统。
- 保持 Electron `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 不添加 `--dangerously-*` 参数，不修改 `~/.claude`、`~/.codex`、CC Switch 或桌面客户端配置。
- 不新增数据库字段或 IPC 通道；共享类型仅允许增加可选内部字段。
- 所有安全策略 fail-closed；读取失败不得默认放行或默认启用危险工具。
- 所有异步状态按会话 / 请求 ID 隔离，迟到响应不得覆盖新状态。
- 每个切片先跑针对性测试与 typecheck，完整回归只在收尾运行。
- 未经用户明确要求，不创建 Git 提交或推送。
- 本计划只实施轨道一；verify/perf/package 真门禁与性能/UI 修复留给后续两份计划。

---

### Task 1: 乐观更新协调器与任务临时 ID 门控

**Files:**
- Create: `src/renderer/src/lib/optimistic-mutation.ts`
- Create: `src/renderer/src/lib/optimistic-mutation.test.ts`
- Create: `src/renderer/src/store/domain-refresh.ts`
- Modify: `src/renderer/src/store/useWorkstation.ts`
- Modify: `src/renderer/src/store/useWorkstation.test.ts`
- Modify: `src/renderer/src/components/tasks/TaskItem.tsx`
- Modify: `src/renderer/src/components/tasks/TaskItem.test.ts`
- Modify: `src/renderer/src/components/tasks/TasksView.tsx`

**Interfaces:**
- Produces: `MutationCoordinator.mutate<T>(key: string, write: () => Promise<T>, recovery: { rollback?: () => void; refresh?: () => Promise<void> }): Promise<T>`
- Produces: `MutationCoordinator.beginCreate(id: string): void`、`finishCreate(id: string): void`、`isPending(id: string): boolean`
- Produces: `registerDomainRefresher(domain: 'tasks' | 'notes' | 'learning', refresh: () => Promise<void>): void`
- Store 新增 `pendingCreateIds: Set<string>`；协调器内部维护 `versions: Map<string, number>`。

- [ ] **Step 1: Write failing coordinator test**

```ts
import { describe, expect, it, vi } from 'vitest'
import { MutationCoordinator } from './optimistic-mutation'

describe('MutationCoordinator', () => {
  it('旧请求失败不得回滚后续编辑，改为数据库刷新', async () => {
    const coordinator = new MutationCoordinator()
    const rollback = vi.fn()
    const refresh = vi.fn().mockResolvedValue(undefined)
    let rejectFirst!: (error: Error) => void
    const first = coordinator
      .mutate(
        'tasks:t1',
        () => new Promise<void>((_, reject) => { rejectFirst = reject }),
        { rollback, refresh }
      )
      .catch((error) => error)
    await coordinator.mutate('tasks:t1', async () => {}, { rollback, refresh })
    rejectFirst(new Error('locked'))
    expect(await first).toBeInstanceOf(Error)
    expect(rollback).not.toHaveBeenCalled()
    expect(refresh).toHaveBeenCalledOnce()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/renderer/src/lib/optimistic-mutation.test.ts`
Expected: FAIL，模块或 `MutationCoordinator` 不存在。

- [ ] **Step 3: Implement coordinator and task integration**

```ts
export class MutationCoordinator {
  readonly versions = new Map<string, number>()
  readonly pending = new Set<string>()

  async mutate<T>(
    key: string,
    write: () => Promise<T>,
    recovery: { rollback?: () => void; refresh?: () => Promise<void> }
  ): Promise<T> {
    const version = (this.versions.get(key) ?? 0) + 1
    this.versions.set(key, version)
    try {
      return await write()
    } catch (error) {
      if (this.versions.get(key) === version) recovery.rollback?.()
      else await recovery.refresh?.().catch(() => undefined)
      throw error
    } finally {
      if (this.versions.get(key) === version) this.versions.delete(key)
    }
  }

  beginCreate(id: string): void { this.pending.add(id) }
  finishCreate(id: string): void { this.pending.delete(id) }
  isPending(id: string): boolean { return this.pending.has(id) }
}
```

将任务 `toggleTask/updateTask/removeTask/restoreTask/renameTaskList` 纳入 `mutate`；调用前保存相关 state 快照，同版本失败恢复快照，否则调用 tasks refresher。`addTask/addSubtask` 先 `beginCreate(local.id)`，成功替换正式 ID，失败移除临时行并清理 `lastAddedTaskId`，两条路径均 `finishCreate`。pending 任务禁止编辑、删除、勾选、拖拽与添加子任务。

- [ ] **Step 4: Add failing store and component tests**

```ts
it('任务写库失败恢复快照；临时任务禁止破坏性操作', async () => {
  const update = vi.fn().mockRejectedValue(new Error('locked'))
  bindTaskPersistence({
    setDone: vi.fn(), applySchedule: vi.fn(), create: vi.fn(), update,
    remove: vi.fn(), restore: vi.fn(), renameList: vi.fn()
  })
  const before = useWorkstation.getState().tasks
  useWorkstation.getState().updateTask('t1', { title: '新标题' })
  expect(useWorkstation.getState().tasks.find((task) => task.id === 't1')?.title).toBe('新标题')
  await vi.waitFor(() => expect(useWorkstation.getState().tasks).toEqual(before))

  let resolveCreate!: (task: typeof before[number]) => void
  const create = vi.fn(() => new Promise<typeof before[number]>((resolve) => {
    resolveCreate = resolve
  }))
  bindTaskPersistence({
    create, setDone: vi.fn(), applySchedule: vi.fn(), update: vi.fn(),
    remove: vi.fn(), restore: vi.fn(), renameList: vi.fn()
  })
  useWorkstation.getState().addTask({ title: '临时任务' })
  const id = useWorkstation.getState().lastAddedTaskId!
  useWorkstation.getState().removeTask(id)
  useWorkstation.getState().toggleTask(id)
  expect(useWorkstation.getState().tasks.some((task) => task.id === id)).toBe(true)
  resolveCreate({ ...before[0], id: 'saved-1', title: '临时任务' })
  await vi.waitFor(() => expect(useWorkstation.getState().pendingCreateIds.size).toBe(0))
  expect(useWorkstation.getState().tasks.some((task) => task.id === 'saved-1')).toBe(true)
})
```

```tsx
it('pending 任务禁用勾选、编辑与删除入口', () => {
  const html = renderToStaticMarkup(createElement(TaskItem, {
    task, tasks: [task], today: '2026-11-24', lists: [], expanded: false,
    pending: true, onToggle: noop, onExpand: noop, onSave: noop, onDelete: noop,
    onCollapse: noop, onAddSubtask: noop, onToggleSubtask: noop, onHandoff: noop
  }))
  expect(html).toMatch(/role="checkbox"[^>]*disabled/)
  expect(html).toContain('保存中')
})
```

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npm test -- src/renderer/src/lib/optimistic-mutation.test.ts src/renderer/src/store/useWorkstation.test.ts src/renderer/src/components/tasks/TaskItem.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 2: 笔记与学习卡回滚、临时 ID 和评分门控

**Files:**
- Create: `src/renderer/src/lib/notes-persistence-refresh.ts`
- Create: `src/renderer/src/lib/learning-persistence-refresh.ts`
- Modify: `src/renderer/src/lib/notes-persistence.ts`
- Modify: `src/renderer/src/lib/learning-persistence.ts`
- Modify: `src/renderer/src/store/useWorkstation.ts`
- Modify: `src/renderer/src/store/useWorkstation.test.ts`
- Modify: `src/renderer/src/components/learning/LearningItemRow.tsx`
- Modify: `src/renderer/src/components/learning/LearningView.tsx`
- Modify: `src/renderer/src/components/learning/ReviewSession.tsx`

**Interfaces:**
- Consumes: Task 1 的 coordinator 与 domain refresher。
- Produces: `refreshNotesFromDatabase(): Promise<void>`、`refreshLearningFromDatabase(): Promise<void>`。
- `LearningItemRow` 新增 `pending?: boolean`；`ReviewSession` 读取 `pendingCreateIds` 并阻止重复评分。

- [ ] **Step 1: Write failing store tests**

```ts
it('笔记更新失败回滚', async () => {
  const update = vi.fn().mockRejectedValue(new Error('locked'))
  bindNotePersistence({ create: vi.fn(), update })
  const before = useWorkstation.getState().notes
  useWorkstation.getState().updateNote(before[0].id, { text: '失败编辑' })
  await vi.waitFor(() => expect(useWorkstation.getState().notes).toEqual(before))
})

it('学习卡创建失败移除临时行，pending 评分无效', async () => {
  const create = vi.fn().mockRejectedValue(new Error('locked'))
  bindLearningPersistence({ create, update: vi.fn(), review: vi.fn() })
  useWorkstation.getState().addLearningItem({ title: '临时卡', subject: '测试' })
  const id = useWorkstation.getState().learningItems[0].id
  useWorkstation.getState().reviewLearningItem(id, 4)
  await vi.waitFor(() => expect(useWorkstation.getState().learningItems.some(
    (item) => item.id === id
  )).toBe(false))
  expect(useWorkstation.getState().pendingCreateIds.size).toBe(0)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/renderer/src/store/useWorkstation.test.ts`
Expected: FAIL。

- [ ] **Step 3: Implement domain recovery and pending gates**
  在 hydrate 模块注册 refresher；刷新函数只读数据库，不执行 bootstrap。笔记 `update/remove/togglePin/create`、学习卡 `update/remove/review/create` 使用 coordinator；快照包含 `notes/noteTotal/noteRevision` 或 `learningItems/learningReviewSession/learningReviewTally/learningNewIntroduced`。评分失败且无后续更新时恢复整个快照，有后续更新时刷新，不再调用 `advance(item)` 伪造成功。pending 笔记禁止保存/删除/转卡；pending 学习卡禁用行编辑、删除、启停和评分按钮，键盘评分同样检查 pending。

- [ ] **Step 4: Add UI regression test**

```tsx
it('pending 学习卡不响应删除确认和保存', () => {
  const onDelete = vi.fn()
  const onSave = vi.fn()
  const html = renderToStaticMarkup(createElement(LearningItemRow, {
    item: { id: 'l1', title: '卡', subject: '测试', repetitions: 0,
      intervalDays: 0, ease: 2.5, nextReviewOn: '2026-11-29', active: true },
    today: '2026-11-29', subjects: ['测试'], expanded: true, pending: true,
    onExpand: noop, onSave, onDelete, onCollapse: noop
  }))
  expect(html).toContain('disabled')
  expect(onDelete).not.toHaveBeenCalled()
  expect(onSave).not.toHaveBeenCalled()
})
```

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npm test -- src/renderer/src/store/useWorkstation.test.ts src/renderer/src/lib/notes-persistence.test.ts src/renderer/src/lib/learning-persistence.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 3: Agent 原子发送锁与运行中工作区不可变

**Files:**
- Create: `src/main/agent/start-gate.ts`
- Create: `src/main/agent/start-gate.test.ts`
- Create: `src/main/ipc/agent-handlers.test.ts`
- Modify: `src/main/ipc/agent.ts`
- Modify: `src/main/ipc/agent.test.ts`

**Interfaces:**
- Produces: `SessionStartGate.reserve(sessionId: string): () => void`
- `registerAgentHandlers` 内新增 `startingSessions: Set<string>`；锁判断覆盖 `runs` 与 `startingSessions`。
- `agentUpdateSession` 对运行中或启动中的 `workspace` 补丁抛 `Error('会话正在启动或运行，先停止再修改工作区')`。

- [ ] **Step 1: Write failing gate test**

```ts
it('同一会话只允许一个启动预留，release 幂等', () => {
  const gate = new SessionStartGate()
  const release = gate.reserve('s1')
  expect(() => gate.reserve('s1')).toThrow(/还在进行中/)
  release()
  release()
  expect(() => gate.reserve('s1')).not.toThrow()
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/main/agent/start-gate.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: Write failing pre-await concurrency test**

```ts
it('首个 await 前拒绝同一会话的第二次发送', async () => {
  const handlers = new Map<string, Function>()
  vi.mocked(ipcMain.handle).mockImplementation((channel, handler) => handlers.set(channel, handler))
  let rejectMcp!: (error: Error) => void
  const session = { id: 's1', agent: 'codex', title: 's', status: 'idle',
    workspace: root, createdAt: 1, updatedAt: 1 }
  registerAgentHandlers({
    getWindow: () => null,
    repository: { findSession: () => session } as unknown as AgentRepository,
    getProvider: () => provider,
    codexHome: root,
    capabilities: { codexMcp: () => new Promise((_, reject) => { rejectMcp = reject }),
      runtimePathPrefix: () => '', toolSurface: {
        nativePolicy: () => ({ disabledClaudeTools: [], codexFlags: [], codexDeniedTools: [] }),
        priorityPrompt: () => ''
      } } as unknown as AgentCapabilityRuntime,
    approvalRules: {} as ApprovalRuleService,
    imagesDir: root
  })
  const send = handlers.get(IPC_CHANNELS.agentSend)!
  const first = send({}, { sessionId: 's1', agent: 'codex', prompt: 'x' })
  await expect(send({}, { sessionId: 's1', agent: 'codex', prompt: 'x' }))
    .rejects.toThrow(/还在进行中/)
  rejectMcp(new Error('stop'))
  await expect(first).rejects.toThrow(/stop/)
})
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npm test -- src/main/ipc/agent-handlers.test.ts`
Expected: FAIL，第二次发送进入启动路径。

- [ ] **Step 5: Implement reservation and cleanup**
  在会话基础校验后、首个 `await` 前预留；将预留到 `return { runId }` 的整个启动段包在 `try/finally` 中释放。`onExit` 首先删除 run，再由 finally 释放启动锁。所有提前 return/throw、配置失败、spawn 异常都经过同一 finally。工作区校验只允许运行与启动均未命中时更新；同值补丁可直接放行。

- [ ] **Step 6: Run targeted tests and typecheck**

Run: `npm test -- src/main/agent/start-gate.test.ts src/main/ipc/agent-handlers.test.ts src/main/ipc/agent.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 4: 检查点最新限制、工作区绑定与空 diff 快照

**Files:**
- Create: `src/main/agent/checkpoint-policy.ts`
- Create: `src/main/agent/checkpoint-policy.test.ts`
- Modify: `src/shared/agent-stream.ts`
- Modify: `src/shared/ipc/agent.ts`
- Modify: `src/main/agent/codex-app-server.ts`
- Modify: `src/main/agent/codex-app-server.test.ts`
- Modify: `src/main/db/agent.ts`
- Modify: `src/main/db/agent.test.ts`
- Modify: `src/main/ipc/agent.ts`
- Modify: `src/renderer/src/components/agent/CheckpointSheet.tsx`

**Interfaces:**
- `AgentPermissionRequest.paths?: string[]`；`AgentCheckpointRecord.workspace?: string`。
- Produces: `assertCheckpointRollback(input: { checkpoint: AgentCheckpointRecord; latest: AgentCheckpointRecord | undefined; sessionWorkspace: string; active: boolean }): string`
- `files_json` 新写入 `{ version: 1, workspace, files }`，继续兼容读取旧数组；旧记录无 workspace，按只读处理。

- [ ] **Step 1: Write failing policy and Codex path tests**

```ts
it('只允许当前会话最新且工作区一致的检查点回退', () => {
  const latest = { id: 'c2', workspace: '/work/a' }
  expect(() => assertCheckpointRollback({ checkpoint: { id: 'c1', workspace: '/work/a' },
    latest, sessionWorkspace: '/work/a', active: false })).toThrow(/最新/)
  expect(() => assertCheckpointRollback({ checkpoint: latest, latest,
    sessionWorkspace: '/work/b', active: false })).toThrow(/工作区/)
  expect(assertCheckpointRollback({ checkpoint: latest, latest,
    sessionWorkspace: '/work/a', active: false })).toBe('/work/a')
})
```

```ts
it('空 diff Patch 仍从 item 携带写入路径', () => {
  const parser = createCodexAppServerParser()
  parser.parse({ method: 'item/started', params: { item: {
    id: 'f1', type: 'fileChange', changes: [{ path: 'src/a.ts', kind: 'add', diff: '' }]
  } } })
  const approval = approvalRequest('item/fileChange/requestApproval', { itemId: 'f1' }, parser)
  expect(approval?.request).toMatchObject({ toolName: 'Patch', paths: ['src/a.ts'] })
  expect(approval?.request.diffs).toBeUndefined()
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/main/agent/checkpoint-policy.test.ts src/main/agent/codex-app-server.test.ts`
Expected: FAIL。

- [ ] **Step 3: Implement binding and latest checks**
  Patch 分支始终写 `paths: pathsOf(item)`；主进程登记审批优先使用 `request.paths`，为空时回退 `diffs[].path`。保存检查点写 workspace 信封；读取时返回 optional workspace。`agentRollback` 先拒绝 active，再比较最新检查点，最后规范化比较 checkpoint/session workspace。`CheckpointSheet` 只给最新且 workspace 存在的记录启用回退，其余显示“历史检查点，仅查看”。

- [ ] **Step 4: Add persistence compatibility test**

```ts
it('检查点信封保存工作区并兼容旧数组', () => {
  const { repo } = seedDb()
  repo.createSession({ id: 's1', agent: 'claude', title: 's' })
  repo.saveCheckpoint({ id: 'c1', sessionId: 's1', runId: 'r1', summary: 'Patch',
    workspace: '/work/a', files: [{ path: 'a.ts', existed: true, content: 'old' }], createdAt: 1 })
  expect(repo.findCheckpoint('c1')).toMatchObject({ workspace: '/work/a',
    files: [{ path: 'a.ts', content: 'old' }] })
})
```

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npm test -- src/main/agent/checkpoint-policy.test.ts src/main/agent/codex-app-server.test.ts src/main/agent/checkpoint-accumulator.test.ts src/main/db/agent.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 5: 计划模式外部 MCP 策略优先级

**Files:**
- Create: `src/main/agent/external-mcp-policy.ts`
- Create: `src/main/agent/external-mcp-policy.test.ts`
- Modify: `src/main/agent/codex-app-server.ts`
- Modify: `src/main/agent/codex-app-server.test.ts`
- Modify: `src/main/ipc/agent.ts`

**Interfaces:**
- Produces: `externalMcpPlanDecision(planMode: boolean, readOnlyHint: unknown, approval: 'allow' | 'deny' | 'ask' | undefined): 'allow' | 'deny' | 'ask'`

- [ ] **Step 1: Write failing policy tests**

```ts
it('计划模式的外部 MCP allow 不能绕过只读限制', () => {
  expect(externalMcpPlanDecision(true, undefined, 'allow')).toBe('deny')
  expect(externalMcpPlanDecision(true, false, 'allow')).toBe('deny')
  expect(externalMcpPlanDecision(true, 'true', 'allow')).toBe('deny')
  expect(externalMcpPlanDecision(true, true, 'deny')).toBe('deny')
  expect(externalMcpPlanDecision(true, true, 'allow')).toBe('allow')
  expect(externalMcpPlanDecision(false, undefined, 'allow')).toBe('allow')
  expect(externalMcpPlanDecision(false, undefined, 'ask')).toBe('ask')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/main/agent/external-mcp-policy.test.ts`
Expected: FAIL，函数不存在。

- [ ] **Step 3: Implement ordered decision**

```ts
export function externalMcpPlanDecision(
  planMode: boolean,
  readOnlyHint: unknown,
  approval: 'allow' | 'deny' | 'ask' | undefined
): 'allow' | 'deny' | 'ask' {
  if (planMode) return readOnlyHint === true && approval !== 'deny' ? 'allow' : 'deny'
  return approval ?? 'ask'
}
```

在 Codex `mcpServer/elicitation/request` 中，本地桥判断后立即用 `meta.readOnlyHint` 与 `externalPolicy` 调用该函数；`allow` 才 accept，`deny` 才 decline，之后才进入 `autoApprove` 和审批卡。原生工具继续使用 `planModeDenial()`，顺序为工具面禁用 → 计划模式 → 规则。

- [ ] **Step 4: Add app-server regression test**
  外部 server 的写工具设置 `approval: 'allow'`，`_meta` 不带 `readOnlyHint`；以 `planMode: true` 运行，断言无 permission 事件且工具被拒绝。另补 `readOnlyHint: true` 用例，断言自动接受。

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npm test -- src/main/agent/external-mcp-policy.test.ts src/main/agent/codex-app-server.test.ts src/shared/plan-mode.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 6: 工具面读取失败统一阻断启动

**Files:**
- Create: `src/main/agent/tool-surface.ts`
- Create: `src/main/agent/tool-surface.test.ts`
- Modify: `src/main/ipc/agent.ts`
- Modify: `src/main/ipc/agent-handlers.test.ts`

**Interfaces:**
- Produces: `loadToolSurface(capabilities: AgentCapabilityRuntime | undefined, agent: ApprovalAgent): Promise<{ disabledClaudeTools: string[]; codexFlags: string[]; codexDeniedTools: string[]; priorityPrompt: string }>`

- [ ] **Step 1: Write failing tests**

```ts
it('nativePolicy 或 priorityPrompt 读取失败不得默认启用', async () => {
  const base = { disabledClaudeTools: [], codexFlags: [], codexDeniedTools: [] }
  await expect(loadToolSurface({ toolSurface: {
    nativePolicy: () => { throw new Error('db locked') }, priorityPrompt: () => ''
  } } as unknown as AgentCapabilityRuntime, 'claude')).rejects.toThrow(/本轮未启动/)
  await expect(loadToolSurface({ toolSurface: {
    nativePolicy: () => base, priorityPrompt: () => { throw new Error('db locked') }
  } } as unknown as AgentCapabilityRuntime, 'codex')).rejects.toThrow(/本轮未启动/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/main/agent/tool-surface.test.ts`
Expected: FAIL，函数不存在。

- [ ] **Step 3: Replace fallback with shared loader**
  删除 `agentSend` 中“读取失败按默认启用”的 try/catch，改为 `const surface = await loadToolSurface(capabilities, input.agent)`。异常由 Task 3 的 finally 释放启动锁，且不调用 `recordRunStart` 或 spawn。

- [ ] **Step 4: Add handler assertion**
  让 `nativePolicy` 抛错，调用 `agentSend`，断言拒绝、`startClaudeRun/startCodexAppServerRun` 均未调用、`recordRunStart` 未调用；恢复后再次发送不被旧锁阻断。

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npm test -- src/main/agent/tool-surface.test.ts src/main/ipc/agent-handlers.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 7: OAuth 重定向、端点校验与错误脱敏

**Files:**
- Create: `src/shared/redact.ts`
- Create: `src/shared/redact.test.ts`
- Create: `src/main/capabilities/oauth/endpoint.ts`
- Create: `src/main/capabilities/oauth/endpoint.test.ts`
- Modify: `src/renderer/src/lib/errors.ts`
- Modify: `src/renderer/src/lib/errors.test.ts`
- Modify: `src/main/capabilities/oauth/discovery.ts`
- Modify: `src/main/capabilities/oauth/flow.ts`
- Modify: `src/main/capabilities/oauth/discovery.test.ts`
- Modify: `src/main/capabilities/oauth/flow.test.ts`

**Interfaces:**
- Produces: `redactSensitiveText(value: string, maxLength = 600): string`
- Produces: `assertSecureOAuthEndpoint(value: string): string`

- [ ] **Step 1: Write failing endpoint and redaction tests**

```ts
it.each(['http://auth.example.com/register', 'file:///tmp/token',
  'https://user:pass@auth.example.com/token', 'not-a-url'])(
  '拒绝不安全端点 %s', (value) => {
    expect(() => assertSecureOAuthEndpoint(value)).toThrow(/端点/)
  })
it('允许 HTTPS 与回环 HTTP', () => {
  expect(assertSecureOAuthEndpoint('https://auth.example.com/token'))
    .toBe('https://auth.example.com/token')
  expect(assertSecureOAuthEndpoint('http://127.0.0.1:43110/token'))
    .toBe('http://127.0.0.1:43110/token')
})
```

```ts
it('抹掉 Token、client secret、授权码与 Bearer', () => {
  const text = redactSensitiveText('access_token=secret123 client_secret=abc456 code=auth789 Bearer abcdefgh123456')
  expect(text).not.toMatch(/secret123|abc456|auth789|abcdefgh123456/)
  expect(text).toContain('[已隐藏]')
  expect(redactSensitiveText('x'.repeat(1000)).length).toBeLessThanOrEqual(600)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/main/capabilities/oauth/endpoint.test.ts src/shared/redact.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: Implement endpoint guard and redirect policy**
  将现有脱敏规则移入 `src/shared/redact.ts` 并扩展 Token、client secret、授权码等键值及 Bearer；渲染层保持原导出名。发现流程校验 resource URL、metadata、issuer、authorization、token、registration 和 resource 字段；使用已有 registration 前再次校验端点。所有 OAuth fetch 增加 `redirect: 'error'`。

- [ ] **Step 4: Add fetch and remote error tests**

```ts
it('注册与 Token 请求均禁止跟随重定向', async () => {
  const fetchImpl = makeFetch(routes(() => json({ access_token: 'a' })))
  await loginOAuth({ resourceUrl: RESOURCE, ports: [43110], existing: null,
    deps: { ...deps().deps, fetch: fetchImpl } })
  for (const [, init] of vi.mocked(fetchImpl).mock.calls) {
    expect(init?.redirect).toBe('error')
  }
})
```

```ts
it('Token 错误描述持久化前脱敏并限长', async () => {
  const fetchImpl = makeFetch({ [TOKEN]: () => json({ error: 'invalid_request',
    error_description: `client_secret=abc123 Bearer abcdefgh123456 ${'x'.repeat(1000)}` }, 400) })
  await expect(refreshOAuthToken({ registration, refreshToken: 'r1',
    deps: { fetch: fetchImpl, now: () => 1 } })).rejects.toThrow(/\[已隐藏\]/)
})
```

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npm test -- src/main/capabilities/oauth src/shared/redact.test.ts src/renderer/src/lib/errors.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 8: 后台审批通知脱敏

**Files:**
- Modify: `src/main/agent/attention.ts`
- Modify: `src/main/agent/attention.test.ts`

**Interfaces:**
- Consumes: Task 7 的 `redactSensitiveText`。
- `buildAttentionNotice/buildMcpAttentionNotice` 保持原签名与返回类型。

- [ ] **Step 1: Write failing notification tests**

```ts
it('Shell 命令与密钥不进入审批通知', () => {
  const notice = buildAttentionNotice(session, { kind: 'permission', request: {
    requestId: 'p1', toolName: 'Shell', toolUseId: 't1',
    detail: 'curl -H "Authorization: Bearer abcdefgh123456" https://x.test?token=secret123',
    inputPreview: '{}'
  } })
  expect(notice.body).toContain('Shell')
  expect(notice.body).not.toMatch(/curl|abcdefgh123456|secret123/)
})

it('MCP 目标中的 Token 被清洗', () => {
  const notice = buildMcpAttentionNotice(session, {
    requestId: 'm1', tool: 'tasks_create', detail: 'access_token=secret123'
  })
  expect(notice.body).not.toContain('secret123')
  expect(notice.body).toContain('[已隐藏]')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/main/agent/attention.test.ts`
Expected: FAIL。

- [ ] **Step 3: Sanitize at notice construction**

```ts
const safeDetail = tool === 'Shell' ? '' : redactSensitiveText(detail, 120)
const suffix = safeDetail ? `：${safeDetail}` : ''
```

两个 notice builder 都先构造再统一 `clip`；问答文本也经 `redactSensitiveText(question, 120)`。

- [ ] **Step 4: Run targeted tests and typecheck**

Run: `npm test -- src/main/agent/attention.test.ts src/shared/redact.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 9: 恢复回滚失败保留指针并阻止开库

**Files:**
- Modify: `src/main/db/restore.ts`
- Modify: `src/main/db/restore.test.ts`
- Modify: `src/main/db/index.ts`
- Modify: `src/main/index.ts`

**Interfaces:**
- `ApplyRestoreResult` 新增内部 `blocked?: boolean`。
- `ApplyRestoreInput` 新增可选测试缝 `renameFile?: (from: string, to: string) => void`。
- Produces: `assertRestoreSafeToOpen(state: RestoreState): void`

- [ ] **Step 1: Write failing rollback test**

```ts
it('回滚失败保留 applying + pre 并阻止开库', () => {
  const dir = tempDir()
  const dbFile = join(dir, 'workstation.db')
  makeDb(dbFile, 'current')
  const pre = `${dbFile}.pre-restore-1`
  copyFileSync(dbFile, pre)
  writeFileSync(join(dir, 'restore.json'), JSON.stringify({
    status: 'applying', backup: 'workstation-20300101-000000.db',
    at: Date.now(), error: '', safety: '', pre
  }))
  const result = applyPendingRestore({ dbFile, dataDir: dir,
    backupDir: join(dir, 'backups'), renameFile: () => { throw new Error('locked') } })
  expect(result).toMatchObject({ applied: false, blocked: true })
  expect(readRestoreState(dir)).toMatchObject({ status: 'applying', pre })
  expect(() => assertRestoreSafeToOpen(readRestoreState(dir))).toThrow(/回滚|人工处理/)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/main/db/restore.test.ts`
Expected: FAIL。

- [ ] **Step 3: Preserve uncertain state and block startup**
  `failRestore` 增加 `preserveApplying = false`；仅当回滚文件未能全部还原时写 `{ ...state, status: 'applying', error, pre: state.pre }` 并返回 `blocked: true`。`initDatabase` 在 `openDatabase` 前调用 `assertRestoreSafeToOpen(readRestoreState(dataDir))`。`index.ts` 给启动 Promise 接 `.catch`，调用 `dialog.showErrorBox('无法安全打开数据库', message)` 后 `app.quit()`；文案包含数据目录、备份目录和“不要手动删除 restore.json 或 pre-restore 文件”。

- [ ] **Step 4: Run targeted tests and typecheck**

Run: `npm test -- src/main/db/restore.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 10: 捕获窗导航、Sender 与笔记/清单 IPC 边界

**Files:**
- Create: `src/main/navigation.ts`
- Create: `src/main/navigation.test.ts`
- Create: `src/main/capture.test.ts`
- Create: `src/shared/task-list.ts`
- Modify: `src/renderer/src/lib/todo.ts`
- Modify: `src/renderer/src/lib/todo.test.ts`
- Modify: `src/main/index.ts`
- Modify: `src/main/capture.ts`
- Modify: `src/main/ipc/notes.ts`
- Modify: `src/main/ipc/notes.test.ts`
- Modify: `src/main/db/tasks.ts`
- Modify: `src/main/ipc/tasks.ts`
- Modify: `src/main/ipc/tasks.test.ts`

**Interfaces:**
- Produces: `isAllowedRendererNavigation(url: string, devUrl: string, rendererFileUrl: string): boolean`
- Produces: `isCaptureSender(event: { sender: WebContents; senderFrame: WebFrameMain | null }, win: BrowserWindow | null): boolean`
- Produces: `TaskRepository.listNames(): string[]`
- `listNameError(raw, existing, current)` 移至 shared，渲染层重导出保持兼容。

- [ ] **Step 1: Write failing navigation and validation tests**

```ts
it('捕获窗与主窗口共用 URL 白名单', () => {
  expect(isAllowedRendererNavigation('https://evil.test', '', 'file:///app/index.html')).toBe(false)
  expect(isAllowedRendererNavigation('file:///app/index.html#capture', '', 'file:///app/index.html')).toBe(true)
  expect(isAllowedRendererNavigation('http://localhost:5173/#capture', 'http://localhost:5173', 'file:///app/index.html')).toBe(true)
})
```

```ts
it('笔记创建拒绝超长正文和标签', () => {
  expect(() => handler({}, 'x'.repeat(4001), '想法')).toThrow(/正文过长/)
  expect(() => handler({}, '正文', 'x'.repeat(41))).toThrow(/标签过长/)
})

it('清单重命名拒绝同名合并', () => {
  expect(listNameError('学习', ['工作', '学习'], '工作')).toBe('已存在同名清单')
  expect(listNameError('工作流', ['工作', '学习'], '工作')).toBeNull()
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/main/navigation.test.ts src/main/capture.test.ts src/main/ipc/notes.test.ts src/main/ipc/tasks.test.ts`
Expected: FAIL。

- [ ] **Step 3: Implement shared boundary checks**
  主窗口与捕获窗统一使用 `isAllowedRendererNavigation`；捕获窗注册 `will-navigate` 拦截，保留 `setWindowOpenHandler deny`。`captureCreate` 验证 `captureWindow`、sender id 与 mainFrame。笔记创建复用 `MAX_NOTE_TEXT=4000`、`MAX_NOTE_TAG=40`。`tasksRenameList` 从 `repository.listNames()` 取现有清单，用 shared `listNameError` 拒绝空、超 80 字和同名合并。

- [ ] **Step 4: Add capture handler regression test**

```ts
it('非捕获窗或子 frame 不能调用 captureCreate', () => {
  const handler = capturedHandler(IPC_CHANNELS.captureCreate)
  expect(() => handler({ sender: { id: 999 }, senderFrame: mainFrame }, { title: 'x' }))
    .toThrow(/来源无效/)
  expect(() => handler({ sender: capture.webContents, senderFrame: childFrame }, { title: 'x' }))
    .toThrow(/来源无效/)
})
```

- [ ] **Step 5: Run targeted tests and typecheck**

Run: `npm test -- src/main/navigation.test.ts src/main/capture.test.ts src/main/ipc/notes.test.ts src/main/ipc/tasks.test.ts src/renderer/src/lib/todo.test.ts`
Run: `npm run typecheck`
Expected: PASS。

### Task 11: 轨道一回归与独立评审准备

**Files:**
- Modify: `CHANGELOG.md`
- Modify: `docs/development/architecture.md`

**Interfaces:**
- 不新增生产接口；记录旧检查点无 workspace 时只读、恢复不确定时的人工处理入口。
- 不修改版本号；待三轨全部完成后统一升级 v0.96.0。

- [ ] **Step 1: Run static checks and unit tests**

Run: `npm run check`
Run: `npm run typecheck`
Run: `npm test`
Expected: PASS。

- [ ] **Step 2: Run existing Electron regression**

Run: `npm run smoke`
Run: `npm run verify`
Expected: PASS；保留全部既有 smoke 断言。

- [ ] **Step 3: Update changelog and architecture notes**
  记录乐观更新一致性、Agent 启动锁与检查点保护、计划模式 fail-closed、OAuth/通知脱敏、恢复和捕获窗边界。架构文档记录 `files_json` 信封兼容策略、旧检查点只读策略及恢复失败的人工处理步骤。

- [ ] **Step 4: Self-review against spec**
  逐项确认 3.1–3.6 与第 6 节轨道一测试均有对应 Task；确认无 TODO、无新增 IPC/数据库字段、无提交或推送步骤。将差异交给独立评审，评审通过后才进入轨道二。

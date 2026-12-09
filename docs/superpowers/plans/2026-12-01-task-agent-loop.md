# v0.97 任务 × Agent 完整闭环实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让任务与专属 Agent 会话持久关联，并在任务详情中提供可回溯的轻量追踪与双向入口。

**Architecture:** 在 `agent_sessions` 增加单向 `task_id` 外键；任务追踪从现有助手消息与工具 diff 实时派生，不新建成果表。交接前先保存任务，再创建关联会话、继承最近工作区并预填提示词，始终不自动发送或完成任务。

**Tech Stack:** Electron 45、React 19、Zustand 5、Motion 14、TypeScript、Electron `node:sqlite`、Vitest、现有 smoke/runtime-verify/perf 脚本。

**Spec:** `docs/superpowers/specs/2026-12-01-task-agent-loop-design.md`

## Global Constraints

- 仅支持 Windows；保持 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 不添加 `--dangerously-*`，不修改用户级 `~/.claude` / `~/.codex`。
- 不自动发送、不自动重试副作用回合、不自动完成任务。
- 真实模型验证必须单独征得用户同意；本计划默认只用 stub。
- 保留 v0.94–v0.96 的全部动效与极光 HUD 视觉，不引入 UI 库。
- 所有新增效果尊重 `prefers-reduced-motion` 与 `.motion-off`。
- 任务日期继续使用本地 `YYYY-MM-DD`；IPC 入参统一走 `src/main/validate.ts` 与域 validator。
- 本计划不自动提交 Git；只有用户明确要求时才提交。

---

### Task 1: 将回合改动汇总纯函数提升为共享模块

**Files:**
- Create: `src/shared/turn-changes.ts`
- Create: `src/shared/turn-changes.test.ts`
- Delete: `src/renderer/src/lib/turn-changes.ts`
- Delete: `src/renderer/src/lib/turn-changes.test.ts`
- Modify: `src/renderer/src/components/agent/TurnChanges.tsx:4`

**Interfaces:**
- Consumes: `AgentFileDiff` from `src/shared/agent-stream.ts`.
- Produces: `summarizeTurnChanges(tools: DiffBearingTool[] | undefined): TurnChanges | null`, `TurnChanges`, `TurnFileChange`, `TurnFileKind`, `DiffBearingTool`.

- [ ] **Step 1: 创建共享测试并确认失败**

把现有测试原样复制到 `src/shared/turn-changes.test.ts`，仅修改导入：

```ts
import { describe, expect, it } from 'vitest'
import type { AgentFileDiff } from './agent-stream'
import { summarizeTurnChanges } from './turn-changes'
```

保留现有六个用例：空输入、按文件汇总、同文件净变化、截断标记、忽略空路径、首次出现顺序。

- [ ] **Step 2: 运行测试确认模块缺失**

Run: `npm test -- src/shared/turn-changes.test.ts`
Expected: FAIL，报错无法解析 `./turn-changes`。

- [ ] **Step 3: 迁移实现**

创建 `src/shared/turn-changes.ts`，内容与现有渲染层实现一致，仅把 `AgentFileDiff` 导入改为 `./agent-stream`。函数名与类型名保持不变。

- [ ] **Step 4: 更新组件导入**

```tsx
import { summarizeTurnChanges } from '../../../../shared/turn-changes'
```

删除旧实现与旧测试，避免双份规则。

- [ ] **Step 5: 运行测试与类型检查**

Run: `npm test -- src/shared/turn-changes.test.ts && npm run typecheck`
Expected: PASS。

---

### Task 2: 增加 DB v57 关联字段与仓储追踪查询

**Files:**
- Modify: `src/shared/ipc/agent.ts:16-43,94-115,408-444`
- Modify: `src/main/db/database.ts:932-947`
- Modify: `src/main/db/agent.ts:21-38,280-396,404-457`
- Test: `src/main/db/agent.test.ts`
- Modify: `src/main/db/tool-prefs.test.ts:28`
- Modify: `src/main/db/eval-trace.test.ts:25`
- Modify: `src/main/db/experts.test.ts:28,59`

**Interfaces:**
- Consumes: `TaskRepository.find(id)`, `TaskRepository.create(draft)`.
- Produces: `AgentSessionRecord.taskId?: string`, `AgentCreateInput.taskId?: string`, `AgentTaskTraceItem`, `AgentRepository.latestWorkspace()`, `AgentRepository.taskTrace(taskId)`, `AgentRepository.createSession()` 接受内部扩展输入 `{ taskId?: string; workspace?: string }`。

- [ ] **Step 1: 写迁移与仓储失败测试**

在 `src/main/db/agent.test.ts` 增加：

```ts
it('v56 升级到 v57 保留旧会话并允许任务关联', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wsfo-agent-task-'))
  dirs.push(dir)
  const db = openDatabase(join(dir, 'workstation.db'))
  migrate(db, MIGRATIONS.filter((migration) => migration.version <= 56))
  db.prepare(
    `INSERT INTO agent_sessions (id, agent, title, status, created_at, updated_at)
     VALUES ('old', 'claude', '旧会话', 'idle', 1, 1)`
  ).run()

  migrate(db)

  const repo = new AgentRepository(db)
  expect(userVersion(db)).toBe(57)
  expect(repo.findSession('old')?.taskId).toBeUndefined()
  expect(db.prepare('PRAGMA table_info(agent_sessions)').all())
    .toContainEqual(expect.objectContaining({ name: 'task_id' }))
  db.close()
})

it('任务追踪限制 20 个会话并把回复摘要截到 240 字', () => {
  const { db, repo } = seedDb()
  const tasks = new TaskRepository(db)
  const task = tasks.create({ title: '限量追踪', time: '—' })
  for (let index = 0; index < 25; index += 1) {
    const id = `limit-${index}`
    repo.createSession({ id, agent: 'claude', title: id, taskId: task.id })
    repo.saveMessage({
      id: `m-${index}`, sessionId: id, role: 'assistant', text: 'x'.repeat(300),
      timeLabel: '刚刚', createdAt: index + 1
    })
    repo.updateSession(id, { status: 'idle' })
  }
  const trace = repo.taskTrace(task.id)
  expect(trace).toHaveLength(20)
  expect(trace.every((item) => item.latestMessage?.text.length === 240)).toBe(true)
  db.close()
})

it('任务追踪取最新助手消息并派生文件改动，彻底删任务时解除关联', () => {
  const { db, repo } = seedDb()
  const tasks = new TaskRepository(db)
  const task = tasks.create({ title: '闭环任务', time: '—' })
  repo.createSession({ id: 's1', agent: 'claude', title: '推进', taskId: task.id, workspace: 'C:\\work' })
  repo.saveMessage({
    id: 'u1', sessionId: 's1', role: 'user', text: '旧问题', timeLabel: '09:00', createdAt: 1
  })
  repo.saveMessage({
    id: 'a1', sessionId: 's1', role: 'assistant', text: '旧回复', timeLabel: '09:01', createdAt: 2
  })
  repo.saveMessage({
    id: 'a2', sessionId: 's1', role: 'assistant', text: '新回复', timeLabel: '09:02', createdAt: 3,
    tools: [{ name: 'Write', meta: 'a.ts', status: 'ok', diffs: [{
      path: 'a.ts', oldText: 'A\n', newText: 'B\n', kind: 'update'
    }] }]
  })

  expect(repo.latestWorkspace()).toBe('C:\\work')
  expect(repo.taskTrace(task.id)).toEqual([
    expect.objectContaining({
      session: expect.objectContaining({ id: 's1', taskId: task.id }),
      latestMessage: expect.objectContaining({ id: 'a2', text: '新回复' }),
      changes: expect.objectContaining({ additions: 1, deletions: 1 })
    })
  ])

  const forked = repo.forkSession({ sourceId: 's1', messageId: 'a2', id: 's2', title: '分叉' })
  expect(forked?.session.taskId).toBe(task.id)
  repo.updateSession('s1', { archived: true })
  expect(repo.taskTrace(task.id)[0]?.session.archived).toBe(true)

  db.prepare('DELETE FROM tasks WHERE id = ?').run(task.id)
  expect(repo.findSession('s1')?.taskId).toBeUndefined()
  expect(repo.findSession('s2')?.taskId).toBeUndefined()
  expect(tasks.find(task.id)).toBeUndefined()
  db.close()
})
```

在文件顶部增加 `import { TaskRepository } from './tasks'`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- src/main/db/agent.test.ts`
Expected: FAIL，缺少 `task_id`、`latestWorkspace` 或 `taskTrace`。

- [ ] **Step 3: 扩展共享类型**

在 `src/shared/ipc/agent.ts` 增加：

```ts
import type { TurnChanges } from '../turn-changes'

export interface AgentTaskTraceItem {
  session: AgentSessionRecord
  latestMessage?: {
    id: string
    text: string
    error: boolean
    createdAt: number
  }
  changes?: TurnChanges
}
```

给 `AgentSessionRecord` 增加 `taskId?: string`，给 `AgentCreateInput` 增加 `taskId?: string`，给 `AgentApi` 增加：

```ts
taskTrace: (taskId: string) => Promise<AgentTaskTraceItem[]>
```

- [ ] **Step 4: 添加迁移 v57**

在 `MIGRATIONS` 末尾追加：

```ts
{
  version: 57,
  sql: `
    ALTER TABLE agent_sessions
      ADD COLUMN task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL;
    CREATE INDEX idx_agent_sessions_task
      ON agent_sessions(task_id, updated_at DESC);
  `
}
```

- [ ] **Step 5: 扩展仓储**

`SessionRow` 增加 `task_id: string | null`；所有会话 SELECT 增加 `task_id`；`toSession()` 在非空时返回 `taskId`。

```ts
export type AgentSessionCreateRecord = AgentCreateInput & { workspace?: string }

latestWorkspace(): string | undefined {
  const row = this.db.prepare(
    `SELECT workspace FROM agent_sessions
     WHERE workspace <> '' ORDER BY updated_at DESC LIMIT 1`
  ).get() as { workspace?: string } | undefined
  return row?.workspace || undefined
}

taskTrace(taskId: string): AgentTaskTraceItem[] {
  const rows = this.db.prepare(
    `SELECT s.*, m.id AS latest_id, m.text AS latest_text,
            m.error AS latest_error, m.tools_json AS latest_tools,
            m.created_at AS latest_created
     FROM agent_sessions s
     LEFT JOIN agent_messages m ON m.id = (
       SELECT id FROM agent_messages
       WHERE session_id = s.id AND role = 'assistant'
       ORDER BY created_at DESC, rowid DESC LIMIT 1
     )
     WHERE s.task_id = ?
     ORDER BY s.updated_at DESC, s.created_at DESC
     LIMIT 20`
  ).all(taskId) as unknown as Array<SessionRow & {
    latest_id: string | null
    latest_text: string | null
    latest_error: number | null
    latest_tools: string | null
    latest_created: number | null
  }>

  return rows.map((row) => {
    let tools: AgentToolRecord[] | undefined
    if (row.latest_tools) {
      try {
        const parsed: unknown = JSON.parse(row.latest_tools)
        if (Array.isArray(parsed)) tools = parsed as AgentToolRecord[]
      } catch {
        tools = undefined
      }
    }
    return {
      session: toSession(row),
      ...(row.latest_id ? {
        latestMessage: {
          id: row.latest_id,
          text: (row.latest_text ?? '').slice(0, 240),
          error: row.latest_error === 1,
          createdAt: row.latest_created ?? 0
        }
      } : {}),
      ...(tools ? { changes: summarizeTurnChanges(tools) ?? undefined } : {})
    }
  })
}
```

`createSession()` 改为接受 `AgentSessionCreateRecord`，INSERT 同时写 `task_id` 与 `workspace`。`forkSession()` 的新会话 INSERT 增加 `task_id`，值取 `source.taskId ?? null`。

- [ ] **Step 6: 更新最新版本断言**

把 `tool-prefs.test.ts`、`eval-trace.test.ts`、`experts.test.ts` 中表示“升级到最新版”的 `56` 改为 `57`；`agent.test.ts` 的 v44→最新断言同样改为 `57`。历史迁移断言保持原版本不变。

- [ ] **Step 7: 运行数据库测试**

Run: `npm test -- src/main/db/agent.test.ts src/main/db/tool-prefs.test.ts src/main/db/eval-trace.test.ts src/main/db/experts.test.ts`
Expected: PASS。

---

### Task 3: 打通关联会话创建与任务追踪 IPC

**Files:**
- Modify: `src/shared/ipc/channels.ts:58-62`
- Modify: `src/main/ipc/agent-validators.ts:99-140`
- Modify: `src/main/ipc/agent.ts:104-143,503-505`
- Modify: `src/main/index.ts:369-394`
- Modify: `src/preload/index.ts:102-110`
- Test: `src/main/ipc/agent.test.ts`

**Interfaces:**
- Consumes: Task 2 的 `AgentCreateInput.taskId`、`AgentTaskTraceItem`、`latestWorkspace()`、`taskTrace()`。
- Produces: IPC `agent:task-trace`、preload `window.ws.agent.taskTrace(taskId)`、`AgentHandlerOptions.tasks: TaskRepository`。

- [ ] **Step 1: 添加 channel 与 validator 失败测试**

在 `src/main/ipc/agent.test.ts` 现有 validator 用例中增加：

```ts
it('关联会话创建接受 taskId 并拒绝非法值', () => {
  expect(registerAgentHandlersIPC.assertAgentCreateInput({
    id: 's-task', agent: 'claude', title: '任务推进', taskId: 't1'
  })).toEqual({ id: 's-task', agent: 'claude', title: '任务推进', taskId: 't1' })
  expect(() => registerAgentHandlersIPC.assertAgentCreateInput({
    id: 's-task', agent: 'claude', title: '任务推进', taskId: ''
  })).toThrow(TypeError)
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- src/main/ipc/agent.test.ts`
Expected: FAIL，`taskId` 被拒绝或测试辅助函数未导出新行为。

- [ ] **Step 3: 添加 channel 与 validator**

```ts
agentTaskTrace: 'agent:task-trace',
```

`assertAgentCreateInput()` 在 `input.taskId !== undefined` 时调用 `assertAgentId(input.taskId, '任务 id')` 并写入结果。

- [ ] **Step 4: 扩展 handler options 与创建逻辑**

```ts
import type { TaskRepository } from '../db/tasks'

export interface AgentHandlerOptions {
  // 现有字段保持不变
  tasks: TaskRepository
}
```

创建 handler：

```ts
ipcMain.handle(IPC.agentCreateSession, (_event, value: unknown) => {
  const input = assertAgentCreateInput(value)
  if (input.taskId && !options.tasks.find(input.taskId)) {
    throw new Error('任务不存在或已删除')
  }
  return repository.createSession({
    ...input,
    workspace: repository.latestWorkspace()
  })
})

ipcMain.handle(IPC.agentTaskTrace, (_event, value: unknown) => {
  const taskId = assertAgentId(value, '任务 id')
  if (!options.tasks.find(taskId)) throw new Error('任务不存在或已删除')
  return repository.taskTrace(taskId)
})
```

在 `src/main/index.ts` 注入 `tasks: database.tasks`。测试 harness 同步注入 `tasks: new TaskRepository(db)`。

- [ ] **Step 5: 暴露 preload**

```ts
taskTrace: (taskId) => ipcRenderer.invoke(IPC_CHANNELS.agentTaskTrace, taskId),
```

- [ ] **Step 6: 添加 handler 集成测试**

在现有 `agentHarness()` 中返回 `create` 与 `trace` handler，并增加：

```ts
it('创建任务关联会话时继承最近工作区，追踪拒绝已删除任务', async () => {
  const h = agentHarness()
  try {
    const task = h.tasks.create({ title: 'IPC 闭环', time: '—' })
    h.repository.createSession({ id: 'recent', agent: 'claude', title: '最近', workspace: 'C:\\recent' })
    const created = await h.create({} as never, {
      id: 'linked', agent: 'claude', title: '任务推进', taskId: task.id
    }) as AgentSessionRecord
    expect(created).toMatchObject({ taskId: task.id, workspace: 'C:\\recent' })
    expect(await h.trace({} as never, task.id)).toEqual([
      expect.objectContaining({ session: expect.objectContaining({ id: 'linked' }) })
    ])
    h.tasks.remove(task.id)
    expect(h.repository.findSession('linked')?.taskId).toBe(task.id)
    await expect(h.trace({} as never, task.id)).rejects.toThrow('任务不存在或已删除')
  } finally {
    h.close()
  }
})
```

- [ ] **Step 7: 运行 IPC 测试与类型检查**

Run: `npm test -- src/main/ipc/agent.test.ts && npm run typecheck`
Expected: PASS。

---

### Task 4: 扩展渲染层状态与任务交接动作

**Files:**
- Modify: `src/renderer/src/types.ts:46-71`
- Modify: `src/renderer/src/lib/agent.ts:6-27`
- Modify: `src/renderer/src/store/useWorkstation.ts:101-105,221,246-248,530-577,853-884,1071-1121`
- Test: `src/renderer/src/store/useWorkstation.test.ts`
- Test: `src/renderer/src/lib/agent.test.ts`

**Interfaces:**
- Consumes: `AgentSessionRecord.taskId`, `AgentCreateInput.taskId`, `AgentPersistence.createSession`.
- Produces: `Session.taskId?: string`, `updateTask(taskId, patch): Promise<boolean>`, `createTaskAgentSession(taskId, prompt): Promise<void>`。

- [ ] **Step 1: 写 store 失败测试**

在 `src/renderer/src/store/useWorkstation.test.ts` 增加：

```ts
it('updateTask 返回写入结果供交接等待', async () => {
  const update = vi.fn().mockResolvedValue(undefined)
  bindTaskPersistence({
    create: vi.fn(), setDone: vi.fn(), applySchedule: vi.fn(), update,
    remove: vi.fn(), restore: vi.fn(), renameList: vi.fn()
  })
  await expect(useWorkstation.getState().updateTask('t1', { title: '等待保存' })).resolves.toBe(true)
  expect(update).toHaveBeenCalledWith('t1', { title: '等待保存' })
})

it('任务交接创建专属关联会话、继承 Agent 并只预填不发送', async () => {
  const createSession = vi.fn().mockResolvedValue({
    id: 'linked-1', agent: 'codex', title: 't1 · Agent', status: 'idle',
    taskId: 't1', workspace: 'C:\\work', createdAt: 1, updatedAt: 1
  })
  bindAgentPersistence({
    createSession,
    updateSession: vi.fn().mockResolvedValue(undefined),
    saveMessage: vi.fn().mockResolvedValue(undefined)
  })
  useWorkstation.setState({
    sessions: [{
      id: 'current-codex', agent: 'codex', title: '当前', meta: '', status: 'idle',
      threadDate: '今天', workspace: 'C:\\work'
    }],
    activeSessionId: 'current-codex'
  })

  await useWorkstation.getState().createTaskAgentSession('t1', '标题：t1；请推进')

  const taskTitle = useWorkstation.getState().tasks.find((task) => task.id === 't1')!.title
  expect(createSession).toHaveBeenCalledWith(expect.objectContaining({
    agent: 'codex', taskId: 't1', title: expect.stringContaining(taskTitle)
  }))
  const state = useWorkstation.getState()
  expect(state.sessions[0]).toMatchObject({ id: 'linked-1', taskId: 't1', workspace: 'C:\\work' })
  expect(state.agentDraftText).toContain('标题：t1')
  expect(state.pendingPrompts).toEqual([])
})
```

在 `src/renderer/src/lib/agent.test.ts` 增加映射断言：`sessionFromRecord()` 把 `record.taskId` 原样映射到 `Session.taskId`。

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- src/renderer/src/store/useWorkstation.test.ts src/renderer/src/lib/agent.test.ts`
Expected: FAIL，缺少 `createTaskAgentSession` 或 `taskId` 映射。

- [ ] **Step 3: 扩展 Session 与映射**

`Session` 增加 `taskId?: string`。`sessionFromRecord()` 增加：

```ts
...(record.taskId ? { taskId: record.taskId } : {})
```

`importAgentSession()` 与 `addForkedSession()` 的手工 Session 映射也增加同一行，保证分叉继承关系不丢。

- [ ] **Step 4: 让 updateTask 返回 Promise<boolean>**

接口改为：

```ts
updateTask: (taskId: string, patch: TaskPatch) => Promise<boolean>
```

实现规则：

```ts
if (mutations.isPending(taskId)) return Promise.resolve(false)
// 无任务、空 patch、空标题同样返回 Promise.resolve(false)
if (!taskPersistence) return Promise.resolve(true)
return mutations.mutate(`tasks:${taskId}`, () => taskPersistence.update(taskId, next), {
  rollback: () => set((state) => ({
    tasks: state.tasks.map((task) => task.id === taskId ? previous : task)
  })),
  refresh: () => refreshDomain('tasks')
}).then(() => true).catch((error) => {
  reportPersistenceError(error)
  return false
})
```

现有忽略返回值的调用方不需要修改。

- [ ] **Step 5: 新增 createTaskAgentSession**

接口：

```ts
createTaskAgentSession: (taskId: string, prompt: string) => Promise<void>
```

实现：

```ts
createTaskAgentSession: async (taskId, prompt) => {
  const state = get()
  const task = state.tasks.find((item) => item.id === taskId)
  if (!task) throw new Error('任务不存在')
  const current = state.sessions.find((item) => item.id === state.activeSessionId && !item.archived)
    ?? state.sessions.find((item) => !item.archived)
  const agent = current?.agent ?? 'claude'
  const id = `s-${crypto.randomUUID()}`
  const title = `${task.title} · Agent`.slice(0, 80)
  const persistence = agentPersistence
  const record = persistence
    ? await persistence.createSession({ id, agent, title, taskId })
    : {
        id, agent, title, taskId, status: 'idle' as const,
        ...(current?.workspace ? { workspace: current.workspace } : {}),
        createdAt: Date.now(), updatedAt: Date.now()
      }
  const now = Date.now()
  const session = sessionFromRecord(record, 0, now)
  set((next) => ({
    sessions: [session, ...next.sessions],
    threads: { ...next.threads, [id]: [] },
    threadsLoaded: { ...next.threadsLoaded, [id]: true },
    activeSessionId: id,
    activeView: 'agent',
    agentDraftText: prompt,
    agentDraftSessionId: id,
    agentDraftRequest: next.agentDraftRequest + 1,
    permission: null,
    resolution: null
  }))
  browserStorage()?.setItem(ACTIVE_AGENT_KEY, id)
}
```

- [ ] **Step 6: 运行测试与类型检查**

Run: `npm test -- src/renderer/src/store/useWorkstation.test.ts src/renderer/src/lib/agent.test.ts && npm run typecheck`
Expected: PASS。

---

### Task 5: 实现任务追踪、来源任务 chip 与冒烟闭环

**Files:**
- Create: `src/renderer/src/lib/task-agent-view.ts`
- Create: `src/renderer/src/lib/task-agent-view.test.ts`
- Create: `src/renderer/src/components/tasks/TaskAgentTrace.tsx`
- Modify: `src/renderer/src/components/tasks/TaskEditor.tsx:41-69,467-490`
- Modify: `src/renderer/src/components/tasks/TasksView.tsx:929-941`
- Modify: `src/renderer/src/components/agent/DockHeader.tsx:18-60`
- Modify: `src/renderer/src/components/agent/AgentDock.tsx:722-729`
- Modify: `src/renderer/src/styles/sections/04-todos.css:920-955`
- Modify: `src/renderer/src/styles/sections/08-dock.css`
- Test: `scripts/smoke.cjs:7811-7952`

**Interfaces:**
- Consumes: `window.ws.agent.taskTrace`, `createTaskAgentSession`, `openTask`, `openAgentSession`.
- Produces: `TaskAgentTrace({ taskId })`, `readTaskAgentSeen`, `markTaskAgentSeen`, `hasNewTaskAgentResult`, `DockHeader.sourceTask/onOpenTask`。

- [ ] **Step 1: 写已读视图状态测试**

创建 `src/renderer/src/lib/task-agent-view.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import { hasNewTaskAgentResult, markTaskAgentSeen, readTaskAgentSeen } from './task-agent-view'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() { return map.size },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => { map.delete(key) },
    setItem: (key, value) => { map.set(key, value) }
  }
}

describe('任务 Agent 已读视图状态', () => {
  it('按 task/session/message 标记已读并限制 200 条', () => {
    const storage = memoryStorage()
    expect(hasNewTaskAgentResult('t1', 's1', 'm1', storage)).toBe(true)
    markTaskAgentSeen('t1', 's1', 'm1', storage)
    expect(hasNewTaskAgentResult('t1', 's1', 'm1', storage)).toBe(false)
    expect(hasNewTaskAgentResult('t1', 's1', 'm2', storage)).toBe(true)
    for (let index = 0; index < 205; index += 1) {
      markTaskAgentSeen('t1', `s${index}`, 'm', storage)
    }
    expect(Object.keys(readTaskAgentSeen(storage))).toHaveLength(200)
  })

  it('存储不可用时返回空状态且不抛错', () => {
    const storage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } } as unknown as Storage
    expect(readTaskAgentSeen(storage)).toEqual({})
    expect(() => markTaskAgentSeen('t1', 's1', 'm1', storage)).not.toThrow()
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npm test -- src/renderer/src/lib/task-agent-view.test.ts`
Expected: FAIL，模块不存在。

- [ ] **Step 3: 实现轻量已读状态**

```ts
const KEY = 'workstation.taskAgentSeen'
const MAX_ENTRIES = 200
type SeenMap = Record<string, string>

function key(taskId: string, sessionId: string): string {
  return `${taskId}\u0000${sessionId}`
}

export function readTaskAgentSeen(storage: Storage | undefined = browserStorage()): SeenMap {
  if (!storage) return {}
  try {
    const parsed: unknown = JSON.parse(storage.getItem(KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] =>
      typeof entry[1] === 'string'
    ))
  } catch {
    return {}
  }
}

export function markTaskAgentSeen(
  taskId: string, sessionId: string, messageId: string,
  storage: Storage | undefined = browserStorage()
): void {
  if (!storage) return
  try {
    const next = { ...readTaskAgentSeen(storage), [key(taskId, sessionId)]: messageId }
    const entries = Object.entries(next).slice(-MAX_ENTRIES)
    storage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch {
    // 已读徽标只是视图状态，存储失败不影响业务。
  }
}

export function hasNewTaskAgentResult(
  taskId: string, sessionId: string, messageId: string | undefined,
  storage: Storage | undefined = browserStorage()
): boolean {
  return Boolean(messageId) && readTaskAgentSeen(storage)[key(taskId, sessionId)] !== messageId
}
```

`browserStorage()` 复用 `src/renderer/src/lib/theme.ts` 的安全封装。

- [ ] **Step 4: 先扩冒烟并确认失败**

在 `scripts/smoke.cjs` 的任务交接段记录 `firstTaskId`，并在 `taskHandoffKept` 后增加：

```js
const firstTaskId = firstTaskRow?.dataset.taskId ?? ''
const linkedBundle = await window.ws.agent.sessions()
const linked = linkedBundle.sessions.find((session) =>
  session.taskId === firstTaskId && session.title.includes(firstTaskTitle)
)
const linkedThreadBefore = linked ? await window.ws.agent.thread(linked.id) : []
const noAutoSend = Boolean(linked) && linkedThreadBefore.length === 0
const sourceChip = Boolean(document.querySelector('.w1-agenttask'))

if (linked) {
  await window.ws.agent.saveMessage({
    id: `smoke-task-agent-${Date.now()}`,
    sessionId: linked.id,
    role: 'assistant',
    text: '任务推进完成，已更新 a.ts。',
    timeLabel: '刚刚',
    createdAt: Date.now(),
    tools: [{
      name: 'Write', meta: 'a.ts', status: 'ok',
      diffs: [{ path: 'a.ts', oldText: 'A\n', newText: 'B\n', kind: 'update' }]
    }]
  })
}
const trace = firstTaskId ? await window.ws.agent.taskTrace(firstTaskId) : []
const traceReady = trace.some((item) => item.session.id === linked?.id && item.changes?.additions === 1)
document.querySelector('.w1-agenttask')?.click()
const returnedToTask = await waitFor(() => all('.w1-todorowwrap').length > 0, 4000)
const traceRow = await waitFor(() => Boolean(document.querySelector('.w1-taskagentrow')), 4000)
const taskStillOpen = (await window.ws.tasks.list()).find((task) => task.id === firstTaskId)?.done === false
```

把这些变量加入该段返回的 `checks`：

```js
{ name: '任务交接创建专属关联会话且不自动发送', ok: Boolean(linked) && noAutoSend, detail: linked?.id ?? 'missing' },
{ name: 'Agent 页显示来源任务入口', ok: sourceChip, detail: String(sourceChip) },
{ name: '任务追踪显示回复与文件改动', ok: traceReady && traceRow, detail: JSON.stringify(trace[0]?.changes ?? null) },
{ name: '来源任务可返回且任务仍待手动完成', ok: returnedToTask && taskStillOpen, detail: `${returnedToTask} / ${taskStillOpen}` }
```

- [ ] **Step 5: 运行冒烟确认失败**

Run: `npm run smoke`
Expected: FAIL，缺少关联会话、`taskTrace`、`.w1-agenttask` 或 `.w1-taskagentrow`。

- [ ] **Step 6: 实现 TaskAgentTrace**

组件职责：

```tsx
interface TaskAgentTraceProps { taskId: string }

export function TaskAgentTrace({ taskId }: TaskAgentTraceProps) {
  // state: items/loading/error/reload
  // signature: sessions.filter(s => s.taskId === taskId).map(s => `${s.id}:${s.status}:${s.updatedAt}`).join('|')
  // effect: taskId/signature/reload 变化时调用 window.ws?.agent.taskTrace(taskId)
  // render: 空态、错误重试、加载态、最近 20 行追踪
}
```

每行渲染：

```tsx
<m.div className="w1-taskagentrow" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
  <span className={`w1-taskagentstatus ${item.session.status}`} />
  <div className="w1-taskagentbody">
    <b>{item.session.title}</b>
    {item.latestMessage ? <p>{item.latestMessage.text}</p> : <p>还没有助手回复</p>}
    {item.changes ? <small>{item.changes.files.length} 个文件 · +{item.changes.additions} · −{item.changes.deletions}</small> : null}
  </div>
  {hasNewTaskAgentResult(taskId, item.session.id, item.latestMessage?.id) ? <em>新结果</em> : null}
  {item.session.archived ? <span>已归档</span> : (
    <button type="button" onClick={() => {
      markTaskAgentSeen(taskId, item.session.id, item.latestMessage?.id)
      openAgentSession(item.session.id)
    }}>打开</button>
  )}
</m.div>
```

读取失败显示「追踪读取失败 · 重试」；运行中仅显示状态，不订阅 token。

- [ ] **Step 7: 接入 TaskEditor 与 TasksView**

`TaskEditorProps.onHandoff` 改为：

```ts
onHandoff: (input: { patch: TaskPatch; prompt: string }) => Promise<void>
```

点击动作：

```tsx
const handoff = async () => {
  const nextTitle = title.trim()
  if (!nextTitle || handingOff) return
  setHandingOff(true)
  setHandoffError(null)
  try {
    await onHandoff({
      patch: {
        title: nextTitle, notes, dueDate: dueDate || (time ? today : '') || null,
        time: time || '—', priority, list: list.trim() || null,
        plannedFor: plannedFor || null, estimateMinutes: estimate, repeat: repeatValue
      },
      prompt: taskToAgentPrompt({
        title: nextTitle, notes, dueDate: dueDate || undefined, time,
        priority, list, estimateMinutes: estimate
      })
    })
  } catch (error) {
    setHandoffError(error instanceof Error ? error.message : '交接失败')
  } finally {
    setHandingOff(false)
  }
}
```

按钮在 `handingOff` 时显示「正在交接…」并禁用；错误显示在操作区。详情底部加入 `<TaskAgentTrace taskId={task.id} />`。

`TasksView` 的 `onHandoff` 编排：

```tsx
onHandoff={async ({ patch, prompt }) => {
  const saved = await updateTask(task.id, patch)
  if (!saved) throw new Error('任务保存失败，未创建 Agent 会话')
  await createTaskAgentSession(task.id, prompt)
  boardReturnTokenRef.current += 1
  if (returnNameTimerRef.current) window.clearTimeout(returnNameTimerRef.current)
  boardReturnRef.current = null
  setReturningTaskId(null)
  setReturnFocusTaskId(null)
  setReturnNameActive(false)
  setExpandedId(null)
}}
```

- [ ] **Step 8: 实现 Agent 页来源任务 chip**

`DockHeaderProps` 增加：

```ts
sourceTask?: { id: string; title: string; deleted?: boolean }
onOpenTask?: (taskId: string) => void
```

在 tab 行后渲染：

```tsx
{sourceTask ? (
  <button
    type="button"
    className="w1-agenttask"
    disabled={sourceTask.deleted}
    onClick={() => sourceTask.id && onOpenTask?.(sourceTask.id)}
  >
    <span>来源任务</span>
    <b>{sourceTask.deleted ? '来源任务已删除' : sourceTask.title}</b>
  </button>
) : null}
```

`AgentDock` 从 store 取 `activeSession.taskId` 与对应任务；任务不存在时传 `deleted: true`，存在时传当前标题与 `openTask`。同时在 `AgentDock` 增加 effect：关联会话的线程出现最新助手消息时调用 `markTaskAgentSeen(taskId, sessionId, messageId)`，保证从会话栏打开也会清除「新结果」徽标。

- [ ] **Step 9: 添加样式**

在 `04-todos.css` 增加 `.w1-taskagent`、`.w1-taskagentrow`、`.w1-taskagentstatus`、`.w1-taskagentbody`、`.w1-taskagentrow em`，使用现有 `--panel-2-rgb`、`--line-rgb`、`--ac-rgb`、`--dur-*`、`--ease-*` 令牌；1180 断点允许纵向滚动，不缩小正文。

在 `08-dock.css` 增加 `.w1-agenttask`：玻璃细线、任务标题省略、禁用态使用现有 muted 令牌。不得写死 `rgba()` 或新增主题分支。

- [ ] **Step 10: 运行视图状态测试与冒烟**

Run: `npm test -- src/renderer/src/lib/task-agent-view.test.ts && npm run smoke`
Expected: PASS。

---

### Task 6: 版本、文档与完整回归

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `docs/status.md`
- Modify: `docs/superpowers/specs/2026-12-01-task-agent-loop-design.md`（状态改为已实现）
- Modify: `AGENTS.md`（新增一条任务 × Agent 关联不变量）

**Interfaces:**
- Consumes: Task 1–5 的全部实现。
- Produces: v0.97.0 版本号、状态快照、回归证据。

- [ ] **Step 1: 升级版本号**

Run: `npm version 0.97.0 --no-git-tag-version`
Expected: `package.json` 与 `package-lock.json` 顶部版本变为 `0.97.0`，不创建 tag 或提交。

- [ ] **Step 2: 同步状态文档**

在 `docs/status.md`：

- 当前版本改为 `v0.97.0`，设计依据指向本功能设计文档。
- 「任务」章节新增：任务交接先保存、专属关联会话、继承最近工作区、手动完成。
- 「Agent 控制面」章节新增：`task_id` 关联、任务追踪、来源任务 chip、分叉继承、删除/归档语义。
- 「验证 · 性能」章节追加本轮实际结果，不复制旧计数。

- [ ] **Step 3: 更新 AGENTS.md 不变量**

新增一条：

```md
- 任务 × Agent 闭环（v0.97.0，DB v57）：`agent_sessions.task_id` 是单向关联，一个任务可有多个专属会话，一个会话只属于一个任务；交接先保存任务并新建会话，继承最近工作区、只预填不自动发送，Agent 成功不自动完成任务。任务追踪从最新助手消息与工具 diff 派生，不存第二份成果；任务软删除保留关联，彻底删除由 `ON DELETE SET NULL` 解除，分叉继承 `task_id`。
```

- [ ] **Step 4: 运行静态检查与单测**

Run:

```bash
npm run typecheck
npm run check
npm test
```

Expected: 全部 PASS。

- [ ] **Step 5: 运行 UI 与运行时回归**

Run:

```bash
npm run smoke
npm run verify
npm run perf
```

Expected: smoke 0 失败、verify 250/250、perf 交互窗口长任务 0 且 jank 0。数据灌入与 400 节点图谱预热阶段的 prepareCount 仅作诊断，不参与门禁（它们会随机器负载抖动，不属于用户交互路径）。

- [ ] **Step 6: 截图检查**

分别捕获 `tasks` 与 `agent` 视图的 1440×900、1180×720、暗色/白天组合，确认任务追踪、来源任务 chip、空态与错误态无溢出，渲染进程控制台零错误。

- [ ] **Step 7: 终审**

Run: `git diff --check && git status --short`
Expected: 无空白错误；只包含本功能文件、设计/计划/状态文档与版本文件。不执行 `git commit`，除非用户另行明确要求。

# v0.97 任务 × Agent 完整闭环设计

| 项 | 值 |
| --- | --- |
| 日期 | 2026-12-01 |
| 状态 | 已实现（v0.97.0，DB v57） |
| 目标版本 | v0.97.0 |
| 数据库 | v56 → v57 |
| 范围 | 任务与 Agent 的持久关联、轻量追踪、双向入口 |
| 非目标 | 多任务多会话、成果快照表、自动发送、自动完成、视觉重做 |

## 1. 背景与问题

当前「交给 Agent」只把任务字段拼成提示词并预填 Composer；会话与任务没有持久关系。任务详情无法回答「这个任务交给哪个 Agent 了、跑到哪一步、改了什么」，Agent 会话也无法直接回到来源任务。

现有能力已经具备大部分基础设施：

- 任务字段与提示词生成：`src/renderer/src/lib/agent-handoff.ts`。
- 会话创建与工作区：`src/shared/ipc/agent.ts`、`src/main/ipc/agent.ts`、`src/main/db/agent.ts`。
- 助手回复、工具卡与文件改动：`agent_messages.tools_json`、`run_id`。
- 回复捕获与任务跳转：`agent-capture.ts`、`openTask()`。

因此本版不新建成果存储，只补上持久关联和派生式追踪。

## 2. 已确认的产品决策

1. 每次点击「交给 Agent」都新建一个专属会话，不复用当前会话。
2. 一个任务可以有多个关联会话，一个会话最多关联一个任务。
3. 任务详情采用轻量追踪：状态、最新回复摘要、文件改动统计、打开入口。
4. Agent 回合成功只表示「有新结果」，任务始终由用户手动完成。
5. 仅任务交接的新会话继承最近使用的有效工作区；没有可用值时留空并提示选择。普通新建会话仍保持空工作区。
6. 默认沿用当前未归档会话的 Agent；没有可用会话时默认 Claude。
7. 不自动发送、不自动重试、不自动完成任务，不改变审批、沙箱与审计规则。

## 3. 数据模型

### 3.1 DB v57

为 `agent_sessions` 增加：

```sql
ALTER TABLE agent_sessions
  ADD COLUMN task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL;

CREATE INDEX idx_agent_sessions_task
  ON agent_sessions(task_id, updated_at DESC);
```

约束与语义：

- 旧会话的 `task_id` 为 `NULL`，不伪造历史关联。
- 任务软删除只写 `deleted_at`，关联保留；撤销后追踪恢复。
- 任务彻底删除时，SQLite 外键把关联会话的 `task_id` 置空，会话继续作为普通会话存在。
- 删除会话只删除会话及其消息，不影响任务。
- 分叉关联会话时继承 `task_id`，表示同一任务的继续推进。
- 归档会话保留关联，任务追踪中显示「已归档」。

### 3.2 共享类型

`AgentSessionRecord` 与渲染层 `Session` 增加可选 `taskId`。

`AgentCreateInput` 增加可选 `taskId`。主进程在创建时校验任务存在且未删除，并注入继承的工作区；渲染层不能指定任意工作区来绕过既有校验。

新增追踪类型：

```ts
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

`TurnChanges` 与现有 `summarizeTurnChanges()` 纯函数迁移到 `src/shared/turn-changes.ts`，渲染层与主进程共用，行为与测试保持不变。

### 3.3 仓储查询

`AgentRepository` 增加：

- `recentWorkspaces(limit = 20): string[]`：按 `updated_at DESC` 返回非归档、非空工作区候选；目录是否存在由主进程校验，仓储不碰文件系统。
- `taskTrace(taskId: string): AgentTaskTraceItem[]`：查询该任务最近 20 个关联会话，并为每个会话取最新一条助手消息。
- `createSession()` 支持写入 `taskId` 与主进程解析出的 `workspace`。

追踪查询只返回：

- 会话摘要与状态；
- 最新助手消息的 `id`、截断到 240 字的正文、错误标记与时间；
- 由 `tools_json` 派生的文件改动统计。

不返回完整 diff、工具输入或工作区文件内容。任务详情需要查看完整内容时，通过「打开」进入现有 Agent 线程。

## 4. IPC 与主进程

### 4.1 创建关联会话

扩展 `agent:create-session`：

1. 校验 `id`、`agent`、`title` 与可选 `taskId`。
2. 有 `taskId` 时，通过注入的 `TaskRepository` 校验任务存在且 `deleted_at IS NULL`。
3. 仅当带 `taskId` 时，从 `recentWorkspaces()`（非归档、非空）逐项用 `assertWorkspacePath` 校验，取第一个仍存在的目录；全部失效时创建空工作区会话。普通新建会话不继承工作区。
4. 在同一仓储写入中保存 `taskId` 与 `workspace`。
5. 返回完整 `AgentSessionRecord`。

`registerAgentHandlers()` 的 options 增加 `tasks: TaskRepository`，由 `src/main/index.ts` 注入 `database.tasks`。

### 4.2 读取任务追踪

新增 `agent:task-trace`：

- 入参只有任务 id，沿用现有 id 校验。
- 任务不存在、已软删除或读取失败时返回明确错误；渲染层显示可重试行。
- 成功返回 `AgentTaskTraceItem[]`，按会话 `updated_at DESC` 排序，最多 20 条。

preload 的 `window.ws.agent` 增加 `taskTrace(taskId)`，不暴露数据库或路径能力。

### 4.3 安全与审计

- 关联创建不触发模型、工具或文件写入。
- 不把任务备注、提示词正文、Token 或工作区内容写入审计。
- 既有 Agent 发送、审批、检查点、MCP 域权限与沙箱规则原样复用。
- 追踪读取失败按 fail closed 处理，不回退到猜测数据。

## 5. 渲染层交互

### 5.1 任务详情「交给 Agent」

`TaskEditor` 只负责校验草稿、生成提示词和展示交接状态；异步编排放在 `TasksView`，避免保存后详情卸载导致流程中断：

1. `TaskEditor` 校验标题，组装当前草稿的 `TaskPatch` 与 `taskToAgentPrompt()`，调用新的 `onHandoff({ patch, prompt })`。
2. `TasksView` 等待 `updateTask()` 返回 `Promise<boolean>`；保存失败时停止交接并让 `TaskEditor` 显示行内错误。
3. 选择 Agent：当前未归档会话的 Agent，否则 Claude。
4. 调用 `agent.createSession()`，传入客户端生成的会话 id、标题、`agent` 与 `taskId`。
5. 主进程返回后，将会话加入 store、清理任务详情返回状态、切到 Agent 页并预填提示词。
6. 不自动发送；工作区为空时沿用现有 Composer 提示。

`updateTask()` 成功或无桥调试时返回 `true`，写入失败或已有在途写入时返回 `false`。现有调用方可以继续忽略返回值；普通「保存」按钮与共享元素返回动画保持不变。

### 5.2 任务详情「AGENT 推进」区

位置：任务详情现有操作区下方，复用玻璃卡片语言。

每个关联会话展示：

- 状态点与「运行中 / 待确认 / 空闲 / 已归档」；
- 会话标题与更新时间；
- 最新回复两行摘要；失败回复显示错误标记；
- 文件改动统计：文件数、增删行数、截断/片段标记；
- 「打开」按钮；归档会话显示「已归档」，不提供直接打开。

没有关联会话时显示简短空态，不占用大块空间。列表在 1180×720 下可滚动，不压缩正文。

### 5.3 刷新与新结果

- TaskEditor 挂载时调用 `taskTrace(task.id)`。
- 依赖关联会话的 `id/status/updatedAt` 签名变化时刷新；运行中不逐 token 拉取。
- 读取失败显示「追踪读取失败 · 重试」，不阻塞任务编辑。
- 「新结果」徽标使用 `localStorage` 的视图状态，记录 `taskId/sessionId/messageId` 已读关系，最多保留 200 条。
- 打开关联会话后将该消息标记为已读；该状态不参与业务判断，丢失时仅是不显示徽标。

### 5.4 Agent 页来源任务

关联会话头部显示来源任务 chip：

- 任务存在时显示当前任务标题，点击调用现有 `openTask(task.id)`。
- 任务软删除或不在当前 store 时显示「来源任务已删除」，按钮禁用。
- 任务彻底删除后 `taskId` 由数据库清空，chip 消失，会话按普通会话工作。

### 5.5 动效与视觉

- 复用现有 Motion 入场、状态点、玻璃行与 `SpringAccordion`。
- 不新增 UI 库、不替换极光 HUD、不改变全局动效总闸。
- 高频操作保持即时；任务追踪加载使用骨架或轻量加载态。
- 所有新增效果尊重 `prefers-reduced-motion` 与 `.motion-off`。

## 6. 异常与边界

| 场景 | 行为 |
| --- | --- |
| 任务保存失败 | 不创建会话，保留草稿，显示行内错误 |
| 会话创建失败 | 任务保持已保存，允许重试；不显示虚假会话 |
| 追踪读取失败 | 显示可重试错误行，任务编辑不受影响 |
| 任务软删除 | 会话与关联保留，Agent 头部显示来源任务已删除 |
| 任务彻底删除 | 外键将会话 `task_id` 置空，会话继续可用 |
| 会话删除 | 任务不受影响，追踪列表移除该会话 |
| 会话归档 | 追踪保留并显示归档标记，不提供直接打开 |
| 会话分叉 | 继承 `taskId`，作为同一任务的新推进记录 |
| Agent 回合失败 | 追踪显示失败回复；任务状态不变 |
| Agent 回合成功 | 可显示新结果；任务仍需手动完成 |

## 7. 测试与验收

### 7.1 单元与迁移测试

- v56 → v57 迁移保留全部旧会话，`task_id` 为 `NULL`。
- 外键 `ON DELETE SET NULL` 在彻底删除任务时解除关联。
- 最近工作区继承忽略空值并按最近更新时间选择。
- 关联创建拒绝不存在或已软删除的任务。
- `taskTrace()` 只取最新助手消息，正确聚合文件改动并限制 20 条、240 字。
- 分叉继承 `taskId`；删除会话不影响任务。
- 共享 `summarizeTurnChanges()` 迁移后现有测试全部通过。

### 7.2 冒烟

使用 stub Agent，不调用真实模型：

1. 编辑任务并点击「交给 Agent」。
2. 任务先落库，专属关联会话创建，提示词已预填且没有自动发送。
3. Agent 页显示来源任务 chip。
4. stub 回复包含文件改动后，任务追踪显示状态、摘要与改动统计。
5. 从追踪打开会话，再通过来源任务 chip 返回任务详情。
6. Agent 成功后任务仍未完成；手动勾选后才完成。
7. 归档会话在追踪中保留并显示标记。
8. 删除会话后任务仍在，追踪移除该行。
9. 追踪读取失败显示重试，不阻塞编辑。

### 7.3 回归门禁

- `npm run typecheck`
- `npm run check`
- `npm test`
- `npm run smoke`（1440×900 与 1180×720）
- `npm run verify`
- `npm run perf`
- 任务与 Agent 视图在暗色/白天、两种尺寸下截图检查
- 渲染进程控制台零错误

真实 Claude/Codex 模型验证不属于默认门禁；如需执行，必须单独征得用户同意并使用临时数据与工作区。

## 8. 实施边界

本版只修改完成任务 × Agent 闭环所需的数据契约、仓储、IPC、preload、store 与任务/Agent 展示。不扩展为多任务多会话，不新增成果快照表，不重构今日页，不调整能力中心，不引入新的模型调用或自动执行策略。

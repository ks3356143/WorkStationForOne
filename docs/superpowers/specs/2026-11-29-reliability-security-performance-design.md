# 可靠性、安全与性能三轨修复设计

- 日期：2026-11-29
- 状态：设计待审阅
- 目标版本：v0.96.0
- 前置版本：v0.95.0（commit `c50912a`）
- 数据库迁移：无
- preload 接口：无新增分组；仅可能给内部权限事件增加可选 `paths` 字段

## 1. 背景与结论

v0.95.0 的动效与交互原语已完成并推送，但全面审计发现三类系统性问题：

1. 乐观更新、Agent 并发与检查点、OAuth、恢复回滚存在数据或权限边界风险。
2. `verify`、`perf`、`package` 存在假绿路径，不能作为可靠发布门禁。
3. 图谱布局、Agent 流式渲染与少量 UI 契约仍有可测性能或体验缺口。

本轮分三轨顺序修复：**数据与 Agent 安全 → 验证与发布门禁 → 性能与 UI**。不新增业务功能，不改变本地优先架构，不引入云服务、遥测或第二套动画运行时。

## 2. 全局约束

- 保留 v0.94.0–v0.95.0 全部动效；本轮只修复缺陷，不重做视觉系统。
- 保持 Electron `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 不添加 `--dangerously-*` 参数，不修改 `~/.claude`、`~/.codex`、CC Switch 或桌面客户端配置。
- 不新增数据库字段或 IPC 通道；共享类型仅允许增加可选内部字段。
- 所有安全策略 fail-closed；读取失败不得默认放行或默认启用危险工具。
- 所有异步状态按会话 / 请求 ID 隔离，迟到响应不得覆盖新状态。
- 新效果与修复尊重 `prefers-reduced-motion`、`.motion-off` 和 1180×720 布局。
- 每个切片先跑针对性测试与 typecheck，完整回归只在收尾运行。
- 未经用户明确要求，不创建 Git 提交或推送。

## 3. 轨道一：数据与 Agent 安全

### 3.1 乐观更新回滚与临时 ID

**问题**：任务、笔记、学习卡先改内存，写库失败不回滚；临时 ID 期间的操作会丢失或留下隐藏记录。

**方案**：

- 在 store 内维护 `mutationVersions: Map<string, number>`。
- 每次乐观更新递增版本并捕获更新前快照；失败时仅当版本未变化才回滚。
- 若失败后已有后续更新，则调用对应 `refreshTasks()` / `hydrateNotes()` / `hydrateLearning()` 以数据库为准重建。
- 新增任务、子任务、学习卡使用 `pendingCreateIds: Set<string>`；保存期间禁用该行的编辑、删除、勾选与评分入口。
- 创建失败移除临时行；成功用正式 ID 替换并清理 pending 标记。
- 子任务创建失败必须移除临时行，不能只弹错误。

**验收**：模拟 IPC 失败后内存与数据库一致；临时 ID 期间无法触发破坏性操作；连续更新失败不会回滚掉后续新编辑。

### 3.2 Agent 发送锁与工作区不可变

**问题**：发送锁在首个 `await` 之后才登记，重复 IPC 可同时启动；运行中可修改工作区，导致检查点与回退目录不一致。

**方案**：

- 增加 `startingSessions: Set<string>`，在 `agentSend` 完成基础校验后、任何 `await` 前原子预留。
- 锁检查同时覆盖 `runs` 与 `startingSessions`；启动失败、异常和 `onExit` 都必须释放。
- `agentUpdateSession` 在会话运行或启动中拒绝 `workspace` 变更。
- 检查点始终绑定创建时的 `workspace`，回退前再次校验会话当前工作区与检查点工作区一致。

**验收**：并发发送同一会话只启动一个进程；启动失败后锁释放；运行中改工作区被拒绝。

### 3.3 检查点保护

**问题**：旧检查点可覆盖后续修改；Codex 空 diff 的 Patch 可能没有写入前快照。

**方案**：

- `agentRollback` 仅允许当前会话最新检查点；旧检查点在主进程和 UI 均只读。
- `AgentPermissionRequest` 增加可选 `paths?: string[]`，专供检查点捕获，渲染层不依赖它展示。
- Codex `Patch` 权限请求始终携带 `pathsOf(item)`，不再从解析后的 diff 反推路径。
- 主进程登记审批时优先使用 `request.paths`，为空时再回退 `diffs[].path`。

**验收**：旧检查点回退被拒绝；空 diff Patch 仍生成快照；最新检查点可正常回退。

### 3.4 计划模式与工具面 fail-closed

**问题**：Codex 外部 MCP `allow` 在计划模式拒绝前直接接受；工具面读取失败退回全部启用。

**方案**：

- 外部 MCP 工具调用先判断计划模式：仅 `readOnlyHint === true` 可自动接受，其余直接拒绝，再检查 `allow/deny` 与审批规则。
- 原生工具继续复用 `planModeDenial()`，所有链路统一在发卡和自动放行前执行。
- `nativePolicy()` / `priorityPrompt()` 读取失败时中止本轮启动，不再默认启用。
- Claude/Codex 两条启动路径都使用同一 fail-closed 结果。

**验收**：计划模式下外部 MCP 写工具无法被 `allow` 绕过；工具面数据库异常时会话明确失败而不是带病启动。

### 3.5 OAuth 与通知脱敏

**问题**：OAuth fetch 跟随重定向，注册端点未做协议校验；系统通知可能包含原始 Shell 命令。

**方案**：

- 所有 OAuth 发现、注册、Token、刷新请求设置 `redirect: 'error'`。
- 逐个校验 issuer、authorization、token、registration、resource 端点：仅 HTTPS 或回环 HTTP。
- 持久化前清洗远端 `error_description`，限制长度并抹掉 Token、client secret、授权码与 Bearer。
- 后台审批通知只显示工具名与脱敏目标；Shell 命令不进入通知正文。
- 复用现有脱敏函数并补单测。

**验收**：307/308 跳转被拒绝；非 HTTPS 注册端点被拒绝；通知正文不含命令密钥。

### 3.6 恢复、捕获窗与 IPC 边界

**方案**：

- 恢复回滚失败时保留 `applying + pre`，启动阶段阻止打开不确定数据库并给出可操作错误。
- 捕获窗复用主窗口 URL 白名单，拦截 `will-navigate`；`captureCreate` 校验 sender frame。
- 笔记创建补正文/标签上限；清单重命名复用 `listNameError()`，避免静默合并。
- 审计与错误详情继续脱敏，不记录 Token 或原始命令。

**验收**：回滚失败不会清空回滚指针；捕获窗远程导航被拦截；非法笔记/清单参数被拒绝。

## 4. 轨道二：验证与发布门禁

### 4.1 runtime-verify 真门禁

**方案**：

- 意外控制台错误或未捕获异常超过 0 时返回非零退出码。
- 写报告前 `mkdir('.screenshots', { recursive: true })`。
- 使用 `remote-debugging-port=0` 并读取临时 profile 的 `DevToolsActivePort`，避免固定端口误连。
- 汇总中区分 expected / unexpected console errors。

**验收**：注入控制台错误必失败；干净检出无 `.screenshots/` 也能完成并写报告。

### 4.2 perf 有效性与阈值

**方案**：

- 零帧、seed 数量不足、非有限指标、渲染错误均视为失败。
- `PERF_FATAL` 设置非零退出码并确保关闭 Electron。
- 门禁：滚动与 auto-animate `jank=0`、长任务 0、视图切换 ≤120ms、任务勾选 ≤50ms。
- 输出有效帧数与 seed 数量，失败时保留 `PERF_RESULT`。

**验收**：人为注入零帧或 fatal 时命令非零退出；正常审计保持当前量级。

### 4.3 便携包真启动

**方案**：

- `package.mjs` 在 `electron.exe` 不存在时直接失败，不静默跳过。
- 打包后用临时 `WS_DATA_DIR` 启动 `WorkStationForOne.exe`，通过 `remote-debugging-port=0` 等待 DevTools 端点。
- 断言主窗口加载、标题/根节点存在、无启动异常，然后关闭进程并清理临时目录。
- 增加 `release:check`：typecheck → check → test → smoke → verify → perf → package → portable smoke。

**验收**：缺运行时或产物无法启动时发布失败；便携包可在隔离数据根完成真实启动。

### 4.4 smoke 稳定性与文档

**方案**：

- 导航与模块切换统一使用条件等待，不以固定 `sleep` 作为就绪条件。
- 剩余固定等待仅用于明确的动画帧/过渡场景，并就近注明原因。
- 周一补打卡场景记为 skipped，不计入通过数。
- 补 `CHANGELOG` 0.93.0，更新 `docs/development/smoke.md` 的当前覆盖说明。
- `.qoder/` 已加入 `.gitignore`，保持生成物不入库。

**验收**：导航无固定等待；skipped 与 passed 分离；文档版本和测试口径一致。

## 5. 轨道三：性能与 UI 契约

### 5.1 笔记图谱布局

**方案**：

- 使用空间哈希限制斥力邻居，避免 400 节点两两全量计算。
- 根据节点数自适应迭代次数，并在能量收敛时提前停止。
- 保持确定性布局与现有纯函数接口；增加 400 节点基准测试。
- 目标：Node 基准 <50ms，Electron 打开图谱无长任务。

**验收**：400 节点基准 <50ms；现有图布局、缩放、拖拽与标签测试通过。

### 5.2 Agent 流式渲染

**方案**：

- `appendAgentText` 只替换目标消息，保留其它消息对象引用。
- `MessageRow` 动作 prop 改为接收消息对象或稳定参数，消除 `visibleThread.map` 内联闭包。
- `AgentDock` 使用 `useCallback` 稳定捕获、分叉、重试、验证与回退处理函数。
- 保持 60 条窗口与 Markdown 解析结果复用。

**验收**：流式 token 更新时非目标 `MessageRow` 不重渲染；长会话冒烟与 perf 无回归。

### 5.3 UI 修复

- **MCP 倒计时**：渲染层收到 `mcp:onPermission` 时按 `requestId` 缓存 `Date.now() + MCP_PERMISSION_TIMEOUT_MS`，卡片只读缓存；解决/移除时清理。
- **计划面板焦点**：跨列移动后按 taskId 在 rAF 中聚焦目标列按钮。
- **月视图滚动**：`.w1-monthview` 使用 `flex:1; min-height:0; overflow-y:auto`，1180×720 末周可见。
- **motion-off**：`FocusOverlay`、`SettingsSheet` 及其它遗漏入口在禁用时跳过初始态、时长归零。
- **拖拽过渡**：`.dragging` 显式恢复 `transform` 过渡，保持 Motion layout 归位不冲突。
- **普通列表共享转场**：列表展开时使用临时共享名连接行与详情标题，返回时按代次清理。
- **笔记详情焦点**：增加 Tab 焦点约束，关闭后归还入口焦点。

**验收**：上述场景在 1440×900 与 1180×720 下可用；motion-off 无位移/透明度入场；焦点不丢失。

## 6. 测试策略

### 单元测试

- 乐观更新版本回滚、pending create 操作门控。
- Agent 启动锁、工作区不可变、检查点最新限制、Codex paths 快照。
- 计划模式外部 MCP 策略优先级、工具面 fail-closed。
- OAuth 重定向与端点校验、通知脱敏。
- restore 回滚失败状态、捕获窗导航白名单、IPC 边界。
- 图谱空间哈希与自适应迭代基准。
- `MessageRow` 稳定回调与流式更新引用保持。

### 集成与冒烟

- 写库失败、临时 ID、并发发送、旧检查点、空 diff Patch。
- 计划模式 + 外部 MCP allow、工具面读取失败。
- verify/perf 假绿注入、便携包隔离启动。
- 图谱 400 节点、Agent 长会话流式、月视图 1180、计划面板键盘操作。
- 全部既有 smoke 断言保留，新增 skipped 统计。

### 完整回归

1. `npm run typecheck`
2. `npm run check`
3. `npm test`
4. `npm run smoke`
5. `npm run verify`
6. `npm run perf`
7. `npm run package` 与便携包真启动
8. 独立代码审查

验收：全部通过、无渲染进程控制台错误、`jank=0`、长任务 0、1180 无新增溢出。

## 7. 影响域

- `src/renderer/src/store/useWorkstation.ts` 及持久化辅助。
- `src/main/ipc/agent.ts`、`src/main/agent/codex-app-server.ts`、检查点与审批规则。
- `src/main/capabilities/oauth/*`、`src/main/db/restore.ts`、`src/main/capture.ts`、通知与 IPC 校验。
- `scripts/runtime-verify.mjs`、`scripts/perf-audit.cjs`、`scripts/package.mjs`、`scripts/smoke.cjs`。
- `note-graph.ts`、`AgentDock.tsx`、`MessageRow.tsx`、任务/笔记/MCP/设置相关组件与 CSS。
- 单元测试、冒烟、文档、版本号。

## 8. 交付顺序

1. 数据一致性与 Agent 安全。
2. OAuth、恢复、捕获窗与通知边界。
3. verify/perf/package 真门禁。
4. smoke 稳定性与文档。
5. 图谱与 Agent 流式性能。
6. UI 契约修复。
7. 全量回归、独立审查与版本文档。

每个切片独立可测；前序安全修复未完成前，不进入体验层改动。

## 9. 实施计划拆分

本设计是程序级规格，实施时拆为三份顺序计划：

1. `2026-11-29-data-agent-security.md`：轨道一全部内容。
2. `2026-11-29-verification-release.md`：轨道二全部内容。
3. `2026-11-29-performance-ui.md`：轨道三全部内容。

三份计划共享本设计的全局约束与最终回归标准，分别独立评审与验收。

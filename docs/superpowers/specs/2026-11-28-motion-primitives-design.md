# Motion 交互完整性与共享原语设计

- 日期：2026-11-28
- 状态：已实现并通过完整回归
- 目标版本：v0.95.0
- 前置版本：v0.94.0 全站高感知动效反馈层
- 数据库 / IPC：无变更
- 运行时依赖：不新增

## 1. 背景

v0.94.0 已完成启动、列表、拖拽、主题、状态岛、共享元素与流式回复等动效。剩余问题不再是“没有动画”，而是部分条件展开、状态切换和跨列移动仍然硬切，导致操作因果不连续。

本轮通过 5 个共享 Motion 原语补齐 12 项具体缺口，避免每个组件各写一套动画。

## 2. 库选型结论

- 继续使用当前已安装的 Motion 14.7.1 作为唯一 React 动画编排库，本轮不升级依赖。
- 使用 `LayoutGroup`、`layout`、`AnimatePresence`、`useSpring`、`ViewTransition` 等成熟能力。
- `motion-primitives` 仅作为组件模式参考，不作为运行时依赖；其 npm 包 0.1.0 自 2025-03 后未更新。
- 不引入 Lottie、Rive、Anime.js 或第二套通用动画引擎。
- 不引入 UI 组件库，不改变极光 HUD 视觉系统。

参考来源：

- Motion 布局与退出动画：<https://motion.dev/docs/react-animate-presence>
- Motion 滚动与弹簧：<https://motion.dev/docs/react-scroll-animations>
- Motion Primitives：<https://motion-primitives.com>
- Anime.js React 集成：<https://animejs.com/documentation/getting-started/using-with-react>
- Lottie React 文档：<https://github.com/gamote/lottie-react>

## 3. 目标

1. 条件区域展开/收起有连续的空间反馈。
2. 同一按钮在不同动作之间变形，而不是卸载后重新插入。
3. 页签、筛选与编辑模式切换有方向感和选中态连续性。
4. 审批超时、删除确认等时间相关状态有可视化反馈。
5. 跨列调度与面板尺寸变化使用低频弹簧布局。
6. 所有效果尊重 `prefers-reduced-motion` 与 `.motion-off`。
7. 原有动效全部保留；新增效果不得覆盖、削弱或移除既有动画。

## 4. 非目标

- 不删除、不替换、不静默禁用 v0.94.0 及更早版本已有动效；本轮只在现有体系上叠加反馈。
- 不改主导航、命令 palette、虚拟笔记列表、Agent 增量线程的即时性。
- 不在学习卡 `preserve-3d` 子树内增加 opacity、filter 或 backdrop-filter 动画。
- 不新增数据库字段、IPC、preload 接口或业务规则。
- 不用 Lottie/视频/GIF 替代 UI 状态动画。
- 不为每个表面增加常驻循环动画。

## 5. 共享原语

### 5.1 SpringAccordion

**职责**：条件内容的展开、收起与箭头同步。

**接口**：

- `open: boolean`
- `onOpenChange?: (open: boolean) => void`
- `children: ReactNode`
- `className?: string`
- `disabled?: boolean`

**行为**：

- 使用 Motion `layout + AnimatePresence`。
- 展开只播放一次，不随内部文本更新重播。
- 关闭时先淡出内容，再收起容器。
- 长 Diff、长表单只动画容器，不逐项动画。
- motion-off 或 reduced-motion 时直接切换终态。

**接入**：任务重复规则、Agent 工具卡 Diff、提问卡“其它”输入。

### 5.2 MorphActionButton

**职责**：同一操作按钮在不同动作间 morph。

**接口**：

- `state: string`
- `states: Record<string, { label: string; icon?: ReactNode; disabled?: boolean; tone?: 'default' | 'danger' }>`
- `onAction: (state: string) => void`
- `layoutId: string`
- `className?: string`

**行为**：

- 按钮外壳保持同一个 DOM 节点。
- 图标与文案使用 `AnimatePresence mode="popLayout"` 交叉淡入。
- 状态变化时按钮宽度用 Motion layout 平滑过渡。
- 禁用态不触发动作；危险动作保留现有确认逻辑。
- 不自动提交表单，不绕过调用方锁。

**接入**：收件箱删除确认、Composer 发送/停止。

### 5.3 AnimatedTabs

**职责**：页签选中条、内容方向进退场与计数同步。

**接口**：

- `items: Array<{ id: string; label: string; count?: number; disabled?: boolean }>`
- `value: string`
- `onChange: (id: string) => void`
- `layoutId: string`
- `className?: string`

**行为**：

- 选中条使用 `layoutId` 滑动。
- 内容根据新旧序号决定进入/退出方向。
- 连续切换可中断，不堆积退场层。
- 列表项本身继续由 auto-animate 或虚拟列表负责，不重复 FLIP。
- 键盘左右键、Home/End 与现有 focus 行为保持一致。

**接入**：笔记编辑/预览、能力中心五页签、舰队筛选。

### 5.4 DeadlineRing

**职责**：把审批展示时刻与共享超时时长转换为可视化剩余进度。

**接口**：

- `expiresAt: number`
- `totalMs?: number`
- `warningMs?: number`
- `size?: number`
- `strokeWidth?: number`

**行为**：

- 进度只由 `expiresAt` 与当前时间计算，不维护第二套倒计时；MCP 卡用首次展示时刻加共享的 60 秒超时常量派生 `expiresAt`，重挂载复用同一过期时间，与后端计时起点一致。
- 每 250ms 更新一次，SVG 环使用 `stroke-dashoffset`。
- 进入 warning 阈值后切换到警告色令牌。
- 到期显示终态并保留文本说明。
- motion-off 或 reduced-motion 时显示静态进度，不持续刷新动画。

**接入**：MCP 审批卡。

### 5.5 SpringLayout

**职责**：跨容器移动与面板尺寸变化的低频弹簧布局。

**接口**：

- `children: ReactNode`
- `layoutId?: string`
- `className?: string`
- `spring?: { stiffness?: number; damping?: number }`

**行为**：

- 使用 `LayoutGroup + layout`，由 Motion 处理 transform 校正。
- 只用于低频面板与调度，不用于长列表逐项动画。
- 快速连续操作时从当前位置继续，不跳回起点。
- 1180 宽度下不得产生横向溢出或抖动。
- motion-off 或 reduced-motion 时直接落到最终布局。

**接入**：计划今天跨列调度、设置页 820→1040px。

## 6. 十二项接入

| 表面 | 当前缺口 | 原语 | 验收重点 |
| --- | --- | --- | --- |
| 计划今天 | 两列任务瞬移 | SpringLayout | 快速连点、跨列连续、无重复任务 |
| 收件箱整理 | 删除确认文案硬换 | MorphActionButton | 4 秒窗口、blur、防误删 |
| 任务编辑器 | 重复参数区域撑开 | SpringAccordion | 表单焦点、滚动、IME |
| Agent 工具卡 | Diff 直接挂载 | SpringAccordion | 长 Diff 首帧、展开箭头 |
| Agent 提问卡 | “其它”输入瞬变 | SpringAccordion | 输入光标、快速切换 |
| MCP 审批卡 | 超时无可视化 | DeadlineRing | 与后端共用 60 秒超时常量，展示起点一致 |
| Composer | 发送/停止按钮跳变 | MorphActionButton | 禁用态、防误发送 |
| 笔记详情 | 编辑/预览整块替换 | AnimatedTabs | dirty、滚动、长文布局 |
| 笔记双链补全 | 120ms 防抖无 pending | AnimatedTabs + 现有 Popover | caret、IME、焦点 |
| 设置面板 | 820→1040px 硬切 | SpringLayout | 居中、1180 宽度 |
| 能力中心 | 五页签直接切换 | AnimatedTabs | 状态保留、滚动 |
| 舰队控制台 | 筛选计数瞬跳 | AnimatedTabs | auto-animate 不重复 |

## 7. 性能护栏

1. 常驻与连续动画只使用 `transform / opacity`。
2. SpringAccordion、SpringLayout 只做低频 layout，不逐帧动画 width/height。
3. 长 Diff 仅容器首次展开动画，内容不参与逐行动画。
4. DeadlineRing 每 250ms 更新小型 SVG 环，不做全屏重绘。
5. 不新增 blur、filter、全屏 blend 或第二套动画运行时。
6. 所有动画必须可中断，旧动画不得清理新状态。
7. 窗口隐藏或失焦时不新增常驻 rAF。

## 8. 无障碍

- 所有原语保留原生 button、键盘焦点与可见 focus 样式。
- Accordion 使用 `aria-expanded`、`aria-controls` 与稳定 id。
- Tabs 使用 `role="tablist"`、`role="tab"`、`aria-selected`，保留左右键切换。
- MorphActionButton 的 `aria-label` 随当前动作更新，禁用态使用原生 `disabled`。
- DeadlineRing 提供文本剩余时间，SVG 仅作辅助视觉。
- `prefers-reduced-motion` 保留颜色/透明度反馈，停止位移与形变。
- `.motion-off` 下所有新效果直接呈现终态。

## 9. 测试与验收

### 9.1 单元测试

- Deadline 进度夹取、warning 阈值、到期终态。
- Morph 状态选择、禁用态、危险动作保护。
- Tabs 方向计算与连续切换。
- Accordion 状态与 id 派生。
- SpringLayout 的 reduced-motion/motion-off 降级判断。

### 9.2 组件测试

- 5 个原语的 SSR 结构、ARIA、禁用态。
- 使用现有 React 测试渲染器覆盖状态变化与重渲染。
- 确认 motion-off 时不产生持续动画类或 rAF。

### 9.3 冒烟

为 12 个接入点各加真实 DOM 断言，重点覆盖：

- 跨列调度与快速连点。
- 删除确认的 4 秒窗口与防误删。
- 条件展开后的焦点、caret、IME。
- 长 Diff 展开/收起。
- MCP 超时环与后端过期时间一致。
- Composer 发送/停止 morph 与禁用态。
- 笔记编辑/预览 dirty 与滚动。
- 双链补全 pending 与键盘高亮。
- 设置页宽度与 1180 溢出。
- 能力中心页签状态保留。
- 舰队筛选计数与 auto-animate。

### 9.4 完整回归

按顺序运行：

1. `npm run typecheck`
2. `npm run check`
3. `npm test`
4. `npm run smoke`
5. `npm run verify`
6. `npm run perf`

验收标准：全部通过、无渲染进程控制台错误、`jank=0`、长任务 0、视图切换无回归。除非用户要求，不运行截图矩阵。

## 10. 文件影响

### 新增

- `src/renderer/src/components/motion/SpringAccordion.tsx`
- `src/renderer/src/components/motion/MorphActionButton.tsx`
- `src/renderer/src/components/motion/AnimatedTabs.tsx`
- `src/renderer/src/components/motion/DeadlineRing.tsx`
- `src/renderer/src/lib/mcp-approval-deadline.ts`
- `src/renderer/src/components/motion/SpringLayout.tsx`
- 对应单元测试与组件测试。

### 修改

- `components/tasks/PlanningPanel.tsx`
- `components/tasks/InboxTriageSheet.tsx`
- `components/tasks/TaskEditor.tsx`
- `components/agent/ToolCardRow.tsx`
- `components/agent/QuestionCard.tsx`
- `components/agent/McpApprovalCard.tsx`
- `shared/ipc/mcp.ts`（仅共享超时常量，不改请求形状）
- `main/mcp/permissions.ts`（复用共享超时常量）
- `components/agent/Composer.tsx`
- `components/NoteDetail.tsx`
- `components/SettingsSheet.tsx`
- `components/capability/CapabilityPanel.tsx`
- `components/FleetSheet.tsx`
- 对应 CSS 分节、冒烟与文档。

## 11. 交付顺序

1. 5 个共享原语与单元/组件测试。
2. 任务域：计划跨列、删除确认、重复规则。
3. Agent 域：工具卡、提问卡、MCP 超时、Composer。
4. 笔记域：编辑/预览、双链补全。
5. 设置、能力中心、舰队。
6. 完整回归、独立审查与文档收尾。

每个切片先跑针对性测试和 typecheck，完整回归只在收尾运行一次。

## 12. 版本与提交

- 目标版本：v0.95.0。
- 当前 v0.94.0 未提交改动与本轮改动继续保留在工作区。
- 未经用户明确要求，不创建 Git 提交或推送。

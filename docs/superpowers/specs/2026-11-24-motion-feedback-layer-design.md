# 全站高感知动效反馈层设计

- 日期：2026-11-24
- 状态：设计已批准，功能已实现并通过完整回归
- 目标版本：v0.94.0
- 参考站点：<https://ui.yaoiw.com/#/>
- 数据库 / IPC：无变更

## 1. 背景与结论

WorkStationForOne 已有启动编排、聚光、磁吸、水波纹、微倾、彩带、数字滚动、极光、浮尘、呼吸引导等动效。当前问题不是动效数量不足，而是核心操作缺少连续反馈：

- 主视图、任务清单 / 周 / 月、笔记列表 / 图谱直接重挂载。
- 笔记详情已定义退出动画，但外层没有 `AnimatePresence`，退出不会播放。
- 计划面板、排程预览、整理卡、附件 chip 等局部内容直接出现或消失。
- 任务拖拽只有原生拖拽与目标高亮，没有抬升、占位和让位。
- 主题、皮肤、状态数字、统计条等状态变化偏硬。
- 消息入场只有 4px / 180ms，存在感弱于背景特效。

参考站收录 113 种动效，但其原则明确强调“不是让所有东西都动，而是让交互更有反馈”。本设计从中选择 13组基础动效+4项追加（共17项）的可迁移模式，补齐操作因果，不把 113 种全部照搬。

## 2. 目标

1. 点击、拖拽、切换、等待、完成都有统一且可中断的反馈。
2. 保持极光 HUD、玻璃、直角、中文优先的现有视觉语言。
3. 高感知效果集中在低频表面，不拖慢高频阅读与命令操作。
4. 所有新增效果尊重 `prefers-reduced-motion` 与 `.motion-off`。
5. 保持生产性能基线，完整回归后 `jank=0`。

## 3. 非目标

- 不引入第二套动画库，不新增数据库表或 IPC。
- 不改命令面板的即时性，不给虚拟笔记列表和 Agent 增量线程加行动画。
- 不做液态玻璃、强粒子、全卡 3D 或全局 blur 滤镜。
- 不在学习卡 `preserve-3d` 子树内增加 `opacity`、`filter`、`backdrop-filter` 动画。
- 不改任务、笔记、Agent 的业务数据规则。
- 不默认输出截图；布局与回归由 smoke / verify 断言覆盖。

## 4. 动效清单

| 参考模式 | 落地位置 | 行为 |
| --- | --- | --- |
| Pivot Checkbox | 任务、习惯勾选 | 对勾绕支点旋入，文字划线，按压回弹 |
| Inset Press Button | 次级按钮、工具按钮 | 悬停内阴影，按下凹陷，松手回升 |
| Drag Reorder | 任务周 / 月视图 | 抬升、目标占位、其它项让位、落位回弹 |
| Halo Dropzone | 任务周 / 月目标格 | 拖入时旋转光晕边，离开或放下后停止 |
| Origin-Aware Popover | 字段弹层、`@`、`/` | 从锚点近角展开，空间不足自动翻转 |
| Direction-Aware Tabs | 任务模式、笔记模式、设置标签 | 选中条滑动，内容按方向进退场 |
| AnimatePresence 修复 | 笔记详情、计划面板、排程预览、整理卡、附件 chip | 补齐入场与退出 |
| Toast Stack | 全局通知 | 最近 3 条层叠，悬停展开，独立计时 |
| Streaming Reply | Agent 回复 | 等待呼吸点、首段淡入、句尾光标 |
| Rolling Digits | 状态计数、专注计时、统计数字 | 逐位滚动，位数变化保持对齐 |
| Choice Poll | 心情 / 专注 / 习惯统计 | 条带从左侧生长，数字同步滚动 |
| Circular Theme Reveal | 夜间 / 白天切换 | 从触发点圆形扩散换肤 |
| Shimmer | 首屏与视图骨架 | 低幅度微光扫过 |
| Shared Element Transition | 任务 / 笔记列表到详情 | 标题或内容飞入详情，返回飞回原行 |
| Shift Card | 今日 bento 卡 | 悬停时独立子层错位揭示 |
| 主视图轻过渡 | 今日 / 任务 / Agent / 笔记 / 学习 | 140ms 淡入 + 6px 位移，只入场 |
| Dynamic Island | 顶栏状态区 | 专注 / Agent / 审批状态 morph，点击跳转 |

## 5. 详细行为

### 5.1 全局反馈

- 在 `lib/motion.ts` 增加方向滑入、状态 morph、数字滚轮等共享 variants；时长继续使用现有令牌。
- 勾选反馈保留任务完成庆祝，不重复触发静态完成行。
- 内凹按压使用伪元素透明度叠加固定内阴影，不动画 `box-shadow`。
- Popover 根据锚点与剩余空间计算翻转方向，并设置对应的 `transform-origin`；关闭只淡出，不反向位移动画。

### 5.2 主视图轻过渡

- `App.tsx` 的 `activeView` 容器改为 Motion 入场：`opacity 0→1`、`translateY 6px→0`，140ms。
- 不使用 `AnimatePresence mode="wait"`，不播放退场，不增加导航等待。
- 系统减少动效或应用关闭动效时直接渲染终态。

### 5.3 共享元素转场

- 只用于任务行打开任务详情、笔记行打开笔记详情。
- 点击时给源元素与目标元素设置同一组、唯一且临时的 `view-transition-name`。
- 使用现有 View Transition 封装；返回时恢复源元素焦点。
- 源元素在快照期间避免重名；过渡结束或中断后清理临时名称。
- 任务行普通永久名使用 `task-<组件实例>-<任务 id>`，只服务列表重排，不承担共享转场身份；共享名统一为临时的 `wsfo-task-<任务 id>`，同一时刻只由源与目标中的一方持有。
- 从周 / 月看板打开任务时记录来源模式与日期；收起或保存后从当前任务行切回原看板，目标 chip 仅在返回期间持共享名，转场结束或中断后清名并聚焦该 chip。普通列表打开 / 编辑不走这条返回链。
- 不支持 View Transition、减少动效或 motion-off 时直接切换。
- 主题圆形扩散也使用 View Transition；新过渡可打断旧过渡，`AbortError` 吞掉。

### 5.4 今日卡 Shift Card

- 只作用于今日 bento 卡，不扩散到任务、Agent、笔记、学习列表。
- 在现有 `SpotlightLayer` 中增加可选错层子层，不新增第二套 pointer 监听。
- 错层子层只做 `transform / opacity`，避免与卡片微倾的 transform 冲突。
- 不使用 `preserve-3d`，不增加 filter 或 backdrop-filter。
- 粗指针设备关闭悬停错层，只保留静态玻璃与点击反馈。

### 5.5 动态状态岛

- 位置：顶栏系统状态区附近，窗口按钮之前。
- 状态优先级：待审批 > Agent 运行 > 专注计时 > 空闲。
- 每种状态显示图标、短标签与计数；专注状态显示剩余时间。
- 状态变化使用 Motion `layout` 与内容交叉淡入，不播放常驻循环。
- 点击行为：审批跳到待处理会话；Agent 跳到运行会话；专注打开专注层；空闲不拦截点击。
- 专注层收起不卸载：组件持续挂载并计时，仅以 `display:none`、`aria-hidden` 与 `inert` 退出交互与无障碍树，不抢焦点；剩余秒数持续回报状态岛，点击状态岛重新显示原计时器。
- 1180 宽度下隐藏短标签，只保留图标与计数；不挤压窗口按钮。

### 5.6 拖拽反馈

- 保留现有原生 HTML5 拖拽与 `TASK_DRAG_TYPE`，不重写指针捕获。
- 拖起时源项抬升、轻微放大、提高层级，原位置保留半透明占位。
- 目标格显示插入占位与旋转光晕边；`dragleave` 在离开整个目标区域后结束高亮。
- 放下后更新日期，源项与目标项通过 Motion `layout` 平滑归位。
- 键盘 `Alt + ←/→` 保持即时，不加拖拽动画。
- 减少动效时保留静态目标高亮，直接提交日期。

### 5.7 主题圆形扩散

- `toggleTheme` 接受可选触发原点；状态栏与设置页传按钮中心，命令面板使用面板中心。
- 使用 View Transition 在新快照上播放一次性 `clip-path: circle(...)`，时长 520ms。
- 扩散结束后恢复默认快照样式；快速连续点击时新过渡打断旧过渡。
- 不支持 API、减少动效或 motion-off 时直接切换。
- 若 perf 出现 jank，自动降级为 120ms 淡变，不保留高成本效果。

### 5.8 层叠通知

- 将 App 的单个 `notice` 改为最多 3 条的本地栈，不进入 Zustand。
- 每条通知使用稳定 ID、独立计时器与独立操作按钮。
- 新通知从下方进入，旧通知按层级上移并轻微缩小。
- 悬停或键盘聚焦时展开为等距列表；触屏提供展开按钮。
- 操作只移除当前通知，不清空其它通知。
- 只对新通知做一次 `aria-live` 播报。

### 5.9 Agent 流式回复

- 首段到达前显示三个呼吸点。
- 首段文本使用短淡入，不使用逐字 blur 滤镜。
- 回复进行中在句尾显示光标；结束后移除。
- 用户上翻时保持阅读位置，回到底部后恢复跟随。
- 不把整条 Markdown 按 token 拆成 DOM，避免破坏代码块、表格与链接。

### 5.10 数字、统计与骨架

- 新增轻量 `RollingNumber`：整数逐位 `translateY` 滚动，使用 `tabular-nums`。
- 适用于状态栏、专注计时和统计摘要；大段正文与表格数字保持静态。
- 统计条统一改为 `transform: scaleX()` 从左侧生长，避免动画 width。
- `StatePlaceholder` 骨架增加低幅度 shimmer，motion-off 与减少动效时静止。
- 修复 `useCountUp` 不检查应用级 `.motion-off` 的问题。

## 6. 技术架构

### 6.1 复用与扩展

- `lib/motion.ts`：共享 variants 与方向计算。
- `lib/view-transition.ts`：共享元素与主题转场的降级判断。
- `components/fields/Popover.tsx`：origin-aware 展开。
- `components/effects/SpotlightLayer.tsx`：可选 Shift Card 子层。
- `App.tsx`：主视图入场、ToastStack、动态状态岛编排。
- `store/useWorkstation.ts`：主题切换接受触发原点。
- `lib/count-up.ts`：补齐 motion-off 判断。

### 6.2 新增的小模块

- `components/ToastStack.tsx`：通知栈展示与展开。
- `components/RollingNumber.tsx`：逐位数字滚动。
- `components/effects/StatusIsland.tsx`：顶栏动态状态岛。

这些模块只负责表现，不持有业务数据真相，也不新增 IPC。

## 7. 性能与无障碍护栏

1. 常驻与交互动效优先 `transform / opacity`；新增长驻循环为零。
2. 主题圆形裁切与 Motion layout 是低频一次性例外，必须通过 perf 验证。
3. 不动画 `width / height / top / left`，不新增 blur、filter 或全屏 blend。
4. 学习卡 3D 子树保持现有禁区。
5. 所有效果在 `.motion-off` 与 `prefers-reduced-motion` 下直接呈现终态或只保留颜色反馈。
6. 共享元素转场清理临时名称，避免重名导致整页快照失效。
7. 动态状态岛在 1180 宽度下保持可读，不遮挡窗口控制按钮。
8. 拖拽光晕只在 drag-over 期间运行，结束后停止动画。

## 8. 测试与验收

### 8.1 单元测试

- 方向感知 tabs 的方向计算。
- 数字逐位格式化与位数变化。
- 通知栈排序、上限与单条移除。
- 拖拽目标高亮的进入 / 离开判定。
- 主题转场在 API 缺失、减少动效、motion-off 下的降级。

### 8.2 冒烟断言

- 笔记详情关闭后退出动画确实播放。
- 计划面板、排程预览、附件 chip 不再硬切。
- 周 / 月拖拽有抬升、占位、让位与落位。
- 主题圆形扩散后 `data-theme` 与持久化一致。
- 动态状态岛三种状态可切换且点击路由正确。
- 共享元素转场后焦点回到源行。
- motion-off 下新效果不产生持续动画。

### 8.3 完整回归

按顺序运行：

1. `npm run typecheck`
2. `npm run check`
3. `npm test`
4. `npm run smoke`
5. `npm run verify`
6. `npm run perf`

验收标准：全部通过、无渲染进程控制台错误、`jank=0`、1180 与 1440 宽度无新增溢出。除非用户要求，不运行截图矩阵。

## 9. 影响域

- 渲染层动效 tokens 与共享组件。
- 今日、任务、Agent、笔记、学习、设置、舰队中的局部面板。
- 顶栏、状态栏、全局通知。
- 主题切换 store 动作。
- 单元测试、冒烟、runtime verify、perf 审计。
- `AGENTS.md`、`docs/status.md`、`CHANGELOG.md` 与主设计文档动效章节。

无数据库迁移、无 preload 变更、无主进程权限或安全边界变更。

## 10. 交付顺序

1. 共享 tokens、降级判断与 motion-off 修复。
2. 弹层 / 面板 / 标签 / 附件 chip 进退场。
3. 勾选、按压、Popover、骨架、数字与统计条。
4. 拖拽、Toast Stack、流式回复。
5. 主题扩散、主视图入场、Shift Card、动态状态岛。
6. 共享元素转场与完整回归。

每个切片先跑 typecheck 与对应单测；完整回归只在收尾运行一次。

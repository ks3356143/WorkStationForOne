# 审查批次 D-4：TasksView 纯逻辑下沉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `TasksView` 的日期/标题/提示文案与「三件事 > 搜索 > 清单」的取数优先级、分组规则移进 `lib` 并补单测，组件只留状态编排、转场与 JSX，运行行为逐字不变。

**Architecture:** 两个新纯函数模块。`task-view-copy` 收日期分组标签、截止目的地、视图标题、新增提示（含 24 字截断），并把 `SMART_LISTS` / `EMPTY` 两份视图文案常量一起搬过去（标题派生要查智能清单名）。`task-view-select` 收取数优先级与分组决策。共享元素转场、拖拽、键盘、焦点重试、`useEffect` 编排全部留在组件——那些是 React/DOM 特有的部分。

**Tech Stack:** React 19 + TypeScript + Zustand + Motion；Vitest（Node 环境，无 DOM）；Biome。

**Spec:** `docs/审查报告-2026-12-08.md` 第 353–355 行（批次 D）。前三批：D-1 NotesView（0.97.21，`28d8ee0`）、D-2 McpTab（0.97.22，`6413e17`）、D-3 PluginsTab（0.97.23，`991d80a`）。

## Global Constraints

- 仅支持 Windows 的 Electron 应用；保持 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 本批**不改**数据库、迁移、IPC 契约、preload 桥、样式文件与冒烟脚本。纯渲染层重构。
- 组件只做编排，不重复业务规则；纯规则放进小接口并测试（`AGENTS.md`）。
- 任务日期一律用本地日期键 `YYYY-MM-DD`（`shared/date-key.ts`），不用 `Date` 对象或 UTC 字符串。
- 新 lib 函数不得依赖 `document` / `window` / React。
- 版本号按 patch 递增：`0.97.23` → `0.97.24`，只写 `package.json`（`package-lock.json` 同步两处）。
- 文档用中文；`docs/status.md` 是唯一状态快照。
- 验证节奏：改动期间只跑 `npm run typecheck` + 定向测试；`smoke`（两轮）与 `verify` 放最后各跑一次。不跑截图矩阵。
- **不自动提交**：全链验证通过后停下，等用户明确说提交/推送。
- 行为逐字不变：文案（含空格、`·`、`「」`、`…`、`周X`）与判定边界照抄现状。
- 新文件写完先 `npm run fmt` 再 `npm run check`。

## File Structure

| 文件 | 职责 |
| --- | --- |
| Create `src/renderer/src/lib/task-view-copy.ts` | `TASK_SMART_LISTS` / `TASK_EMPTY_LABELS` / `groupDateLabel` / `dueDestination` / `taskViewTitle` / `addedTaskNotice` |
| Create `src/renderer/src/lib/task-view-copy.test.ts` | 钉住明天前缀、跨年显示全年、标题四分支、24 字截断与目的地拼接 |
| Create `src/renderer/src/lib/task-view-select.ts` | `selectScopedTasks` / `taskGroups` / `TaskViewGroup` |
| Create `src/renderer/src/lib/task-view-select.test.ts` | 钉住三件事 > 搜索 > 清单优先级、搜索/即将到来/其它三种分组 |
| Modify `src/renderer/src/components/tasks/TasksView.tsx` | 删掉搬走的逻辑与常量，改为调用 lib |
| Modify `package.json` / `package-lock.json` / `docs/status.md` | 0.97.24 与状态条目 |

---

### Task 1: 视图文案下沉到 `lib/task-view-copy.ts`

**Files:**
- Create: `src/renderer/src/lib/task-view-copy.ts`
- Test: `src/renderer/src/lib/task-view-copy.test.ts`
- Modify: `src/renderer/src/components/tasks/TasksView.tsx:49-82,202-208,489-497,996`

**Interfaces:**
- Consumes: `addDaysKey`（`@shared/date-key`）；`TaskDraft`（`@shared/ipc`）；`TaskScope` / `TaskViewMode`（`../types`）
- Produces:
  - `const TASK_SMART_LISTS: { scope: TaskViewMode; label: string; key: string }[]`
  - `const TASK_EMPTY_LABELS: Record<TaskViewMode, string>`
  - `groupDateLabel(key: string, today: string): string`
  - `dueDestination(key: string | undefined, today: string): string`
  - `taskViewTitle(state: { dayFilter: string | null; viewMode: 'list' | 'week' | 'month'; activeList: string | undefined; scope: TaskScope }): string`
  - `addedTaskNotice(draft: TaskDraft, today: string): string`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/task-view-copy.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { TaskDraft } from '@shared/ipc'
import {
  addedTaskNotice,
  dueDestination,
  groupDateLabel,
  taskViewTitle,
  TASK_EMPTY_LABELS,
  TASK_SMART_LISTS
} from './task-view-copy'

const TODAY = '2026-12-14'

describe('groupDateLabel', () => {
  it('明天带前缀，同年只显示月日', () => {
    expect(groupDateLabel('2026-12-15', TODAY)).toBe('明天 · 12-15 · 周二')
  })

  it('今天不加前缀', () => {
    expect(groupDateLabel(TODAY, TODAY)).toBe('12-14 · 周一')
  })

  it('跨年显示完整日期', () => {
    expect(groupDateLabel('2027-01-01', TODAY)).toBe('2027-01-01 · 周五')
  })
})

describe('dueDestination', () => {
  it('空值给空串，今天与明天用词，其它给月日', () => {
    expect(dueDestination(undefined, TODAY)).toBe('')
    expect(dueDestination(TODAY, TODAY)).toBe('今天')
    expect(dueDestination('2026-12-15', TODAY)).toBe('明天')
    expect(dueDestination('2026-12-20', TODAY)).toBe('12-20')
  })
})

describe('taskViewTitle', () => {
  const base = { dayFilter: null, viewMode: 'list' as const, activeList: undefined, scope: 'today' as const }

  it('日过滤优先，月日换成点号', () => {
    expect(taskViewTitle({ ...base, dayFilter: '2026-12-20' })).toBe('12.20 的任务')
  })

  it('周 / 月视图各自标题', () => {
    expect(taskViewTitle({ ...base, viewMode: 'week' })).toBe('本周')
    expect(taskViewTitle({ ...base, viewMode: 'month' })).toBe('本月')
  })

  it('清单名优先于智能清单名', () => {
    expect(taskViewTitle({ ...base, scope: 'list:工作', activeList: '工作' })).toBe('工作')
  })

  it('智能清单查表，未知 scope 兜底为任务', () => {
    expect(taskViewTitle({ ...base, scope: 'inbox' })).toBe('收集箱')
    expect(taskViewTitle({ ...base, scope: 'list:没有这个名字' })).toBe('任务')
  })
})

describe('addedTaskNotice', () => {
  const draft = (over: Partial<TaskDraft> = {}): TaskDraft => ({
    title: '写周报',
    ...over
  })

  it('清单、截止、时间按顺序用 · 连接', () => {
    expect(addedTaskNotice(draft({ list: '工作', dueDate: TODAY, time: '09:00' }), TODAY)).toBe(
      '已添加「写周报」 · #工作 · 今天 · 09:00'
    )
  })

  it('什么都没有时目的地兜底为收集箱', () => {
    expect(addedTaskNotice(draft(), TODAY)).toBe('已添加「写周报」 · 收集箱')
  })

  it('标题超过 24 字截断并加省略号', () => {
    const long = '一'.repeat(30)
    expect(addedTaskNotice(draft({ title: long }), TODAY)).toBe(
      `已添加「${'一'.repeat(24)}…」 · 收集箱`
    )
  })

  it('恰好 24 字不截断', () => {
    const exact = '一'.repeat(24)
    expect(addedTaskNotice(draft({ title: exact }), TODAY)).toBe(`已添加「${exact}」 · 收集箱`)
  })
})

describe('视图文案常量', () => {
  it('五个智能清单顺序与编号固定', () => {
    expect(TASK_SMART_LISTS.map((item) => [item.scope, item.key])).toEqual([
      ['inbox', '01'],
      ['today', '02'],
      ['upcoming', '03'],
      ['all', '04'],
      ['done', '05']
    ])
  })

  it('每个智能清单都有空态文案', () => {
    for (const item of TASK_SMART_LISTS) {
      expect(TASK_EMPTY_LABELS[item.scope].length).toBeGreaterThan(0)
    }
  })
})
```

注意：`TaskDraft` 的必填字段以 `src/shared/ipc/tasks.ts` 为准；若 `title` 之外还有必填项，补齐 `draft()` 工厂（不要改实现）。星期按真实日历算，2026-12-14 是周一、12-15 周二、2027-01-01 周五。

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/task-view-copy.test.ts`
Expected: FAIL —— `Cannot find module './task-view-copy'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/task-view-copy.ts`（常量与两个日期函数从 `TasksView.tsx:49-82` 逐字搬）：

```ts
import { addDaysKey } from '@shared/date-key'
import type { TaskDraft } from '@shared/ipc'
import type { TaskScope, TaskViewMode } from '../types'

export const TASK_SMART_LISTS: { scope: TaskViewMode; label: string; key: string }[] = [
  { scope: 'inbox', label: '收集箱', key: '01' },
  { scope: 'today', label: '今天', key: '02' },
  { scope: 'upcoming', label: '即将到来', key: '03' },
  { scope: 'all', label: '全部任务', key: '04' },
  { scope: 'done', label: '已完成', key: '05' }
]

export const TASK_EMPTY_LABELS: Record<TaskViewMode, string> = {
  inbox: '收集箱是空的。',
  today: '今天没有待办。享受空白。',
  upcoming: '未来还没有排期。',
  all: '还没有任务。',
  done: '还没有完成记录。'
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

export function groupDateLabel(key: string, today: string): string {
  const [year, month, day] = key.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(year, month - 1, day).getDay()]
  const prefix = key === addDaysKey(today, 1) ? '明天 · ' : ''
  const date = key.slice(0, 4) === today.slice(0, 4) ? key.slice(5) : key
  return `${prefix}${date} · 周${weekday}`
}

export function dueDestination(key: string | undefined, today: string): string {
  if (!key) return ''
  if (key === today) return '今天'
  if (key === addDaysKey(today, 1)) return '明天'
  return key.slice(5)
}

export function taskViewTitle(state: {
  dayFilter: string | null
  viewMode: 'list' | 'week' | 'month'
  activeList: string | undefined
  scope: TaskScope
}): string {
  if (state.dayFilter) return `${state.dayFilter.slice(5).replace('-', '.')} 的任务`
  if (state.viewMode === 'week') return '本周'
  if (state.viewMode === 'month') return '本月'
  return (
    state.activeList ??
    TASK_SMART_LISTS.find((item) => item.scope === state.scope)?.label ??
    '任务'
  )
}

export function addedTaskNotice(draft: TaskDraft, today: string): string {
  const destination =
    [draft.list ? `#${draft.list}` : '', dueDestination(draft.dueDate, today), draft.time ?? '']
      .filter(Boolean)
      .join(' · ') || '收集箱'
  const label = draft.title.length > 24 ? `${draft.title.slice(0, 24)}…` : draft.title
  return `已添加「${label}」 · ${destination}`
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/task-view-copy.test.ts`
Expected: PASS（13 项）

- [x] **Step 5: 接线到组件**

`TasksView.tsx`：
1. 新增 `import { addedTaskNotice, dueDestination, groupDateLabel, taskViewTitle, TASK_EMPTY_LABELS, TASK_SMART_LISTS } from '../../lib/task-view-copy'`。
2. 删掉第 49–63 行的 `SMART_LISTS` 与 `EMPTY`、第 65 行的 `WEEKDAYS`、第 69–82 行的 `groupDateLabel` 与 `dueDestination`。
3. 组件内所有 `SMART_LISTS` 改 `TASK_SMART_LISTS`（`scopeTargets` 与侧栏渲染两处），`EMPTY[scope as TaskViewMode]` 改 `TASK_EMPTY_LABELS[scope as TaskViewMode]`。
4. `title` 派生（原 202–208 行）改为：

```ts
  const title = taskViewTitle({ dayFilter, viewMode, activeList, scope })
```

5. `handleAdd` 改为：

```ts
  const handleAdd = (draft: TaskDraft) => {
    withViewTransition(() => addTask(draft))
    notify(addedTaskNotice(draft, today))
  }
```

6. `dueDestination` 已随 `addedTaskNotice` 搬走；若组件内不再直接引用，从 import 里去掉它（以 typecheck / Biome 结果为准）。

- [x] **Step 6: 格式化 + 类型检查 + 定向测试**

Run: `npm run fmt && npm run typecheck && npm test -- src/renderer/src/lib/task-view-copy.test.ts src/renderer/src/lib/todo.test.ts`
Expected: 均通过

---

### Task 2: 取数优先级与分组下沉到 `lib/task-view-select.ts`

**Files:**
- Create: `src/renderer/src/lib/task-view-select.ts`
- Test: `src/renderer/src/lib/task-view-select.test.ts`
- Modify: `src/renderer/src/components/tasks/TasksView.tsx:195-199,501-509`

**Interfaces:**
- Consumes: `filterTasksByScope` / `searchTasks` / `groupTasksByDate`（`./todo`）；`groupDateLabel`（`./task-view-copy`）；`Task` / `TaskScope`（`../types`）
- Produces:
  - `selectScopedTasks(tasks: Task[], options: { today: string; threeOnly: boolean; three: Task[]; query: string; scope: TaskScope }): Task[]`
  - `interface TaskViewGroup { key: string; label: string; tasks: Task[] }`
  - `taskGroups(visible: Task[], options: { searching: boolean; scope: TaskScope; today: string }): TaskViewGroup[]`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/task-view-select.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { Task } from '../types'
import { selectScopedTasks, taskGroups } from './task-view-select'

const TODAY = '2026-12-14'

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  title: id,
  time: '—',
  done: false,
  ...over
})

const tasks = [
  task('a', { dueDate: TODAY, list: '工作' }),
  task('b', { dueDate: '2026-12-20', title: '周报' }),
  task('c', { done: true, dueDate: TODAY })
]

describe('selectScopedTasks', () => {
  const options = { today: TODAY, threeOnly: false, three: [task('three')], query: '', scope: 'all' as const }

  it('三件事模式优先，忽略搜索与清单', () => {
    const next = selectScopedTasks(tasks, { ...options, threeOnly: true, query: '周报', scope: 'inbox' })
    expect(next.map((item) => item.id)).toEqual(['three'])
  })

  it('搜索优先于清单过滤', () => {
    const next = selectScopedTasks(tasks, { ...options, query: '周报', scope: 'inbox' })
    expect(next.map((item) => item.id)).toEqual(['b'])
  })

  it('都没有时按清单口径过滤', () => {
    const next = selectScopedTasks(tasks, { ...options, scope: 'done' })
    expect(next.map((item) => item.id)).toEqual(['c'])
  })

  it('空白搜索词不算搜索', () => {
    const next = selectScopedTasks(tasks, { ...options, query: '   ', scope: 'done' })
    expect(next.map((item) => item.id)).toEqual(['c'])
  })
})

describe('taskGroups', () => {
  const visible = [task('a', { dueDate: TODAY }), task('b', { dueDate: '2026-12-20' })]

  it('搜索态只有一组，key 为 search 且无标签', () => {
    expect(taskGroups(visible, { searching: true, scope: 'today', today: TODAY })).toEqual([
      { key: 'search', label: '', tasks: visible }
    ])
  })

  it('即将到来按日期分组并带日期标签', () => {
    const groups = taskGroups(visible, { searching: false, scope: 'upcoming', today: TODAY })
    expect(groups.map((group) => group.key)).toEqual([TODAY, '2026-12-20'])
    expect(groups[0].label).toBe('12-14 · 周一')
    expect(groups[1].label).toBe('12-20 · 周日')
  })

  it('其它清单只有一组，key 为 scope 且无标签', () => {
    expect(taskGroups(visible, { searching: false, scope: 'today', today: TODAY })).toEqual([
      { key: 'today', label: '', tasks: visible }
    ])
  })

  it('空列表在即将到来下得到空分组数组', () => {
    expect(taskGroups([], { searching: false, scope: 'upcoming', today: TODAY })).toEqual([])
  })
})
```

注意：`groupTasksByDate` 的排序口径以 `lib/todo.ts:168` 的实现为准；若它按日期升序之外的顺序返回，按实际实现调整断言里的 key 顺序（不要改实现）。2026-12-20 是周日。

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/task-view-select.test.ts`
Expected: FAIL —— `Cannot find module './task-view-select'`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/task-view-select.ts`：

```ts
import type { Task, TaskScope } from '../types'
import { filterTasksByScope, groupTasksByDate, searchTasks } from './todo'
import { groupDateLabel } from './task-view-copy'

/** 三件事模式回答「今天先做哪三件」，不受搜索与当前清单限制；其次是搜索，最后才是清单口径。 */
export function selectScopedTasks(
  tasks: Task[],
  options: { today: string; threeOnly: boolean; three: Task[]; query: string; scope: TaskScope }
): Task[] {
  if (options.threeOnly) return options.three
  if (options.query.trim()) return searchTasks(tasks, options.query)
  return filterTasksByScope(tasks, options.scope, options.today)
}

export interface TaskViewGroup {
  key: string
  label: string
  tasks: Task[]
}

export function taskGroups(
  visible: Task[],
  options: { searching: boolean; scope: TaskScope; today: string }
): TaskViewGroup[] {
  if (options.searching) return [{ key: 'search', label: '', tasks: visible }]
  if (options.scope === 'upcoming') {
    return groupTasksByDate(visible).map((group) => ({
      key: group.date,
      label: groupDateLabel(group.date, options.today),
      tasks: group.tasks
    }))
  }
  return [{ key: options.scope, label: '', tasks: visible }]
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/task-view-select.test.ts`
Expected: PASS（8 项）

- [x] **Step 5: 接线到组件**

`TasksView.tsx`：
1. 新增 `import { selectScopedTasks, taskGroups } from '../../lib/task-view-select'`。
2. `scoped` 派生（原 195–199 行）改为：

```ts
  const scoped = selectScopedTasks(tasks, { today, threeOnly, three, query, scope })
```

（保留上方「三件事模式从全部未完成里挑」的注释。）
3. `groups` 派生（原 501–509 行）改为：

```ts
  const groups = taskGroups(visible, { searching, scope, today })
```

4. `filterTasksByScope` / `searchTasks` / `groupTasksByDate` 若组件内不再直接引用，从 `../../lib/todo` 的 import 里去掉（以 typecheck / Biome 结果为准）。

- [x] **Step 6: 格式化 + Biome + 定向测试**

Run: `npm run fmt && npm run typecheck && npm run check && npm test -- src/renderer/src/lib/task-view-select.test.ts`
Expected: 均通过（Biome 只允许既有的 5 条 `useTemplate` info）

---

### Task 3: 全链验证、版本与状态快照

**Files:**
- Modify: `package.json:3`、`package-lock.json`（两处 version）、`docs/status.md`

**Interfaces:**
- Consumes: Task 1–2 的全部 lib 导出
- Produces: 0.97.24 版本与 status.md 条目；无新增对外接口

- [x] **Step 1: 全量单测**

Run: `npm test`
Expected: 全绿，238 → 240 文件、1895 → 1916 项（新增 13 + 8 = 21 项；以真实输出为准）

- [x] **Step 2: 升版本**

`package.json` 与 `package-lock.json` 的 `0.97.23` → `0.97.24`（lock 两处）。

- [x] **Step 3: 第一轮冒烟（保留完整输出，不要 `| tail`）**

Run: `npm run smoke`
Expected: 682 项；`02-tasks-core`、`04-tasks-month`、`07-today-subtasks` 段必须通过。

- [x] **Step 4: 第二轮冒烟**

Run: `npm run smoke`
Expected: 与第一轮可比，任务段两轮都通过。

- [x] **Step 5: 运行时校验**

Run: `npm run verify`
Expected: 250/250，意外控制台错误 0。不与 `npm test` 并行。

- [x] **Step 6: 写 status.md 条目**

版本头改 v0.97.24，批次 D 说明追加 D-4，并在「可靠性与发布」末尾追加（数字用真实输出替换）：

```markdown
- 已重构（0.97.24，审查批次 D-4：TasksView 纯逻辑下沉）：日期分组标签、截止目的地、视图标题四分支、新增提示（24 字截断 + 目的地拼接）与 `SMART_LISTS` / `EMPTY` 两份视图文案常量移进 `lib/task-view-copy.ts`；「三件事 > 搜索 > 清单」取数优先级与搜索/即将到来/其它三种分组决策移进 `lib/task-view-select.ts`。共享元素转场、拖拽、Esc 收起、焦点重试与全部 useEffect 编排留在组件。新增 21 项单测。验证：typecheck 与 Biome 无错误；240 文件 / 1916 项单测通过；两次完整冒烟（填真实通过/总数与失败项名字）；runtime-verify 250/250。
```

- [ ] **Step 7: 停下等用户确认提交**

不要自动 `git commit` / `git push`。汇报改动清单与验证数字，等用户明确说提交。

---

## 后续批次

`AgentDock`（1048 行 / 13 useEffect，最复杂，放最后）。
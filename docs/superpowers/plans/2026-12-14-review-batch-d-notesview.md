# 审查批次 D-1：NotesView 纯逻辑下沉 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把 `NotesView` 里的行映射、搜索决策与文案派生移进 `lib` 并补单测，组件只留编排，运行行为逐字不变。

**Architecture:** 新增三个纯函数模块（`note-rows` / `note-search` / `note-list-copy`），`NoteListRow` 类型随之下沉到 `lib/note-rows.ts`（依赖方向从 lib→component 反转为 component→lib）。搜索 effect 的**编排**（debounce 定时器、`loadingRef` 互斥、cleanup 收载入态）留在组件里——那是 React 生命周期特有的部分，且带着既有踩坑注释；只把「走哪条路」的决策与「代次作废」的守卫抽成可测纯函数。

**刻意不下沉的部分**（React / DOM 特有，留在组件里）：`loadPage` 的分页 offset 与 `loadingRef` 互斥、搜索 debounce 定时器与 cleanup、`flash` 的 2400ms 提示定时器、`focusNoteRow` 的 20 次重试、共享元素转场的 token 生命周期、`activeTag` 失效清理。这些是编排而非规则，抽出去只会多一层注入参数。

**Tech Stack:** React 19 + TypeScript + Zustand + Motion 14.7.1；Vitest（Node 环境，无 DOM）；Biome。

**Spec:** `docs/审查报告-2026-12-08.md` 第 353–355 行（批次 D：大组件下沉，每个组件单独一批、单独验证）。

## Global Constraints

- 仅支持 Windows 的 Electron 应用；保持 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`。
- 本批**不改**数据库、迁移、IPC 契约、preload 桥、样式文件与冒烟脚本。纯渲染层重构。
- 组件只做编排，不重复业务规则；纯规则放进小接口并测试（`AGENTS.md`「架构与约定」）。
- 新 lib 函数不得依赖 `document` / `window` / React——单测跑在 Node 环境。
- 版本号按 patch 递增：`0.97.20` → `0.97.21`，只写 `package.json`（`package-lock.json` 同步两处）。
- 文档用中文；`docs/status.md` 是当前实现与验证结果的唯一快照。
- 验证节奏：改动期间只跑 `npm run typecheck` + 定向测试文件；`smoke`（两轮）与 `verify` 放在最后各跑一次。不跑截图矩阵。
- **不自动提交**：全链验证通过后停下，等用户明确说提交/推送。
- 行为必须逐字不变：所有文案（含空格、`·`、`+`、`// END`）与判定边界照抄现状，测试先把现状钉住再搬。

## File Structure

| 文件 | 职责 |
| --- | --- |
| Create `src/renderer/src/lib/note-rows.ts` | `NoteListRow` 类型 + 四个纯函数：记录→行、命中→行、无桥本地搜索、乐观置顶翻转 |
| Create `src/renderer/src/lib/note-rows.test.ts` | 钉住 pinned 归一、snippet 来源、大小写不敏感、只翻目标行 |
| Create `src/renderer/src/lib/note-search.ts` | `planNoteSearch()` 三态决策 + `createSearchSequence()` 代次守卫 |
| Create `src/renderer/src/lib/note-search.test.ts` | 钉住空查询回浏览、无桥走本地、有桥走远端、迟到结果被作废 |
| Create `src/renderer/src/lib/note-list-copy.ts` | 计数文案、END 文案、空态文案、页脚两行提示 |
| Create `src/renderer/src/lib/note-list-copy.test.ts` | 逐字钉住四类文案与全部分支 |
| Modify `src/renderer/src/components/NoteList.tsx:6-13` | 删掉本地 `NoteListRow`，改从 lib 导入类型 |
| Modify `src/renderer/src/components/NotesView.tsx` | 删掉搬走的逻辑，改为调用 lib；搜索 effect 用 plan + sequence 重写分支 |
| Modify `package.json` / `package-lock.json` | 0.97.21 |
| Modify `docs/status.md` | 追加 0.97.21 条目（真实验证数字） |

---

### Task 1: 行映射与乐观置顶下沉到 `lib/note-rows.ts`

**Files:**
- Create: `src/renderer/src/lib/note-rows.ts`
- Test: `src/renderer/src/lib/note-rows.test.ts`
- Modify: `src/renderer/src/components/NoteList.tsx:6-13`（删 interface，改 import）
- Modify: `src/renderer/src/components/NotesView.tsx:3,26,33-52,76,138,215,222-230,351-359`

**Interfaces:**
- Consumes: `NoteRecord` / `NoteSearchHit`（`@shared/ipc`，字段 `id/text/time/tag?/pinned?`，`NoteSearchHit` 多一个 `snippet: string`）
- Produces:
  - `interface NoteListRow { id: string; text: string; time: string; tag?: string; pinned: boolean; snippet?: string }`
  - `notesToRows(notes: NoteRecord[]): NoteListRow[]`
  - `hitsToRows(hits: NoteSearchHit[]): NoteListRow[]`
  - `memorySearchRows(notes: NoteRecord[], query: string): NoteListRow[]`
  - `toggleRowPin(rows: NoteListRow[], id: string): NoteListRow[]`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/note-rows.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import type { NoteRecord, NoteSearchHit } from '@shared/ipc'
import { hitsToRows, memorySearchRows, notesToRows, toggleRowPin } from './note-rows'

const note = (over: Partial<NoteRecord> = {}): NoteRecord => ({
  id: 'n1',
  text: '今天读了 SQLite 的 WAL',
  time: '2026-12-14 09:00',
  ...over
})

describe('notesToRows', () => {
  it('pinned 缺省与 false 都归一为 false，只有 true 才是置顶', () => {
    const rows = notesToRows([
      note(),
      note({ id: 'n2', pinned: false }),
      note({ id: 'n3', pinned: true })
    ])
    expect(rows.map((row) => row.pinned)).toEqual([false, false, true])
  })

  it('只保留列表需要的字段，tag 缺省保持 undefined', () => {
    expect(notesToRows([note()])[0]).toEqual({
      id: 'n1',
      text: '今天读了 SQLite 的 WAL',
      time: '2026-12-14 09:00',
      tag: undefined,
      pinned: false
    })
  })
})

describe('hitsToRows', () => {
  it('搜索命中带服务端给的 snippet', () => {
    const hit: NoteSearchHit = { ...note(), snippet: '…WAL…' }
    expect(hitsToRows([hit])[0].snippet).toBe('…WAL…')
  })
})

describe('memorySearchRows', () => {
  it('大小写不敏感，snippet 用正文本身', () => {
    const rows = memorySearchRows([note(), note({ id: 'n2', text: '别的笔记' })], 'sqlite')
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe('n1')
    expect(rows[0].snippet).toBe('今天读了 SQLite 的 WAL')
  })

  it('查询两侧空白被剥掉', () => {
    expect(memorySearchRows([note()], '  sqlite  ')).toHaveLength(1)
  })

  it('没有命中时返回空数组', () => {
    expect(memorySearchRows([note()], '不存在')).toEqual([])
  })
})

describe('toggleRowPin', () => {
  it('只翻转目标行，其它行保持同一引用，原数组不被改写', () => {
    const rows = notesToRows([note(), note({ id: 'n2' })])
    const next = toggleRowPin(rows, 'n1')
    expect(next[0].pinned).toBe(true)
    expect(next[1]).toBe(rows[1])
    expect(rows[0].pinned).toBe(false)
  })

  it('再翻一次回到原来的置顶状态', () => {
    const rows = notesToRows([note({ pinned: true })])
    expect(toggleRowPin(rows, 'n1')[0].pinned).toBe(false)
    expect(toggleRowPin(toggleRowPin(rows, 'n1'), 'n1')[0].pinned).toBe(true)
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/note-rows.test.ts`
Expected: FAIL —— `Failed to resolve import "./note-rows"`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/note-rows.ts`（前两个函数从 `NotesView.tsx:33-52` 逐字搬来）：

```ts
import type { NoteRecord, NoteSearchHit } from '@shared/ipc'

export interface NoteListRow {
  id: string
  text: string
  time: string
  tag?: string
  pinned: boolean
  snippet?: string
}

export function notesToRows(notes: NoteRecord[]): NoteListRow[] {
  return notes.map((note) => ({
    id: note.id,
    text: note.text,
    time: note.time,
    tag: note.tag,
    pinned: note.pinned === true
  }))
}

export function hitsToRows(hits: NoteSearchHit[]): NoteListRow[] {
  return hits.map((hit) => ({
    id: hit.id,
    text: hit.text,
    time: hit.time,
    tag: hit.tag,
    pinned: hit.pinned === true,
    snippet: hit.snippet
  }))
}

/** 没有 preload 桥时的浏览器调试回退：本地模糊匹配，snippet 用正文本身。 */
export function memorySearchRows(notes: NoteRecord[], query: string): NoteListRow[] {
  const needle = query.trim().toLowerCase()
  const hits = notes.filter((note) => note.text.toLowerCase().includes(needle))
  return notesToRows(hits).map((row) => ({ ...row, snippet: row.text }))
}

export function toggleRowPin(rows: NoteListRow[], id: string): NoteListRow[] {
  return rows.map((row) => (row.id === id ? { ...row, pinned: !row.pinned } : row))
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/note-rows.test.ts`
Expected: PASS（8 项）

- [x] **Step 5: 接线到组件**

`NoteList.tsx`：删掉第 6–13 行的 `export interface NoteListRow {…}`，在 import 区加：

```ts
import type { NoteListRow } from '../lib/note-rows'
```

`NotesView.tsx`：
1. 第 3 行改为 `import type { NotePatch, NoteTags } from '@shared/ipc'`（`NoteRecord` / `NoteSearchHit` 搬走后不再使用）。
2. 第 26 行改为 `import { NoteList, NoteListFooter } from './NoteList'`。
3. 新增 `import { hitsToRows, memorySearchRows, notesToRows, toggleRowPin, type NoteListRow } from '../lib/note-rows'`。
4. 删掉第 33–52 行的两个本地导出函数。
5. 无桥搜索分支（原 222–230 行）整段替换为：

```ts
    if (!api) {
      const rowsFromMemory = memorySearchRows(memoryNotes, trimmed)
      setRows(rowsFromMemory)
      setTotal(rowsFromMemory.length)
      setMode('search')
      return
    }
```

6. `togglePin` 里的 `setRows` 改为：

```ts
    setRows((current) => toggleRowPin(current, row.id))
```

- [x] **Step 6: 类型检查 + 定向测试**

Run: `npm run typecheck && npm test -- src/renderer/src/lib/note-rows.test.ts src/renderer/src/lib/virtual-list.test.ts`
Expected: 均通过（`virtual-list.test.ts` 从 `NoteList` 导入 `computeWindow`，确认类型搬移没打断它）

---

### Task 2: 搜索决策与代次守卫下沉到 `lib/note-search.ts`

**Files:**
- Create: `src/renderer/src/lib/note-search.ts`
- Test: `src/renderer/src/lib/note-search.test.ts`
- Modify: `src/renderer/src/components/NotesView.tsx:102,206-266`

**Interfaces:**
- Consumes: Task 1 的 `memorySearchRows`
- Produces:
  - `type NoteSearchPlan = { kind: 'browse' } | { kind: 'memory'; query: string } | { kind: 'remote'; query: string }`
  - `planNoteSearch(query: string, hasBridge: boolean): NoteSearchPlan`
  - `interface SearchSequence { next(): number; invalidate(): void; isCurrent(token: number): boolean }`
  - `createSearchSequence(): SearchSequence`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/note-search.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import { createSearchSequence, planNoteSearch } from './note-search'

describe('planNoteSearch', () => {
  it('空查询与纯空白都回浏览态', () => {
    expect(planNoteSearch('', true)).toEqual({ kind: 'browse' })
    expect(planNoteSearch('   ', true)).toEqual({ kind: 'browse' })
    expect(planNoteSearch('', false)).toEqual({ kind: 'browse' })
  })

  it('没有 preload 桥时走本地模糊匹配', () => {
    expect(planNoteSearch('  SQLite  ', false)).toEqual({ kind: 'memory', query: 'SQLite' })
  })

  it('有桥时走远端搜索，query 去空白但保留大小写', () => {
    expect(planNoteSearch('  SQLite  ', true)).toEqual({ kind: 'remote', query: 'SQLite' })
  })
})

describe('createSearchSequence', () => {
  it('next 递增，只有最新 token 是当前', () => {
    const seq = createSearchSequence()
    const first = seq.next()
    expect(seq.isCurrent(first)).toBe(true)
    const second = seq.next()
    expect(second).toBeGreaterThan(first)
    expect(seq.isCurrent(first)).toBe(false)
    expect(seq.isCurrent(second)).toBe(true)
  })

  it('invalidate 作废在途 token（清空查询时用）', () => {
    const seq = createSearchSequence()
    const token = seq.next()
    seq.invalidate()
    expect(seq.isCurrent(token)).toBe(false)
  })

  it('invalidate 之后的新搜索仍然有效', () => {
    const seq = createSearchSequence()
    seq.next()
    seq.invalidate()
    const fresh = seq.next()
    expect(seq.isCurrent(fresh)).toBe(true)
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/note-search.test.ts`
Expected: FAIL —— `Failed to resolve import "./note-search"`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/note-search.ts`：

```ts
export type NoteSearchPlan =
  | { kind: 'browse' }
  | { kind: 'memory'; query: string }
  | { kind: 'remote'; query: string }

/** 空查询回浏览列表；没有 preload 桥只能本地模糊匹配；有桥走远端全文搜索。 */
export function planNoteSearch(query: string, hasBridge: boolean): NoteSearchPlan {
  const trimmed = query.trim()
  if (!trimmed) return { kind: 'browse' }
  return hasBridge ? { kind: 'remote', query: trimmed } : { kind: 'memory', query: trimmed }
}

export interface SearchSequence {
  next(): number
  invalidate(): void
  isCurrent(token: number): boolean
}

/** 搜索代次：清空查询或发新搜索都会作废在途结果，迟到回调必须被丢弃。 */
export function createSearchSequence(): SearchSequence {
  let current = 0
  return {
    next() {
      current += 1
      return current
    },
    invalidate() {
      current += 1
    },
    isCurrent(token) {
      return token === current
    }
  }
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/note-search.test.ts`
Expected: PASS（6 项）

- [x] **Step 5: 接线到组件**

`NotesView.tsx`：
1. 新增 `import { createSearchSequence, planNoteSearch, type SearchSequence } from '../lib/note-search'`。
2. 第 102 行 `const searchSeq = useRef(0)` 换成文件里既有的 tracker 惯用法：

```ts
  const searchSeqRef = useRef<SearchSequence | null>(null)
  searchSeqRef.current ??= createSearchSequence()
  const searchSeq = searchSeqRef.current
```

3. 搜索 effect（原 206–266 行）的分支头替换为下面这段，**定时器、`loadingRef`、cleanup 与既有注释全部保持原样**：

```ts
  useEffect(() => {
    const plan = planNoteSearch(query, Boolean(api))

    if (plan.kind === 'browse') {
      // 清空查询同时作废在途搜索，否则迟到的搜索结果会盖掉浏览列表。
      searchSeq.invalidate()
      loadingRef.current = false
      if (api) void loadPage(true)
      else {
        setRows(notesToRows(memoryNotes))
        setTotal(memoryNotes.length)
        setMode('browse')
      }
      return
    }

    if (!api) {
      const rowsFromMemory = memorySearchRows(memoryNotes, plan.query)
      setRows(rowsFromMemory)
      setTotal(rowsFromMemory.length)
      setMode('search')
      return
    }

    const seq = searchSeq.next()
```

4. 远端调用改用 `plan.query`：`api.search(plan.query, SEARCH_LIMIT, activeTag ?? undefined)`。
5. 三处代次判断改写：`if (seq !== searchSeq.current) return` → `if (!searchSeq.isCurrent(seq)) return`（两处）；`if (seq === searchSeq.current)` → `if (searchSeq.isCurrent(seq))`（两处：`.finally` 与 cleanup）。
6. 删掉 effect 里原来的 `const trimmed = query.trim()` 与 `const needle = …` / `memoryNotes.filter(…)`（已由 plan 与 `memorySearchRows` 承担）。

- [x] **Step 6: 类型检查 + 定向测试**

Run: `npm run typecheck && npm test -- src/renderer/src/lib/note-search.test.ts`
Expected: 均通过

---

### Task 3: 文案派生下沉到 `lib/note-list-copy.ts`

**Files:**
- Create: `src/renderer/src/lib/note-list-copy.ts`
- Test: `src/renderer/src/lib/note-list-copy.test.ts`
- Modify: `src/renderer/src/components/NotesView.tsx:28,422-428,563-568,584-594`

**Interfaces:**
- Consumes: 无（纯字符串派生）
- Produces:
  - `type NoteListMode = 'browse' | 'search'`
  - `noteCountLabel(state: { graphOpen: boolean; mode: NoteListMode; total: number; visible: number; searchLimit: number }): string`
  - `noteEndLabel(state: { hasMore: boolean; visible: number; mode: NoteListMode; total: number }): string | undefined`
  - `noteEmptyLabel(activeTag: string | null): string | undefined`
  - `noteFooterHints(state: { graphOpen: boolean; mode: NoteListMode; activeTag: string | null }): { left: string; right: string }`

- [x] **Step 1: 写失败测试**

创建 `src/renderer/src/lib/note-list-copy.test.ts`：

```ts
import { describe, expect, it } from 'vitest'
import { noteCountLabel, noteEmptyLabel, noteEndLabel, noteFooterHints } from './note-list-copy'

describe('noteCountLabel', () => {
  it('图谱态只显示关系图谱', () => {
    expect(
      noteCountLabel({ graphOpen: true, mode: 'browse', total: 120, visible: 60, searchLimit: 60 })
    ).toBe('关系图谱')
  })

  it('搜索态显示命中数，达到上限补 +', () => {
    expect(
      noteCountLabel({ graphOpen: false, mode: 'search', total: 12, visible: 12, searchLimit: 60 })
    ).toBe('命中 12')
    expect(
      noteCountLabel({ graphOpen: false, mode: 'search', total: 60, visible: 60, searchLimit: 60 })
    ).toBe('命中 60+')
  })

  it('浏览态显示总数与已载入数', () => {
    expect(
      noteCountLabel({ graphOpen: false, mode: 'browse', total: 120, visible: 60, searchLimit: 60 })
    ).toBe('共 120 条 · 已载入 60')
  })
})

describe('noteEndLabel', () => {
  it('还有下一页或一行都没有时不给 END', () => {
    expect(noteEndLabel({ hasMore: true, visible: 60, mode: 'browse', total: 120 })).toBeUndefined()
    expect(noteEndLabel({ hasMore: false, visible: 0, mode: 'browse', total: 0 })).toBeUndefined()
  })

  it('载入完毕按模式区分命中与共', () => {
    expect(noteEndLabel({ hasMore: false, visible: 12, mode: 'search', total: 12 })).toBe(
      '// END · 命中 12 条'
    )
    expect(noteEndLabel({ hasMore: false, visible: 120, mode: 'browse', total: 120 })).toBe(
      '// END · 共 120 条'
    )
  })
})

describe('noteEmptyLabel', () => {
  it('只有选中标签时才给空态文案', () => {
    expect(noteEmptyLabel(null)).toBeUndefined()
    expect(noteEmptyLabel('工作')).toBe('标签 #工作 下还没有笔记。')
  })
})

describe('noteFooterHints', () => {
  it('图谱态两行都换成图谱说明', () => {
    expect(noteFooterHints({ graphOpen: true, mode: 'browse', activeTag: null })).toEqual({
      left: '双链来自 [[笔记首行]]',
      right: '滚轮缩放 · 拖拽平移 · 点击打开笔记'
    })
  })

  it('搜索态提示模糊匹配回退', () => {
    expect(noteFooterHints({ graphOpen: false, mode: 'search', activeTag: '工作' }).right).toBe(
      '两字以内自动回退模糊匹配'
    )
  })

  it('浏览态按是否选中标签给排序说明，左行固定', () => {
    expect(noteFooterHints({ graphOpen: false, mode: 'browse', activeTag: '工作' })).toEqual({
      left: '本地 SQLite · trigram 全文索引',
      right: '标签 #工作 · 置顶优先'
    })
    expect(noteFooterHints({ graphOpen: false, mode: 'browse', activeTag: null }).right).toBe(
      '置顶优先 · 按更新时间排序'
    )
  })
})
```

- [x] **Step 2: 跑测试确认失败**

Run: `npm test -- src/renderer/src/lib/note-list-copy.test.ts`
Expected: FAIL —— `Failed to resolve import "./note-list-copy"`

- [x] **Step 3: 写实现**

创建 `src/renderer/src/lib/note-list-copy.ts`（文案逐字照抄 `NotesView.tsx` 现状）：

```ts
export type NoteListMode = 'browse' | 'search'

export function noteCountLabel(state: {
  graphOpen: boolean
  mode: NoteListMode
  total: number
  visible: number
  searchLimit: number
}): string {
  if (state.graphOpen) return '关系图谱'
  if (state.mode === 'search') {
    return `命中 ${state.total}${state.total >= state.searchLimit ? '+' : ''}`
  }
  return `共 ${state.total} 条 · 已载入 ${state.visible}`
}

export function noteEndLabel(state: {
  hasMore: boolean
  visible: number
  mode: NoteListMode
  total: number
}): string | undefined {
  if (state.hasMore || state.visible === 0) return undefined
  return `// END · ${state.mode === 'search' ? '命中' : '共'} ${state.total} 条`
}

export function noteEmptyLabel(activeTag: string | null): string | undefined {
  return activeTag ? `标签 #${activeTag} 下还没有笔记。` : undefined
}

export function noteFooterHints(state: {
  graphOpen: boolean
  mode: NoteListMode
  activeTag: string | null
}): { left: string; right: string } {
  if (state.graphOpen) {
    return { left: '双链来自 [[笔记首行]]', right: '滚轮缩放 · 拖拽平移 · 点击打开笔记' }
  }
  const right =
    state.mode === 'search'
      ? '两字以内自动回退模糊匹配'
      : state.activeTag
        ? `标签 #${state.activeTag} · 置顶优先`
        : '置顶优先 · 按更新时间排序'
  return { left: '本地 SQLite · trigram 全文索引', right }
}
```

- [x] **Step 4: 跑测试确认通过**

Run: `npm test -- src/renderer/src/lib/note-list-copy.test.ts`
Expected: PASS（9 项）

- [x] **Step 5: 接线到组件**

`NotesView.tsx`：
1. 新增 `import { noteCountLabel, noteEmptyLabel, noteEndLabel, noteFooterHints, type NoteListMode } from '../lib/note-list-copy'`。
2. 删掉第 28 行 `type Mode = 'browse' | 'search'`，把 `useState<Mode>('browse')` 改成 `useState<NoteListMode>('browse')`。
3. 在 `const hasMore = …` 之后加一行 `const footer = noteFooterHints({ graphOpen, mode, activeTag })`。
4. 计数 span（原 422–428 行）换成：

```tsx
            <span className="w1-nvcount">
              {noteCountLabel({ graphOpen, mode, total, visible: rows.length, searchLimit: SEARCH_LIMIT })}
            </span>
```

5. `NoteList` 的两个 label prop 换成：

```tsx
                  emptyLabel={noteEmptyLabel(activeTag)}
                  endLabel={noteEndLabel({ hasMore, visible: rows.length, mode, total })}
```

6. 页脚（原 584–594 行）换成：

```tsx
        <div className="w1-nvfoot">
          <span>{footer.left}</span>
          <span>{footer.right}</span>
        </div>
```

- [x] **Step 6: 类型检查 + Biome + 定向测试**

Run: `npm run typecheck && npm run check && npm test -- src/renderer/src/lib/note-list-copy.test.ts`
Expected: 均通过（Biome 只允许既有的 5 条 `useTemplate` info）

---

### Task 4: 全链验证、版本与状态快照

**Files:**
- Modify: `package.json:3`、`package-lock.json`（两处 version）
- Modify: `docs/status.md`（「可靠性与发布」末尾追加一条）

**Interfaces:**
- Consumes: Task 1–3 的全部 lib 导出
- Produces: 0.97.21 版本与 status.md 条目；无新增对外接口

- [x] **Step 1: 全量单测**

Run: `npm test`
Expected: 全绿，文件数 229 → 232、用例数 1818 → 1841（新增 8 + 6 + 9 = 23 项；若实际数字不同，以真实输出为准）

- [x] **Step 2: 升版本**

`package.json` 的 `"version": "0.97.20"` → `"0.97.21"`；`package-lock.json` 里两处同名版本同步改。

- [x] **Step 3: 构建 + 第一轮冒烟**

Run: `npm run smoke`
Expected: 682 项，失败 0（已知间歇失败的本机模型错误态两组若出现，记录名字后再跑一轮判定）。**完整保留输出**，不要 `| tail`——失败项名字在 JSON 之前打印，截断会丢掉定位信息。

- [x] **Step 4: 第二轮冒烟**

Run: `npm run smoke`
Expected: 与第一轮可比；`14-notes` 片段（笔记详情、搜索、双链、转卡）必须两轮都通过。

- [x] **Step 5: 运行时校验**

Run: `npm run verify`
Expected: 250/250，意外控制台错误 0。不要与 `npm test` 并行跑。

- [x] **Step 6: 写 status.md 条目**

在「可靠性与发布」最后一条之后追加（数字用真实输出替换）：

```markdown
- 已重构（0.97.21，审查批次 D-1：NotesView 纯逻辑下沉）：行映射（`notesToRows` / `hitsToRows`）、无桥本地搜索、乐观置顶翻转移进 `lib/note-rows.ts`（`NoteListRow` 类型随之下沉，`NoteList` 改为从 lib 导入）；搜索三态决策与代次守卫移进 `lib/note-search.ts`（`planNoteSearch` / `createSearchSequence`），debounce 定时器、`loadingRef` 互斥与 cleanup 收载入态仍留在组件；计数 / END / 空态 / 页脚四类文案移进 `lib/note-list-copy.ts`。新增 23 项单测钉住 pinned 归一、snippet 来源、迟到搜索作废与全部文案分支。验证：typecheck 与 Biome 无错误；232 文件 / 1841 项单测通过；两次完整冒烟（此处填两轮真实的「通过/总数」，有失败就写失败项名字与是否复现）；runtime-verify 250/250。
```

- [ ] **Step 7: 停下等用户确认提交**

不要自动 `git commit` / `git push`。汇报改动清单与验证数字，等用户明确说提交。

---

## 后续批次（各自独立成计划，不在本文件内）

`AgentDock`（1048 行 / 13 useEffect）、`TasksView`（1064 行 / 21 useState）、`McpTab`（927 行）、`PluginsTab`（867 行）。本批跑通并验证后，再按同样方式为下一个组件单独写计划。
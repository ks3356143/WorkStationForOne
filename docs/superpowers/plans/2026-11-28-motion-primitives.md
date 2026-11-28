# Motion 交互完整性与共享原语 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在保留 v0.94.0 及更早全部动效的前提下，用 5 个共享 Motion 原语补齐 12 个条件展开、状态变形、页签切换、超时反馈与跨列布局缺口。

**Architecture:** 继续只使用当前已安装的 Motion 14.7.1、React 19.3.1 与现有主题令牌；原语只负责表现与无障碍语义，业务状态仍留在各组件。低频 layout 使用弹簧，内容切换使用 `AnimatePresence`，所有原语统一读取 `useReducedMotion()` 与 `motionDisabled()` 降级。

**Tech Stack:** TypeScript、React 19、Motion 14.7.1、Vitest、react-test-renderer、Electron smoke/runtime verify/perf。

**Spec:** `docs/superpowers/specs/2026-11-28-motion-primitives-design.md`

## Global Constraints

- 不删除、不替换、不静默禁用 v0.94.0 及更早版本已有动效；本轮只在现有体系上叠加反馈。
- 不新增数据库字段、IPC 通道、preload 接口或业务规则；MCP 超时只抽取共享常量，不改变 `McpPermissionRequest` 形状。
- 不新增运行时依赖，不升级 Motion，不引入 Lottie、Rive、Anime.js 或 UI 组件库。
- 所有效果尊重 `prefers-reduced-motion` 与 `.motion-off`；减少动效时直接呈现终态。
- 常驻与交互动效优先 `transform / opacity`；layout 只用于低频面板和调度，不用于长列表逐项动画。
- 不新增 blur、filter、全屏 blend；不碰学习卡 `preserve-3d` 子树。
- 保持原生 button、焦点归还、`aria-expanded`、`aria-controls`、tabs 语义与可见 focus。
- 1180×720 与 1440×900 均不得新增横向溢出；除用户要求外不运行截图矩阵。
- 未经用户明确要求，不创建 Git 提交或推送。

---

### Task 1: DeadlineRing 与纯函数进度模型

**Files:**
- Create: `src/renderer/src/lib/deadline-ring.ts`
- Create: `src/renderer/src/lib/deadline-ring.test.ts`
- Create: `src/renderer/src/components/motion/DeadlineRing.tsx`
- Create: `src/renderer/src/components/motion/DeadlineRing.test.ts`
- Modify: `src/renderer/src/styles/sections/11-motion.css`

**Interfaces:**
- Produces: `deadlineState(now: number, expiresAt: number, totalMs?: number, warningMs?: number): DeadlineState`
- Produces: `formatDeadlineRemaining(remainingMs: number): string`
- Produces: `DeadlineRing({ expiresAt, totalMs = 60000, warningMs = 10000, size = 18, strokeWidth = 2 }: DeadlineRingProps)`

- [ ] **Step 1: Write the failing pure-function test**

```ts
import { describe, expect, it } from 'vitest'
import { deadlineState, formatDeadlineRemaining } from './deadline-ring'

describe('deadline ring', () => {
  it('夹取进度并区分正常、警告与到期', () => {
    expect(deadlineState(1000, 31000, 30000, 5000)).toEqual({
      remainingMs: 30000,
      progress: 1,
      phase: 'normal'
    })
    expect(deadlineState(1000, 5000, 30000, 5000)).toEqual({
      remainingMs: 4000,
      progress: 4000 / 30000,
      phase: 'warning'
    })
    expect(deadlineState(1000, 500, 30000, 5000)).toEqual({
      remainingMs: 0,
      progress: 0,
      phase: 'expired'
    })
  })

  it('非法过期时间按到期处理，文本向上取整到秒', () => {
    expect(deadlineState(1000, Number.NaN).phase).toBe('expired')
    expect(formatDeadlineRemaining(0)).toBe('已超时')
    expect(formatDeadlineRemaining(1001)).toBe('2 秒')
    expect(formatDeadlineRemaining(61000)).toBe('1 分 1 秒')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/renderer/src/lib/deadline-ring.test.ts`
Expected: FAIL with `deadlineState` / `formatDeadlineRemaining` not defined.

- [ ] **Step 3: Write minimal implementation**

```ts
export type DeadlinePhase = 'normal' | 'warning' | 'expired'

export interface DeadlineState {
  remainingMs: number
  progress: number
  phase: DeadlinePhase
}

export function deadlineState(
  now: number,
  expiresAt: number,
  totalMs = 60000,
  warningMs = 10000
): DeadlineState {
  const duration = Number.isFinite(totalMs) ? Math.max(1, totalMs) : 60000
  const warning = Number.isFinite(warningMs) ? Math.max(0, warningMs) : 10000
  const remainingMs = Number.isFinite(expiresAt) ? Math.max(0, expiresAt - now) : 0
  return {
    remainingMs,
    progress: Math.min(1, remainingMs / duration),
    phase: remainingMs <= 0 ? 'expired' : remainingMs <= warning ? 'warning' : 'normal'
  }
}

export function formatDeadlineRemaining(remainingMs: number): string {
  if (remainingMs <= 0) return '已超时'
  const seconds = Math.ceil(remainingMs / 1000)
  if (seconds < 60) return `${seconds} 秒`
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`
}
```

- [ ] **Step 4: Add the failing component test**

```ts
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DeadlineRing } from './DeadlineRing'

describe('DeadlineRing', () => {
  it('输出可读剩余时间与辅助 SVG，不把 SVG 当成唯一信息源', () => {
    vi.stubGlobal('window', { matchMedia: vi.fn(() => ({ matches: true })) })
    const html = renderToStaticMarkup(
      createElement(DeadlineRing, { expiresAt: Date.now() + 30000 })
    )
    expect(html).toContain('role="img"')
    expect(html).toContain('aria-label="剩余')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('w1-deadlinering')
    vi.unstubAllGlobals()
  })
})
```

- [ ] **Step 5: Implement DeadlineRing**

```tsx
import { useEffect, useState } from 'react'
import { m, useReducedMotion } from 'motion/react'
import { motionDisabled } from '../../lib/motion'
import { deadlineState, formatDeadlineRemaining } from '../../lib/deadline-ring'

export interface DeadlineRingProps {
  expiresAt: number
  totalMs?: number
  warningMs?: number
  size?: number
  strokeWidth?: number
}

export function DeadlineRing({
  expiresAt,
  totalMs = 60000,
  warningMs = 10000,
  size = 18,
  strokeWidth = 2
}: DeadlineRingProps) {
  const reducedMotion = useReducedMotion()
  const disabled = reducedMotion === true || motionDisabled()
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (disabled) return
    setNow(Date.now())
    const timer = window.setInterval(() => {
      const current = Date.now()
      setNow(current)
      if (current >= expiresAt) window.clearInterval(timer)
    }, 250)
    return () => window.clearInterval(timer)
  }, [disabled, expiresAt])

  const state = deadlineState(now, expiresAt, totalMs, warningMs)
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const label = state.phase === 'expired' ? '已超时' : `剩余 ${formatDeadlineRemaining(state.remainingMs)}`

  return (
    <span
      className={`w1-deadlinering ${state.phase}`}
      role="img"
      aria-label={label}
      data-phase={state.phase}
      data-expires-at={expiresAt}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          className="w1-deadlinetrack"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <m.circle
          className="w1-deadlineprogress"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: circumference * (1 - state.progress) }}
          transition={disabled ? { duration: 0 } : { duration: 0.25, ease: 'linear' }}
        />
      </svg>
      <span className="w1-deadlinetext">{formatDeadlineRemaining(state.remainingMs)}</span>
    </span>
  )
}
```

- [ ] **Step 6: Add scoped CSS using existing tokens**

```css
.w1-deadlinering {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ac-fg);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.w1-deadlinering svg {
  transform: rotate(-90deg);
}

.w1-deadlinetrack,
.w1-deadlineprogress {
  fill: none;
}

.w1-deadlinetrack {
  stroke: rgb(var(--bd-rgb) / 0.72);
}

.w1-deadlineprogress {
  stroke: currentColor;
  stroke-linecap: round;
}

.w1-deadlinering.warning {
  color: var(--wn-fg);
}

.w1-deadlinering.expired {
  color: var(--dg-fg);
}
```

- [ ] **Step 7: Run tests and typecheck**

Run: `npm test -- src/renderer/src/lib/deadline-ring.test.ts src/renderer/src/components/motion/DeadlineRing.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 2: MorphActionButton 单节点动作变形

**Files:**
- Create: `src/renderer/src/components/motion/MorphActionButton.tsx`
- Create: `src/renderer/src/components/motion/MorphActionButton.test.ts`
- Modify: `src/renderer/src/styles/sections/11-motion.css`

**Interfaces:**
- Produces: `MorphActionButton({ state, states, onAction, layoutId, className }: MorphActionButtonProps)`
- `states` 值为 `{ label: string; icon?: ReactNode; disabled?: boolean; tone?: 'default' | 'danger' }`。

- [ ] **Step 1: Write failing SSR and interaction tests**

```ts
import { act, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MorphActionButton } from './MorphActionButton'

beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true))
afterEach(() => vi.unstubAllGlobals())

const states = {
  send: { label: '发送' },
  stop: { label: '停止', tone: 'danger' as const },
  waiting: { label: '停止中', disabled: true }
}

describe('MorphActionButton', () => {
  it('单个按钮节点随状态更新无障碍标签与危险态', () => {
    const html = renderToStaticMarkup(
      createElement(MorphActionButton, {
        state: 'stop',
        states,
        onAction: vi.fn(),
        layoutId: 'composer-action'
      })
    )
    expect(html.match(/<button/g)).toHaveLength(1)
    expect(html).toContain('aria-label="停止"')
    expect(html).toContain('data-tone="danger"')
  })

  it('禁用态不触发动作', () => {
    const onAction = vi.fn()
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(
        createElement(MorphActionButton, {
          state: 'waiting',
          states,
          onAction,
          layoutId: 'composer-action'
        })
      )
    })
    act(() => renderer.root.findByType('button').props.onClick())
    expect(onAction).not.toHaveBeenCalled()
    act(() => renderer.unmount())
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/renderer/src/components/motion/MorphActionButton.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement MorphActionButton**

```tsx
import type { ReactNode } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'

export interface MorphActionState {
  label: string
  icon?: ReactNode
  disabled?: boolean
  tone?: 'default' | 'danger'
}

export interface MorphActionButtonProps {
  state: string
  states: Record<string, MorphActionState>
  onAction: (state: string) => void
  layoutId: string
  className?: string
  disabled?: boolean
}

export function MorphActionButton({
  state,
  states,
  onAction,
  layoutId,
  className,
  disabled = false
}: MorphActionButtonProps) {
  const reducedMotion = useReducedMotion()
  const disabledMotion = reducedMotion === true || motionDisabled()
  const current = states[state] ?? { label: state }

  return (
    <m.button
      type="button"
      className={className}
      layout={!disabledMotion}
      layoutId={layoutId}
      transition={
        disabledMotion
          ? { duration: 0 }
          : { layout: { type: 'spring', stiffness: 420, damping: 34 } }
      }
      disabled={disabled || current.disabled}
      data-tone={current.tone ?? 'default'}
      data-morph-root="true"
      data-morph-state={state}
      aria-label={current.label}
      onClick={() => {
        if (!disabled && !current.disabled) onAction(state)
      }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span
          key={state}
          className="w1-morphaction-content"
          initial={disabledMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={disabledMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: DURATION.fast, ease: EASE_OUT }}
        >
          {current.icon}
          <span>{current.label}</span>
        </m.span>
      </AnimatePresence>
    </m.button>
  )
}
```

- [ ] **Step 4: Add minimal CSS**

```css
.w1-morphaction-content {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- src/renderer/src/components/motion/MorphActionButton.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 3: SpringAccordion 条件区域展开

**Files:**
- Create: `src/renderer/src/components/motion/SpringAccordion.tsx`
- Create: `src/renderer/src/components/motion/SpringAccordion.test.ts`
- Modify: `src/renderer/src/styles/sections/11-motion.css`

**Interfaces:**
- Produces: `SpringAccordion({ open, id, children, className }: SpringAccordionProps)`
- 调用方按钮继续负责 `aria-expanded`；组件输出带稳定 `id` 的 `role="region"`，供调用方 `aria-controls` 引用。

- [ ] **Step 1: Write failing tests**

```ts
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { SpringAccordion } from './SpringAccordion'

describe('SpringAccordion', () => {
  it('展开时输出稳定区域 id，内部文本更新不改变区域身份', () => {
    const html = renderToStaticMarkup(
      createElement(SpringAccordion, {
        open: true,
        id: 'repeat-params',
        children: createElement('input', { 'aria-label': '重复间隔天数' })
      })
    )
    expect(html).toContain('id="repeat-params"')
    expect(html).toContain('role="region"')
    expect(html).toContain('aria-label="重复间隔天数"')
  })

  it('关闭时不渲染条件内容', () => {
    vi.stubGlobal('window', { matchMedia: vi.fn(() => ({ matches: true })) })
    const html = renderToStaticMarkup(
      createElement(SpringAccordion, { open: false, id: 'repeat-params', children: '内容' })
    )
    expect(html).not.toContain('role="region"')
    vi.unstubAllGlobals()
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/renderer/src/components/motion/SpringAccordion.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement SpringAccordion**

```tsx
import { useId, type ReactNode } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { DURATION, EASE_OUT, motionDisabled } from '../../lib/motion'

export interface SpringAccordionProps {
  open: boolean
  id?: string
  children: ReactNode
  className?: string
  disabled?: boolean
  onOpenChange?: (open: boolean) => void
}

export function SpringAccordion({
  open,
  id,
  children,
  className,
  disabled
}: SpringAccordionProps) {
  const generatedId = useId()
  const regionId = id ?? `spring-accordion-${generatedId}`
  const reducedMotion = useReducedMotion()
  const disabledMotion = disabled === true || reducedMotion === true || motionDisabled()

  return (
    <m.div
      className={className}
      layout={!disabledMotion}
      transition={
        disabledMotion
          ? { duration: 0 }
          : { layout: { type: 'spring', stiffness: 360, damping: 34 } }
      }
    >
      <AnimatePresence initial={false}>
        {open ? (
          <m.div
            id={regionId}
            role="region"
            initial={disabledMotion ? false : { opacity: 0, scaleY: 0.96 }}
            animate={{ opacity: 1, scaleY: 1 }}
            exit={disabledMotion ? undefined : { opacity: 0, scaleY: 0.98 }}
            transition={
              disabledMotion
                ? { duration: 0 }
                : {
                    opacity: { duration: DURATION.fast },
                    scaleY: { duration: DURATION.ui, ease: EASE_OUT }
                  }
            }
            style={{ transformOrigin: 'top' }}
          >
            {children}
          </m.div>
        ) : null}
      </AnimatePresence>
    </m.div>
  )
}
```

- [ ] **Step 4: Add CSS that does not clip existing focus treatments**

```css
.w1-spring-accordion {
  min-width: 0;
  transform-origin: top;
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- src/renderer/src/components/motion/SpringAccordion.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 4: AnimatedTabs 与键盘方向模型

**Files:**
- Create: `src/renderer/src/lib/animated-tabs.ts`
- Create: `src/renderer/src/lib/animated-tabs.test.ts`
- Create: `src/renderer/src/components/motion/AnimatedTabs.tsx`
- Create: `src/renderer/src/components/motion/AnimatedTabs.test.ts`
- Modify: `src/renderer/src/styles/sections/11-motion.css`

**Interfaces:**
- Produces: `nextTabIndex(current: number, count: number, key: string, disabled: boolean[]): number`
- Produces: `AnimatedTabs({ items, value, onChange, layoutId, className, children }: AnimatedTabsProps)`
- `items` 为 `Array<{ id: string; label: string; count?: number; disabled?: boolean }>`。

- [ ] **Step 1: Write failing keyboard-direction tests**

```ts
import { describe, expect, it } from 'vitest'
import { nextTabIndex } from './animated-tabs'

describe('animated tabs keyboard model', () => {
  it('左右键循环并跳过禁用项', () => {
    expect(nextTabIndex(0, 4, 'ArrowRight', [false, true, false, false])).toBe(2)
    expect(nextTabIndex(2, 4, 'ArrowLeft', [false, true, false, false])).toBe(0)
    expect(nextTabIndex(3, 4, 'ArrowRight', [false, true, false, false])).toBe(0)
  })

  it('Home/End 跳到首尾可用项，未知键保持当前位置', () => {
    expect(nextTabIndex(2, 4, 'Home', [false, false, false, false])).toBe(0)
    expect(nextTabIndex(1, 4, 'End', [false, false, false, false])).toBe(3)
    expect(nextTabIndex(1, 4, 'Enter', [false, false, false, false])).toBe(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/renderer/src/lib/animated-tabs.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement keyboard helper**

```ts
export function nextTabIndex(
  current: number,
  count: number,
  key: string,
  disabled: boolean[]
): number {
  if (count <= 0) return 0
  if (key === 'Home') {
    const first = disabled.findIndex((item) => !item)
    return first === -1 ? current : first
  }
  if (key === 'End') {
    for (let index = count - 1; index >= 0; index -= 1) {
      if (!disabled[index]) return index
    }
    return current
  }
  const step = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0
  if (step === 0) return current
  for (let offset = 1; offset <= count; offset += 1) {
    const index = (current + step * offset + count * count) % count
    if (!disabled[index]) return index
  }
  return current
}
```

- [ ] **Step 4: Write failing component test**

```ts
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AnimatedTabs } from './AnimatedTabs'

describe('AnimatedTabs', () => {
  it('输出 tablist/tab/tabpanel、选中态与计数', () => {
    const html = renderToStaticMarkup(
      createElement(AnimatedTabs, {
        items: [
          { id: 'edit', label: '编辑' },
          { id: 'preview', label: '预览', count: 3 }
        ],
        value: 'preview',
        onChange: vi.fn(),
        layoutId: 'note-mode',
        children: createElement('p', null, '内容')
      })
    )
    expect(html).toContain('role="tablist"')
    expect(html).toContain('role="tabpanel"')
    expect(html).toContain('aria-selected="true"')
    expect(html).toContain('预览')
    expect(html).toContain('>3<')
  })
})
```

- [ ] **Step 5: Implement AnimatedTabs**

```tsx
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { AnimatePresence, m, useReducedMotion } from 'motion/react'
import { nextTabIndex } from '../../lib/animated-tabs'
import {
  DURATION,
  EASE_OUT,
  directionContentVariants,
  directionFromIndex,
  motionDisabled
} from '../../lib/motion'
import { RollingNumber } from '../RollingNumber'

export interface AnimatedTabItem {
  id: string
  label: string
  count?: number
  disabled?: boolean
}

export interface AnimatedTabsProps {
  items: AnimatedTabItem[]
  value: string
  onChange: (id: string) => void
  layoutId: string
  className?: string
  listClassName?: string
  tablistExtra?: ReactNode
  children?: ReactNode
}

export function AnimatedTabs({
  items,
  value,
  onChange,
  layoutId,
  className,
  listClassName,
  tablistExtra,
  children
}: AnimatedTabsProps) {
  const baseId = useId()
  const reducedMotion = useReducedMotion()
  const disabledMotion = reducedMotion === true || motionDisabled()
  const currentIndex = Math.max(0, items.findIndex((item) => item.id === value))
  const previousIndex = useRef(currentIndex)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const direction = directionFromIndex(previousIndex.current, currentIndex)

  useEffect(() => {
    previousIndex.current = currentIndex
  }, [currentIndex])

  const select = (index: number) => {
    const item = items[index]
    if (!item || item.disabled || item.id === value) return
    onChange(item.id)
  }

  return (
    <div className={className}>
      <div
        className={`w1-animatedtabslist${listClassName ? ` ${listClassName}` : ''}`}
        role="tablist"
        aria-orientation="horizontal"
      >
        {items.map((item, index) => {
          const selected = item.id === value
          return (
            <button
              key={item.id}
              ref={(node) => {
                tabRefs.current[index] = node
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-controls={`${baseId}-panel`}
              aria-selected={selected}
              disabled={item.disabled}
              tabIndex={selected ? 0 : -1}
              className={`w1-animatedtab${selected ? ' on' : ''}`}
              onClick={() => select(index)}
              onKeyDown={(event) => {
                const next = nextTabIndex(
                  index,
                  items.length,
                  event.key,
                  items.map((entry) => entry.disabled === true)
                )
                if (next === index) return
                event.preventDefault()
                select(next)
                tabRefs.current[next]?.focus()
              }}
            >
              {selected ? (
                <m.span
                  className="w1-animatedtabindicator"
                  layoutId={disabledMotion ? undefined : layoutId}
                  transition={
                    disabledMotion
                      ? { duration: 0 }
                      : { layout: { type: 'spring', stiffness: 460, damping: 38 } }
                  }
                />
              ) : null}
              <span>{item.label}</span>
              {item.count === undefined ? null : (
                <b className="w1-animatedtabcount">
                  <RollingNumber value={item.count} />
                </b>
              )}
            </button>
          )
        })}
        {tablistExtra}
      </div>
      {children ? (
        <div
          className="w1-animatedtabpanel"
          role="tabpanel"
          id={`${baseId}-panel`}
          aria-labelledby={`${baseId}-tab-${value}`}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <m.div
              key={value}
              variants={directionContentVariants(direction, 18)}
              initial={disabledMotion ? false : 'initial'}
              animate="animate"
              exit={disabledMotion ? undefined : 'exit'}
              transition={{ duration: DURATION.ui, ease: EASE_OUT }}
            >
              {children}
            </m.div>
          </AnimatePresence>
        </div>
      ) : null}
    </div>
  )
}
```

- [ ] **Step 6: Add tab CSS**

```css
.w1-animatedtabslist {
  display: flex;
  align-items: center;
  gap: 4px;
}

.w1-animatedtab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  isolation: isolate;
}

.w1-animatedtabindicator {
  position: absolute;
  inset: 0;
  z-index: -1;
  border: 1px solid rgb(var(--ac-rgb) / 0.42);
  background: rgb(var(--ac-rgb) / 0.12);
}

.w1-animatedtabcount {
  font-variant-numeric: tabular-nums;
}

.w1-animatedtabpanel {
  min-width: 0;
}
```

- [ ] **Step 7: Run tests and typecheck**

Run: `npm test -- src/renderer/src/lib/animated-tabs.test.ts src/renderer/src/components/motion/AnimatedTabs.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 5: SpringLayout 低频弹簧布局

**Files:**
- Create: `src/renderer/src/lib/spring-layout.ts`
- Create: `src/renderer/src/lib/spring-layout.test.ts`
- Create: `src/renderer/src/components/motion/SpringLayout.tsx`
- Create: `src/renderer/src/components/motion/SpringLayout.test.ts`

**Interfaces:**
- Produces: `springLayoutTransition(disabled: boolean, spring?: SpringConfig): Transition`
- Produces: `SpringLayout(props: SpringLayoutProps)`，透传 `HTMLMotionProps<'div'>`，但禁止调用方覆盖 `layout` 与 `transition.layout`。

- [ ] **Step 1: Write failing transition test**

```ts
import { describe, expect, it } from 'vitest'
import { springLayoutTransition } from './spring-layout'

describe('spring layout transition', () => {
  it('减少动效时归零，正常时使用可配置弹簧', () => {
    expect(springLayoutTransition(true)).toEqual({ duration: 0 })
    expect(springLayoutTransition(false, { stiffness: 200, damping: 20 })).toEqual({
      type: 'spring',
      stiffness: 200,
      damping: 20
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/renderer/src/lib/spring-layout.test.ts`
Expected: FAIL with module not found.

- [ ] **Step 3: Implement helper and component**

```ts
import type { Transition } from 'motion/react'

export interface SpringConfig {
  stiffness?: number
  damping?: number
}

export function springLayoutTransition(disabled: boolean, spring?: SpringConfig): Transition {
  if (disabled) return { duration: 0 }
  return {
    type: 'spring',
    stiffness: spring?.stiffness ?? 280,
    damping: spring?.damping ?? 30
  }
}
```

```tsx
import type { HTMLMotionProps } from 'motion/react'
import { m, useReducedMotion } from 'motion/react'
import { motionDisabled } from '../../lib/motion'
import { springLayoutTransition, type SpringConfig } from '../../lib/spring-layout'

export interface SpringLayoutProps extends Omit<HTMLMotionProps<'div'>, 'layout' | 'transition'> {
  layoutId?: string
  spring?: SpringConfig
  transition?: HTMLMotionProps<'div'>['transition']
}

export function SpringLayout({
  layoutId,
  spring,
  transition,
  children,
  ...props
}: SpringLayoutProps) {
  const reducedMotion = useReducedMotion()
  const disabled = reducedMotion === true || motionDisabled()
  return (
    <m.div
      {...props}
      layout={!disabled}
      layoutId={layoutId}
      transition={{
        ...transition,
        layout: springLayoutTransition(disabled, spring)
      }}
    >
      {children}
    </m.div>
  )
}
```

- [ ] **Step 4: Add SSR test**

```ts
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SpringLayout } from './SpringLayout'

describe('SpringLayout', () => {
  it('保留调用方类名、id 与内容', () => {
    const html = renderToStaticMarkup(
      createElement(SpringLayout, { id: 'sheet', className: 'wide', children: '设置' })
    )
    expect(html).toContain('id="sheet"')
    expect(html).toContain('class="wide"')
    expect(html).toContain('设置')
  })
})
```

- [ ] **Step 5: Run tests and typecheck**

Run: `npm test -- src/renderer/src/lib/spring-layout.test.ts src/renderer/src/components/motion/SpringLayout.test.ts && npm run typecheck`
Expected: PASS.

---

### Task 6: 任务域三项接入

**Files:**
- Modify: `src/renderer/src/components/tasks/PlanningPanel.tsx:89-140`
- Modify: `src/renderer/src/components/tasks/InboxTriageSheet.tsx:277-288,363-378`
- Modify: `src/renderer/src/components/tasks/TaskEditor.tsx:293-363`
- Modify: `scripts/smoke.cjs:1227-1242,7036-7053`

**Interfaces:**
- Consumes: `SpringLayout`、`MorphActionButton`、`SpringAccordion`。
- Produces: 计划任务跨列共享 `layoutId={`planning-task-${task.id}`}`；整理删除状态 `delete | confirm`；重复参数区域 id `task-repeat-params`。

- [ ] **Step 1: Add failing smoke assertions for existing contracts**

在 `scripts/smoke.cjs` 的计划面板断言后加入：

```js
check(
  '计划跨列后任务 id 不重复且两侧总数守恒',
  all('.w1-planrowitem').filter((row) => row.dataset.taskId).length ===
    new Set(all('.w1-planrowitem').map((row) => row.dataset.taskId)).size
)
```

在整理删除二次确认断言后加入：

```js
check(
  '整理删除确认使用同一按钮节点',
  one('.w1-triageactions .w1-tododelete')?.getAttribute('data-morph-state') === 'confirm'
)
```

- [ ] **Step 2: Run smoke to verify new assertions fail**

Run: `npm run smoke`
Expected: FAIL on missing `data-task-id` / `data-morph-state`。

- [ ] **Step 3: Integrate PlanningPanel with shared layout**

导入 `LayoutGroup` 与 `SpringLayout`，用 `<LayoutGroup>` 包住 `.w1-plancols`，两列行替换为：

```tsx
<SpringLayout
  key={task.id}
  layoutId={`planning-task-${task.id}`}
  data-task-id={task.id}
  className="w1-planrowitem"
>
  <button type="button" className="w1-planrow" onClick={() => onPlan(task.id)}>
    <span className="w1-planrowtitle">{task.title}</span>
    <span className="w1-planmeta">
      {task.estimateMinutes ? formatMinutes(task.estimateMinutes) : '未估时'}
    </span>
  </button>
</SpringLayout>
```

右侧同样使用 `layoutId={`planning-task-${task.id}`}`、`className="w1-planrowitem"`，内部 button 使用 `className="w1-planrow on"` 与 `onUnplan`。在 `10-overlays.css` 增加 `.w1-planrowitem { min-width: 0; }` 与 `.w1-planrowitem .w1-planrow { width: 100%; }`，保留原生 button 语义。不得改变 `planned/unplanned` 派生规则。

- [ ] **Step 4: Integrate InboxTriageSheet delete morph**

保留 `requestDelete`、4 秒定时器与 `onBlur` 逻辑，将删除 button 替换为：

```tsx
<MorphActionButton
  className={`w1-tododelete${confirmingDelete ? ' confirming' : ''}`}
  state={confirmingDelete ? 'confirm' : 'delete'}
  states={{
    delete: { label: '删除' },
    confirm: { label: '再次点击确认删除', tone: 'danger' }
  }}
  layoutId="triage-delete-action"
  disabled={disabled}
  onAction={requestDelete}
/>
```

`MorphActionButton` 自带 `data-morph-state` 与 `data-morph-root`，供冒烟断言；外层 `inert` 与原有 `disabled` 门控全部保留，不得绕过现有锁。

- [ ] **Step 5: Integrate TaskEditor repeat accordion**

把 `repeatKind === 'every'` 与 `repeatKind === 'monthlyNth'` 两个条件块合并到一个 `SpringAccordion`：

```tsx
<SpringAccordion
  open={repeatKind === 'every' || repeatKind === 'monthlyNth'}
  id="task-repeat-params"
>
  {repeatKind === 'every' ? (
    <div className="w1-todorepeatparams">{/* 保留原 input 与 onChange */}</div>
  ) : null}
  {repeatKind === 'monthlyNth' ? (
    <>{/* 保留原两组按钮与状态更新 */}</>
  ) : null}
</SpringAccordion>
```

重复规则按钮增加 `aria-controls="task-repeat-params"` 与 `aria-expanded={repeatKind === option.kind && option.kind !== null}`。`repeatValue` 的“下次”预览保持原位置与规则。

- [ ] **Step 6: Run targeted smoke and typecheck**

Run: `npm run typecheck && npm run smoke`
Expected: PASS；计划任务无重复 id，删除确认仍为 4 秒两段确认，重复参数展开后输入可用。

---

### Task 7: Agent 域四项接入

**Files:**
- Modify: `src/shared/ipc/mcp.ts:1-5`
- Modify: `src/main/mcp/permissions.ts:32,46,119`
- Modify: `src/renderer/src/components/agent/ToolCardRow.tsx:32-51`
- Modify: `src/renderer/src/components/agent/QuestionCard.tsx:125-161`
- Modify: `src/renderer/src/components/agent/McpApprovalCard.tsx:19-80`
- Modify: `src/renderer/src/components/agent/Composer.tsx:458-478`
- Modify: `scripts/smoke.cjs:2378-2390,2738-2821,3137-3142`

**Interfaces:**
- Produces: `MCP_PERMISSION_TIMEOUT_MS = 60_000`，main 与 renderer 共用。
- Produces: MCP 卡 `expiresAt = useState(() => Date.now() + MCP_PERMISSION_TIMEOUT_MS)[0]`。
- Produces: Composer 动作状态 `send | stop | stopping`。

- [ ] **Step 1: Add failing unit test for shared timeout constant**

```ts
import { describe, expect, it } from 'vitest'
import { MCP_PERMISSION_TIMEOUT_MS } from './mcp'

describe('MCP permission timeout', () => {
  it('主进程与渲染层共享 60 秒默认值', () => {
    expect(MCP_PERMISSION_TIMEOUT_MS).toBe(60000)
  })
})
```

保存为 `src/shared/ipc/mcp.test.ts`。

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/shared/ipc/mcp.test.ts`
Expected: FAIL with export not found。

- [ ] **Step 3: Extract shared constant without changing request shape**

```ts
export const MCP_PERMISSION_TIMEOUT_MS = 60_000
```

`main/mcp/permissions.ts` 删除本地 `DEFAULT_TIMEOUT`，导入共享常量并用于构造函数默认值。不得给 `McpPermissionRequest` 加字段。

- [ ] **Step 4: Integrate ToolCardRow Diff accordion**

```tsx
<button
  type="button"
  className="w1-tooldiff"
  aria-expanded={open}
  aria-controls={`tool-diff-${tool.id}`}
  onClick={() => setOpen((value) => !value)}
>
  {open ? '收起改动' : '查看改动'}
</button>
```

```tsx
<SpringAccordion open={open && hasDiff} id={`tool-diff-${tool.id}`}>
  {tool.diffs?.length ? <FileDiffView diffs={tool.diffs} maxHeight={300} /> : null}
</SpringAccordion>
```

若 `ToolCall` 无稳定 `id`，使用现有 `tool-${index}` 作为组件实例内稳定键，不新增数据字段。

- [ ] **Step 5: Integrate QuestionCard other input**

将 `otherOn[index] ? <input ... /> : null` 包入：

```tsx
<SpringAccordion
  open={otherOn[index] === true}
  id={`question-other-${index}`}
>
  <input
    className="w1-qotherinput"
    type="text"
    value={otherText[index] ?? ''}
    maxLength={2000}
    placeholder="输入自定义答案"
    aria-label={`${question.question} · 其它答案`}
    autoFocus
    onChange={/* 保留原 setOtherText */}
    onFocus={/* 保留原 setOtherOn / setSelected */}
  />
</SpringAccordion>
```

“其它”单选框增加 `aria-controls={`question-other-${index}`}` 与 `aria-expanded={otherOn[index] === true}`。不得改变 `answers` 合并规则。

- [ ] **Step 6: Integrate MCP DeadlineRing**

```tsx
const [expiresAt] = useState(() => Date.now() + MCP_PERMISSION_TIMEOUT_MS)
```

在 `.w1-ph` 的 `<time>` 后加入：

```tsx
<DeadlineRing
  expiresAt={expiresAt}
  totalMs={MCP_PERMISSION_TIMEOUT_MS}
  warningMs={10000}
/>
```

保留原“60 秒无操作按拒绝处理”说明与所有审批按钮。

- [ ] **Step 7: Integrate Composer send/stop morph**

```tsx
<MorphActionButton
  className={typing ? 'w1-stop' : 'w1-send'}
  state={typing ? (stopping ? 'stopping' : 'stop') : 'send'}
  states={{
    send: { label: '发送', icon: <SendIcon width={12} height={12} /> },
    stop: { label: '停止', tone: 'danger' },
    stopping: { label: '停止中', disabled: true }
  }}
  layoutId="composer-action"
  disabled={typing ? !runId || stopping : !draft.trim() || blocked}
  onAction={(state) => {
    if (state === 'stop') onStop()
    else if (state === 'send') submit()
  }}
/>
```

发送态 disabled 仍由 `!draft.trim() || typing || blocked` 决定；为 `MorphActionButton` 增加可选 `disabled` prop 并透传。停止态继续使用 `!runId || stopping`，不得自动发送或自动重试。

- [ ] **Step 8: Add smoke assertions**

在 Diff 展开断言后检查 `aria-controls` 对应区域存在；在 MCP 卡出现时检查：

```js
const mcpDeadline = one('.w1-mcpapprove .w1-deadlinering')
const mcpExpiresAt = Number(mcpDeadline?.dataset.expiresAt)
check(
  'MCP 审批超时环与共享 60 秒窗口一致',
  Number.isFinite(mcpExpiresAt) && Math.abs(mcpExpiresAt - Date.now() - 60000) < 2000
)
```

将 Composer 停止断言扩展为按钮节点在 `send → stop → stopping` 间复用：

```js
check(
  'Composer 发送停止按钮保持同一节点',
  one('.w1-icright .w1-send, .w1-icright .w1-stop')?.getAttribute('data-morph-root') === 'true'
)
```

- [ ] **Step 9: Run targeted tests, typecheck and smoke**

Run: `npm test -- src/shared/ipc/mcp.test.ts src/main/mcp/permissions.test.ts && npm run typecheck && npm run smoke`
Expected: PASS；Diff 可展开/收起，其它输入可用，超时环存在，Composer 不重复节点且停止锁不变。

---

### Task 8: 笔记编辑/预览与双链 pending 反馈

**Files:**
- Modify: `src/renderer/src/components/NoteDetail.tsx:63-74,133-170,249-349`
- Modify: `src/renderer/src/styles/sections/10-overlays.css`
- Modify: `scripts/smoke.cjs:5965-6022`

**Interfaces:**
- Consumes: `AnimatedTabs`。
- Produces: `suggestPending: boolean`，仅在 120ms 防抖窗口与请求期间为 `true`。
- Produces: 笔记模式 tab id `note-detail-mode`，编辑/预览内容按方向进退场。

- [ ] **Step 1: Add failing smoke assertions**

在笔记预览切换后加入：

```js
check(
  '笔记编辑预览使用 tab 语义',
  one('.w1-notedetail [role="tab"][aria-selected="true"]')?.textContent?.includes('预览') === true
)
```

在输入 `[[` 后、补全结果返回前加入：

```js
check('双链补全等待中有 pending 反馈', !!one('.w1-nlsuggestpending'))
```

- [ ] **Step 2: Run smoke to verify assertions fail**

Run: `npm run smoke`
Expected: FAIL on missing tab semantics / pending node。

- [ ] **Step 3: Add pending state without changing debounce semantics**

```tsx
const [suggestPending, setSuggestPending] = useState(false)
```

`closeSuggestions()` 增加 `setSuggestPending(false)`；`syncTrigger()` 设置 timer 前 `setSuggestPending(true)`，在 `.then` / `.catch` 更新结果时 `setSuggestPending(false)`。旧序号返回时仍不得清掉新请求的 pending，因此仅在 `seq === suggestSeq.current` 分支更新。

- [ ] **Step 4: Replace mode toggle with AnimatedTabs**

```tsx
<AnimatedTabs
  className="w1-nlmodes"
  listClassName="w1-nlmodeslist"
  items={[
    { id: 'edit', label: '编辑' },
    { id: 'preview', label: '预览' }
  ]}
  value={mode}
  layoutId="note-detail-mode"
  onChange={(next) => {
    if (next === 'preview') closeSuggestions()
    setMode(next as 'edit' | 'preview')
  }}
>
  {mode === 'edit' ? (
    <textarea
      ref={textRef}
      className="w1-noteinput w1-notedetail-text"
      value={text}
      rows={8}
      maxLength={4000}
      aria-label="笔记正文"
      onChange={/* 保留原 onChange */}
      onKeyDown={/* 保留原 onKeyDown */}
    />
  ) : (
    <div className="w1-npreview" role="region" aria-label="笔记预览">
      <AgentMarkdown text={text} noteLinks={noteLinks} />
    </div>
  )}
</AnimatedTabs>
```

保留 `modeRef` 的焦点回归逻辑、dirty 提示与 `save()`。不得因 tab 切换清空 `text/tag`。在 `10-overlays.css` 增加 `.w1-nlmodeslist { display: flex; justify-content: flex-end; margin-bottom: 8px; }`，并让 `.w1-nlmodes .w1-animatedtab` 复用原 `.w1-nlpreviewbtn` 的尺寸与焦点样式。

- [ ] **Step 5: Add pending and suggestion presence animation**

```tsx
<AnimatePresence initial={false}>
  {suggestPending ? (
    <m.div
      key="pending"
      className="w1-nlsuggestpending"
      role="status"
      initial={{ opacity: 0, y: -3 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: DURATION.fast }}
    >
      正在查找链接笔记…
    </m.div>
  ) : null}
</AnimatePresence>
```

建议列表继续使用原 `role="listbox"` 与键盘逻辑，不改成 tabs；`AnimatedTabs` 只负责编辑/预览模式。

- [ ] **Step 6: Run typecheck and smoke**

Run: `npm run typecheck && npm run smoke`
Expected: PASS；草稿保留、预览 Markdown/双链不变、pending 不卡 caret 或 IME。

---

### Task 9: 设置、能力中心与舰队三项接入

**Files:**
- Modify: `src/renderer/src/components/SettingsSheet.tsx:210-220`
- Modify: `src/renderer/src/components/capability/CapabilityPanel.tsx:394-486`
- Modify: `src/renderer/src/components/FleetSheet.tsx:363-386`
- Modify: `scripts/smoke.cjs:3306-3354,3871-3879`

**Interfaces:**
- Consumes: `SpringLayout`、`AnimatedTabs`。
- Produces: 设置面板 `layoutId="settings-sheet"`；能力中心 `layoutId="capability-tab-active"`；舰队 `layoutId="fleet-filter-active"`。

- [ ] **Step 1: Add failing smoke assertions**

设置页能力中心切换后检查宽度仍为 1040、普通页为 820，且 `document.documentElement.scrollWidth <= innerWidth`；能力中心检查五个 `role="tab"` 与一个 `role="tabpanel"`；舰队检查筛选 `role="tab"` 的计数文本与 `counts` 一致。

- [ ] **Step 2: Run smoke to verify assertions fail**

Run: `npm run smoke`
Expected: FAIL on missing shared tab semantics / layout hook。

- [ ] **Step 3: Replace SettingsSheet sheet motion node with SpringLayout**

保留现有 `initial/animate/exit/transition/onKeyDown/ref`，只把节点类型从 `m.div` 改为 `SpringLayout`：

```tsx
<SpringLayout
  ref={boxRef}
  layoutId="settings-sheet"
  className={`w1-settings-sheet${settingsTab === 'capability' ? ' wide' : ''}`}
  role="dialog"
  aria-modal="true"
  aria-label="设置"
  tabIndex={-1}
  initial={{ opacity: 0, transform: 'translateY(12px) scale(0.99)' }}
  animate={{ opacity: 1, transform: 'translateY(0px) scale(1)' }}
  exit={{ opacity: 0, transform: 'translateY(8px)' }}
  transition={{ duration: DURATION.modal, ease: EASE_OUT }}
  onKeyDown={/* 保留原处理 */}
>
```

`SpringLayout` 内部通过 `transition.layout` 单独使用弹簧，现有入场/退场时长不变。

- [ ] **Step 4: Replace CapabilityPanel tabs**

```tsx
<AnimatedTabs
  className="w1-capnavwrap"
  listClassName="w1-capnav"
  tablistExtra={
    <>
      <span className="w1-capscope">应用私有 · 不写全局配置</span>
      <button type="button" className="w1-capmini" disabled={checkBusy} onClick={checkNow}>
        {checkBusy ? '检查中…' : '检查更新'}
      </button>
    </>
  }
  items={TABS.map(([id, label]) => ({ id, label }))}
  value={tab}
  layoutId="capability-tab-active"
  onChange={(id) => setTab(id as PanelTab)}
>
  {tab === 'plugins' ? <PluginsTab {...原 props} /> : null}
  {tab === 'skills' ? <SkillsTab {...原 props} /> : null}
  {tab === 'mcp' ? <McpTab {...原 props} /> : null}
  {tab === 'native' ? <NativeToolsTab {...原 props} /> : null}
  {tab === 'recommend' ? <RecommendationsTab {...原 props} /> : null}
</AnimatedTabs>
```

`.w1-capscope` 与“检查更新”按钮保留在 tablist 右侧，不放进 `AnimatedTabs` 的 `items`，避免被当成页签。各 Tab 的数据加载、状态与 auto-animate 不变。

- [ ] **Step 5: Replace FleetSheet filters**

```tsx
<AnimatedTabs
  className="w1-fleetfilterwrap"
  listClassName="w1-fleetfilters"
  tablistExtra={
    <>
      <span className="w1-fleetspacer" />
      <button type="button" className="w1-fleetnew" onClick={() => launch('claude')}>
        <PlusIcon width={9} height={9} />
        Claude
      </button>
      <button type="button" className="w1-fleetnew" onClick={() => launch('codex')}>
        <PlusIcon width={9} height={9} />
        Codex
      </button>
    </>
  }
  items={FILTERS.map((item) => ({
    id: item.id,
    label: item.label,
    count: counts[item.id]
  }))}
  value={filter}
  layoutId="fleet-filter-active"
  onChange={(id) => setFilter(id as FleetFilter)}
/>
```

舰队新建按钮与 spacer 保留在 filters 行右侧；会话列表仍由原 auto-animate 管理，不添加逐项 `layout`。

- [ ] **Step 6: Run typecheck and smoke**

Run: `npm run typecheck && npm run smoke`
Expected: PASS；设置宽度过渡居中且 1180 无溢出，能力中心五页签状态保留，舰队计数与筛选一致。

---

### Task 10: 版本、文档、完整回归与独立审查

**Files:**
- Modify: `package.json:3`
- Modify: `package-lock.json` 根版本字段
- Modify: `CHANGELOG.md`
- Modify: `docs/status.md:5,127-153`
- Modify: `AGENTS.md`
- Modify: `docs/superpowers/specs/2026-10-23-workstation-design.md`
- Modify: `docs/superpowers/specs/2026-11-28-motion-primitives-design.md`

**Interfaces:**
- Produces: v0.95.0 版本号、状态快照、变更日志与最终验证结论。
- Preserves: 所有 v0.94.0 及更早动效说明与实现。

- [ ] **Step 1: Bump version without installing dependencies**

将 `package.json` 的 `version` 改为 `0.95.0`，同步 `package-lock.json` 根 `version` 与 `packages[""].version`。不得升级 Motion 或新增依赖。

- [ ] **Step 2: Update changelog and status**

`CHANGELOG.md` 新增 `0.95.0`：5 个共享原语、12 个接入点、原有动效全部保留、无 DB/preload 变更。`docs/status.md` 顶部版本改为 v0.95.0，外观动效章节新增本轮条目，验证章节记录最终真实结果。

- [ ] **Step 3: Update project instructions and design references**

`AGENTS.md` 增加原语目录、复用规则与“不得删除既有动效”约束；主设计文档增加 v0.95 动效架构摘要；设计文档状态改为“已实现并通过完整回归”。

- [ ] **Step 4: Run static checks and unit tests**

Run:

```bash
npm run typecheck
npm run check
npm test
```

Expected: 全部通过；Biome 0 错误（允许既有 info），无失败测试。

- [ ] **Step 5: Run real Electron regression**

Run:

```bash
npm run smoke
npm run verify
npm run perf
```

Expected: smoke 0 失败、0 渲染进程控制台错误；verify 250/250（主题分支差异按既有规则）；perf `jank=0`、长任务 0、视图切换与任务勾选无回归。

- [ ] **Step 6: Run independent review**

使用 `superpowers:requesting-code-review` 对完整 diff 做独立审查，重点检查：旧动效是否被覆盖、Motion 节点是否重复、`popLayout` 自定义组件 ref、MCP 超时是否与后端同源、减少动效是否彻底、1180 是否溢出、smoke 是否误用透明窗口时序。

- [ ] **Step 7: Fix review findings and rerun affected verification**

Critical/Important 必须修复并重跑对应测试；Minor 记录理由。若改 CSS 或共享原语，重跑 `npm run typecheck`、`npm test`、`npm run smoke` 与 `npm run perf`。

- [ ] **Step 8: Final status confirmation**

确认 `git status` 仅包含本会话预期文件；不执行 `git commit` 或 `git push`，除非用户另行明确要求。

---

## Self-Review Coverage

- 5 个原语：Task 1–5 全覆盖。
- 12 个接入点：Task 6（3）、Task 7（4）、Task 8（2）、Task 9（3）全覆盖。
- 原有动效保留：Global Constraints、Task 10 审查项全覆盖。
- reduced-motion / motion-off：每个原语实现与 Task 10 审查全覆盖。
- 无 DB / IPC 形状变更：Task 7 只抽取共享常量，不修改请求结构。
- 性能与 1180 布局：Task 9 冒烟与 Task 10 perf/verify 全覆盖。
- 文档与版本：Task 10 全覆盖。

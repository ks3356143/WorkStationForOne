import { act, createElement, type ReactElement } from 'react'
import { m } from 'motion/react'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanningPanel } from './PlanningPanel'

class FakeElement {
  inert = false
  parentElement: FakeElement | null = null
  children: FakeElement[] = []
  focus = vi.fn()
  querySelectorAll = vi.fn(() => [] as FakeElement[])
  closest = vi.fn(() => null)

  append(...children: FakeElement[]) {
    for (const child of children) {
      child.parentElement = this
      this.children.push(child)
    }
  }
}

const noop = () => {}
let renderer: ReactTestRenderer | undefined
let activeElement: FakeElement
let dialog: FakeElement
let closeButton: FakeElement
let first: FakeElement
let last: FakeElement
let keydown: ((event: KeyboardEvent) => void) | undefined
let body: FakeElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('HTMLElement', FakeElement)
  activeElement = new FakeElement()
  first = new FakeElement()
  last = new FakeElement()
  dialog = new FakeElement()
  closeButton = new FakeElement()
  body = new FakeElement()
  const root = new FakeElement()
  const before = new FakeElement()
  const after = new FakeElement()
  const backdrop = new FakeElement()
  body.append(new FakeElement(), root, new FakeElement())
  root.append(before, backdrop, after)
  backdrop.append(dialog)
  dialog.querySelectorAll.mockReturnValue([first, last])
  vi.stubGlobal('document', {
    get activeElement() {
      return activeElement
    },
    body,
    querySelector: () => null
  })
  vi.stubGlobal('window', {
    addEventListener: (_type: string, listener: (event: KeyboardEvent) => void) => {
      keydown = listener
    },
    removeEventListener: vi.fn(),
    matchMedia: () => ({ matches: false, addEventListener: noop, removeEventListener: noop })
  })
})

afterEach(() => {
  act(() => renderer?.unmount())
  renderer = undefined
  vi.unstubAllGlobals()
})

function mount(onClose = vi.fn()) {
  act(() => {
    renderer = create(
      createElement(PlanningPanel, {
        tasks: [],
        today: '2026-11-29',
        nowMinutes: 600,
        onPlan: noop,
        onUnplan: noop,
        onClose
      }),
      {
        createNodeMock: (element: ReactElement) => {
          const props = element.props as Record<string, unknown>
          if (props.className === 'w1-modal w1-plan') return dialog
          if (props['aria-label'] === '关闭') return closeButton
          return null
        }
      }
    )
  })
  return onClose
}

function tabEvent(shiftKey: boolean) {
  return {
    key: 'Tab',
    shiftKey,
    currentTarget: dialog,
    preventDefault: vi.fn()
  }
}

describe('PlanningPanel 对话框键盘边界', () => {
  it('打开时聚焦关闭按钮，并把背景设为 inert，卸载后恢复', () => {
    mount()
    expect(closeButton.focus).toHaveBeenCalledOnce()
    expect(body.children[0]?.inert).toBe(true)
    expect(body.children[2]?.inert).toBe(true)
    expect(dialog.parentElement?.parentElement?.children[0]?.inert).toBe(true)
    expect(dialog.parentElement?.parentElement?.children[2]?.inert).toBe(true)
    expect(dialog.inert).toBe(false)
    act(() => renderer?.unmount())
    renderer = undefined
    expect(body.children[0]?.inert).toBe(false)
    expect(body.children[2]?.inert).toBe(false)
    expect(dialog.parentElement?.parentElement?.children[0]?.inert).toBe(false)
    expect(dialog.parentElement?.parentElement?.children[2]?.inert).toBe(false)
  })

  it('关闭时先恢复背景可交互，再把焦点还给入口', () => {
    const trigger = body.children[0]
    if (!trigger) throw new Error('missing trigger fixture')
    const inertAtFocus: boolean[] = []
    trigger.focus.mockImplementation(() => inertAtFocus.push(trigger.inert))
    activeElement = trigger
    mount()
    act(() => renderer?.unmount())
    renderer = undefined
    expect(trigger.focus).toHaveBeenCalledOnce()
    expect(inertAtFocus).toEqual([false])
  })

  it('最后一个可聚焦元素 Tab 回到第一个', () => {
    mount()
    activeElement = last
    const panel = renderer?.root.findAllByType(m.div).find((node) => node.props.role === 'dialog')
    const event = tabEvent(false)
    act(() => panel?.props.onKeyDown(event))
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(first.focus).toHaveBeenCalledOnce()
  })

  it('第一个可聚焦元素 Shift+Tab 回到最后一个', () => {
    mount()
    activeElement = first
    const panel = renderer?.root.findAllByType(m.div).find((node) => node.props.role === 'dialog')
    const event = tabEvent(true)
    act(() => panel?.props.onKeyDown(event))
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(last.focus).toHaveBeenCalledOnce()
  })

  it('保留 Escape 关闭行为', () => {
    const onClose = mount()
    keydown?.({ key: 'Escape', isComposing: false, keyCode: 27 } as KeyboardEvent)
    expect(onClose).toHaveBeenCalledOnce()
  })
})

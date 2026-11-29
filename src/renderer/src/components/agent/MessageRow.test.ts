import agentDockSource from './AgentDock.tsx?raw'
import { act, createElement } from 'react'
import { create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChatMessage } from '../../types'
import { MessageRow } from './MessageRow'

const markdownRender = vi.hoisted(() => vi.fn())
vi.mock('./AgentMarkdown', () => ({
  AgentMarkdown: ({ text }: { text: string }) => {
    markdownRender(text)
    return null
  }
}))

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
  vi.stubGlobal('document', { querySelector: () => null })
  markdownRender.mockClear()
})
afterEach(() => vi.unstubAllGlobals())

describe('MessageRow streaming memo', () => {
  it('目标消息变化时不重渲染其它消息', () => {
    const first: ChatMessage = { id: 'a', role: 'assistant', text: '固定消息', time: '刚刚' }
    const second: ChatMessage = { id: 'b', role: 'assistant', text: '流式', time: '刚刚' }
    const stable = {
      onSaveNote: vi.fn(),
      onSaveTask: vi.fn(),
      onVerify: vi.fn(),
      onSaveExpert: vi.fn(),
      onFork: vi.fn(),
      onRetry: vi.fn()
    }
    const row = (message: ChatMessage) =>
      createElement(MessageRow, { key: message.id, message, agent: 'claude', ...stable })
    let renderer!: ReactTestRenderer
    act(() => {
      renderer = create(createElement('div', null, row(first), row(second)))
    })
    markdownRender.mockClear()
    act(() => {
      renderer.update(createElement('div', null, row(first), row({ ...second, text: '流式内容' })))
    })
    expect(markdownRender.mock.calls.map(([text]) => text)).toEqual(['流式内容'])
    act(() => renderer.unmount())
  })

  it('AgentDock 不在列表映射中创建动作闭包', () => {
    const source = agentDockSource
    for (const name of ['onSaveNote', 'onSaveTask', 'onSaveExpert', 'onFork', 'onRetry']) {
      expect(source).not.toContain(`${name}=>() =>`)
      expect(source).not.toContain(`${name}={\n`)
    }
  })
})

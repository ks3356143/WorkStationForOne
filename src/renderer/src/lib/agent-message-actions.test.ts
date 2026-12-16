import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '../types'
import {
  canCaptureReply,
  canEvolveExpert,
  latestAssistantMessageId,
  previousUserMessage
} from './agent-message-actions'

const message = (id: string, over: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role: 'assistant',
  text: '正文',
  time: '',
  ...over
})

describe('canCaptureReply', () => {
  it('助手、非错误、有正文才可存笔记或建任务', () => {
    expect(canCaptureReply(message('a'))).toBe(true)
    expect(canCaptureReply(message('a', { role: 'user' }))).toBe(false)
    expect(canCaptureReply(message('a', { error: true }))).toBe(false)
    expect(canCaptureReply(message('a', { text: '   ' }))).toBe(false)
  })

  it('导入的消息只要有正文仍可存（与提炼专家不同）', () => {
    expect(canCaptureReply(message('a', { imported: true }))).toBe(true)
  })
})

describe('canEvolveExpert', () => {
  const tools = [{ name: 'Write', meta: 'a.ts', status: 'done' }]

  it('还要求非导入且至少一个工具调用', () => {
    expect(canEvolveExpert(message('a', { tools }))).toBe(true)
    expect(canEvolveExpert(message('a'))).toBe(false)
    expect(canEvolveExpert(message('a', { tools: [] }))).toBe(false)
    expect(canEvolveExpert(message('a', { tools, imported: true }))).toBe(false)
    expect(canEvolveExpert(message('a', { tools, error: true }))).toBe(false)
    expect(canEvolveExpert(message('a', { tools, role: 'user' }))).toBe(false)
  })

  it('不检查正文（与存笔记的条件不同）', () => {
    expect(
      canEvolveExpert(message('a', { text: '', tools: [{ name: 'W', meta: '', status: '' }] }))
    ).toBe(true)
  })
})

describe('previousUserMessage', () => {
  const thread = [
    message('u1', { role: 'user', text: '第一问' }),
    message('a1'),
    message('u2', { role: 'user', text: '第二问' }),
    message('a2')
  ]

  it('取目标之前最近的一条用户消息', () => {
    expect(previousUserMessage(thread, 'a2')?.id).toBe('u2')
    expect(previousUserMessage(thread, 'a1')?.id).toBe('u1')
  })

  it('目标不存在或前面没有用户消息时返回 undefined', () => {
    expect(previousUserMessage(thread, 'missing')).toBeUndefined()
    expect(previousUserMessage(thread, 'u1')).toBeUndefined()
    expect(previousUserMessage([], 'a1')).toBeUndefined()
  })
})

describe('latestAssistantMessageId', () => {
  it('从后往前找第一条非导入的助手消息', () => {
    const thread = [message('a1'), message('u1', { role: 'user' }), message('a2')]
    expect(latestAssistantMessageId(thread)).toBe('a2')
  })

  it('跳过导入的助手消息', () => {
    const thread = [message('a1'), message('a2', { imported: true })]
    expect(latestAssistantMessageId(thread)).toBe('a1')
  })

  it('没有符合条件的消息时返回 undefined', () => {
    expect(latestAssistantMessageId([])).toBeUndefined()
    expect(latestAssistantMessageId([message('u', { role: 'user' })])).toBeUndefined()
  })

  it('跳过空的流式占位消息，工具调用仍算真实回复', () => {
    const placeholder = [message('a1'), message('a2', { text: '' })]
    expect(latestAssistantMessageId(placeholder)).toBe('a1')
    const withTools = message('a3', { text: '', tools: [{ name: 'W', meta: '', status: '' }] })
    expect(latestAssistantMessageId([withTools])).toBe('a3')
  })
})

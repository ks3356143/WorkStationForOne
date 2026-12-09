import { describe, expect, it } from 'vitest'
import {
  hasNewTaskAgentResult,
  markTaskAgentSeen,
  readTaskAgentSeen,
  taskAgentSeenKey
} from './task-agent-view'

function memoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key)
    },
    setItem: (key, value) => {
      map.set(key, value)
    }
  }
}

describe('任务 Agent 已读视图状态', () => {
  it('按 task/session/message 标记已读并限制 200 条', () => {
    const storage = memoryStorage()
    expect(hasNewTaskAgentResult('t1', 's1', 'm1', storage)).toBe(true)
    markTaskAgentSeen('t1', 's1', 'm1', storage)
    expect(hasNewTaskAgentResult('t1', 's1', 'm1', storage)).toBe(false)
    expect(hasNewTaskAgentResult('t1', 's1', 'm2', storage)).toBe(true)
    for (let index = 0; index < 205; index += 1) {
      markTaskAgentSeen('t1', `s${index}`, 'm', storage)
    }
    expect(Object.keys(readTaskAgentSeen(storage))).toHaveLength(200)
  })

  it('已读键由 task 与 session 稳定拼接，便于单次读取后按行比较', () => {
    expect(taskAgentSeenKey('t1', 's1')).toBe('t1\u0000s1')
    expect(taskAgentSeenKey('t1', 's1')).not.toBe(taskAgentSeenKey('t1', 's2'))
  })

  it('存储不可用时返回空状态且不抛错', () => {
    const storage = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      }
    } as unknown as Storage
    expect(readTaskAgentSeen(storage)).toEqual({})
    expect(() => markTaskAgentSeen('t1', 's1', 'm1', storage)).not.toThrow()
  })
})

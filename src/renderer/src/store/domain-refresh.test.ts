import { describe, expect, it, vi } from 'vitest'
import { getDomainRefresher, registerDomainRefresher } from './domain-refresh'

describe('domain refresh registry', () => {
  it('按域注册并读取最新刷新函数', async () => {
    const first = vi.fn().mockResolvedValue(undefined)
    const second = vi.fn().mockResolvedValue(undefined)
    registerDomainRefresher('tasks', first)
    expect(getDomainRefresher('tasks')).toBe(first)
    registerDomainRefresher('tasks', second)
    expect(getDomainRefresher('tasks')).toBe(second)
    await getDomainRefresher('tasks')?.()
    expect(second).toHaveBeenCalledOnce()
  })
})

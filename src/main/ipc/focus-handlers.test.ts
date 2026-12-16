import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn() } }))

const { focusHandlerValidators } = await import('./focus-handlers')

describe('focus IPC 校验', () => {
  it('完成时间必须是有限数字', () => {
    const base = { label: '专注', kind: 'focus', minutes: 25, startedAt: 1 }
    expect(() =>
      focusHandlerValidators.assertLogInput({ ...base, completedAt: Number.NaN })
    ).toThrow(TypeError)
    expect(() =>
      focusHandlerValidators.assertLogInput({ ...base, completedAt: Number.POSITIVE_INFINITY })
    ).toThrow(TypeError)
    expect(focusHandlerValidators.assertLogInput({ ...base, completedAt: 1000 })).toMatchObject({
      completedAt: 1000
    })
  })
})

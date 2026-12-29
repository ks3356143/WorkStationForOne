import { describe, expect, it, vi } from 'vitest'
import { createOnceGuard, shouldRestoreDialogFocus } from './dialog-guards'

describe('createOnceGuard（防双击/退出动画重复提交）', () => {
  it('只允许执行一次，后续调用被忽略', () => {
    const guard = createOnceGuard()
    const fn = vi.fn()
    expect(guard.tryRun(fn)).toBe(true)
    expect(guard.tryRun(fn)).toBe(false)
    expect(guard.tryRun(fn)).toBe(false)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(guard.isUsed()).toBe(true)
  })
})

describe('shouldRestoreDialogFocus（退出动画不抢焦点）', () => {
  it('焦点仍在弹窗内、在 body 或已丢失时归还焦点', () => {
    const root = { contains: (el: unknown) => el === 'inside' } as unknown as HTMLElement
    const body = 'body' as unknown as HTMLElement
    expect(shouldRestoreDialogFocus(null, root, body)).toBe(true)
    expect(shouldRestoreDialogFocus(body, root, body)).toBe(true)
    expect(shouldRestoreDialogFocus('inside' as unknown as HTMLElement, root, body)).toBe(true)
  })

  it('用户已把焦点移到弹窗外其它控件（如刚打开的命令面板）时不抢回', () => {
    const root = { contains: () => false } as unknown as HTMLElement
    const body = 'body' as unknown as HTMLElement
    expect(shouldRestoreDialogFocus('command-input' as unknown as HTMLElement, root, body)).toBe(
      false
    )
  })
})

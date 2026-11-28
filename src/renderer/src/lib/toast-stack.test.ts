import { describe, expect, it, vi } from 'vitest'
import { MAX_TOASTS, pushToast, removeToast, type ToastEntry } from './toast-stack'

function toast(id: number, text = `通知 ${id}`): ToastEntry {
  return { id, text, duration: 2400 }
}

function actionToast(id: number): ToastEntry {
  return { ...toast(id), action: { label: '撤销', run: vi.fn() } }
}

describe('toast stack', () => {
  it('新通知排最前，保留原有相对顺序', () => {
    const items = [toast(2), toast(1)]
    expect(pushToast(items, toast(3))).toEqual([toast(3), toast(2), toast(1)])
    expect(items).toEqual([toast(2), toast(1)])
  })

  it('最多保留三条，超出时丢弃最旧通知', () => {
    expect(MAX_TOASTS).toBe(3)
    const items = [toast(3), toast(2), toast(1)]
    expect(pushToast(items, toast(4))).toEqual([toast(4), toast(3), toast(2)])
  })

  it('多个带操作通知按新到顺序共存，普通通知仍按上限保留', () => {
    const newest = actionToast(3)
    const plain = toast(2)
    const oldest = actionToast(1)
    const items = [newest, plain, oldest]
    const original = [...items]
    const next = actionToast(4)
    expect(pushToast(items, next)).toEqual([next, newest, plain])
    expect(items).toEqual(original)
  })

  it('压入普通通知不移除旧带操作通知', () => {
    const actionable = actionToast(2)
    const items = [actionable, toast(1)]
    expect(pushToast(items, toast(3))).toEqual([toast(3), actionable, toast(1)])
  })

  it('removeToast 只移除指定操作通知，不改变其它通知或输入数组', () => {
    const newest = actionToast(3)
    const middle = actionToast(2)
    const oldest = actionToast(1)
    const items = [newest, middle, oldest]
    expect(removeToast(items, 2)).toEqual([newest, oldest])
    expect(items).toEqual([newest, middle, oldest])
    expect(removeToast(items, 99)).toEqual(items)
    expect(removeToast([], 1)).toEqual([])
  })

  it('保留时长与操作回调，纯函数不执行操作', () => {
    const run = vi.fn()
    const entry: ToastEntry = {
      id: 1,
      text: '撤销',
      duration: 5000,
      action: { label: '撤销', run }
    }
    const result = pushToast([], entry)
    expect(result[0]).toBe(entry)
    expect(result[0].duration).toBe(5000)
    expect(result[0].action?.run).toBe(run)
    expect(run).not.toHaveBeenCalled()
  })
})

import { describe, expect, it } from 'vitest'
import {
  clearDropZones,
  enterDropZone,
  isDropZoneRelated,
  leaveDropZone,
  minutesFromRatio,
  scopeDropPatch,
  timeFromRatio
} from './dnd'

const TODAY = '2026-10-27'

describe('drop zone depth', () => {
  it('同格嵌套 enter/leave 逐层计数，离开后不会变成负数', () => {
    const depths = new Map<string, number>()

    expect(enterDropZone(depths, 'A')).toBe(1)
    expect(enterDropZone(depths, 'A')).toBe(2)
    expect(leaveDropZone(depths, 'A')).toEqual({ depth: 1, active: true })
    expect(depths.get('A')).toBe(1)
    expect(leaveDropZone(depths, 'A')).toEqual({ depth: 0, active: false })
    expect(depths.has('A')).toBe(false)
    expect(leaveDropZone(depths, 'A')).toEqual({ depth: 0, active: false })
  })

  it('内部离开也减深度但保留高亮，真正离开后清除高亮', () => {
    const depths = new Map<string, number>()

    enterDropZone(depths, 'A')
    enterDropZone(depths, 'A')

    expect(leaveDropZone(depths, 'A', true)).toEqual({ depth: 1, active: true })
    expect(depths.get('A')).toBe(1)
    expect(leaveDropZone(depths, 'A', false)).toEqual({ depth: 0, active: false })
    expect(depths.has('A')).toBe(false)
  })

  it('跨目标格 A/B 的深度与高亮互不影响', () => {
    const depths = new Map<string, number>()

    enterDropZone(depths, 'A')
    enterDropZone(depths, 'A')
    enterDropZone(depths, 'B')

    expect([...depths]).toEqual([
      ['A', 2],
      ['B', 1]
    ])
    expect(leaveDropZone(depths, 'A', true)).toEqual({ depth: 1, active: true })
    expect(depths.get('B')).toBe(1)
    expect(leaveDropZone(depths, 'B')).toEqual({ depth: 0, active: false })
    expect(depths.get('A')).toBe(1)
  })

  it('清空所有目标格深度后可以重新进入', () => {
    const depths = new Map<string, number>()

    enterDropZone(depths, 'A')
    enterDropZone(depths, 'B')
    clearDropZones(depths)

    expect(depths.size).toBe(0)
    expect(enterDropZone(depths, 'A')).toBe(1)
  })
})

describe('isDropZoneRelated', () => {
  const child = { nodeType: 1 } as unknown as EventTarget
  const outside = { nodeType: 1 } as unknown as EventTarget

  it('目标子元素之间的 dragleave 仍视为位于目标内', () => {
    expect(isDropZoneRelated({ contains: (node) => node === child }, child)).toBe(true)
  })

  it('移到目标外或缺少 relatedTarget 时结束高亮', () => {
    expect(isDropZoneRelated({ contains: (node) => node === child }, outside)).toBe(false)
    expect(isDropZoneRelated({ contains: () => true }, null)).toBe(false)
    expect(isDropZoneRelated({ contains: () => true }, {} as EventTarget)).toBe(false)
  })
})

describe('scopeDropPatch', () => {
  it('今天与即将到来分别把截止日期设为今天和明天', () => {
    expect(scopeDropPatch('today', TODAY)).toEqual({ dueDate: TODAY })
    expect(scopeDropPatch('upcoming', TODAY)).toEqual({ dueDate: '2026-10-28' })
  })

  it('收集箱清空清单，自定义清单写入清单名', () => {
    expect(scopeDropPatch('inbox', TODAY)).toEqual({ list: null })
    expect(scopeDropPatch('list:工作', TODAY)).toEqual({ list: '工作' })
  })

  it('全部任务与已完成不是有效投放目标', () => {
    expect(scopeDropPatch('all', TODAY)).toBeNull()
    expect(scopeDropPatch('done', TODAY)).toBeNull()
  })
})

describe('minutesFromRatio', () => {
  it('把时间轴比例映射到 09:00–22:00', () => {
    expect(minutesFromRatio(0)).toBe(9 * 60)
    expect(minutesFromRatio(0.5)).toBe(15 * 60 + 30)
    expect(minutesFromRatio(1)).toBe(22 * 60)
  })

  it('按 15 分钟对齐并夹在窗口内', () => {
    expect(minutesFromRatio(0.5005)).toBe(15 * 60 + 30)
    expect(minutesFromRatio(-1)).toBe(9 * 60)
    expect(minutesFromRatio(2)).toBe(22 * 60)
  })
})

describe('timeFromRatio', () => {
  it('输出 HH:MM', () => {
    expect(timeFromRatio(0)).toBe('09:00')
    expect(timeFromRatio(0.5)).toBe('15:30')
    expect(timeFromRatio(1)).toBe('22:00')
  })
})

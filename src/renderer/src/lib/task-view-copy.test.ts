import { describe, expect, it } from 'vitest'
import type { TaskDraft } from '@shared/ipc'
import {
  addedTaskNotice,
  dueDestination,
  groupDateLabel,
  taskViewTitle,
  TASK_EMPTY_LABELS,
  TASK_SMART_LISTS
} from './task-view-copy'

const TODAY = '2026-12-14'

describe('groupDateLabel', () => {
  it('明天带前缀，同年只显示月日', () => {
    expect(groupDateLabel('2026-12-15', TODAY)).toBe('明天 · 12-15 · 周二')
  })

  it('今天不加前缀', () => {
    expect(groupDateLabel(TODAY, TODAY)).toBe('12-14 · 周一')
  })

  it('跨年显示完整日期', () => {
    expect(groupDateLabel('2027-01-01', TODAY)).toBe('2027-01-01 · 周五')
  })
})

describe('dueDestination', () => {
  it('空值给空串，今天与明天用词，其它给月日', () => {
    expect(dueDestination(undefined, TODAY)).toBe('')
    expect(dueDestination(TODAY, TODAY)).toBe('今天')
    expect(dueDestination('2026-12-15', TODAY)).toBe('明天')
    expect(dueDestination('2026-12-20', TODAY)).toBe('12-20')
  })
})

describe('taskViewTitle', () => {
  const base = {
    dayFilter: null,
    viewMode: 'list' as const,
    activeList: undefined,
    scope: 'today' as const
  }

  it('日过滤优先，月日换成点号', () => {
    expect(taskViewTitle({ ...base, dayFilter: '2026-12-20' })).toBe('12.20 的任务')
  })

  it('周 / 月视图各自标题', () => {
    expect(taskViewTitle({ ...base, viewMode: 'week' })).toBe('本周')
    expect(taskViewTitle({ ...base, viewMode: 'month' })).toBe('本月')
  })

  it('清单名优先于智能清单名', () => {
    expect(taskViewTitle({ ...base, scope: 'list:工作', activeList: '工作' })).toBe('工作')
  })

  it('智能清单查表，未知 scope 兜底为任务', () => {
    expect(taskViewTitle({ ...base, scope: 'inbox' })).toBe('收集箱')
    expect(taskViewTitle({ ...base, scope: 'list:没有这个名字' })).toBe('任务')
  })
})

describe('addedTaskNotice', () => {
  const draft = (over: Partial<TaskDraft> = {}): TaskDraft => ({
    title: '写周报',
    ...over
  })

  it('清单、截止、时间按顺序用 · 连接', () => {
    expect(addedTaskNotice(draft({ list: '工作', dueDate: TODAY, time: '09:00' }), TODAY)).toBe(
      '已添加「写周报」 · #工作 · 今天 · 09:00'
    )
  })

  it('什么都没有时目的地兜底为收集箱', () => {
    expect(addedTaskNotice(draft(), TODAY)).toBe('已添加「写周报」 · 收集箱')
  })

  it('标题超过 24 字截断并加省略号', () => {
    const long = '一'.repeat(30)
    expect(addedTaskNotice(draft({ title: long }), TODAY)).toBe(
      `已添加「${'一'.repeat(24)}…」 · 收集箱`
    )
  })

  it('恰好 24 字不截断', () => {
    const exact = '一'.repeat(24)
    expect(addedTaskNotice(draft({ title: exact }), TODAY)).toBe(`已添加「${exact}」 · 收集箱`)
  })
})

describe('视图文案常量', () => {
  it('五个智能清单顺序与编号固定', () => {
    expect(TASK_SMART_LISTS.map((item) => [item.scope, item.key])).toEqual([
      ['inbox', '01'],
      ['today', '02'],
      ['upcoming', '03'],
      ['all', '04'],
      ['done', '05']
    ])
  })

  it('每个智能清单都有空态文案', () => {
    for (const item of TASK_SMART_LISTS) {
      expect(TASK_EMPTY_LABELS[item.scope].length).toBeGreaterThan(0)
    }
  })
})

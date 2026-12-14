import { describe, expect, it } from 'vitest'
import type { Task } from '../types'
import { selectScopedTasks, taskGroups } from './task-view-select'

const TODAY = '2026-12-14'

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  title: id,
  time: '—',
  done: false,
  ...over
})

const tasks = [
  task('a', { dueDate: TODAY, list: '工作' }),
  task('b', { dueDate: '2026-12-20', title: '周报' }),
  task('c', { done: true, dueDate: TODAY })
]

describe('selectScopedTasks', () => {
  const options = {
    today: TODAY,
    threeOnly: false,
    three: [task('three')],
    query: '',
    scope: 'all' as const
  }

  it('三件事模式优先，忽略搜索与清单', () => {
    const next = selectScopedTasks(tasks, {
      ...options,
      threeOnly: true,
      query: '周报',
      scope: 'inbox'
    })
    expect(next.map((item) => item.id)).toEqual(['three'])
  })

  it('搜索优先于清单过滤', () => {
    const next = selectScopedTasks(tasks, { ...options, query: '周报', scope: 'inbox' })
    expect(next.map((item) => item.id)).toEqual(['b'])
  })

  it('都没有时按清单口径过滤', () => {
    const next = selectScopedTasks(tasks, { ...options, scope: 'done' })
    expect(next.map((item) => item.id)).toEqual(['c'])
  })

  it('空白搜索词不算搜索', () => {
    const next = selectScopedTasks(tasks, { ...options, query: '   ', scope: 'done' })
    expect(next.map((item) => item.id)).toEqual(['c'])
  })
})

describe('taskGroups', () => {
  const visible = [task('a', { dueDate: TODAY }), task('b', { dueDate: '2026-12-20' })]

  it('搜索态只有一组，key 为 search 且无标签', () => {
    expect(taskGroups(visible, { searching: true, scope: 'today', today: TODAY })).toEqual([
      { key: 'search', label: '', tasks: visible }
    ])
  })

  it('即将到来按日期分组并带日期标签', () => {
    const groups = taskGroups(visible, { searching: false, scope: 'upcoming', today: TODAY })
    expect(groups.map((group) => group.key)).toEqual([TODAY, '2026-12-20'])
    expect(groups[0].label).toBe('12-14 · 周一')
    expect(groups[1].label).toBe('12-20 · 周日')
  })

  it('其它清单只有一组，key 为 scope 且无标签', () => {
    expect(taskGroups(visible, { searching: false, scope: 'today', today: TODAY })).toEqual([
      { key: 'today', label: '', tasks: visible }
    ])
  })

  it('空列表在即将到来下得到空分组数组', () => {
    expect(taskGroups([], { searching: false, scope: 'upcoming', today: TODAY })).toEqual([])
  })
})

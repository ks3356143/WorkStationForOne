import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Task } from '../../types'
import { sharedElementName } from '../../lib/shared-element'
import { MonthBoard } from './MonthBoard'
import { WeekBoard } from './WeekBoard'

const task: Task = {
  id: 'return-task',
  title: '返回看板原 chip',
  time: '—',
  done: false,
  plannedFor: '2026-12-02'
}
const noop = () => {}

describe('任务看板返回目标', () => {
  it('周看板仅在返回期间给目标 chip 临时共享名', () => {
    const props = {
      tasks: [task],
      today: '2026-11-24',
      onOpen: vi.fn(),
      onSchedule: vi.fn(),
      returnTaskId: task.id,
      returnTransitionActive: true,
      returnCursor: '2026-11-30'
    }
    const html = renderToStaticMarkup(createElement(WeekBoard, props))
    expect(html).toContain(`view-transition-name:${sharedElementName('task', task.id)}`)
    expect(html).toContain('data-week-start="2026-11-30"')
    expect(html).toContain('data-week-date="2026-12-02"')

    const normal = renderToStaticMarkup(
      createElement(WeekBoard, { ...props, returnTaskId: null, returnCursor: null })
    )
    expect(normal).not.toContain('view-transition-name:wsfo-task-return-task')
  })

  it('月看板按返回日期定位月份并仅给目标 chip 临时共享名', () => {
    const props = {
      tasks: [task],
      today: '2026-11-24',
      onOpen: vi.fn(),
      onOpenDay: noop,
      onSchedule: vi.fn(),
      returnTaskId: task.id,
      returnTransitionActive: true,
      returnCursor: '2026-12'
    }
    const html = renderToStaticMarkup(createElement(MonthBoard, props))
    expect(html).toContain('data-month-cursor="2026-12"')
    expect(html).toContain('2026 年 12 月')
    expect(html).toContain(`view-transition-name:${sharedElementName('task', task.id)}`)

    const normal = renderToStaticMarkup(
      createElement(MonthBoard, { ...props, returnTaskId: null, returnCursor: null })
    )
    expect(normal).not.toContain('view-transition-name:wsfo-task-return-task')
  })

  it('周看板从其他周返回时仍按原 cursor 初始化并聚焦未排期 chip', () => {
    const backlog = { ...task, id: 'backlog-task', plannedFor: undefined, dueDate: undefined }
    const html = renderToStaticMarkup(
      createElement(WeekBoard, {
        tasks: [backlog],
        today: '2026-11-24',
        onOpen: vi.fn(),
        onSchedule: vi.fn(),
        returnTaskId: backlog.id,
        returnTransitionActive: true,
        returnCursor: '2026-12-07'
      })
    )

    expect(html).toContain('data-week-start="2026-12-07"')
    expect(html).toContain('data-task-id="backlog-task"')
    expect(html).toContain(`view-transition-name:${sharedElementName('task', backlog.id)}`)
  })

  it('月看板从其他月返回时仍按原 cursor 初始化并聚焦跨月补位任务', () => {
    const spillover = { ...task, id: 'spillover-task', plannedFor: '2027-01-01' }
    const html = renderToStaticMarkup(
      createElement(MonthBoard, {
        tasks: [spillover],
        today: '2026-11-24',
        onOpen: vi.fn(),
        onOpenDay: noop,
        onSchedule: vi.fn(),
        returnTaskId: spillover.id,
        returnTransitionActive: true,
        returnCursor: '2026-12'
      })
    )

    expect(html).toContain('data-month-cursor="2026-12"')
    expect(html).toContain('data-month-date="2027-01-01"')
    expect(html).toContain(`view-transition-name:${sharedElementName('task', spillover.id)}`)
  })
})

import { createElement, Fragment, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Task } from '../../types'
import { TaskItem } from './TaskItem'

const task: Task = {
  id: 'abc-123',
  title: '复核共享元素转场',
  time: '',
  done: false
}

const noop = () => {}

function renderTaskItem(overrides: Partial<ComponentProps<typeof TaskItem>> = {}): string {
  return renderToStaticMarkup(
    createElement(TaskItem, {
      task,
      tasks: [task],
      today: '2026-11-24',
      lists: [],
      expanded: false,
      onToggle: noop,
      onExpand: noop,
      onSave: noop,
      onDelete: noop,
      onCollapse: noop,
      onAddSubtask: noop,
      onToggleSubtask: noop,
      onHandoff: noop,
      ...overrides
    })
  )
}

function transitionNames(html: string): string[] {
  return [...html.matchAll(/view-transition-name:([^;"]+)/g)].map((match) => match[1])
}

describe('TaskItem 共享元素名称', () => {
  it('未参与转场时使用按组件实例隔离的永久名称', () => {
    const names = transitionNames(renderTaskItem())
    expect(names).toHaveLength(1)
    expect(names[0]).toMatch(/^task-[a-z0-9_-]+-abc-123$/i)
    expect(names[0]).not.toBe('task-abc-123')
  })

  it('同一任务的并发行不会共用永久转场名称', () => {
    const props = {
      task,
      tasks: [task],
      today: '2026-11-24',
      lists: [],
      expanded: false,
      onToggle: noop,
      onExpand: noop,
      onSave: noop,
      onDelete: noop,
      onCollapse: noop,
      onAddSubtask: noop,
      onToggleSubtask: noop,
      onHandoff: noop
    } satisfies ComponentProps<typeof TaskItem>
    const html = renderToStaticMarkup(
      createElement(Fragment, null, createElement(TaskItem, props), createElement(TaskItem, props))
    )
    const names = transitionNames(html)

    expect(names).toHaveLength(2)
    expect(new Set(names).size).toBe(2)
  })

  it('参与转场时使用调用方提供的共享名称', () => {
    expect(renderTaskItem({ sharedTransitionName: 'wsfo-task-abc-123' })).toContain(
      'view-transition-name:wsfo-task-abc-123'
    )
  })
})

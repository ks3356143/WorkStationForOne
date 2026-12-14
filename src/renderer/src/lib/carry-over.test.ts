import { describe, expect, it } from 'vitest'
import type { Task } from '../types'
import { carryCandidates } from './carry-over'

const CUTOFF = '2026-12-20'
const TARGET = '2026-12-21'

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  title: id,
  time: '—',
  done: false,
  ...over
})

describe('carryCandidates', () => {
  it('按选中顺序返回能算出 patch 的项', () => {
    const tasks = [task('a', { dueDate: '2026-12-14' }), task('b', { plannedFor: '2026-12-18' })]
    expect(carryCandidates(tasks, ['b', 'a'], CUTOFF, TARGET)).toEqual([
      { id: 'b', patch: { plannedFor: TARGET } },
      { id: 'a', patch: { dueDate: TARGET, plannedFor: TARGET } }
    ])
  })

  it('任务不在当前数据里就跳过（快照过期或任务已删）', () => {
    const tasks = [task('a', { dueDate: '2026-12-14' })]
    expect(carryCandidates(tasks, ['a', 'gone'], CUTOFF, TARGET).map((item) => item.id)).toEqual([
      'a'
    ])
  })

  it('已完成的任务跳过', () => {
    expect(
      carryCandidates([task('a', { dueDate: '2026-12-14', done: true })], ['a'], CUTOFF, TARGET)
    ).toEqual([])
  })

  it('截止与计划日都晚于截止线的任务跳过', () => {
    expect(
      carryCandidates(
        [task('a', { dueDate: '2026-12-25', plannedFor: '2026-12-26' })],
        ['a'],
        CUTOFF,
        TARGET
      )
    ).toEqual([])
  })

  it('没有任何日期的任务跳过', () => {
    expect(carryCandidates([task('a')], ['a'], CUTOFF, TARGET)).toEqual([])
  })

  it('空选中或空任务返回空数组', () => {
    expect(carryCandidates([task('a', { dueDate: '2026-12-14' })], [], CUTOFF, TARGET)).toEqual([])
    expect(carryCandidates([], ['a'], CUTOFF, TARGET)).toEqual([])
  })
})

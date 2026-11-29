import { describe, expect, it } from 'vitest'
import collectPerfFailures from './perf-gate.cjs'

const valid = {
  seed: { notes: 800, tasks: 500, messages: 150 },
  scroll: {
    notes: { frames: 60, jank: 0, avg: 16.6, p95: 18 },
    tasks: { frames: 60, jank: 0, avg: 16.6, p95: 18 },
    agent: { frames: 60, jank: 0, avg: 16.6, p95: 18 }
  },
  interaction: {
    viewSwitch: { today: 40, tasks: 45, notes: 50, learning: 55 },
    taskToggleMs: 20,
    graph400Ms: 30,
    graph400ReadyMs: 180,
    graph400LongTasks: 0
  },
  longtasks: { observed: true, count: 0, maxMs: 0, totalMs: 0 },
  autoAnimate: { addRemove: { frames: 25, jank: 0, avg: 16.6, p95: 18 } },
  renderErrors: []
}

describe('perf gate', () => {
  it('accepts a complete valid audit', () => {
    expect(collectPerfFailures(valid)).toEqual([])
  })

  it('rejects zero frames, non-finite metrics and render errors', () => {
    const result = structuredClone(valid)
    result.scroll.notes.frames = 0
    result.interaction.taskToggleMs = Number.NaN
    result.renderErrors.push('boom')
    expect(collectPerfFailures(result)).toEqual(
      expect.arrayContaining([
        'scroll.notes.frames must be >= 10',
        'interaction.taskToggleMs must be finite',
        'renderErrors must be empty'
      ])
    )
  })

  it('rejects null task timings instead of coercing them to zero', () => {
    const result = structuredClone(valid)
    result.interaction.taskToggleMs = null
    expect(collectPerfFailures(result)).toContain(
      'interaction.taskToggleMs must be a finite number'
    )
  })

  it('gates graph readiness through rendered nodes', () => {
    const result = structuredClone(valid)
    result.interaction.graph400ReadyMs = 251
    expect(collectPerfFailures(result)).toContain('interaction.graph400ReadyMs must be <= 250')
    result.interaction.graph400ReadyMs = null
    expect(collectPerfFailures(result)).toContain(
      'interaction.graph400ReadyMs must be a finite number'
    )
  })

  it('rejects frame samples that would permit 30fps', () => {
    const result = structuredClone(valid)
    result.scroll.notes = { frames: 60, jank: 0, avg: 33.3, p95: 33.3 }
    result.autoAnimate.addRemove = { frames: 25, jank: 0, avg: 25, p95: 24 }
    expect(collectPerfFailures(result)).toEqual(
      expect.arrayContaining([
        'scroll.notes.avg must be <= 20',
        'scroll.notes.p95 must be <= 20',
        'autoAnimate.addRemove.avg must be <= 20',
        'autoAnimate.addRemove.p95 must be <= 20'
      ])
    )
  })

  it('enforces every performance threshold', () => {
    const result = structuredClone(valid)
    result.scroll.tasks.jank = 1
    result.autoAnimate.addRemove.jank = 1
    result.longtasks.count = 1
    result.interaction.viewSwitch.notes = 121
    result.interaction.taskToggleMs = 51
    result.interaction.graph400Ms = 51
    result.interaction.graph400ReadyMs = 251
    result.interaction.graph400LongTasks = 1
    expect(collectPerfFailures(result)).toHaveLength(8)
  })
})

import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { RELEASE_STAGES, runReleaseStage, runReleaseStages } from './release-check.mjs'

describe('release check', () => {
  it('declares the exact release order', () => {
    expect(RELEASE_STAGES.map((stage) => stage.name)).toEqual([
      'typecheck',
      'check',
      'test',
      'smoke',
      'verify',
      'perf',
      'package',
      'package:smoke'
    ])
  })

  it('stops immediately after the first failed stage', async () => {
    const calls = []
    const code = await runReleaseStages((_command, args) => {
      calls.push(args.join(' '))
      return { status: args[1] === 'check' ? 2 : 0 }
    })
    expect(code).toBe(2)
    expect(calls).toEqual(['run typecheck', 'run check'])
  })

  it('kills a timed-out stage process tree and returns nonzero', async () => {
    const child = new EventEmitter()
    child.pid = 4321
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.kill = vi.fn()
    const spawnImpl = vi.fn(() => {
      queueMicrotask(() => child.emit('spawn'))
      return child
    })
    const killTree = vi.fn(async () => {})
    const result = await runReleaseStage(RELEASE_STAGES[0], {
      timeoutMs: 10,
      platform: 'win32',
      spawnImpl,
      killTree
    })
    expect(result.error?.message).toContain('timed out')
    expect(result.status).toBe(1)
    expect(killTree).toHaveBeenCalledWith(4321, expect.any(String))
    expect(spawnImpl).toHaveBeenCalledTimes(1)
  })

  it('does not start later stages after a runner timeout', async () => {
    const runner = vi.fn(async () => {
      throw new Error('stage timed out')
    })
    expect(await runReleaseStages(runner)).toBe(1)
    expect(runner).toHaveBeenCalledTimes(1)
  })
})
